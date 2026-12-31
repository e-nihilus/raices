import { wakeProfiles } from "./wake-profiles";
import { wakeSpectrum } from "./wake-spectrum";

export const wakePhrase = "Oye, Origins";
export const wakeDetector =
  wakeSpectrum +
  String.raw`
function distance(a,b){
  if(!a||!b)return a===b?0:0.65;
  let dot=0;
  for(let i=0;i<a.length;i++)dot+=a[i]*b[i];
  return 1-dot;
}
// Streaming subsequence dynamic time warping. Penalize repetitions and
// skipped frames, and reject matches that collapse onto very short sounds.
function matcher(template){
  const n=template.length;
  let prev=new Float32Array(n+1).fill(Infinity),next=prev.slice();
  let lengths=new Int32Array(n+1),counts=lengths.slice();
  return frame=>{
    prev[0]=next[0]=0;
    for(let i=1;i<=n;i++){
      let cost=prev[i-1],len=lengths[i-1]+1;
      if(prev[i]+0.12<cost){cost=prev[i]+0.12;len=lengths[i]+1}
      if(next[i-1]+0.12<cost){cost=next[i-1]+0.12;len=counts[i-1]}
      next[i]=cost+distance(frame,template[i-1]);
      counts[i]=len;
    }
    [prev,next]=[next,prev];[lengths,counts]=[counts,lengths];
    return {score:lengths[n]<n*0.76||lengths[n]>n*1.5?Infinity:prev[n]/n,length:lengths[n]};
  };
}
const profiles=${JSON.stringify(wakeProfiles)}.map(pair=>pair.map(encoded=>{
  const bytes=atob(encoded),frames=[];
  for(let i=0;i<bytes.length;i+=20){
    frames.push(bytes.charCodeAt(i)===0?null:Array.from({length:20},(_,j)=>(bytes.charCodeAt(i+j)-128)/127));
  }
  return frames;
}));
// Smooth neighbouring bands and remove the rolling spectral mean to
// reduce sensitivity to pitch and microphone colour without enrolment.
function normalizer(){
  const past=[],sum=new Float64Array(20);
  return frame=>{
    if(!frame)return null;
    let x=frame;
    for(let n=0;n<3;n++)x=x.map((v,i)=>((x[i-1]??v)+2*v+(x[i+1]??v))/4);
    const norm=Math.hypot(...x)||1;
    const unit=x.map(v=>v/norm);
    past.push(unit);
    const old=past.length>30?past.shift():null;
    const centered=unit.map((v,i)=>{
      sum[i]+=v-(old?.[i]??0);
      return v-0.9*sum[i]/past.length;
    });
    const length=Math.hypot(...centered)||1;
    return centered.map(v=>v/length);
  };
}
const references=profiles.flatMap(pair=>pair[0].filter(Boolean));
const normalized=profiles.map(pair=>pair.map(sample=>sample.map(normalizer())));
function listenForPhrase(){
  const normalize=normalizer();
  const pairs=normalized.map(pair=>pair.map(matcher));
  const history=[];
  let best=Infinity,span=0,age=0;
  return frame=>{
    const feature=normalize(frame);
    // Estimate a mismatch floor from the lower third of voiced frames.
    // Only the full phrase with a pause gets extra tolerance.
    let nearest=null;
    if(frame){
      nearest=1;
      for(const ref of references)nearest=Math.min(nearest,distance(frame,ref));
    }
    history.push(nearest);
    if(history.length>41)history.shift();
    const voiced=history.filter(v=>v!==null).sort((a,b)=>a-b);
    const floor=voiced[Math.floor(voiced.length*0.3)]||0;
    const allowance=Math.min(0.15,Math.max(0,(floor-0.045)*2.8));
    for(let i=0;i<pairs.length;i++){
      const a=pairs[i][0](feature),b=pairs[i][1](feature);
      const score=(a.score+b.score)/2-(i%3===0?allowance:0);
      if(voiced.length>=14&&score<0.15&&score<best){
        best=score;span=Math.max(a.length,b.length);age=0;
      }
    }
    // Wait 80 ms for the best aligned phrase ending.
    if(span&&age++>=4){const length=span+4;span=0;best=Infinity;return length;}
    return 0;
  };
}
`;

