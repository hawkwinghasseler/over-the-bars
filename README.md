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
| Power | Shift, Space or Alt | Right trigger |
| Brake | Ctrl | Left trigger |
| Bail out | E | B |
| Try again from the last checkpoint | R | Y |
| Copy your position, for reporting a problem spot | C (or Tab) | View button |
| Menu | Esc | Menu button |

The arrow keys do the same as WASD. The bottom of the screen says what each input does on the vehicle you are on; one that isn't mentioned does nothing there. Letting go of a crouch is a spring, on things light enough to jump. The ones that differ most:

- **Skateboard, kick scooter and office chair:** one press is one kick. On a key, hold it longer for a harder kick; on a trigger, pull it further.
- **Reverse:** on the bikes with gears or a motor (town bike, dirt bike, tandem, electric scooter), stop and keep holding the brake.
- **Boards:** hold the brake when stopped and the rider turns round to ride the other way. Crouch and let go, and the rider jumps alone while the board rolls on underneath. Lean back as you let go and the board comes along: that is how to get onto a railing, which boards and the kick scooter slide down.
- **Skateboard:** stopped, hold back to balance on the tail. Power shuffles it forward; at the lip of a steep ramp, lean forward to drop in, then lean back to catch it.
- **Pogo stick:** leaning turns it, and it keeps turning until you lean the other way. Lean back to slow down. Crouch, and let go just as it lands to bounce higher.
- **Unicycle:** pedalling pushes the wheel out from under you, so lean into it first. Outstretched arms make it tip slowly, but nothing brings you back up. S crouches and takes hold of the seat; let go to hop, but get upright first.
- **Bikes:** the pedals freewheel. Faster than your legs can turn, pedalling adds nothing. On the penny-farthing they cannot freewheel, so the feet come off and there is no power, and little brake, until it slows down.
- **Shopping trolley:** the leaf blower is weak and always on. Power and brake turn it, and it stays where you leave it.
- **Bathtub, trolley and soapbox:** W and S set how you sit, and you stay like that.
- **Office chair, bathtub and soapbox racer:** little or no power of their own. They need a hill.

**Steam Deck.** In desktop mode Steam turns the sticks into mouse and key presses. Hold the ☰ button until the controls switch to gamepad. If the menu still finds no gamepad, the browser is not allowed to see it: browsers from the Discover store need permission once. The menu shows the command for your browser, for example `flatpak --user override --filesystem=/run/udev:ro com.google.Chrome`. Run it in Konsole, then close and reopen the browser. The menu says when a gamepad has been found and shows its readings. Without one, the shoulder buttons work as Ctrl and Alt: L1 brakes and R1 is power.

**Courses.** Three are for anything. Each vehicle also has two made for it: an easier one, which is picked when you choose the vehicle, and a harder one further down the list. You can still choose any other. On the harder ones a closed gate opens when you have been over the yellow plates, the one with the arrow next, so expect to go back. The dirt bike's harder course, Hung Jury, runs back and forth over itself on several levels: follow the yellow arrows (a round one means turn over backwards) to the yellow flag. A checkpoint there counts once you are on your wheels. Turning right over in the air and riding away counts as a flip, on any vehicle.

Nothing rights a vehicle but the player. In the air it keeps the turn it had.

Ctrl+W closes a browser tab, so ride in full screen (on by default), where Chrome and Edge let the game keep it. In a window the browser asks before closing.

Not every vehicle can finish every course. Most have a raised road that is quicker or safer, if you reach the jump fast enough; too slow and you ride underneath.

## How it works

The rider is a ragdoll the whole time. Riding is a few extra joints: a sprung seat (the legs), two hands, two feet. They let go when the pull is too strong, the head or body takes too hard a knock, or you jump. Nothing is swapped at that moment, so the rider keeps the speed and spin they had.

| Folder | Holds |
|---|---|
| `src/data` | Riders, vehicles and courses. Tune here first. |
| `src/sim` | The physics (Planck, a Box2D port). No drawing, so tests can play whole courses. |
| `src/input.ts` | Keyboard and gamepad. |
| `src/debug.ts` | The text that C or the View button copies: course, place, speed, view and the last 15 seconds. |
| `src/view` | Drawing. Rigby2D draws the rider and vehicle in the pose the physics gives. |
| `art` | Scripts that make the figures. `npm run art` rebuilds `assets/`. |
| `vendor/rigby2d` | Rigby2D's web runtime. |
| `src/view/places.ts`, `venues.ts` | What each course looks like: skyline, buildings, what lies in the ground. `venues.ts` has the places made for one vehicle; `pen.ts` the drawing tools. |
| `test` | `ride.test.ts` for the physics, `tricks.test.ts` for reverse, railings, gates and the like, `courses.test.ts`, `harder.test.ts`, `built.test.ts` and `alone*.test.ts` for the courses (separate files, so they run at the same time); `node test/browser.mjs` plays the real page in hidden Edge. |

**Measurements.** Physics is in metres, kilograms and newtons. Positions on riders and vehicles are in art units: 800 to a metre, y up, measured from the vehicle's own origin.

## Adding things

- **A course:** add a file to `src/data/levels`. It is a list of pieces laid end to end; `src/sim/level.ts` lists them all. `route` adds a raised road made of the same pieces, and `place` picks the scenery. To make it a vehicle's own, name it as that vehicle's `course` or `harder` in `vehicles.json`, and add its speeds to `OWN` in `courses.test.ts` or `HARD` in `harder.test.ts` (`npx vite-node test/try.ts` finds them). `npx vite-node test/courses.ts` shows how hard each stretch is for each vehicle, and whether it can be passed without touching anything.
- **A course that doesn't just run to the right:** give it `build` as well: roads (`deck`), solid shapes (`block`), curved walls (`curl`), arrows and checkpoints (`mark`), each at its own place. The marks are reached in order, wherever they are, and the last is the finish. `line` is the way you mean it to be ridden. `npx vite-node test/solve.ts COURSE VEHICLE STRETCH` searches for key presses that get along that line and says how often they still work with each press up to 40 ms early or late. It keeps the best in `test/ways`, which `built.test.ts` rides again. `jury.json` is the example.
- **A vehicle:** add it to `src/data/vehicles.json`, draw it in `art/vehicles.py`, give it bones in `art/rigs.py`, and add it to `art/build.sh`. Give it a `rider` of its own; other adults can be swapped in. `src/sim/types.ts` explains every field. The ones that make a vehicle feel different: `engine` (motor, `kick`, `thrust`, `pogo`, `unicycle`), `hop` (can it jump, with or without the rider), `crew` (more riders), `closed` (only its own riders fit), `only` (a short list of who fits), `course` and `harder` (the two made for it), `airLean` (how much more it spins in the air), `turns`, `tail` and `grinds` (board tricks). `does` is the hint text for each input. `grip: null` means no handlebars, so the arms balance instead; `legs` sets how a standing rider's knees soak up landings (`npx vite-node test/drop.ts` measures it).
- **A rider:** add an entry to `PEOPLE` in `art/crew.py` (clothes, skin, hair, size), a head to one of the sheets in `art/src`, a line in `art/build.sh`, and the rider to `src/data/riders.json`. `bash art/build.sh gran pogo` rebuilds only those two. Long hair and capes are bone chains (`TAILS` in `art/people.py`) that swing in the game. The physics reads limb lengths from the rig.
