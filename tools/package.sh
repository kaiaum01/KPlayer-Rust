#!/bin/bash
set -euo pipefail
app=out/kplayer-rust
mkdir -p "$app"/{midias,lib,licenses}
curl -fsSL --retry 3 https://github.com/kaiaum01/KPlayer/releases/download/v3.3.0/KPlayer-v3.3.0-R36S.zip -o /tmp/kp.zip
echo '164a4c0f3242c4c1c38cd6ca5f786f837048ceb2601f26e69111a73fdd250e3c  /tmp/kp.zip' | sha256sum -c -
unzip -p /tmp/kp.zip kplayer/kp-ffmpeg > "$app/kp-ffmpeg"
unzip -p /tmp/kp.zip kplayer/fonts/Interface.ttf > "$app/Interface.ttf"
unzip -j -o /tmp/kp.zip 'kplayer/licencas/*OFL*' 'kplayer/licencas/FFmpeg*' -d "$app/licenses"
cp /opt/kp-sdl/SDL-LICENSE.txt "$app/licenses/"
cp -L /opt/kp-sdl/lib/libSDL3.so.0 "$app/lib/"
cp rust/target/release/kplayer-rust "$app/"
cp "ports/KPlayer Rust.sh" out/
chmod +x "$app/kp-ffmpeg" "out/KPlayer Rust.sh"
bash -n "out/KPlayer Rust.sh"
cd "$app"
export LD_LIBRARY_PATH="$PWD/lib"
mkdir -p /tmp/fixtures
ffmpeg -loglevel error -y -f lavfi -i 'sine=frequency=440:duration=3' '/tmp/fixtures/01 Horizonte.mp3'
ffmpeg -loglevel error -y -f lavfi -i 'testsrc2=size=640x360:rate=20' -f lavfi -i 'sine=frequency=660:duration=3' -t 3 -c:v libx264 -c:a aac '/tmp/fixtures/02 Viagem.mp4'
SDL_VIDEODRIVER=dummy SDL_AUDIODRIVER=dummy timeout 45 ./kplayer-rust --smoke /tmp/fixtures
for raw in *.rgb; do
  ffmpeg -loglevel error -y -f rawvideo -pixel_format rgb24 -video_size 640x480 -i "$raw" -frames:v 1 "../${raw%.rgb}.png"
  mv "$raw" /tmp/
done
cd ..
zip -qr KPlayer-Rust-v4.0.0-alpha.1-R36S.zip "KPlayer Rust.sh" kplayer-rust
sha256sum KPlayer-Rust-v4.0.0-alpha.1-R36S.zip > KPlayer-Rust-v4.0.0-alpha.1-R36S.zip.sha256
