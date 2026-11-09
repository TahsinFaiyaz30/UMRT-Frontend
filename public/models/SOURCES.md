# Navigation spacecraft

## Cruise and entry hardware reconstruction

`components/navigation/flight/cruiseVehicle.ts` builds the enclosed InSight cruise configuration synchronously from Three.js geometry: aeroshell, ablative heat shield, backshell and fixed solar wings. Material detail is generated in shaders. This reconstruction uses NASA reference imagery and published spacecraft dimensions; it is not a NASA mesh download or an engineering CAD model.

`components/navigation/flight/entryVehicle.ts` adds a procedural 11.8 m disk-gap-band parachute, suspension lines extending approximately 26 m above the backshell, and a shield heating layer. Dimensions and component relationships follow the [NASA/JPL landing spacecraft reference](https://www.jpl.nasa.gov/news/press_kits/insight/landing/mission/spacecraft/). Cruise stage, heat shield, and backshell/parachute release in sequence; their relative paths are illustrative motion rather than a separate aerodynamic simulation of every released part.

- [NASA/JPL InSight spacecraft overview](https://www.jpl.nasa.gov/news/press_kits/insight/launch/mission/spacecraft/)
- [NASA/JPL InSight launch facts](https://www.jpl.nasa.gov/news/press_kits/insight/launch/facts/)
- [NASA InSight navigation tools](https://science.nasa.gov/resource/insights-navigation-tools/)

The procedural hardware is used for cruise, atmospheric entry and parachute descent. The detailed model below appears after lander release for powered descent and continues through the final 12 m in Home's existing terrain scene. Camera framing matches across a 350 ms handoff; the surface sequence does not repeat capsule separation.

`entryTrajectory.ts` uses Mars gravity and density-dependent drag in SI units, then compresses the physical timeline into a 26-second film. Entry, parachute and lander-release conditions are informed by the [NASA/JPL EDL overview](https://www.jpl.nasa.gov/news/press_kits/insight/landing/mission/). The opening cruise-stage release compresses the real pre-entry interval. Atmospheric coefficients, heating intensity, terminal guidance and camera choreography are representative choices, not exact InSight telemetry. Mars uses a 3,389,500 m radius beside metre-scale hardware.

## Detailed descent lander

`insight-lander.glb` is NASA's **InSight Cruise Lander (panels stowed)**, credited to **NASA / Brian E. Kumanchik**. The original model geometry and full-resolution texture atlases are retained. Draco geometry decoding is local; no remote model/CDN is required at runtime.

- [NASA model page](https://science.nasa.gov/3d-resources/insight-cruise-lander/)
- [Original NASA model repository](https://github.com/nasa/NASA-3D-Resources/tree/master/3D%20Models/InSight%20Cruise%20Lander)
- [NASA media usage](https://www.nasa.gov/nasa-brand-center/images-and-media/)

Existing UMRT Mars terrain, lighting and soil effects are reused for descent and touchdown. The NASA model is prepared in that destination scene and is not required to draw the initial cruise capsule. After readiness, the film reuses the same decoded model lease for powered descent. No NASA endorsement is implied.

The Draco decoder files in `/decoders/draco/` are distributed with Three.js and originate from [Google's Draco project](https://github.com/google/draco) (Apache License 2.0).
