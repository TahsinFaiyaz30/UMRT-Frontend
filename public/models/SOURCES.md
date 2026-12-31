# Navigation spacecraft

## Learning Hub

[`mars-reconnaissance-orbiter.glb`](./mars-reconnaissance-orbiter.glb) is NASA's [Mars Reconnaissance Orbiter (MRO) (A)](https://science.nasa.gov/3d-resources/mars-reconnaissance-orbiter-mro-a/). The geometry and WebP atlas are unchanged. The redundant JPEG fallback and duplicate atlas bindings were removed for web delivery. The page uses the [NOAA Mars map and NASA MOLA relief](../textures/solar/SOURCES.md) already packaged with this project.

Local terrain shading uses [Mars Global Surveyor MOLA, MEGT00N270HB](https://pds-geosciences.wustl.edu/mgs/urn-nasa-pds-mgs_mola_topography_derived/meg128/megt00n270hb.xml), NASA GSFC / MOLA Science Team, 128 samples per degree. The [elevation grid](https://pds-geosciences.wustl.edu/mgs/urn-nasa-pds-mgs_mola_topography_derived/meg128/megt00n270hb.img) covers 270°–360° E and 0°–44° S. `scripts/prepare-learning-relief.mjs` computes a low-sun hillshade for 270°–302° E and 0°–20° S. The scene blends this into NOAA albedo near the edges of the tile.

The same script produces `learning-valles.bin`, a 512 by 320 grid of signed little-endian 16-bit heights in metres. Each entry is an 8 by 8 sample mean of the same survey. The files in `public/learning` are still renders of these scenes for initial load and devices without WebGL.

The orbital view is an illustration, independent of live telemetry. See NASA's [spacecraft guide](https://science.nasa.gov/resource/the-mars-reconnaissance-orbiter/), [mission overview](https://science.nasa.gov/mission/mars-reconnaissance-orbiter/), and [Mars Relay Network](https://science.nasa.gov/mars/mars-relay-network/). The field films and engineering notes describe UMRT projects on Earth. No NASA endorsement is implied.

## Project range and sponsorship studio

`components/vehicle/hardware.ts` builds original illustrations based on the team's field photography, films, project descriptions and livery dimensions. The proportions, part placement, earlier generations, scout and payloads are illustrative. Use the engineering records for specifications.

The ground and sky in the project viewer use a tone-mapped 4K derivative of [Rogland Sunset](https://polyhaven.com/a/rogland_sunset) from Poly Haven (CC0). It represents an outdoor test range on Earth. The field galleries and review covers use UMRT's own media library.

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

For the UMRT driving simulation, the lander is enlarged and fitted with a custom deployment deck and ramp. The solar animation uses the existing boom and rib pivots and a procedural folding surface based on the [InSight solar array description](https://www.jpl.nasa.gov/news/press_kits/insight/landing/mission/spacecraft/) and [deployed view on Mars](https://www.jpl.nasa.gov/images/pia22876-insights-first-selfie/). Dimensions and timing are adapted for gameplay.

- [NASA model page](https://science.nasa.gov/3d-resources/insight-cruise-lander/)
- [Original NASA model repository](https://github.com/nasa/NASA-3D-Resources/tree/master/3D%20Models/InSight%20Cruise%20Lander)
- [NASA media usage](https://www.nasa.gov/nasa-brand-center/images-and-media/)

Existing UMRT Mars terrain, lighting and soil effects are reused for descent and touchdown. The NASA model is prepared in that destination scene and is not required to draw the initial cruise capsule. After readiness, the film reuses the same decoded model lease for powered descent. No NASA endorsement is implied.

The Draco decoder files in `/decoders/draco/` are distributed with Three.js and originate from [Google's Draco project](https://github.com/google/draco) (Apache License 2.0).

## UIU rover fleet

The six pairs of GLBs under `rovers/` are optimized from the team’s CAD exports. The [source guide](../../source-models/rovers/README.md) describes the reference photographs, additional hardware and quality tiers. The drone and soil lab teaching models are procedural. The JPEGs in `rovers/posters/` show the Projects viewer. The transparent WebPs show the vehicles in the picker and archive.
