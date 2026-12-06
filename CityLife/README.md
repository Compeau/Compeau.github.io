# Grand Theft Andrew

A small browser-based 3D city sandbox. Walk around a procedural city full of
traffic, parked cars and pedestrians, then get into any car and drive. There is
no goal.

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
| `E` | Get into the nearest car |
| `R` | Respawn at the start |
| `M` | Mute / unmute |

Driving:

| Key | Action |
| --- | --- |
| `W` / `S` | Throttle / brake + reverse |
| `A` / `D` | Steer |
| `SPACE` | Turbo (hold) |
| `Q` | Handbrake |
| `H` | Horn |
| `E` | Get out (the car stays where you leave it) |
| `R` | Reset the car onto the nearest road |
| `M` | Mute / unmute |

## What's in the box

- A 12×12-block city (four times the old area) with roads, crosswalks,
  sidewalks, parks, street lights, trees, storefronts and procedurally
  generated buildings.
- Rolling hills: each neighbourhood sits on its own terrace, and the streets
  between them turn into ramps you can drive, slide and jump over.
- A big grassy park district in place of nine city blocks: lawns, tree-lined
  footpaths, benches, flower shrubs, and a fountain pond at its centre.
- 600 cars: parked cars plus live AI traffic that follows the road grid.
- 672 pedestrians walking the sidewalks.
- On-foot character with camera orbit, sprinting and collisions.
- Arcade driving with acceleration, steering, handbrake slides and collisions
  against buildings, cars, trees and street furniture.
- Hold `SPACE` for turbo: a much higher top speed and a harder launch.
- Impact physics: ram other cars to send them bouncing and hopping, and clip
  pedestrians to launch them tumbling through the air. Both scale with speed.
- Crash sounds for car impacts and a scream when a pedestrian is hit.
- Three named, red-shirted joyriders start near you. They steal cars (including
  yours), drive aggressively, swerve, ignore traffic rules, bail out, and hunt
  for another car. Their names are random each session.
- Zoomed local minimap (five blocks across), speedometer, contextual prompts
  and a synthesized engine/horn.
- Everything is generated at load time — no external assets are downloaded.

## Notes

- Three.js is included in `vendor/`, so the game works offline.
- If port 8123 is busy, close the previous server window, or run
  `python -m http.server 9000` and open <http://localhost:9000>.
- To stop the game, close the server console window.

Have fun. No goal.
