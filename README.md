# Most Wanted: Rockport Legends (v2.0 — Rainy Neon Dusk Edition)

Android 3D arcade street racing & police pursuit game inspired by *Need for Speed: Most Wanted* and *Asphalt*, built with a custom zero-dependency **WebGL2 / GLSL ES 3.00 PBR engine**, **Kotlin Android shell**, and a **C++17 2K PBR & 48kHz WAV asset baker**.

## Download Android APK
Grab the compiled, signed **517 MB** APK (including 2K PBR textures, 6-face Rainy Neon Dusk CubeMaps, 2K liveries, and 48kHz stereo WAV racing soundtrack + rain ambience) directly from the **[Releases](../../releases/latest)** page!

* Package: `com.rockport.mostwanted`
* Minimum Android: **Android 7.0 (API 24)** — Target: **Android 15 (API 35)**
* Orientation: Fullscreen Immersive Landscape (OpenGL ES 3.0)

## v2.0 Highlights
* **Rainy Neon Dusk WebGL2 Engine:** 6-face CubeMap reflections, normal/roughness-mapped wet tarmac with animated rain ripples, 9-tap PCF shadows + grounded Contact AO, volumetric headlight beams, red LED taillight ribbons, 3D falling rain streaks, camera lens raindrop refraction, and dual-pass wide HDR Neon Bloom + ACES tone mapping.
* **Smooth Sculpted 3D Cars:** Multi-ring smooth-shaded Bezier/lofted bodywork for 5 playable cars + 3 RPD police units (Cruiser, Heavy Rhino SUV, Federal Interceptor), translucent mirror-Fresnel glass cabins showing rollcage/seats/dashboard, 24-segment rounded wheels with slotted brake rotors & Brembo calipers, and exhaust backfire flames.
* **NFS Most Wanted (2005) Weighty Grip-to-Slide Physics:** True 2D slip-angle velocity vectors, progressive lateral tire grip, 4-wheel spring-damper suspension (squat/dive/roll/rebound), Drift-Exit Boost, Nitrous shockwave, Speedbreaker slow-mo, Dynamic Apex Camera, and optional Manual Gas toggle.
* **Blacklist Career (`#5` → `#1`) & Heat 1–5 Pursuits:** Roadblocks, Rhino SUVs, Spike Strips, collapsible Pursuit Breakers, Hiding Spots, and high-speed Cop Takedowns.

## Build Offline from Source
```bash
./build_apk_offline.sh
```
Compiles `tools/bake_assets.cpp`, bakes the >515 MB high-res PBR & 48kHz WAV packs, and compiles, aligns, signs, and verifies `dist/MostWantedRockport-v2.0.apk`.
