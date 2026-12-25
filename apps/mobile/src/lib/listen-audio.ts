import { followSeconds, recentSeconds } from "./voice-dialogue";
import { wakeDetector, wakeCapture } from "./wake-phrase";
import type { AssistantRange } from "@raices/shared";

export type WakeState = "off" | "first" | "second" | "armed" | "unavailable";
export type ListenCommand =
  | { type: "wake" | "remember"; enabled: boolean }
  | { type: "recent"; ticket: number }
  | { type: "forgetPrior" }
  | { type: "dismiss"; keep: boolean }
  | { type: "foreground"; enabled: boolean }
  | { type: "skip" | "resetTurn" }
  | { type: "pause" | "resume" | "cancel" | "submit" | "ask" }
  | { type: "play"; url: string };
export type ListenEvent =
  | { type: "wake"; state: WakeState; reason?: string }
  | { type: "clock"; ms: number; paused: boolean; level: number }
  | {
      type: "clip";
      audio: string;
      mime: string;
      ticket: number;
      requestedAt?: number;
      recent?: boolean;
      follow?: boolean;
    }
  | {
      type: "turn";
      state: "waiting" | "listening" | "speaking" | "idle" | "processing";
      reason?: string;
    }
  | { type: "ranges"; ranges: AssistantRange[] };

