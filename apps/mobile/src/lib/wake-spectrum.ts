// Runs inside the isolated microphone document on web and native.
// 20 ms frames, 8 kHz mono. Keep normalized spectral features, not recordings.
export const wakeSpectrum = String.raw`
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
`;
