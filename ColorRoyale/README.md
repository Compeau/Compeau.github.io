# COLOR ROYALE

A colorful, Fortnite-inspired 3D third-person arena shooter that runs in your browser.
Survive **5 waves** of armed NPCs while the storm circle closes in.

## Play

Double-click **`play.bat`**.

It starts a tiny local web server with Python and opens the game in your browser.
Keep the *COLOR ROYALE Server* window open while playing; close it when you're done.

> The game uses ES modules, so it must be served over HTTP. Opening `index.html`
> directly from disk will not work.

If you prefer to start the server yourself:

```
python -m http.server 8123
```

Then open <http://127.0.0.1:8123/index.html>.

## Controls

| Action | Key / Mouse |
| --- | --- |
| Move | `W` `A` `S` `D` |
| Sprint | `Shift` |
| Jump | `Space` |
| Look | Mouse (click to lock) |
| Look fallback | Hold **Right Mouse** and drag, or Arrow keys |
| Fire | Left Mouse |
| Aim | Right Mouse |
| Reload | `R` |
| Swap weapon | `1` `2` `3` `4` or Mouse Wheel |
| Pause | `Esc` |
| Mute audio | `M` |

## Features

- **4 weapons** — Pop Pistol, SMG, Shotgun, Laser Rifle — each with its own
  magazine, reserve ammo, fire rate, spread, recoil and damage falloff.
- **4 armed NPC types** — Grunt, Runner, Brute and Scout — with distinct colors,
  stats, ranges and behaviors. They chase, strafe, take cover and shoot back.
- **Colorful island** — gradient biome zones, pastel trees, glowing crystals,
  houses, crates, water and drifting clouds.
- **Shrinking storm** — the eye tightens every wave and damages anyone outside.
- **Loot pickups** — ammo, health, shield and weapon pickups dropped around the map.
- **Polished HUD** — health/shield bars, wave tracker, eliminations, live minimap,
  kill feed, damage numbers, hit markers and storm warnings.
- **Synthesized audio** — gunshots, impacts, reloads and a driving music loop,
  all generated with the Web Audio API (no audio files needed).
- **Full game flow** — menu, pause, wave intermissions, victory royale and
  elimination screens with score and best-score tracking.

## Project layout

```
index.html          UI structure and HUD markup
styles.css          Vibrant Fortnite-style UI, HUD and menus
js/game.js          Three.js game logic (world, player, enemies, waves, storm, audio)
vendor/three.module.js  Locally vendored Three.js r160
play.bat            One-click launcher
```
