#!/usr/bin/env bash
# build.sh : art sources -> assets/<figure>.json/.atlas/.png. Needs Rigby2D and a Python with numpy, Pillow and OpenCV.
set -euo pipefail; cd "$(dirname "$0")/.."
PY="${ART_PYTHON:-C:/Tools/ComfyUI/ComfyUI_windows_portable/python_embeded/python.exe}"; RG="node ${RIGBY_HOME:-C:/Tools/Rigby2D/source}/bin/rigby.js"
one(){ # NAME KIND : parts are already in art/build/NAME
  mkdir -p "art/build/rig-$1"; "$PY" -s art/rigs.py "art/build/$1" "art/build/rig-$1/$1.json" "$2"
  $RG convert "art/build/rig-$1/$1.json" "art/build/$1.rigby" -f -q; $RG validate "art/build/$1.rigby" | tail -1
  $RG export "art/build/$1.rigby" --format json --version 4.2 -o "assets/$1.json" -f -q
}
rider(){ "$PY" -s art/people.py "art/build/$1" "$1"; one "$1" rider; }
vehicle(){ "$PY" -s art/vehicles.py "art/build/$1" "$1"; one "$1" "$1"; }
export -f one rider vehicle; export PY RG
# Everything, or only the names given: npm run art -- gran pogo
RIDERS="casual racer skater founder nineties commuter pedaller stoker gent clerk gran mime bather colander shark"
VEHICLES="bicycle motorbike skateboard longboard kickscooter escooter tandem penny chair pogo unicycle tub trolley soapbox"
"$PY" -s art/rider.py art/src/rider-reference.png art/build/base base    # the bare limbs everyone shares
for n in ${*:-$RIDERS $VEHICLES}; do case " $RIDERS " in *" $n "*) echo "rider $n";; *) echo "vehicle $n";; esac; done | xargs -P 6 -I{} bash -euo pipefail -c "{}"
