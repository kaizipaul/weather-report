# Photoreal sky: audit, architecture and progress

The goal is a sky that could pass for a camera capture or a modern game sky. It is an
original look, graded toward the Dar es Salaam reference photos.
Stack: three r187, `WebGLRenderer` (WebGL2), hand-written GLSL passes. No R3F, no WebGPU.

## 1. Audit: why the sky looked "CG" (before stage 1)

| Problem | Where | Why it reads as fake |
|---|---|---|
| LDR pipeline | `skyScene.js` renders straight to an RGBA8 target in display space | Nothing can be brighter than white, so the sun, its glare and lightning can't outshine the sky. Highlights clip flat. |
| Hand-picked gradients | `dayTop/dayLow/nightTop`, three golden-hour bands | Colours don't follow the sun's real height. There's no twilight belt, no blue hour and no Earth's shadow, and the bands meet as visible blends. |
| No tone mapping | `grade()` S-curve on clamped values | Highlights clip, with no film-like shoulder or exposure. |
| Painted sun sprite | `core + halo1 + exp()` at a fixed screen spot | Wrong size, never dimmed or reddened by air, and it sinks along a scripted path. |
| Flat 2D clouds | `clouds()`: two fbm layers in screen space | No volume, no self-shadowing, no silver lining. They slide instead of evolving, and their colours are constants. |
| Constant tints | `lit`, `heavy`, `rim`, `fogCol`, `greyLow` are fixed RGB | Fog, cloud and rain don't take the sky's colour, so the lighting is inconsistent. |
| Grid stars | `hash(floor(p*90))` | Uniform density, no magnitudes, a single twinkle. Reads as noise. |
| Procedural moon | fbm "maria" | Plausible from far away, but not the real Moon. |
| Rain/snow | `LineSegments` / `Points`, one flat colour, one alpha | No motion blur, no lighting, hard edges, no depth layers. |
| Theme by dimming | dark theme ×0.6, light theme washed and lifted at night | Changes the sky's physics to suit the UI. Readability belongs to the glass. |
| 8-bit everywhere | sky target and blit | Gradients band, hidden only by the dither. |

Already sound: sine-free hashes, a low-res sky pass at about 20 Hz plus a cheap blit, pausing when hidden, a reduced-motion still frame, a lazy-loaded chunk, easing between cities.

## 2. Architecture

```
src/Components/sky/
  sky.jsx               React glue: weather → params, debug URL, theme
  skyScene.js           owns renderer, loop, passes (shrinks as modules land)
  atmosphere/           ✅ stage 1
    shaders.js          Hillaire 2020 LUTs: transmittance, multi-scatter, sky-view, exposure
    createAtmosphere.js LUT targets, rebuilt only when sun/moon/haze move
    view.js             camera basis, sun/moon directions, p-space projection
  celestial/            sunPosition.js ✅, moonPhase.js ✅; stars, moon texture (stage 4)
  post/                 HDR targets, bloom chain, AgX, LUT grade, dither (stage 2)
  clouds/               runtime Perlin-Worley 3D noise, raymarch, TAA (stage 3)
  fog/                  height fog with sun in-scattering (stage 5)
  precipitation/        instanced rain/snow streaks (stages 6–7)
  weather/              WeatherState, presets, transitions (stage 8)
```

**Render order (target, after stage 3):**
1. LUTs (on change only): transmittance, multi-scatter, sky-view for the sun and the moon, exposure.
2. Clouds: ¼–½ resolution raymarch, half-float, blue-noise jitter, then temporal reprojection.
3. Sky composite (HDR half-float): sky-view radiance + sun disk + moon + stars + clouds + fog.
4. Precipitation in HDR (instanced, depth layers).
5. Post: bloom mip chain, then exposure, then AgX, then 3D LUT grade, then blue-noise dither, then the screen.

**Shared light (one source of truth):** sun and moon directions, the sun's transmittance at the viewer and at cloud height, zenith radiance (ambient), horizon radiance (fog and haze), exposure. These come from the LUTs every frame, and every layer reads them. Nothing has a hard-coded colour.

**Presentation:** the sky updates at 20 Hz now (30 Hz is fine), drops further while the page scrolls, and holds the frame when it's still. The glass blurs every sky update, so this matters more than shader cost.

## 3. Stages

| # | Stage | Status |
|---|---|---|
| 1 | Physical atmosphere + true sun elevation | ✅ done |
| 2 | HDR targets, bloom, AgX in post, 3D LUT grade (bake current grade first), theme as exposure only | next |
| 3 | Volumetric clouds (Nubis-style), storm lightning inside the volume | |
| 4 | Sun limb + god rays; moon texture (NASA LRO, KTX2), real star catalogue, Milky Way, city glow | |
| 5 | Height fog with sun in-scattering | |
| 6 | Rain: instanced streaks, motion blur, 3 layers, lit; optional drops on glass | |
| 7 | Snow: instanced, curl-noise turbulence, near bokeh | |
| 8 | WeatherState, presets, lil-gui, quality tiers, context-loss handling | |

## 4. Stage 1 notes

- **Technique:** Hillaire, *A Scalable and Production Ready Sky and Atmosphere Rendering Technique* (EGSR 2020). It uses a 256×64 transmittance table, a 32×32 multiple-scattering table (the 1/(1−f_ms) series) and a 200×120 sky-view table with horizon-dense rows. Rayleigh + Mie (Cornette–Shanks, g = 0.8) + an ozone tent, with the paper's Earth defaults.
- **Moonlight:** a second sky-view table lit by the moon (strength × phase illumination, boosted like a long exposure), so moonlit nights read blue and new-moon nights stay dark.
- **Night floor:** airglow, plus city sodium/LED glow near the horizon that is stronger under cloud.
- **Sun:** true elevation from latitude, date and solar noon (`celestial/sunPosition.js`). The camera turns to face the sun's azimuth, with the horizon 20% up the screen. The disk is the true 0.53° with limb darkening. A glare term stands in until bloom.
- **Exposure:** a 1×1 pass takes the log-average luminance of the sky hemisphere, targets 0.18, and is capped (`uExpoMax`) so night stays night.
- **Tone mapping:** AgX (Filament/three form, with a punchy look), moved forward from stage 2. ACES's per-channel curve turned sunsets olive by clipping red and green together.
- **Shared light:** clouds, rim light, fog, rain haze and overcast decks all derive from the atmosphere: transmittance at 3 km, zenith and horizon radiance, and light diffused through the deck.
- **Fallback:** without half-float render targets, or with `?sky=low`, the painted sky is compiled instead (`#ifndef PHYSICAL`).
- **Cost:** the tables rebuild only when sun, moon or haze change (about every 5 minutes with fresh data, every sky frame during a city transition). The sky pass adds roughly 8 texture reads per pixel at 0.75× resolution.
- **Debug URL:** `?time=HH:MM&lat=-6.8&weather=1183&moon=0.5&freeze=1&sky=low&grade=0`.

### Known gaps, deferred to their stage
- The sun disk is a few pixels across with no bloom yet (stage 2).
- Below the horizon is a dimmed reflection of the horizon haze, not terrain or sea.
- Light theme still lifts the night sky and dark theme still dims the day (stage 2 makes theme an exposure offset).
- Zenith and horizon radiance are looked up per pixel. They are constant per frame, so they move to uniforms in stage 2.
