#!/bin/sh
# Local synthetic fixtures. Run from apps/server with the models installed.
set -eu
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
say -v Mónica -o "$dir/sample.aiff" 'Me gusta recordar los momentos que he vivido con mi familia. Cuando era pequeña solía pasar las tardes jugando cerca de casa, mientras mis abuelos preparaban la comida y contaban historias de su infancia. Todavía recuerdo la luz del verano y el olor de la cocina. Siempre me hace sonreír volver allí.'
say -v Paulina -o "$dir/other.aiff" 'Mi padre caminaba por la calle cuando vio a mi hermana. Hacía ya mucho tiempo que no se veían. Y fue una sorpresa para todos nosotros.'
say -v Mónica -o "$dir/owner.aiff" 'En mi pueblo teníamos una plaza muy grande. Los domingos por la mañana paseábamos juntos y comprábamos fruta fresca para toda la semana.'
ffmpeg -v error -i "$dir/sample.aiff" "$dir/sample.m4a"
ffmpeg -v error -i "$dir/other.aiff" -i "$dir/owner.aiff" -filter_complex '[0:a]apad,atrim=duration=8.4[other];[other][1:a]concat=n=2:v=0:a=1' "$dir/mix.webm"
VOICE_TEST_SAMPLE="$dir/sample.m4a" VOICE_TEST_MIX="$dir/mix.webm" npm test
