#!/bin/bash
set -euo pipefail
cd /tmp
curl -fsSL --retry 3 https://github.com/libsdl-org/SDL/releases/download/release-3.4.22/SDL3-3.4.22.tar.gz -o sdl.tar.gz
echo "60311d7eb782ba4db8dcf29c01c25e04071973a464a31dd96016dcdbe3ec9427  sdl.tar.gz" | sha256sum -c -
tar -xzf sdl.tar.gz
cmake -S SDL3-3.4.22 -B build -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX=/opt/kp-sdl -DCMAKE_INSTALL_LIBDIR=lib -DSDL_TEST_LIBRARY=OFF -DSDL_EXAMPLES=OFF -DSDL_KMSDRM=ON -DSDL_WAYLAND=ON -DSDL_ALSA=ON -DSDL_PULSEAUDIO=ON
cmake --build build -j 4
cmake --install build
cp SDL3-3.4.22/LICENSE.txt /opt/kp-sdl/SDL-LICENSE.txt
