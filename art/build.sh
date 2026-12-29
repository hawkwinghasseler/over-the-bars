#!/usr/bin/env bash
# build.sh : art sources -> assets/<figure>.json/.atlas/.png. Needs Rigby2D and a Python with numpy, Pillow and OpenCV.
set -euo pipefail; cd "$(dirname "$0")/.."
PY="${ART_PYTHON:-C:/Tools/ComfyUI/ComfyUI_windows_portable/python_embeded/python.exe}"; RG="node ${RIGBY_HOME:-C:/Tools/Rigby2D/source}/bin/rigby.js"
one(){ # NAME KIND : parts are already in art/build/NAME
  mkdir -p "art/build/rig-$1"; "$PY" -s art/rigs.py "art/build/$1" "art/build/rig-$1/$1.json" "$2"
  $RG convert "art/build/rig-$1/$1.json" "art/build/$1.rigby" -f -q; $RG validate "art/build/$1.rigby" | tail -1
  $RG export "art/build/$1.rigby" --format json --version 4.2 -o "assets/$1.json" -f -q
}
rider(){ "$PY" -s art/rider.py art/src/rider-reference.png "art/build/$1" "$1"; one "$1" rider; }
vehicle(){ "$PY" -s art/vehicles.py "art/build/$1" "$1"; one "$1" "$1"; }
rider casual & a=$!; rider racer & b=$!; vehicle bicycle & c=$!; vehicle motorbike & d=$!
for p in $a $b $c $d; do wait $p; done
vehicle skateboard & a=$!; vehicle longboard & b=$!; vehicle kickscooter & c=$!; vehicle escooter & d=$!
for p in $a $b $c $d; do wait $p; done
