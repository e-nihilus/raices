import { followSeconds } from "./voice-dialogue";
import { wakeDetector, wakeCapture } from "./wake-phrase";
import type { AssistantRange } from "@raices/shared";

export type WakeState = "off" | "armed" | "unavailable";
export type ListenCommand =
  | { type: "wake" | "remember"; enabled: boolean }
  | { type: "dismiss"; keep: boolean }
  | { type: "foreground"; enabled: boolean }
  | { type: "resetTurn" }
  | { type: "pause" | "resume" | "cancel" | "submit" }
  | { type: "play"; url: string };
export type ListenEvent =
  | { type: "wake"; state: WakeState; reason?: string }
  | { type: "clock"; ms: number; paused: boolean; level?: number; inputRevision?: number }
  | {
      type: "clip";
      audio: string;
      mime: string;
      ticket: number;
      requestedAt?: number;
      contextAt?: number;
      missed?: boolean;
      follow?: boolean;
    }
  | {
      type: "turn";
      state: "waiting" | "listening" | "speaking" | "idle" | "processing";
      reason?: string;
    }
  | { type: "ranges"; ranges: AssistantRange[] };

// Isolated WebView/iframe. The original recorder owns the only microphone.
// The wake detector captures questions from that stream without stopping it.
export const listenDocument = String.raw`<!doctype html><meta charset="utf-8"><script>
const native=window.ReactNativeWebView;
const emit=event=>native?native.postMessage(JSON.stringify(event)):parent.postMessage(event,'/');
let stream,main,player,ctx,analyser,data,clock,pausedAt,pauseTime=0,timer;
let closed=false,ticket=0,transfers=Promise.resolve(),active,level=-80;
const ranges=[];
const now=()=>Math.max(0,Math.round((pausedAt??performance.now())-clock-pauseTime));
let turnState='idle';
let remember=false,historyFrames=[],follow=false,deadline=0,epoch=0;
let encoding=Promise.resolve();
const followWindow=${followSeconds}*1000;
function forget(){
  historyFrames=[];follow=false;deadline=0;
}
function flushHistory(skip=0){
  const frames=historyFrames.slice(0,Math.max(0,historyFrames.length-skip));
  const contextAt=Math.max(0,now()/1000-historyFrames.length/50);
  historyFrames=[];
  if(!remember||frames.length<10||!frames.some(frame=>spectrum(frame)))return;
  const version=epoch;
  encoding=encoding.then(async()=>{
    if(version!==epoch||closed||!remember)return;
    const event={type:'clip',mime:'audio/wav',ticket,contextAt};
    try{
      const audio=await encode(pcmWav(frames));
      if(version===epoch&&!closed&&remember)emit({...event,audio});
    }catch{if(version===epoch&&!closed&&remember)emit({...event,audio:'',missed:true})}
  });
}
function collect(frame){
  historyFrames.push(frame);
  // Keep the possible wake phrase out of the preceding transcript.
  if(historyFrames.length<1100)return;
  let cut=950;
  for(let i=cut;i>=750;i--){
    if(!spectrum(historyFrames[i])){cut=i;break}
  }
  const tail=historyFrames.slice(cut);
  flushHistory(tail.length);
  historyFrames=tail;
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
  if(remember&&turnState==='idle'&&allowed())flushHistory();
  forget();
  ticket++;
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
let inputId, inputRevision=0, inputDue=0;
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
  const ms=now();
  if(ms>=inputDue){
    inputDue=ms+3000;
    try{
      const id=stream.getAudioTracks()[0]?.getSettings?.().deviceId;
      if(id && inputId && inputId!==id)inputRevision++;
      if(id)inputId=id;
    }catch{}
  }
  emit({type:'clock',ms,paused:false,level:analyser && ctx.state==='running'?level:undefined,inputRevision});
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
    setupWake();
  }catch{finish('No se pudo iniciar el micrófono. Comprueba los permisos o desactiva las consultas de voz.')}
}
window.command=c=>{
  if(closed)return;
  if(c.type==='remember'){epoch++;remember=!!c.enabled&&armed;forget();return;}
  if(c.type==='dismiss'){
    if(c.keep&&follow&&ranges.at(-1)?.kind==='question')ranges.pop();
    cancel();return;
  }
  if(c.type==='stop')return finish(c.reason);
  if(c.type==='foreground'){
    foreground=c.enabled;
    if(!foreground){cancel();}
    return;
  }
  if(c.type==='wake'){epoch++;remember=false;cancel();toggleWake(c.enabled);return;}
  if(c.type==='resetTurn'){if(turnState==='processing')cancel();return;}
  if(c.type==='cancel')return cancel();
  if(!main)return;
  if(c.type==='resume'&&pausedAt!=null){
    main.resume();pauseTime+=performance.now()-pausedAt;pausedAt=null;tick();return;
  }
  if(pausedAt!=null)return;
  if(c.type==='pause'){
    flushHistory();cancel();pausedAt=performance.now();main.pause();
    emit({type:'clock',ms:now(),paused:true,level:-80});return;
  }
  if(c.type==='submit'&&auto)sendSpeech();
  if(c.type==='play')play(c.url);
};
if(!native)window.addEventListener('message',e=>{if(e.source===parent)window.command(e.data)});
document.addEventListener('visibilitychange',()=>{if(document.hidden){cancel();}});
window.addEventListener('pagehide',()=>finish());
start();
</script>`;
