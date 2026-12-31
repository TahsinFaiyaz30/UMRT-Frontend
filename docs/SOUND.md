# Interaction audio

## Listening perspective

The drive mixes chassis vibration with nearby granular contact. Speed, motor load, terrain and camera position control the mix. During atmospheric entry the listener follows the vehicle. On the surface the listener follows the camera. These are designed sounds for a simulation. No recordings of the six UMRT vehicles were available.

* [NASA’s Sounds of Mars](https://science.nasa.gov/mission/mars-2020-perseverance/sounds-of-mars/) informed the reduction of high frequencies at greater camera distances. The filter is an approximation.
* [InSight's landing sequence](https://www.jpl.nasa.gov/videos/insight-landing-on-mars/) and [NASA's parachute simulation](https://nas.nasa.gov/SC22/research/project10.html) informed the transition from aerodynamic load to inflation, separation, thrusters and contact. The flight audio is reconstructed. [JPL reports that Perseverance did not capture usable microphone data during descent](https://www.jpl.nasa.gov/news/nasas-mars-perseverance-rover-provides-front-row-seat-to-landing-first-audio-recording-of-red-planet/).
* [Research on scraping and rolling contacts](https://mcdermottlab.mit.edu/papers/Agarwal_etal_2021_scraping_rolling_synthesis_DAFx.pdf) informed the separation of speed, contact load and surface texture. The application maps measured motion to samples. The [book foley catalog](https://www.lootaudio.com/product-sounds/books-and-magazines) was a reference for the differences between shelf movement, handling, page turns and closing. No audio was taken from the catalog.
* [NASA’s explanation of ground-penetrating radar](https://science.nasa.gov/blog/searching-for-buried-treasure-on-mars-with-rimfax/) distinguishes the underlying radio signal from audible controls. The game plays one receiver pulse when its scan reaches a sample. This is operator feedback. [NASA sonification examples](https://science.nasa.gov/science-research/astrophysics/data-sonifications/) give more context for turning data into sound.
* [Material’s interaction sound guidance](https://m2.material.io/design/sound/applying-sound-to-ui.html/) and [Apple’s immersive sound design session](https://developer.apple.com/videos/play/wwdc2023/10271/) informed the volume and placement of instrument controls. An intentional selection, changed record or physical stop can produce a sound. Scrolling, hovering, typing and coasting in space stay quiet.

## Sources and edits

The four mono files under `public/sound` are encoded at 48 kHz using LAME VBR quality 0. Original foley generated with Sound supplies the books, woven fabric, paper, switches, latch, small electric mechanisms, loose grains, pressure, parachute, jet and strut. The receiver uses a short synthesized, damped pulse with a switch transient.

Six short contact textures come from [Perseverance's Sol 16 drive](https://science.nasa.gov/resource/sounds-of-perseverance-mars-rover-driving-sol-16-16-minutes/), courtesy of NASA/JPL-Caltech. The field journal links to this recording. We filtered low-frequency drift, persistent tones and the high scratch, then shaped the edges. Cue names describe uses in this simulation. The mechanism behind each recorded noise is uncertain. See [NASA media guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/).

| Surface cue | Start in raw MP3 (s) | End (s) |
| --- | ---: | ---: |
| bumpA | 40.283 | 40.818 |
| bumpB | 515.336 | 515.884 |
| stone | 444.678 | 445.025 |
| tread | 446.085 | 446.370 |
| deck | 77.447 | 77.844 |
| flex | 514.052 | 514.440 |

## Implementation and verification

* `lib/foley.ts` maps times within each decoded sound file. Loops use equal-power crossfades with 48 ms of wrapped audio on either side. One-shots keep their full attacks and decays. Update the map and sound file together when changing a clip's length.
* `lib/sound.ts` owns the context, master filter, compressor, event intervals and source lifetimes. Controls load the panel file. Arrival adds flight and surface. Submissions adds binding. Sound starts enabled unless a visitor muted it. [Browser autoplay restrictions](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay) can defer playback until the first interaction. M and the speaker change the preference. Hiding the tab or starting a film with sound temporarily suspends the effects.
* `lib/motionSound.ts` follows the trajectory and the handoff to terrain. `components/expedition/roverSound.ts` measures wheel and joint motion. `components/submissions/desk.ts` owns contact and hinge timing. The `data-foley` attribute lets a scene handle its own sound instead of the generic button click.
* Run `node --test scripts/test-sound.cjs` to check decoded sample boundaries, pressure, contact, frame-rate independence, collection, scanner range, mute and source cleanup. Listen in a fresh tab, after a mute and after a page change. Check a full landing, ramp departure, turn, scan, pickup and report open/close. Try fast and slow drags. Leave the rover parked to check for lingering sounds.
