#!/bin/bash
set -e
base="$(cd "$(dirname "$0")" && pwd)"
cd "$base/kplayer-rust"
exec >log.txt 2>&1
echo 'K Player Rust 4.0.0 Alpha 1'
uname -sm
for dir in /opt/system/Tools/PortMaster /opt/tools/PortMaster /storage/.config/PortMaster "$HOME/.config/PortMaster" "$base/PortMaster" /storage/roms/ports/PortMaster /roms/ports/PortMaster /roms2/ports/PortMaster; do
    if [[ -f "$dir/control.txt" ]]; then
        controlfolder="$dir"
        set +e
        source "$controlfolder/control.txt"
        if [[ -n "${CFW_NAME:-}" && -f "$controlfolder/mod_${CFW_NAME}.txt" ]]; then source "$controlfolder/mod_${CFW_NAME}.txt"; fi
        if declare -F get_controls >/dev/null; then get_controls; fi
        set -e
        break
    fi
done
cd "$base/kplayer-rust"
if [[ -n "${sdl_controllerconfig:-}" ]]; then export SDL_GAMECONTROLLERCONFIG="$sdl_controllerconfig"; fi
if [[ -z "${XDG_RUNTIME_DIR:-}" && -d /var/run/0-runtime-dir ]]; then export XDG_RUNTIME_DIR=/var/run/0-runtime-dir; fi
export LD_LIBRARY_PATH="$PWD/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
chmod +x ./kp-ffmpeg ./kplayer-rust || true
paths=("$PWD/midias")
for root in /roms /roms2 /storage/roms; do
    for folder in bgmusic music videos; do
        if [[ -d "$root/$folder" ]]; then paths+=("$root/$folder"); fi
    done
done
exec ./kplayer-rust "${paths[@]}"
