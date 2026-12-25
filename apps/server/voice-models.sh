#!/bin/sh
set -eu
dest=${VOICE_MODEL_DIR:-.data/voice}
mkdir -p "$dest"
download() {
  curl -fsSL --retry 3 "https://github.com/k2-fsa/sherpa-onnx/releases/download/$1" -o "$dest/$2.tmp"
  node -e 'const hash=require("node:crypto").createHash("sha256").update(require("node:fs").readFileSync(process.argv[1])).digest("hex"); if(hash!==process.argv[2]) throw Error("Modelo no válido")' "$dest/$2.tmp" "$3"
  mv "$dest/$2.tmp" "$dest/$2"
}
download speaker-recongition-models/3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx camp.onnx 98daf9bcf1c8abf3db374fec4c27a5eda7c58705bb3f180d057b085a72a88bb5
download asr-models/silero_vad.onnx vad.onnx 9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6
