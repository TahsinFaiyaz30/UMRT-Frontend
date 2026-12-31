# UMRT — Mission Mars (scroll-driven 3D landing)

The Mars landing opens into a 3D tour of the UIU Mars Rover Team’s vehicles. Pick a rover, inspect its assemblies or drive it across the same interactive terrain.

Built with **Next.js App Router + TypeScript + React Three Fiber + drei + GSAP ScrollTrigger + Lenis + Tailwind**.

## Quick start

```bash
npm install
npm run dev
```

Then open <http://localhost:3000>.

## Rover models

AURION, AXIOS, YGGDRASIL, TELOS, TELOS 2 and MAVEN use the team’s CAD exports. The home page and [Projects](http://localhost:3000/projects) share their model loader. Sponsors and Join feature AURION. The first visit in a tab offers a choice after landing. Fleet reopens the selector during the tour. During a drive the lander is the only transfer point. TELOS and TELOS 2 have separate entries at `/projects#telos-gen2` and `/projects#telos-2`.

Press **H** in the rover game to open the driving guide. The HUD shows the keyboard shortcuts next to their actions and switches to touch controls on touch input. Right-click to switch between looking around and using the cursor.

### Interactive audio

Use the speaker in the navigation or press **M** to toggle sound. The setting persists locally. On a fresh visit, activate sound on the arrival screen to hear the descent. Browsers can require a click, tap or key before audio can start.

The shared Web Audio mixer in `lib/sound.ts` uses two original Foley textures in `public/sound`. It loads them on demand and selects short sections in response to paper motion or disturbed soil. The planetary views use instrument feedback driven by camera and encounter motion. `components/expedition/roverSound.ts` reads wheel rotation, suspension compression, contact material and arm motion from the solved rig. Sound sources stop when motion stops and the mixer suspends when muted, hidden or playing an audible video.

Run `node --test scripts/test-sound.cjs` to check the mixer and its connections to the vehicle simulation.

Use WASD, the arrow keys or the on-screen stick to drive. Space brakes, R and F adjust the arm, E scans or collects, C cycles cameras, and Escape opens the journal. A scan reveals nearby specimens. Approach within 2.6 m and choose Collect to align, grasp and stow one. Exit returns to the tour.

Run `npm run test:expedition` to check controls, sampling, terrain seams, wheel marks and asset budgets. The [Submissions](http://localhost:3000/submissions) archive accepts mouse drags, swipes and Left/Right arrows. Its open review is a scrollable, printable HTML page projected onto the 3D book.

The [originals and processing notes](source-models/rovers/README.md) are separate from the web assets. To rebuild the models, fetch the Git LFS originals and run `npm run generate:rovers`. Existing web models work without this step.

See [content references](docs/CONTENT_SOURCES.md) for the fleet timeline, score sheets, team pages and partnership information.

## Agent handover

`agent-context/` contains:

- `MAIN_PLAN.md` — vision, stack, scene timeline, architecture.
- `CURRENT_STATUS.md` — what is being worked on right now.
- `COMPLETED_WORK.md` — finished features and decisions.

Any new agent session must read these three files before touching code.
