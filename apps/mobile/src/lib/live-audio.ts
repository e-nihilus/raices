import type { ListenCommand, ListenEvent } from "./listen-audio";
// The same isolated document runs in a browser frame and in the native WebView.
// Only the microphone stream enters MediaRecorder. Remote audio goes to the speaker.
export const liveDocument = String.raw`<!doctype html><meta charset="utf-8">
<audio autoplay playsinline></audio>
<script>
const native = window.ReactNativeWebView;
const emit = message => native ? native.postMessage(JSON.stringify(message)) :
  parent.postMessage(message, location.origin === 'null' ? '*' : location.origin);
const speaker = document.querySelector('audio');
let peer, mic, recorder, channel, started, closed = false, transfers = Promise.resolve();
let lost, deadline = setTimeout(() => stop('Se agotó el tiempo de conexión.'), 35000);
function stop(reason = '') {
  if (closed) return;
  closed = true;
  clearTimeout(deadline);
  clearTimeout(lost);
  if (recorder && recorder.state !== 'inactive') recorder.stop();
  else if (!started) emit({type:'end', reason, seconds:0});
  mic?.getTracks().forEach(track => track.stop());
  speaker.srcObject = null;
  peer?.close();
  if (reason) emit({type:'notice', reason});
}
async function sendChunk(blob) {
  if (!native) return emit({type:'chunk', blob});
  const reader = new FileReader();
  const data = await new Promise((resolve,reject) => {
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
  emit({type:'chunk', data:data.split(',')[1]});
}
function begin() {
  if (closed) return;
  clearTimeout(deadline);
  deadline = setTimeout(() => stop('Se ha alcanzado el límite de la sesión.'), 59*60000);
  recorder.ondataavailable = event => {
    if (event.data.size) transfers = transfers.then(() => sendChunk(event.data))
      .catch(() => stop('No se pudo conservar todo el audio.'));
  };
  recorder.onerror = () => stop('La grabación se interrumpió.');
  recorder.onstop = () => {
    const seconds = Math.max(1, Math.round((performance.now()-started)/1000));
    transfers.then(() => emit({type:'end', seconds}));
  };
  try {
    recorder.start(3000);
    started = performance.now();
    emit({type:'ready', mime:recorder.mimeType.split(';')[0]});
    channel.send(JSON.stringify({type:'response.create'}));
  } catch { stop('No se pudo iniciar la grabación.'); }
}
async function start() {
  if (!navigator.mediaDevices || !window.RTCPeerConnection || !window.MediaRecorder)
    return stop('Este dispositivo necesita HTTPS y compatibilidad con WebRTC y grabación de audio.');
  try {
    mic = await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});
    if (closed) return mic.getTracks().forEach(track => track.stop());
    const mimeType = ['audio/webm;codecs=opus','audio/mp4','audio/webm'].find(t=>MediaRecorder.isTypeSupported(t));
    if (!mimeType) return stop('Este dispositivo no admite el formato de grabación.');
    recorder = new MediaRecorder(mic, {mimeType,audioBitsPerSecond:64000});
    peer = new RTCPeerConnection();
    peer.ontrack = event => {
      speaker.srcObject = new MediaStream([event.track]);
      speaker.play().catch(() => stop('No se pudo reproducir la voz. Comprueba los permisos de audio.'));
    };
    peer.onconnectionstatechange = () => {
      clearTimeout(lost);
      if (peer.connectionState === 'failed') stop('Se perdió la conexión.');
      if (peer.connectionState === 'disconnected') lost = setTimeout(()=>stop('Se perdió la conexión.'),8000);
    };
    const track = mic.getAudioTracks()[0];
    track.onended = () => stop('Se desconectó el micrófono.');
    peer.addTrack(track,mic);
    channel = peer.createDataChannel('oai-events');
    channel.onopen = begin;
    channel.onclose = () => stop('La sesión de voz se ha cerrado.');
    channel.onmessage = ({data}) => {
      const event = JSON.parse(data);
      switch (event.type) {
        case 'output_audio_buffer.started': emit({type:'speaking'}); break;
        case 'output_audio_buffer.stopped':
        case 'output_audio_buffer.cleared':
        case 'input_audio_buffer.speech_started': emit({type:'listening'}); break;
        case 'input_audio_buffer.speech_stopped': emit({type:'thinking'}); break;
        case 'response.output_audio_transcript.done': emit({type:'question', text:event.transcript}); break;
        case 'response.done':
          if (event.response.status === 'failed') stop('No se pudo generar la respuesta de voz.');
          break;
        case 'error': stop('El servicio de voz no pudo continuar.'); break;
      }
    };
    const offer = await peer.createOffer();
    await peer.setLocalDescription(offer);
    if (!closed) emit({type:'offer',sdp:offer.sdp});
  } catch (e) {
    stop(e.name === 'NotAllowedError' ? 'Permite el acceso al micrófono para hablar.' : 'No se pudo iniciar el audio en este dispositivo.');
  }
}
window.command = command => {
  if (closed) return;
  if (command.type === 'stop') stop(command.reason);
  if (command.type === 'mute') mic.getAudioTracks()[0].enabled = !command.muted;
  if (command.type === 'answer') peer.setRemoteDescription({type:'answer',sdp:command.sdp})
    .catch(()=>stop('No se pudo establecer la conexión de voz.'));
};
if (!native) window.addEventListener('message', e => { if (e.source === parent) window.command(e.data); });
window.addEventListener('pagehide', () => stop());
start();
</script>`;

export type VoiceEvent =
  | { type: "offer"; sdp: string }
  | { type: "ready"; mime: string }
  | { type: "notice"; reason: string }
  | { type: "question"; text: string }
  | { type: "listening" | "thinking" | "speaking" }
  | { type: "end"; seconds: number; reason?: string; uri?: string };

export type VoiceCommand =
  | ListenCommand
  | { type: "answer"; sdp: string }
  | { type: "stop"; reason?: string }
  | { type: "mute"; muted: boolean };
export type VoiceProps = {
  listening?: boolean;
  handsFree?: boolean;
  onListen?: (event: ListenEvent) => void;
  onEvent: (event: VoiceEvent) => void;
  controlRef: React.RefObject<((command: VoiceCommand) => void) | null>;
};
