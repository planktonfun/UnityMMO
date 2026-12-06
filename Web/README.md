# UnityMMO Offline Web Demo

A standalone browser game built with Three.js and the converted GLB assets in
`Exports/GLB/Characters`. It does not contact a server or use the Unity backend.

## Run

```bash
cd Web
npm install
npm start
```

Open <http://localhost:4173>. The local server also accepts preview/proxy hosts
and binds to `0.0.0.0`.

To use another port:

```bash
PORT=8080 npm start
```

## Controls

| Input | Action |
| --- | --- |
| W / A / S / D | Move relative to the camera |
| Shift | Sprint |
| Space | Jump |
| Mouse | Orbit camera after clicking the world |
| Mouse wheel | Zoom |
| Left click / 1 / 2 / 3 | Attack combo |
| Q | Restore health with a potion |
| E | Talk to a nearby NPC or close dialogue |
| Esc | Release the mouse |

## Included

- Male and female character select using the converted body and hair GLBs.
- Third-person movement, jumping, sprinting, and camera orbit.
- Skeletal idle, run, jump, attack, hit, and death animations.
- Six monsters with wandering, chase, attack, death, and respawn behavior.
- Three NPCs with local dialogue.
- Health, experience, levels, targeting, damage numbers, minimap, and combat effects.
- Procedural arena, portal, trees, rocks, ruins, lighting, and shadows.

All models and textures are loaded from local files. Unity particle systems and
custom shaders are not part of the GLB exports, so the web demo uses procedural
combat effects instead.

## Debug

Append `?debug=1` to `/Web/` to expose a small read-only state inspector plus
teleport/attack helpers at `window.__UNITYMMO__`. This is intended for local
testing and is inactive during normal play.
