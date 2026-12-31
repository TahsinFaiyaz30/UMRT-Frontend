# Choosing a rendering and physics stack for the UMRT rover experience

## Decision

Keep Next.js, React Three Fiber and the current Three.js WebGL renderer for the landing page. A short-lived worker prepares the terrain. The selected rover uses the existing Meshopt WebAssembly decoder. Wheel contact, arm pose, camera movement and soil edits run together so the driver sees the same state in one frame.

## What the hybrid recommendation gets right

- React Three Fiber and Drei already support the scene and the interface. Instanced stones, pooled particles, selective shadow updates and demand-based rendering help manage the rendering cost. [R3F scaling guidance](https://r3f.docs.pmnd.rs/advanced/scaling-performance) and [frame-loop pitfalls](https://r3f.docs.pmnd.rs/advanced/pitfalls) cover these techniques.
- A worker is useful for a predictable burst of geometry work. The high terrain tier has 497,025 vertices. Generating a regular plane first built nearly a million triangles, then discarded the dense index. The worker writes positions, normals, colors, UVs and the final adaptive index directly. It transfers those buffers back and terminates. The original heights stay on the main thread. One copy goes into the worker so that a local fallback can recover if startup fails.
- [Rust can target WebAssembly](https://developer.mozilla.org/en-US/docs/WebAssembly/Guides/Rust_to_Wasm). A solver such as [Rapier](https://rapier.rs/docs/user_guides/javascript/getting_started_js/) is worth testing for a large number of rigid bodies, joints and contacts. A worker requires its own scheduling and synchronization. A physics dependency alone does not provide that.

## Where the comparison overstates the evidence

| Claim | What it means here |
| --- | --- |
| Switching to WebGPU guarantees 60 FPS | Each refresh at 60 Hz has a 16.7 ms budget. Pixels, triangle count, overdraw, shadow passes, the browser and hardware all matter. [Three’s migration guide](https://threejs.org/manual/pages/webgpurenderer) describes its WebGL 2 fallback and the work needed to port ShaderMaterial and onBeforeCompile. Our atmosphere, rover finishes, regolith, stars and dust use custom shaders. The fallback cannot translate those hooks. |
| WebAssembly eliminates lag and garbage collection | Module compilation, initialization and messages have costs. JavaScript still handles the interface, input and much of frame preparation. See [WebAssembly performance patterns](https://web.dev/articles/webassembly-performance-patterns-for-web-apps) and [moving work off the main thread](https://web.dev/articles/off-main-thread). |
| Float32Array means zero copies from Rust to the display | A typed array is a view. [Transferring an ArrayBuffer](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Transferable_objects) moves ownership and detaches the sender’s buffer. Shared memory has [cross-origin isolation requirements](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/SharedArrayBuffer). Uploading to WebGL remains a separate step. |
| Every scene has a fixed object count limit | [WAMR3D’s benchmark](https://github.com/aymen94/wamr3d) tests thousands of individually animated meshes. A rover, a deformable ground mesh and instanced rocks have different costs. There is no universal object threshold for garbage collection. |

## What changed

- Pointer occlusion tests a ray against the local bounds of rigid moving assemblies. This avoids full CAD triangle intersections. A hole within a single part can still block a brush stroke.
- Dust uses a single height sample to rule out airborne particles before computing the contact normal. The particle loop reuses one inverse ground matrix per frame and updates a bounded span of its vertex buffer.
- Tire marks live in a single-channel texture sampled by the actual terrain. An external brush removes the pattern from displaced soil. Stones settle with the soil below them. Only the changed rectangle is uploaded.
- The first version of that texture update queried five WebGL states per patch. In one diagnostic drive, 460 queries cost about 455 ms while 92 texture writes took about 3 ms. The revised path used zero such queries in a repeat drive. [MDN explains the stall](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices). The fast path uses the installed Three.js renderer’s texture handle, sets a known unpack stride and resets it after each write. If the handle is unavailable, the renderer uploads the texture normally.
- The web models and distant cliffs use fewer triangles. The source GLBs are unchanged. [Shadow maps](https://threejs.org/manual/en/shadows.html) need extra depth passes. They refresh on changes to lighting or pose and once the rover stops.
- Each axle samples the local height field and the stones near the contact patch. A damped chassis follows the wheel heights. The coarse grains use [Mars surface gravity](https://solarsystem.nasa.gov/mars-by-the-numbers/). Spring constants, particle drag and soil cohesion are estimates for the game. They have not been calibrated against a physical team rover.

## Rover interaction and lighting

- Desktop driving starts in mouse look when the browser allows pointer lock. Right-click toggles the cursor. The HUD reads the browser lock state. When capture is unavailable, drag to orbit. The phone layout supports steering with one touch and changing the view with another.
- For the seven fixed basalt slabs, a 56 × 56 grid per slab stores the upper surface of the transformed triangles. The wheels sample across the tread and along the rolling arc. The lander and survey perimeter still limit motion.
- Each drive starts on the rover platform facing the first sample. The wheels use the same hinge and ramp heights as the deployment animation. Contact with metal suppresses soil displacement and tracks. The HUD and radar guide returning rovers to the ramp mouth, then to the parking area where B or Switch rover opens the selector. The lander hull, array edges and guide rails use separate clearance checks.
- Airborne particles lose a fraction of their mass where their plume overlaps an occupied cell on the vehicle. Each moving assembly has a small local volume. Only changed volumes upload, at most 30 times per second during a plume. The active model owns the GPU resources. A session keeps the coverage bytes on the CPU when changing rovers.
- The sampling target is the centre of the specimen. A three-link solution positions the original gripper and the sample geometry sets each pad's travel. The sample follows the wrist only after closure. The mechanism is a kinematic approximation. The source for MAVEN has no arm, so it uses one reconstructed mechanism.
- One directional sun casts shadows. Sky and soil reflections respond to the existing calibration settings. The default is 1× and 3,700 K. These are visual choices for this exhibit. Lower solar illumination activates the two work lamps on the selected deck. The lightweight version uses one headlight shadow map. The full model uses two. Both lights are excluded from the daylight shader.

## Local measurements

The following measurements predate the changes to the hand, lighting, and local dust accumulation.


| Metric | Previous production preview | Revised production preview |
| --- | ---: | ---: |
| Script time while hovering over MAVEN | 1,393 ms | 561 ms |
| 95th percentile interval between hover draws | 35.5 ms | 28.0 ms |
| Script time while driving | 951 ms | 829 ms |
| Median interval between drive draws | 17.0 ms | 14.4 ms |
| 95th percentile interval between drive draws | 30.7 ms | 26.4 ms |
| Median draw submissions while driving | 122 | 70 |

These are single local samples of the previous and revised production builds in Chromium at 1366 × 850. The test moved the pointer over MAVEN and the ground for about 3.9 seconds. It then drove forward and turned over a similar interval. Script time is cumulative main-thread JavaScript time from the browser Performance domain. The draw counts and intervals use WebGL instrumentation. They measure browser submission activity, not display scanout. Shader warmup, timing of shadow updates, frame scheduling and system load can all change the result. Several frames exceeded a 60 Hz refresh budget. There is no hardware-wide FPS guarantee.

To repeat the measurements with Playwright CLI, open the local production preview in Chromium and run the profile from the repository root in the same CLI session.

```sh
playwright-cli open http://127.0.0.1:3135/ --browser=chrome
playwright-cli run-code --filename=scripts/profile-expedition.js
```

The profiler opens and closes its own browser context. The output includes script time in milliseconds under `js`, observed frame intervals in milliseconds under `p50` and `p95`, and the median call count under `draws`. Run the automated simulation checks with `npm run test:expedition`. The input checks used touch emulation. This does not establish sustained frame rate or thermal behavior on physical phones.

### Follow-up with the moving jaws, local dust and headlights

Two runs of the same MAVEN drive on the local production build used Chromium at 1366 × 850. The first started with the game open in a second tab. The second opened the measurement context from a blank tab. System load and shader caches also vary, so the difference cannot be attributed solely to the second tab.

| Preview state | Median drive interval | 95th percentile drive interval | Median draw submissions | Driving script time |
| --- | ---: | ---: | ---: | ---: |
| Another game tab open | 23.4 ms | 53.5 ms | 104 | 746 ms |
| One active preview | 16.7 ms | 17.9 ms | 66 | 572 ms |

A separate AURION run started with 34 coverage volumes containing 21,683 bytes. After a drive and a short pause, 17 had received some dust. This count depends on the path and particle motion. It excludes the CPU occupancy and fractional dose arrays. Neither run measures a physical phone or nighttime GPU load.

## Where to invest next

1. Repeat the same route on the slowest supported phone with a cold cache, then after ten minutes of driving. Record long frames, input latency, texture memory, model switch time, the browser and screen resolution. Use [Chrome Performance](https://developer.chrome.com/docs/devtools/performance/reference/) and asynchronous [GPU timer queries](https://developer.mozilla.org/en-US/docs/Web/API/EXT_disjoint_timer_query) where available.
2. If CPU time concentrates in contacts or soil updates, benchmark a batched Rust kernel against the typed-array implementation. Include startup, transfer time and memory. Check for stale results after switching vehicles.
3. If GPU work dominates, inspect shadows, material complexity and overdraw first. For a WebGPU trial, port a representative scene with the same terrain, dust, shadows and vehicle finishes to TSL. Compare it on both backends at the same resolution and visual quality before expanding the port.
