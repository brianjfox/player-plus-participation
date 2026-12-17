#!/bin/sh
# Builds test media for Spike A from the concept film in docs/.
# Four "angles" are different crops of the same 40-second film, looped to 120 s,
# so they are frame-synchronous by construction. Each angle has a slightly
# different frame height so the page can tell which angle a presented frame
# came from. Output: CMAF segments, one-second GOPs, video and audio separate.
set -eu
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="$HERE/../../docs/PlayerPlus-From-the-Front-Row-to-the-Stage.mp4"
OUT="$HERE/media"
rm -rf "$OUT"; mkdir -p "$OUT"

video() { # name crop height bitrate width [gop-frames segment-seconds]
  mkdir -p "$OUT/$1"
  ffmpeg -v error -stream_loop 2 -i "$SRC" -an -t 120 \
    -vf "crop=$2,scale=$5:$3,format=yuv420p" -r 30 \
    -c:v libx264 -profile:v main -preset veryfast -b:v "$4" -maxrate "$4" -bufsize "$4" \
    -g "${6:-30}" -keyint_min "${6:-30}" -sc_threshold 0 -bf 0 \
    -f hls -hls_time "${7:-1}" -hls_playlist_type vod -hls_segment_type fmp4 -hls_flags independent_segments \
    -hls_fmp4_init_filename init.mp4 -hls_segment_filename "$OUT/$1/seg_%03d.m4s" "$OUT/$1/index.m3u8"
}

# Full-quality angles: 720, 716, 712, 708 lines.
video main_a "1920:1080:0:0"      720 2500k 1280 &
video main_b "1280:720:0:0"       716 2500k 1280 &
video main_c "1280:720:640:180"   712 2500k 1280 &
video main_d "1280:720:640:360"   708 2500k 1280 &
wait
# The same angles with half-second GOPs and segments.
video main05_a "1920:1080:0:0"    720 2500k 1280 15 0.5 &
video main05_b "1280:720:0:0"     716 2500k 1280 15 0.5 &
video main05_c "1280:720:640:180" 712 2500k 1280 15 0.5 &
video main05_d "1280:720:640:360" 708 2500k 1280 15 0.5 &
wait
# Preview proxies: 240, 236, 232, 228 lines.
video prev_a "1920:1080:0:0"      240 300k 426 &
video prev_b "1280:720:0:0"       236 300k 426 &
video prev_c "1280:720:640:180"   232 300k 426 &
video prev_d "1280:720:640:360"   228 300k 426 &
wait

mkdir -p "$OUT/audio"
ffmpeg -v error -stream_loop 2 -i "$SRC" -vn -t 120 -c:a aac -b:a 128k -ar 48000 -ac 2 \
  -f hls -hls_time 1 -hls_playlist_type vod -hls_segment_type fmp4 \
  -hls_fmp4_init_filename init.mp4 -hls_segment_filename "$OUT/audio/seg_%03d.m4s" "$OUT/audio/index.m3u8"

for d in "$OUT"/*; do printf '%s: %s segments, %s\n' "$(basename "$d")" "$(ls "$d" | grep -c m4s)" "$(du -sh "$d" | cut -f1)"; done
