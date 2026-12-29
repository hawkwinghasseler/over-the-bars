# Over the Bars

Play it at https://hawkwinghasseler.github.io/over-the-bars/

A side-on physics game in the spirit of Happy Wheels and the old Trials games. Pick a rider and something to ride, get to the finish, and come off in style when it goes wrong.

    npm install
    npm run dev      # http://localhost:5190
    npm test         # physics and level checks, no browser needed
    npm run build    # playable copy in dist/ (serve it; it won't run from a file:// link)

| | Keyboard | Gamepad |
|---|---|---|
| Weight up / down | W / S | Left or right stick, up / down |
| Weight back / forward | A / D | Left stick, left / right |
| Power | Shift or Space | Right trigger |
| Brake | Ctrl | Left trigger |
| Bail out | E | B |
| Try again from the last checkpoint | R | Y |
| Menu | Esc | Menu button |

The arrow keys do the same as WASD. The bottom of the screen says what each input does on the vehicle you are on; one that isn't mentioned does nothing there. Letting go of a crouch is a spring, on things light enough to jump. The ones that differ most:

- **Skateboard, kick scooter and office chair:** one press is one kick. On a key, hold it longer for a harder kick; on a trigger, pull it further.
- **Boards:** crouch and let go, and the rider jumps alone while the board rolls on underneath. Lean back as you let go and the board comes along.
- **Pogo stick:** aim it in the air, crouch, and let go just as it lands to bounce higher.
- **Unicycle:** pedal and lean to stay under yourself. Holding one key down is a fall.
- **Shopping trolley:** the leaf blower is weak and always on. Power and brake swing it round.
- **Office chair, bathtub and soapbox racer:** little or no power of their own. They need a hill.

**Steam Deck.** In desktop mode Steam turns the sticks into mouse and key presses, so the page never sees them. Add the browser to Steam as a non-Steam game, give it a gamepad layout, and start it from there. The menu says whether a gamepad has been found and shows its readings.

Ctrl+W closes a browser tab, so ride in full screen (on by default), where Chrome and Edge let the game keep it. In a window the browser asks before closing.

Not every vehicle can finish every course.

## How it works

The rider is a ragdoll the whole time. Riding is a few extra joints: a sprung seat (the legs), two hands, two feet. They let go when the pull is too strong, the head or body takes too hard a knock, or you jump. Nothing is swapped at that moment, so the rider keeps the speed and spin they had.

| Folder | Holds |
|---|---|
| `src/data` | Riders, vehicles and courses. Tune here first. |
| `src/sim` | The physics (Planck, a Box2D port). No drawing, so tests can play whole courses. |
| `src/input.ts` | Keyboard and gamepad. |
| `src/view` | Drawing. Rigby2D draws the rider and vehicle in the pose the physics gives. |
| `art` | Scripts that make the figures. `npm run art` rebuilds `assets/`. |
| `vendor/rigby2d` | Rigby2D's web runtime. |
| `test` | `ride.test.ts` for the physics; `node test/browser.mjs` plays the real page in hidden Edge. |

**Measurements.** Physics is in metres, kilograms and newtons. Positions on riders and vehicles are in art units: 800 to a metre, y up, measured from the vehicle's own origin.

## Adding things

- **A course:** add a file to `src/data/levels`. It is a list of pieces laid end to end; `src/sim/level.ts` lists them all.
- **A vehicle:** add it to `src/data/vehicles.json`, draw it in `art/vehicles.py`, give it bones in `art/rigs.py`, and add it to `art/build.sh`. Give it a `rider` of its own; other adults can be swapped in. `src/sim/types.ts` explains every field. The ones that make a vehicle feel different: `engine` (motor, `kick`, `thrust`, `pogo`, `unicycle`), `hop` (can it jump, with or without the rider), `crew` (more riders), `closed` (only its own riders fit), `only` (a short list of who fits), `course` (the one to suggest). `does` is the hint text for each input. `grip: null` means no handlebars, so the arms balance instead; `legs` sets how a standing rider's knees soak up landings (`npx vite-node test/drop.ts` measures it).
- **A rider:** add an entry to `PEOPLE` in `art/crew.py` (clothes, skin, hair, size), a head to one of the sheets in `art/src`, a line in `art/build.sh`, and the rider to `src/data/riders.json`. `bash art/build.sh gran pogo` rebuilds only those two. Long hair and capes are bone chains (`TAILS` in `art/people.py`) that swing in the game. The physics reads limb lengths from the rig.