export const wakeCapture = String.raw`
let tap,sourceNode,detect,armed=false,foreground=true;
let batch=new Float32Array(160),index=0,phase=0,acc=0,count=0;
let speech=[],tail=[],auto=false,silence=0,voiced=0,until=0;
const wakeState=(state,reason)=>emit({type:'wake',state,reason});
const allowed=()=>!document.hidden&&foreground&&pausedAt==null&&!closed;
function resetWake(){
  batch.fill(0);index=phase=acc=count=0;
  auto=false;speech=[];tail=[];silence=voiced=0;
  detect=armed?listenForPhrase():null;
  until=performance.now()+800;
}
function toggleWake(enabled){
  armed=!!(enabled&&tap);
  resetWake();
  wakeState(armed?'armed':'off');
}
function beginRecording(reason){
  if(closed||clock!=null)return;
  try{
    main.start(3000);
    clock=performance.now();
    emit({type:'ready',mime:main.mimeType.split(';')[0]});
    timer=setInterval(tick,100);
    if(reason)wakeState('unavailable',reason);
  }catch{finish('No se pudo iniciar la grabación.')}
}
function recordWithoutWake(reason){
  detachWake();
  beginRecording(reason);
}
function detachWake(){
  armed=false;
  if(tap){tap.onaudioprocess=null;tap.disconnect();tap=null;}
  if(sourceNode){sourceNode.disconnect();sourceNode=null;}
  resetWake();
}
function setupWake(){
  if(!ctx||ctx.state==='closed')return recordWithoutWake('No se pudo activar la voz. Puedes seguir grabando.');
  try{
    // Use a single input for the recorder and the local detector in WebViews.
    sourceNode=ctx.createMediaStreamSource(stream);
    tap=ctx.createScriptProcessor(1024,1,1);
    tap.onaudioprocess=e=>{
      if(!allowed()||!armed||(!auto&&(active||turnState!=='idle'&&turnState!=='waiting')))return;
      try{
        const input=e.inputBuffer.getChannelData(0);
        for(let i=0;i<input.length;i++){
          acc+=input[i];count++;phase+=8000;
          if(phase<ctx.sampleRate)continue;
          phase-=ctx.sampleRate;
          batch[index++]=acc/count;acc=count=0;
          if(index===160){
            index=0;
            const frame=batch;
            batch=new Float32Array(160);
            processFrame(frame);
            if(!auto&&(!armed||turnState!=='idle'&&turnState!=='waiting'))break;
          }
        }
      }catch{
        const reason='No se pudo mantener el detector. La grabación continúa sin consultas.';
        cancel();detachWake();wakeState('unavailable',reason);
      }
    };
    sourceNode.connect(tap);
    tap.connect(ctx.destination);
    toggleWake(true);
    until=0;
    beginRecording();
  }catch{recordWithoutWake('No se pudo activar la voz. Puedes seguir grabando.')}
}
function processFrame(frame){
  if(!auto&&performance.now()<until){if(remember&&turnState==="idle")collect(frame);return;}
  const feature=spectrum(frame);
  if(!auto&&turnState==='waiting'){
    if(performance.now()>=deadline)return cancel();
    tail.push(frame);
    if(tail.length>10)tail.shift();
    voiced=feature?voiced+1:0;
    if(voiced<4)return;
    follow=true;
    ticket++;
    auto=true;
    speech=tail;tail=[];
    active={kind:'question',start:Math.max(0,now()/1000-speech.length*0.02)};
    turn('listening');
    return;
  }
  if(!auto){
    if(remember)collect(frame);
    // Keep only the four frames used to settle the match. They start
    // after the best aligned phrase ending, including an immediate question.
    tail.push(frame);
    if(tail.length>4)tail.shift();
    const length=detect(feature);
    if(!length)return;
    if(ranges.length>=498){toggleWake(false);return}
    flushHistory(length+8);
    ticket++;
    auto=true;
    speech=tail;tail=[];
    active={kind:'question',start:Math.max(0,now()/1000-length*0.02)};
    turn('listening');
    return;
  }
  speech.push(frame);
  if(feature){voiced++;silence=0}else silence++;
  if(voiced>=(follow?7:14)&&silence>=65)return sendSpeech();
  if(speech.length>=250&&voiced<(follow?7:14))return cancel('No se oyó una pregunta.');
  if(speech.length>=1250)sendSpeech();
}
async function sendSpeech(){
  if(!auto)return;
  if(voiced<5)return cancel('No se oyó una pregunta.');
  auto=false;
  const id=ticket;
  const requestedAt=active.start;
  endRange();
  turn('processing');
  try{
    const audio=await encode(pcmWav(speech));
    await encoding;
    if(id===ticket&&allowed())emit({type:'clip',audio,mime:'audio/wav',ticket:id,follow,requestedAt});
  }catch{if(id===ticket)cancel('No se pudo leer la pregunta.')}
  finally{if(id===ticket)speech=[];}
}
function pcmWav(frames){
  const size=frames.length*320;
  const buffer=new ArrayBuffer(44+size),view=new DataView(buffer);
  const label=(offset,value)=>{for(let i=0;i<value.length;i++)view.setUint8(offset+i,value.charCodeAt(i))};
  label(0,'RIFF');view.setUint32(4,size+36,true);label(8,'WAVEfmt ');
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
  view.setUint32(24,8000,true);view.setUint32(28,16000,true);
  view.setUint16(32,2,true);view.setUint16(34,16,true);label(36,'data');
  view.setUint32(40,size,true);
  let offset=44;
  for(const frame of frames)for(const sample of frame){
    view.setInt16(offset,Math.max(-32768,Math.min(32767,Math.round(sample*32767))),true);
    offset+=2;
  }
  return new Blob([buffer],{type:'audio/wav'});
}
`;
