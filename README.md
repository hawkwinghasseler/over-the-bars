# Over the Bars

A side-on physics game in the spirit of Happy Wheels and the old Trials games. Pick a rider and something to ride, get to the finish, and come off in style when it goes wrong.

    npm install
    npm run dev      # http://localhost:5190
    npm test         # physics and level checks, no browser needed
    npm run build    # playable copy in dist/ (serve it; it won't run from a file:// link)

| Key | Does |
|---|---|
| Up / W | Go |
| Down / S | Brake, then reverse |
| Left, Right / A, D | Lean back, forward |
| Space | Hop: hold to crouch, let go to spring (boards and scooters) |
| E | Jump off |
| R / Enter | Try again from the last checkpoint |
| Esc | Menu |

## How it works

The rider is a ragdoll the whole time. Riding is a few extra joints: a sprung seat (the legs), two hands, two feet. They let go when the pull is too strong, the head or body takes too hard a knock, or you jump. Nothing is swapped at that moment, so the rider keeps the speed and spin they had.

| Folder | Holds |
|---|---|
| `src/data` | Riders, vehicles and courses. Tune here first. |
| `src/sim` | The physics (Planck, a Box2D port). No drawing, so tests can play whole courses. |
| `src/view` | Drawing. Rigby2D draws the rider and vehicle in the pose the physics gives. |
| `art` | Scripts that make the figures. `npm run art` rebuilds `assets/`. |
| `vendor/rigby2d` | Rigby2D's web runtime. |
| `test` | `ride.test.ts` for the physics; `node test/browser.mjs` plays the real page in hidden Edge. |

**Measurements.** Physics is in metres, kilograms and newtons. Positions on riders and vehicles are in art units: 800 to a metre, y up, measured from the pedals or foot pegs.

## Adding things

- **A course:** add a file to `src/data/levels`. It is a list of pieces laid end to end; `src/sim/level.ts` lists them all.
- **A vehicle:** add it to `src/data/vehicles.json`, draw it in `art/vehicles.py`, give it bones in `art/rigs.py`, and add it to `art/build.sh`. Every rider can ride it straight away. In the data, `feet` is `pedals`, `pegs` or `deck`; `grip: null` means no handlebars, so the arms balance instead; `engine.kick` makes it foot-powered; `hop` lets it jump; `legs` sets how a standing rider's knees soak up landings (`npx vite-node test/drop.ts` measures it).
- **A rider:** a new look over the same body is an entry in `LOOKS` in `art/rider.py`. A new body needs its own side-view drawing and cut lines. The physics reads limb lengths from the rig.
