# Original UIU rover models

These six team-supplied GLB files are byte-for-byte copies of the uploads. Keep the original filenames, including the spelling of `Yddrasil.glb`. Git LFS applies only to the source GLBs in this directory. The Next.js site serves smaller versions from `public/models/rovers/`.

| Original | Web model | Use |
| --- | --- | --- |
| Aurion.glb | aurion.glb | 2026 rover, arm close-up, sponsor preview and recruitment |
| Axios.glb | axios.glb | 2025 rover |
| Yddrasil.glb | yggdrasil.glb | 2024 rover |
| Telos.glb | telos.glb | 2023 rover with extended arm |
| Telos 2.glb | telos2.glb | TELOS 2 with its own gripper, mast and drive rig |
| Maven.glb | maven.glb | 2022 chassis |

## Rebuild the web versions

After installing project dependencies, run from the repository root.

```sh
git lfs pull --include="source-models/rovers/*.glb"
npm run generate:rovers
```

The script reads all six exports, applies their transforms and levels each vehicle at its wheel contacts. It groups the wheel and arm assemblies by pivot and adds surface finishes and mechanical fittings. Each build writes a full model and a smaller `-lite.glb` variant with the same joint names. Both use Meshopt compression. Intermediate files go to `output/rovers/`. Deploy the files from `public/models/rovers/`. No LFS download is needed for a normal web build.

The larger TELOS 2 source has over three million triangles. The preparation script first indexes that export, then separates the articulated components. TELOS and TELOS 2 are independent models in the drive selector and the Projects rail.

## When a model changes

Review the camera, wheel contact shadows and sponsor panel coordinates in `components/vehicle/`. Check every view on desktop and mobile. The static previews in `public/models/rovers/posters/` are 1100 × 800 renders of the Projects canvas with the interface hidden. Refresh the affected still and metadata in `data/vehicle-posters.json` if its model or framing changes. The two aircraft and laboratory are educational illustrations. The six transparent WebP turntable previews use the same field configurations as the live rigs. Refresh them when the exterior geometry changes. Bump the URL revision in `components/vehicle/rover.ts` after replacing a cached GLB.

## Reference choices

The originals define the chassis and assembly proportions. Field photographs informed AURION’s white treads, open spokes and black deck, AXIOS’s dark six-wheel chassis, YGGDRASIL’s orange wheels, TELOS’s red body and MAVEN’s yellow enclosure. The AURION field and studio photographs show different wheel sets. This version follows the field photographs.

The supplied MAVEN export only covers its chassis. Its arm and payload enclosure are reconstructions. Fasteners, wiring runs, surface finishes and concealed fittings are visual estimates. The game uses the exported jaw geometry with an added sample canister. MAVEN uses its reconstructed gripper. Aurion's existing lens surrounds and the other vehicles' front rails are used as estimated work-light mounts. Steering, suspension, soil response and arm travel approximate field motion. Use the source exports for engineering measurements.
