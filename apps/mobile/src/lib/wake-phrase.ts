// The app brand, UI copy and acoustic profile have separate lifetimes.
// A different phrase always requires fresh examples, even with the same brand.
export const wakePhrase = "Oye, Origins";

// Runs inside the isolated microphone document on web and native.
// 20 ms frames, 8 kHz mono. Keep normalized spectral features, not recordings.
export const wakeDetector = String.raw`
const windowWeights = Float32Array.from({length:160},(_,i)=>0.5-0.5*Math.cos(2*Math.PI*i/159));
const coeffs=Float32Array.from({length:76},(_,i)=>2*Math.cos(2*Math.PI*(i+3)/160));
function spectrum(frame){
  let power=0;
  for(let i=0;i<160;i++)power+=frame[i]*frame[i];
  if(power/160<0.000018)return null;
  const bins=new Float32Array(20);
  let total=0;
  for(let k=0;k<coeffs.length;k++){
    let p=0,q=0;
    const c=coeffs[k];
    for(let i=0;i<160;i++){
      const v=(frame[i]-0.96*(frame[i-1]||0))*windowWeights[i]+c*p-q;
      q=p;p=v;
    }
    const energy=Math.max(0,p*p+q*q-c*p*q);
    const band=Math.floor(20*Math.log(1+k/14)/Math.log(1+76/14));
    bins[band]+=energy;
    total+=energy;
  }
  let mean=0,norm=0;
  for(let i=0;i<20;i++){
    bins[i]=Math.log(bins[i]/(total+1e-10)+0.0001)+0.02*i;
    mean+=bins[i]/20;
  }
  for(let i=0;i<20;i++){bins[i]-=mean;norm+=bins[i]*bins[i]}
  return Array.from(bins,x=>x/Math.sqrt(norm+1e-9));
}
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
function enroll(){
  let frames=[],silence=0;
  return feature=>{
    if(!feature&&!frames.length)return;
    frames.push(feature);
    silence=feature?0:silence+1;
    if(silence<24&&frames.length<160)return;
    const sample=frames.slice(0,frames.length-silence);
    frames=[];silence=0;
    return sample.length>=28&&sample.length<=130&&sample.filter(Boolean).length>=20?sample:[];
  }
}
function compareSamples(a,b){
  const match=matcher(a);
  let best=Infinity;
  for(let i=0;i<b.length;i++){
    const hit=match(b[i]);
    if(i>=b.length-6)best=Math.min(best,hit.score);
  }
  return best;
}
function listenForPhrase(samples){
  const detectors=samples.map(matcher);
  let best=Infinity,span=0,age=0;
  const recent=[];
  return frame=>{
    const hits=detectors.map(match=>match(frame));
    recent.push(hits);
    if(recent.length>6)recent.shift();
    const scores=hits.map((_,i)=>Math.min(...recent.map(row=>row[i].score)));
    if(Math.max(...scores)<0.155&&Math.min(...scores)<0.13){
      const score=hits.reduce((sum,h)=>sum+h.score,0);
      if(score<best){
        best=score;
        span=Math.max(...hits.map(h=>h.length));
        age=0;
      }
    }
    // Give the aligned end of the phrase 80 ms to settle.
    if(span&&age++>=4){const length=span+4;span=0;best=Infinity;return length;}
    return 0;
  };
}
`;

// No microphone audio crosses the bridge until a match and a spoken question.
// Templates live only in this document and disappear when the session closes.
export const wakeCapture = String.raw`
let tap,sourceNode,examples=[],detect,learn,setup=false,armed=false,foreground=true;
let batch=new Float32Array(160),index=0,phase=0,acc=0,count=0;
let speech=[],tail=[],auto=false,silence=0,voiced=0,until=0,setupTimer;
const wakeState=(state,reason)=>emit({type:'wake',state,reason});
const allowed=()=>!document.hidden&&foreground&&pausedAt==null&&!closed;
function resetWake(){
  batch.fill(0);index=phase=acc=count=0;
  auto=false;speech=[];tail=[];silence=voiced=0;
  detect=armed?listenForPhrase(examples):null;
  until=performance.now()+800;
}
function toggleWake(enabled){
  armed=!!(enabled&&examples.length===2&&tap);
  resetWake();
  wakeState(armed?'armed':'off');
}
function beginRecording(reason){
  if(closed||clock!=null)return;
  setup=false;
  clearTimeout(setupTimer);
  learn=null;
  try{
    main.start(3000);
    clock=performance.now();
    emit({type:'ready',mime:main.mimeType.split(';')[0]});
    timer=setInterval(tick,100);
    if(reason)wakeState('unavailable',reason);
  }catch{finish('No se pudo iniciar la grabación.')}
}
function skipSetup(reason){
  examples=[];
  detachWake();
  beginRecording(reason||'Activación desactivada. Puedes usar el botón.');
}
function detachWake(){
  clearTimeout(setupTimer);
  armed=false;setup=false;
  if(tap){tap.onaudioprocess=null;tap.disconnect();tap=null;}
  if(sourceNode){sourceNode.disconnect();sourceNode=null;}
  resetWake();
}
function setupWake(){
  if(!ctx||ctx.state==='closed')return skipSetup('El detector necesita acceso al audio. Usa el botón.');
  setup=true;
  learn=enroll();
  wakeState('first');
  setupTimer=setTimeout(()=>{
    if(setup&&allowed())wakeState(examples.length?'second':'first','Si hay ruido, acércate al micrófono o continúa con el botón.');
  },15000);
  try{
    // Use a single input for the recorder and the local detector in WebViews.
    sourceNode=ctx.createMediaStreamSource(stream);
    tap=ctx.createScriptProcessor(1024,1,1);
    tap.onaudioprocess=e=>{
      if(!allowed()||(!setup&&!armed)||(!auto&&(active||turnState!=='idle'&&turnState!=='waiting')))return;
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
            if(!setup&&!auto&&(!armed||turnState!=='idle'&&turnState!=='waiting'))break;
          }
        }
      }catch{
        const reason='No se pudo mantener el detector. Usa el botón.';
        if(setup)skipSetup(reason);
        else{cancel();detachWake();wakeState('unavailable',reason)}
      }
    };
    sourceNode.connect(tap);
    tap.connect(ctx.destination);
  }catch{skipSetup('Este dispositivo no admite detección local. Usa el botón.')}
}
function processFrame(frame){
  if(!setup&&!auto&&performance.now()<until)return;
  const feature=spectrum(frame);
  if(setup){
    const sample=learn(feature);
    if(!sample)return;
    if(!sample.length){
      wakeState(examples.length?'second':'first','Repite solo la frase con una pausa al final.');
      return;
    }
    if(!examples.length){
      examples.push(sample);
      wakeState('second');
    }else if(compareSamples(examples[0],sample)<0.17&&compareSamples(sample,examples[0])<0.17){
      examples.push(sample);
      toggleWake(true);
      beginRecording();
    }else{
      examples=[];
      wakeState('first','Las dos muestras son diferentes. Inténtalo de nuevo en silencio.');
    }
    return;
  }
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
    if(remember){
      historyFrames.push(frame);
      if(historyFrames.length>historySize)historyFrames.shift();
    }
    // Keep only the four frames used to settle the match. They start
    // after the best aligned phrase ending, including an immediate question.
    tail.push(frame);
    if(tail.length>4)tail.shift();
    const length=detect(feature);
    if(!length)return;
    if(ranges.length>=498){toggleWake(false);return}
    freeze(length+8);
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