// Isolated WebView/iframe. The original recorder owns the only microphone.
// Short-lived question recorders consume that same stream without stopping it.
export const listenDocument = String.raw`<!doctype html><meta charset="utf-8"><script>
const native=window.ReactNativeWebView;
const emit=event=>native?native.postMessage(JSON.stringify(event)):parent.postMessage(event,'/');
let stream,main,clip,player,ctx,analyser,data,clock,pausedAt,pauseTime=0,timer;
let closed=false,ticket=0,transfers=Promise.resolve(),active,level=-80,heard=0,quiet=0;
const ranges=[];
const now=()=>Math.max(0,Math.round((pausedAt??performance.now())-clock-pauseTime));
let turnState='idle';
let remember=false,historyFrames=[],snapshot=[],follow=false,deadline=0;
const followWindow=${followSeconds}*1000,historySize=${recentSeconds}*50;
function forget(){
  historyFrames=[];snapshot=[];follow=false;deadline=0;
}
function freeze(skip){
  snapshot=remember?historyFrames.slice(Math.max(0,historyFrames.length-skip-historySize),Math.max(0,historyFrames.length-skip)):[];
  historyFrames=[];
}
async function recent(id){
  if(id!==ticket||!remember||!allowed()||turnState!=='processing')return;
  try{
    const audio=snapshot.length?await encode(pcmWav(snapshot)):'';
    if(id===ticket&&remember&&allowed())emit({type:'clip',audio,mime:'audio/wav',ticket:id,recent:true});
  }catch{if(id===ticket)cancel('No se pudo consultar la conversación reciente.')}
}
function waitForSpeech(){
  if(!armed||!allowed()||ranges.length>=498)return cancel();
  player=null;
  endRange();
  resetWake();
  until=performance.now()+350;
  deadline=until+followWindow;
  turn('waiting');
}

const turn=(state,reason)=>{turnState=state;emit({type:'turn',state,reason})};
${wakeDetector}
${wakeCapture}
const encode=blob=>new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(reader.result.split(',')[1]);
  reader.onerror=reject;
  reader.readAsDataURL(blob);
});
function endRange(){
  if(!active)return;
  ranges.push({...active,end:now()/1000});
  active=null;
}
function cancel(reason){
  forget();
  ticket++;
  if(clip?.state==='recording')clip.stop();
  clip=null;
  if(player){
    player.onended=player.onerror=null;
    player.pause();
    player.removeAttribute('src');
    player=null;
  }
  endRange();
  resetWake();
  turn('idle',reason);
}
function submit(){
  if(auto)return sendSpeech();
  if(clip?.state!=='recording')return;
  clip.stop();
  clip=null;
  endRange();
  turn('processing');
}
function ask(){
  if(ranges.length>=498)return turn('idle','Se alcanzó el límite de consultas de esta grabación.');
  if(active||turnState!=='idle')return;
  freeze(0);
  const id=++ticket;
  const requestedAt=now()/1000;
  try{
    const question=new MediaRecorder(stream,{mimeType:main.mimeType,audioBitsPerSecond:64000});
    const chunks=[];
    question.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
    question.onerror=()=>{if(id===ticket)cancel('No se pudo grabar la pregunta.')};
    question.onstop=async()=>{
      if(id!==ticket)return;
      try{
        const blob=new Blob(chunks);
        if(!blob.size)throw Error();
        const audio=await encode(blob);
        if(id===ticket)emit({type:'clip',audio,mime:question.mimeType.split(';')[0],ticket:id,requestedAt});
      }catch{if(id===ticket)cancel('No se pudo leer la pregunta.')}
    };
    heard=quiet=0;
    question.start();
    clip=question;
    active={kind:'question',start:requestedAt};
    turn('listening');
  }catch{cancel('Este dispositivo no permite grabar la pregunta. Puedes escribirla.')}
}
function play(url){
  if(active||turnState!=='processing'||!allowed())return;
  const id=++ticket;
  player=new Audio(url);
  const fail=()=>{if(ticket===id)cancel('No se pudo reproducir la respuesta. Puedes leerla en pantalla.')};
  player.onerror=fail;
  player.onended=()=>{if(ticket===id)waitForSpeech()};
  player.onplaying=()=>{
    if(id!==ticket||active)return;
    active={kind:'answer',start:now()/1000};
    turn('speaking');
  };
  player.play().catch(fail);
  setTimeout(()=>{if(id===ticket&&player&&!active)fail()},15000);
}
function tick(){
  if(pausedAt!=null||closed)return;
  if(analyser){
    analyser.getFloatTimeDomainData(data);
    let sum=0;
    for(const n of data)sum+=n*n;
    level=Math.max(-80,10*Math.log10(sum/data.length));
  }
  if(turnState==='waiting'&&performance.now()>=deadline)cancel();
  if(auto&&now()-active.start*1000>28000)cancel('La captura de la pregunta se interrumpió.');
  if(clip){
    if(level>-39){heard++;quiet=0;}else quiet++;
    if((heard>=3&&quiet>=13)||now()-active.start*1000>=25000)submit();
  }
  emit({type:'clock',ms:now(),paused:false,level});
}
function finish(reason){
  if(closed)return;
  closed=true;
  detachWake();
  cancel();
  clearInterval(timer);
  if(reason)emit({type:'notice',reason});
  if(main&&main.state!=='inactive')main.stop();
  else if(clock==null)emit({type:'end',seconds:0,reason});
  stream?.getTracks().forEach(t=>t.stop());
  ctx?.close();
}
async function start(){
  try{
    stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true}});
    if(closed)return stream.getTracks().forEach(t=>t.stop());
    const mimeType=['audio/webm;codecs=opus','audio/mp4','audio/webm'].find(t=>MediaRecorder.isTypeSupported(t));
    if(!mimeType)throw Error();
    main=new MediaRecorder(stream,{mimeType,audioBitsPerSecond:64000});
    main.ondataavailable=e=>{
      if(!e.data.size)return;
      transfers=transfers.then(async()=>emit(native?{type:'chunk',data:await encode(e.data)}:{type:'chunk',blob:e.data}))
        .catch(()=>finish('No se pudo guardar todo el audio.'));
    };
    main.onstop=()=>{
      const seconds=now()/1000;
      transfers.then(()=>{emit({type:'ranges',ranges});emit({type:'end',seconds});});
    };
    main.onerror=()=>finish('Se interrumpió la grabación.');
    stream.getAudioTracks()[0].onended=()=>finish('Se desconectó el micrófono.');

    try{
      ctx=new AudioContext();
      analyser=ctx.createAnalyser();
      ctx.createMediaStreamSource(stream).connect(analyser);
      data=new Float32Array(analyser.fftSize);
      ctx.resume().catch(()=>{});
    }catch{analyser=null}
    if(window.useWake)setupWake();else beginRecording();
  }catch{finish('No se pudo iniciar el micrófono. Comprueba los permisos o desactiva las consultas de voz.')}
}
window.command=c=>{
  if(closed)return;
  if(c.type==='remember'){remember=!!c.enabled&&armed;forget();return;}
  if(c.type==='forgetPrior'){snapshot=[];return;}
  if(c.type==='recent')return recent(c.ticket);
  if(c.type==='dismiss'){
    if(c.keep&&follow&&ranges.at(-1)?.kind==='question')ranges.pop();
    cancel();return;
  }
  if(c.type==='stop')return finish(c.reason);
  if(c.type==='skip'&&setup)return skipSetup();
  if(c.type==='foreground'){
    foreground=c.enabled;
    if(!foreground){cancel();if(setup){examples=[];learn=enroll();wakeState('first')}}
    return;
  }
  if(c.type==='wake'){remember=false;cancel();toggleWake(c.enabled);return;}
  if(c.type==='resetTurn'){if(turnState==='processing')cancel();return;}
  if(c.type==='cancel')return cancel();
  if(!main||setup)return;
  if(c.type==='resume'&&pausedAt!=null){
    main.resume();pauseTime+=performance.now()-pausedAt;pausedAt=null;tick();return;
  }
  if(pausedAt!=null)return;
  if(c.type==='pause'){
    cancel();pausedAt=performance.now();main.pause();
    emit({type:'clock',ms:now(),paused:true,level:-80});return;
  }
  if(c.type==='ask')ask();
  if(c.type==='submit')submit();
  if(c.type==='play')play(c.url);
};
if(!native)window.addEventListener('message',e=>{if(e.source===parent)window.command(e.data)});
document.addEventListener('visibilitychange',()=>{if(document.hidden){cancel();if(setup){examples=[];learn=enroll();wakeState('first')}}});
window.addEventListener('pagehide',()=>finish());
start();
</script>`;

export const handsFreeDocument = listenDocument.replace(
  "<script>",
  "<script>window.useWake=true;",
);
