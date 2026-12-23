#!/bin/bash
set -euo pipefail
cd /tmp
curl -fsSL --retry 3 https://ffmpeg.org/releases/ffmpeg-6.1.4.tar.xz -o ffmpeg.tar.xz
echo "a231e3d5742c44b1cdaebfb98ad7b6200d12763e0b6db9e1e2c5891f2c083a18  ffmpeg.tar.xz" | sha256sum -c -
tar --no-same-owner -xf ffmpeg.tar.xz
cd ffmpeg-6.1.4
./configure --disable-autodetect --disable-everything --disable-ffplay --disable-ffprobe \
  --enable-ffmpeg --disable-doc --disable-debug --disable-avdevice --enable-small --disable-network \
  --enable-protocol=pipe,file --enable-demuxer=mov,mp3,aac \
  --enable-decoder=h264,aac,mp3,mp3float,mpeg4 --enable-parser=h264,aac,mpegaudio,mpeg4video \
  --enable-filter=scale,pad,fps,format,aresample,aformat,null,anull,trim,atrim \
  --enable-muxer=rawvideo,pcm_s16le --enable-encoder=rawvideo,pcm_s16le
make -j4 ffmpeg
install -Dm755 ffmpeg /opt/kp-ffmpeg/ffmpeg
cp COPYING.LGPLv2.1 /opt/kp-ffmpeg/FFmpeg.txt
