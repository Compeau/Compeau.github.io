# Grand Theft Andrew

A small browser-based 3D city sandbox. Walk around a procedural city full of
traffic, parked cars and pedestrians, then get into any car and drive — or head
to the airport and fly a plane. There is no goal, but 100 floating coins are
scattered along the streets if you feel like collecting them.

Built with Three.js. Everything runs locally — no accounts, no network calls,
no build step.

## Run it

The game uses JavaScript modules, so it needs to be served over HTTP (double
clicking `index.html` will not work in Chrome/Edge).

### Windows

Double-click **`run.bat`**. It starts a local server and opens
<http://localhost:8123> in your browser.

If Windows asks what to use, choose your browser, or open
<http://localhost:8123> manually.

### macOS / Linux

```bash
./run.sh
```

or manually:

```bash
python3 -m http.server 8123
```

Then open <http://localhost:8123>.

Python 3 is the only requirement. The browser needs WebGL 2 (any recent Chrome,
Edge, Firefox or Safari).

## Controls

On foot:

| Key | Action |
| --- | --- |
| `W` `A` `S` `D` / arrows | Walk |
| `Shift` | Run |
| `Space` | Jump |
| Mouse drag | Look around |
| Mouse wheel | Zoom |
| `E` | Get into the nearest car or plane |
| `R` | Respawn at the start |
| `M` | Mute / unmute |

Driving:

| Key | Action |
| --- | --- |
| `W` / `S` | Throttle / brake + reverse |
| `A` / `D` | Steer |
| `SPACE` | Turbo (hold) |
| `Q` | Handbrake |
| `H` | Horn (hold to keep sounding) |
| `E` | Get out (the car stays where you leave it) |
| `R` | Reset the car onto the nearest road |
| `M` | Mute / unmute |

Flying:

| Key | Action |
| --- | --- |
| `W` / `S` | Throttle up / down |
| `A` / `D` or `←` / `→` | Steer, bank in the air |
| `↑` | Climb (after takeoff speed) |
| `↓` | Descend |
| `E` | Get out, once landed |
| `R` | Reset the plane to the runway |
| `M` | Mute / unmute |

Gamepad (standard mapping — Xbox-style, DualSense, DualShock, etc.):

| Input | On foot | In a car | In a plane |
| --- | --- | --- | --- |
| Left stick / D-pad | Walk | Steer | Steer; push down to climb, up to descend |
| Right stick | Look around | Orbit camera | Orbit camera |
| Right trigger | Sprint | Throttle | Throttle |
| Left trigger | — | Brake + reverse | Slow down |
| `A` | Jump | Turbo (hold) | — |
| `B` | — | Handbrake (hold) | — |
| `X` | — | Horn (hold) | Horn (hold) |
| `Y` | Enter the nearest car or plane | Get out | Get out, once landed |
| `Start` | Respawn at the start | Reset the car onto the road | Reset the plane to the runway |
| `Back` | Mute / unmute | Mute / unmute | Mute / unmute |

Gamepads are picked up automatically. The bottom control guide and the `E`
prompt follow whichever device you used last, so they switch between keyboard
and gamepad labels as you play.

## What's in the box

- A 12×12-block city (four times the old area) with roads, crosswalks,
  sidewalks, parks, street lights, trees, storefronts and procedurally
  generated buildings.
- Rolling hills: each neighbourhood sits on its own terrace, and the streets
  between them turn into ramps you can drive, slide and jump over.
- A big grassy park district in place of nine city blocks: open lawns with no
  roads through them, scattered trees, benches, flower shrubs, and a fountain
  pond at its centre.
- A second woodland green space: an open grassy glade ringed by dozens of
  trees, with benches and no roads through it.
- An airport district with a runway, apron, hangar, terminal, control tower,
  windsock and four flyable planes. Hold `W` to build speed, then `↑` to
  take off.
- 600 cars (including sports cars and convertibles): parked cars plus live AI
  traffic that follows the road grid, takes turns at junctions and steers away
  from jammed streets instead of piling into intersections.
- 100 glowing gold coins hovering over the road grid. Drive or walk through
  one to collect it; the counter at the top of the screen tracks progress, and
  a rotating 3D compass arrow above it points to the nearest uncollected coin
  and shows how far away it is.
- 672 pedestrians walking the sidewalks.
- On-foot character with camera orbit, sprinting and collisions.
- Keyboard, mouse and standard gamepad controls — including analog steering,
  triggers for throttle, brake and sprint, and automatic on-screen prompts.
- Arcade driving with acceleration, steering, handbrake slides and collisions
  against buildings, cars, trees and street furniture.
- Trees and street lamps are destructible: hit one hard enough with a car and it
  topples over and stops blocking you.
- Hold `SPACE` for turbo: a much higher top speed and a harder launch.
- Impact physics: ram other cars to send them bouncing and hopping, and clip
  pedestrians to launch them tumbling through the air. Both scale with speed.
- Crash sounds for car impacts, a scream when a pedestrian is hit, and a crunch
  when trees and lamps are flattened.
- Three named, red-shirted joyriders start near you. They steal cars (including
  yours), drive aggressively, swerve, ignore traffic rules, bail out, and hunt
  for another car. Their names are random each session.
- Zoomed local minimap (five blocks across) showing the park, woodland and
  airport, a coin counter, speedometer, contextual prompts and a synthesized
  engine/horn.
- Everything is generated at load time — no external assets are downloaded.

## Notes

- Three.js is included in `vendor/`, so the game works offline.
- If port 8123 is busy, close the previous server window, or run
  `python -m http.server 9000` and open <http://localhost:9000>.
- To stop the game, close the server console window.

Have fun. No goal.
