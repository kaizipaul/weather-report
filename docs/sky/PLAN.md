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
  (fog)                 stage 5 lives in clouds/: the fog and shafts are marched in the cloud pass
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
| 2 | HDR targets, bloom, AgX in post, 3D LUT grade (bake current grade first), theme as exposure only | ✅ done |
| 3 | Volumetric clouds (Nubis-style), storm lightning inside the volume (storms first) | ✅ done |
| 4 | Sun limb + god rays; moon texture (NASA LRO, KTX2), real star catalogue, Milky Way, city glow | ✅ done (volumetric god rays move to 5) |
| 5 | Height fog with sun in-scattering, shadowed by the clouds (volumetric god rays) | ✅ done |
| 6 | Rain: instanced streaks, motion blur, 3 layers, lit; optional drops on glass | next |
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
- **Debug URL:** `?time=HH:MM&lat=-6.8&weather=1183&moon=0.5&freeze=1&sky=low&grade=fn|0`.

### Known gaps, deferred to their stage
- The sun disk is a few pixels across with no bloom yet (stage 2).
- Below the horizon is a dimmed reflection of the horizon haze, not terrain or sea.
- Light theme still lifts the night sky and dark theme still dims the day (stage 2 makes theme an exposure offset).
- Zenith and horizon radiance are looked up per pixel. They are constant per frame, so they move to uniforms in stage 2.

## 5. Stage 2 notes

![Dawn, day, golden hour, moonlit night, overcast, storm, then the UI by day and night](stage2-cycle.png)

- **Pipeline (`post/`):** the sky renders linear HDR into a half-float target. Then bloom, then a composite pass (auto-exposure, AgX, LUT grade, vignette) into an 8-bit target at sky resolution. Last, a full-screen blit adds film grain and a ±½-step dither. The composite runs only when the sky changes; the blit runs every frame and costs one texture read.
- **Bloom:** Jimenez (CoD: Advanced Warfare, 2014). A 13-tap downsample over 5 mips, Karis-averaged on the first so the sun can't flicker, then a 3×3 tent upsample added back up the chain. There is no threshold: the sun's ~15,000× radiance blooms on its own, and everything else blooms in proportion (`uBloom` 0.045).
- **Sun under cloud:** the disk fades with optical depth (`exp(-14·cover²)`), so it glows through thin cloud and is gone under a closed deck.
- **Shared light** (zenith, horizon, sun at 3 km) is computed once per atmosphere update into a 4×1 texture, not per pixel.
- **Theme = exposure only:** dark theme sets `uExpoBias` 0.7 over the same sky and LUTs. Readability belongs to the glass and the text layer.
- **Text on the sky:** every 1.5 s the composite's luminance is read back (5 rows, 45–85% height). It sets `html[data-sky-tone=light|dark]` with hysteresis (0.16 / 0.21). Titles, the bare header and the mobile hero follow it; glass keeps the theme colours. In development, a console warning fires below 4.5:1 (`textTone.js`).
- **LUT check:** at dawn, day and golden hour, the LUT grade (default) matches the function grade (`?grade=fn`) to within 1/255 on 99.9% of pixels, with a maximum of 2/255 on a handful (8-bit storage plus trilinear interpolation).

### Colour grade LUTs: authoring workflow

The grade is five 32³ LUTs in `public/sky/`, stored as 1024×32 PNG strips. Blue runs across the 32 slices, red across each slice and green down. They are applied after tone mapping, to display-referred sRGB.

| Slot | Used when |
|---|---|
| `night` | sun below −10° |
| `dawn` / `golden` | twilight (−4° to 6°), morning and evening |
| `day` | sun above 15° |
| `overcast` | mixed in by `cover × darkness` |

At most two time-of-day LUTs blend at once, and overcast is a third read (3 fetches per pixel).

1. `npm run sky:bake-lut` writes the neutral base grade to `scripts/sky/luts/grade_base.cube` (and seeds all five strips from it).
2. Grab a frame to grade with `?freeze=1&grade=0&time=…`, which gives the tone-mapped image with no grade.
3. In Resolve (or any grader), apply `grade_base.cube`, grade on top, and export a 33- or 32-point `.cube`.
4. `npm run sky:cube-to-strip -- my_golden.cube public/sky/grade_golden.png` converts it. Any cube size is resampled to 32³.
5. Reload. The LUTs load after first paint, and until then the function grade (same look) runs.

## 6. Stage 3 notes: volumetric clouds, storms first

![Storm at noon, storm at dusk, overcast, partly cloudy, lightning by day, a night storm, and the same with lightning](stage3-clouds.png)

- **Noise (`clouds/noise.js`):** two tiling 3D textures generated on the GPU at start-up, one slice per draw (about 100 small draws, once). Shape is 64³: Perlin-Worley in R, Worley fbm at three frequencies in GBA. Detail is 32³ Worley fbm.
- **Shape (`clouds/shaders.js`):** a shell 1.2–10 km up on the curved Earth. A procedural weather map sets coverage, tower height and an anvil field. Following Schneider (Horizon Zero Dawn / Nubis): Perlin-Worley lumps, a height profile with flat bases and domed tops, then detail erosion (wispy at the base, billowing higher up). Towers taper as they climb.
- **Storms:** the deck thickens and varies with `dark` (thin patches glow, thick ones loom), and the base sags and lifts. Cumulonimbus towers reach about 9 km with an anvil sheet at 7.6–9.6 km. A storm is drawn as a front: a dark ceiling overhead that breaks up 9–24 km ahead into a bright gap at the horizon.
- **Light:**
  - Sunlight (or moonlight) through the air comes from the atmosphere's transmittance, and through the cloud from a 6-step march toward the light.
  - Dual-lobe Henyey–Greenstein phase, Wrenninge multiple-scattering octaves, and diffuse transmission 1/(1 + 0.11τ) (thick slab).
  - Skylight from above also diffuses through the cloud. Ground bounce is in the clouds' own shadow (6% under a heavy deck), with the city's amber glow at night.
  - Hillaire's energy-conserving integration.
- **Lightning:** a point of light 3–5 km up inside a tower 8–25 km away, diffused by the cloud, at a new place for each strike (plus the 2D bolt). `?freeze=1&flash=1` holds one for screenshots.
- **Sampling:** coarse steps through clear air. On first contact the march steps back and crosses the cloud's skin in quarter steps; this is what catches the thin sunlit layer under a storm at sunset. Rays near the horizon march up to 70 km in larger steps. The start is jittered per pixel and per frame (animated IGN).
- **Temporal accumulation:** each frame is blended into history at 0.25 (0.8 during a flash), after clamping the history to the frame's 3×3 neighbourhood. A frozen sky accumulates 32 frames up front.
- **Resolution:** clouds render at 0.5× the sky texture (`mid`) or 0.75× with 96 steps (`?sky=high`). `?sky=low` keeps the painted 2D clouds.
- **Exposure:** metering now moves halfway (in log space) from the clear sky's average toward the rendered scene's (a 4×4 log-average of the smallest bloom mip), as a camera meters. Overcast lifts toward mid-grey; a storm stays a stop or so darker than a clear day.
- **Sea:** below the horizon the clouds are reflected along with the sky.
- **Night storms:** at night exposure barely follows the scene, and its cap drops under a heavy deck, so a night storm stays near-black and lightning lights it up.

### Known gaps
- Lit areas still show a faint fine diagonal texture on a frozen frame. In motion, accumulation hides it.
- Cloud bases have no rain shafts or scud yet (stage 6 adds the rain curtain).
- The cloud pass has only been timed under software rendering. It needs profiling on a mid-range phone, which stage 8's quality tiers will handle.

## 7. Stage 4 notes: stars, Milky Way, Moon, sun glow

![Moonless night over Dar es Salaam, the Milky Way's core from the south, a quarter moon](stage4-night.png)

- **Stars:**
  - The Yale Bright Star Catalogue (5th ed., Hoffleit & Warren; public domain) down to magnitude 6: 5,080 stars, packed by `scripts/sky/bake-stars.cjs` into `public/sky/stars.bin` (40 KB, 8 bytes per star).
  - Placed for the city's latitude and local solar time (`celestial/skyOrientation.js`). The sun's hour angle (from solar noon) plus its right ascension gives the local sidereal time. No longitude or time zone is needed, and `?time=` moves the stars too. The sun's declination now comes from the same maths.
  - Coloured by spectral class (O–M), dimmed by airmass, and twinkling most near the horizon.
- **Long-exposure look (by request):** star brightness on a compressed scale (10^(−0.28Δm) instead of 10^(−0.4Δm)), plus a dense field of faint stars beyond the catalogue gathered along the galactic plane.
- **Milky Way:** drawn along the true galactic plane (IAU J2000 rotation). It is brighter and warmer toward the centre in Sagittarius, with fbm star clouds and a dark rift down the middle. Kept bold, by request.
- The stars and Milky Way are drawn into a half-float texture at sky resolution, only when the view or the time moves, then composited behind the air and the clouds.
- **Moon:**
  - NASA SVS CGI Moon Kit (LRO LROC colour mosaic and LOLA elevation, public domain): `public/sky/moon.jpg` (1024×512) and `moon_height.jpg` (512×256). The near side faces us.
  - Lommel–Seeliger shading, the terrain's slopes catching light along the terminator, and earthshine on the night side.
  - Kept larger than life (the true 0.52° would be about 7 px), by request.
- **Sun glow through cloud gaps:** a screen-space pass (after Mitchell, GPU Gems 3). The air close round the sun, weighted by how much light the clouds let through on each line, is smeared outward from the sun. With these soft, half-resolution clouds it reads as a glow more than as distinct beams. Defined beams need the cloud shadows marched through the air itself, which is stage 5.
- Cloud transmittance is squared after the cut-off, so the sun's disk never shows through a cloud as a dot.

### Known gaps
- The Moon is placed for the design, not at its true position among the stars.
- Distinct god-ray beams wait for stage 5 (done there; see section 8).

## 8. Stage 5 notes: fog, the sun through it, god rays

![The sun as a pale coin through fog, golden beams under a low deck in London, sharp rays fanning from the sun behind broken cumulus](stage5-fog-rays.png)

- **Where:** the fog and the shafts are marched in the cloud pass (`clouds/shaders.js`, `fogMarch`), before the clouds and in front of them, so they share its jitter and temporal accumulation. The pass outputs `rgb = fog + fogT · cloudLight` and `a = fogT · cloudT · (1 − dim)`.
- **Fog:**
  - A layer a few hundred metres deep (`uFog · 3 · e^(−h/0.3)`) that rolls in wisps of the cloud noise drifting with the wind. 16 steps, squared spacing (denser near the eye).
  - Lit by the sun through the fog above it (a low sun barely gets in), plus light diffused down through it as through a thin cloud, plus a soft golden forward glow toward the sun. The sky's fill light comes out whiter the thicker the fog.
  - Mist and fog weather now carry thin cloud (cover 0.45 and 0.3), so a fog bank isn't hidden under a deck. Fog's share of the atmosphere LUT haze was cut from 8× to 2×; the march does the rest.
- **The sun through fog:** composited in the sky shader. Its disk takes the thinnest cloud alpha of 5 taps round its centre, with the fog's share divided out (`uFogOd`, the analytic fog depth toward the sun, from JS). In fog it turns into a **pale white coin**: desaturated and capped at 2.2× the fog round it. Behind cloud it fades well before the cloud is opaque (`smoothstep(0.15, 0.6, t)` on top of the cube), so a low sun doesn't show through as a dot.
- **Volumetric shafts:** the air in front (`0.01 + 0.012 · haze`, falling off over 1.5 km) is tested against the clouds above at each step (`sunVisible`: the full cloud shape at three heights, thresholded hard). The sky's haze glow is already in the LUTs as if all the air were sunlit, so:
  - shadowed air **dims** the sky behind it multiplicatively (`dim`, at most 85%). Negative light broke the exposure meter.
  - sunlit air between the shadows adds a forward-scattered **beam** glow, only where cloud breaks the light up, less under a heavy deck.
  - This gives broad, soft shafts, strongest under a low deck at golden hour.
- **Sharp stripes (screen space, after Mitchell):** for crisp rays through broken cloud.
  - A **sun close-up** (`SUNMASK_FRAGMENT`): cloud transmittance over a small window round the sun (half-width 0.22 screen heights; 256² `mid`, 384² `high`). Full detail, 64 steps, no jitter or history, so gaps stay sharp. Rendered only while cloud is about and the sun is up and on or near screen. The cloud shader's shared code is in `CLOUD_COMMON`.
  - The sky shader marches from each pixel toward the sun (32 taps, 48 on `high`) over the hardened occluder (`smoothstep(0.25, 0.75)`; the close-up near the sun, the main cloud texture beyond).
  - **Contrast only:** each line is lit or shaded against the average round the sun (`(ratio − m) · 6`), so the sky's overall brightness is kept. An added glow greyed the whole fan.
  - Only where cloud is **broken** round the sun (`4m(1 − m)` over a ring): a clear sun's glow is in the LUTs, a hidden one casts none. Only on open sky: a cloud near the sun would count itself as the shadow and go muddy. Off in fog.
- Removed: the stage 4 screen-space sun glow (replaced by the above) and the 2D rolling mist on the physical path.

### Known gaps
- Stripes are clearest with the sun partly behind small, broken cloud. Behind a big soft cloud or a deck they are faint, as in life.
- A low sun under an overcast deck (London, 15:20) still reads flat and brown. This predates stage 5.
- The close-up adds one small pass (about 15% of the cloud pass on `mid`). Stage 8's tiers can drop it on low-end phones.


## 9. The land under the sky

- **Where:** `land/shaders.js`. `LAND_COMMON` (the hit test) is shared by the sky shader and the cloud march; `LAND_SHADE` (the look) is the sky shader's. No geometry: everything comes from the view ray.
- **Which:** `land/landKind.js` sorts each city once by its ground height and that of 16 points round it (two rings of 8, 6 and 18 km out), from Open-Meteo's elevation API (Copernicus DEM, sea = 0 m), and keeps the answer on the device:
  - **sea:** 2 or more points read 0 m;
  - **hills:** the land rises and falls 120 m or more;
  - **plain:** otherwise.
  - The viewer's own location is not looked up (it goes to the weather API only). Override with `?land=sea|hills|plain` or the Sky lab's Land switch.
- **Sea:**
  - 9 wave trains (deep-water dispersion, `ω² = g·k`) rolling toward the shore. Short waves cross at wider angles.
  - A wave finer than about four pixels' worth of water is dropped and its slope variance becomes roughness (LEAN-style), so the far sea turns to a sheen with no shimmer. That roughness spreads the sun and moon into glitter paths (Beckmann-like slope distribution).
  - Fresnel reflection of the sky. The clouds' reflection, marched off a flat mirror, is rescaled by each pixel's own Fresnel and rippled by the wave slopes.
  - Whitecaps from about 25 km/h of wind; rain roughens the surface; haze far out.
- **Land:**
  - 4 rows of hills (0.6, 1.8, 5 and 14 km out). Each skyline is folded-ridge noise across the view, measured from straight ahead, so its seam is behind the viewer.
  - Aerial perspective toward the horizon's colour. Mist pools at the foot of each row, cloud shadows drift over, ground is wet in rain and white in snow, and towns light up at night.
  - Flat land keeps the same rows at 45–105 m: tree lines and rises.
  - The cloud march stops at the hills. A texel counts as land only if all of it is, and the sky shader reads the hills' air from the texels below, so no cloud stairs show along a skyline.
- **Not yet:** the painted sky (`low` tier) has no land; the camera faces the sun, not the sea.

## 10. Measuring: the screenshot matrix and GPU time

- **Matrix:** `npm run sky:matrix -- --url http://localhost:5000` (against a served build) renders 31 still frames with the UI hidden into `sky-shots/`, with a `report.md`:
  - noon, golden hour, sunset, −4° and −10° at 6.8° S and 50° N;
  - partly cloudy, cloudy and overcast;
  - drizzle, rain, heavy rain, a storm with a flash, snow, blizzard and fog;
  - new, crescent, quarter and full moons north and south, and a moonlit cloudy night;
  - sea, hills and plain.
- **Options:** `--compare` diffs each frame against `scripts/sky/baselines/` (changed: a mean difference over 3/255, or over 1% of pixels off by more than 24). `--update` makes the new frames the baselines; `--only a,b` and `--tier mid` narrow the run.
- **Baselines** are headless Chromium's software GPU at `lite`, 480×300: compare like with like. Every case is on the March equinox (`?date=2026-03-20`), so frames don't change with the day the matrix runs; crescent moons are shot at 19:30, before they set.
- **GPU time:** with the Sky lab open (or `?perf=1`, logged every 2 s), each pass is timed with WebGL2 timer queries (`perf/gpuTimer.js`) and checked against the briefs' budgets (`perf/budgets.js`):
  - atmosphere tables 0.5 ms; clouds 2 (4 on `high`); sky, night and land 1.7 (2.5); bloom and grade 1.5 (2.5); rain, snow and glass 1 (2).
  - Timer queries exist on desktop Chrome, Edge and Firefox, but not on Safari or most phones (the lab says so).

## 11. The page in the sky's light

- **Rims:** each card and panel has a hairline rim (`skyRim.css`) brightest on the side facing the sun, or the moon once it outshines a set sun.
  - The scene reports the light's place on screen, strength through the cloud and colour (warm at golden hour, cool under the moon) when it moves (`skyLight.js`, `onLight`).
  - `sky.jsx` points each card at it (`--rim-angle`), checked twice a second and on scroll.
  - Lightning flashes the rims (`onFlash`, `--sky-flash`). Hidden in forced-colours mode.
- **Frost:** the glass's blur follows the sky's measured brightness: 16 px in full day to 26 px at night (`frostFor`, `--frost-blur`).
- **Drops keep off text:** the page's cards, panels and headings (with a 12 px margin for text straight on the sky) are drawn small and soft into a mask (`uiRects.js`, `glass.setUi`). Under it the bigger drops and the runners fade to faint specks; they fade rather than thin, so no drop is cut in half.
- The UI SDK's components already take the sky's tint: their tokens (`--ui-background`, `--ui-muted`) point at our tinted surfaces.

## 12. The ten kinds of cloud

`clouds/genus.js` names the WMO genera and picks which a weather brings, by
the hour (`genusFor`): a clear day's few cirrus; partly cloudy as a morning
altocumulus "mackerel sky", afternoon cumulus, cirrus by sunset; cloudy as
stratocumulus; overcast as morning stratus, else altostratus over a broken
deck; mist and drizzle from stratus; rain and snow from nimbostratus; a
coming front as a cirrostratus veil (with the 22° halo) thickening into
altostratus; a storm as cumulonimbus with its anvil's cirrus.

- **Low clouds** stay in the volume march; `flat` lays them out: heaped
  cumulus (deeply carved cauliflower, cells a few km apart, shadows lit
  blue by the sky as in the reference photos), stratocumulus rolls across
  the wind, a smooth, lower stratus sheet.
- **High and mid clouds** are thin sheets at 8.5 and 4.5 km (`sheets()` in
  `clouds/shaders.js`): an optical depth per spot, lit in one go, behind the
  low clouds. Fine patterns fade to their mean far off (no shimmer), and
  stay several pixels wide on small screens.
- Pick one in the Sky lab ("Cloud type") or with `?clouds=cu|sc|st|ns|cb|ac|as|ci|cc|cs`;
  the matrix has a `genus-*` frame for each.

## 13. Print styles: film grain and halftone

Optional print styles (`skyStyle.js`, "Sky style" in the ⋯ menu, or
`?style=film|halftone`). Film: the reference photographs' grain, in two sizes with a
little colour between the layers, a new pattern each frame drawn (still
under reduced motion), over a matte print with lifted blacks
(`FILM_GLSL` in `post/shaders.js`, on both the physical and painted paths).
Kept on the device; clean by default.
Halftone prints the sky in one navy ink on cream paper through a 45°
dot screen (~4.5 CSS px pitch), dot area following lightness, with a
little grain for the paper. Behind the page's text (the same mask the
drops on the glass keep clear of) both styles go smooth: an even tone as
light as the scene was, so the text colour chosen for it still holds.
Its two inks follow the weather (`post/inkPalette.js`, eased with the
sky): navy on cream on a clear day, sepia on warm paper at sunrise and
sunset, graphite under a storm, slate in rain, steel blue on white in
snow, soft grey in fog, indigo on silver at night.

## 14. The moon through air and cloud

On top of the moon's phase-true light and eye glare (`skyScene.js`, after
the clouds), what lies in front of it shapes its light, by how much of the
moon gets through (the cloud texture's transmittance at the moon) and what
the cloud is made of (`uMoonIce`, `uMoonWater` from the genera):

- **Aureole**: a soft glow a few moon-widths wide, from haze and from thin
  cloud of any kind (strongest at about half the light through).
- **Corona**: water droplets (altocumulus, altostratus, thin cumulus
  edges) diffract an Airy pattern per colour: a bluish-white core, a
  red-brown ring, two or three rings at most; pale, as colour fades in
  moonlight. Drawn to the moon's (enlarged) size.
- **22° halo**: ice (cirrostratus) refracts a ring at its true 22°, nearly
  white with a faint warm inner edge, and a glow inside it.
- **Bright patch**: behind a thick deck the moon is gone but its light,
  diffused, glows broad, soft and colourless through the cloud.

All scale with the phase (a quarter moon's halo is faint, as it is).
Matrix: `moon-halo`, `moon-corona`, `moon-behind`.

## 15. Moonlight, afterglow, and cumulus built as it grows

- **Moonlight to scale**: its strength follows the moon's magnitude law
  (`moonBrightness` in `celestial/moonPhase.js`: a quarter gives a tenth of
  full), and a full moon outshines the airglow some 25-fold, as it does:
  moonlit cloud tops, a moon path on the sea; a new moon leaves the night
  to the airglow.
- **Sunlight by height**: each cloud sample, and each high or mid sheet,
  is lit by the sun as seen from where it is (`lightAt` in
  `clouds/shaders.js`, from the transmittance LUT along the planet's
  curve). Cirrus stays pink a few minutes after the low clouds have gone
  grey; clouds toward the sunset keep their light longest.
- **Cumulus built as it grows** (after a note on how such clouds are made):
  bubbles big and sparse at the base, small and packed at the top; density
  high at each bubble's skin and thinner inside, so edges catch the light
  crisply; and crevices (where the heap was carved away) shaded from the
  sky by the bulges round them. Decks and storms are unchanged.

## 16. The land, blocked in like a painting

Bare land only (no grass blades, no trees): form, colour and air.

- **Shape per pixel.** Each row of hills is a face leaning back, turned by
  its own skyline near the crest and folded into spurs and gullies lower
  down, so a low sun lights one flank and leaves the other dark. The fields
  in front swell gently.
- **Colour.** Tawny gold and olive grassland, darker scrub and greener
  gullies; the far range bare grey-brown rock. Snow lies on the gentle
  ground and in gullies, not on steep crests.
- **Air.** Blue scattered in, red let through, so far ranges go blue and pale
  (grey in grey weather).
- **Low sun behind the hills.** The air in front of a ridge lies in its
  shadow, so the hills stand dark against the glow instead of dissolving
  into it; light spills only as a thin rim along the crests nearest the sun.
- **Plains.** Broad low rises and a far low ridge, not a cut-out tree line.
- **Where land meets sky.** The skyline is antialiased analytically (how
  far under the crest a pixel lies, in pixels). The coarser cloud texture
  is upsampled depth-aware: a pixel reads only texels on its own side of
  the skyline, and an edge pixel reads both by its coverage, so no bright
  notches of the hills' air cut into the clouds and no cloud spills onto
  the hills.

## 17. Clouds and the land

The land reads the clouds' own weather map (clouds/weatherMap.js, the same
uniforms as the march), so what happens on the hills is the sky overhead:

- **Cloud shadows** are the clouds' real shadows: from each spot, follow
  the light up to the clouds' middle and read how much cloud is there
  (long and slanting at golden hour). Altostratus and cirrostratus dim it
  evenly.
- **Overcast light**: under cloud the land is lit by the deck's grey glow
  from everywhere, softly, not darkened by a blue sky that isn't there.
- **Peaks in the cloud**: land above the cloud base is lost in it where
  there is cloud, its edge ragged. Under a closed deck the cloud hangs
  lower on the hills than over the plain (air pushed up the slopes cools
  and condenses), so stratus swallows the ridges.
- **No double haze**: in front of the hills the cloud pass gives only real
  fog. Its shafts and shadowed-air dimming belong to the open sky; reckoned
  per texel to whichever row of hills its edge met, they jumped from row to
  row as dark dashes along the crests.
- **Gullies** fan out and multiply down the slopes, broken by benches, so
  they no longer run in even vertical bands.

## 18. Rain that catches the light

After Garg & Nayar, *Photorealistic rendering of rain streaks* (2006): a
falling drop is a ball lens that gathers light from nearly the whole scene.

- **Lit from behind it glows.** Light behind a drop is bent through it
  toward the eye (a strong forward lobe): rain falling in front of a low
  sun, the moon or a street lamp shines, brightest down each streak's core;
  lit from the front it shows only a faint reflection. Through a closed
  deck there is no sun to light it.
- **Beads.** A falling drop wobbles, so its streak brightens and dims in
  beads along its length (big drops slower).
- **Street lamps.** At night, the drops near by glow warm from below.
- **Drops on the glass are fisheyes.** A bead on the pane holds a tiny,
  sharp, upside-down picture of the whole scene: straight through at its
  centre, sweeping far off toward its rim (the bend grows with the
  surface's slope), its colours parting a little at the edge.

## 19. Beams over the hills

The cloud pass knows the hills' shadow in the air: from each point along
a view ray, follow the light back to each ring of hills and see whether
its crest stands above the light there. So a low sun behind the hills
leaves the air in front in shadow and streams out between the peaks and
through the gaps in the cloud, in beams across the land as well as the
sky. Over land, only a share of the beams' glow is added (the land's own
air already holds the haze's even glow), and a land pixel reads air only
from a cloud texel marched to its own row of hills. On the skyline's
antialiased edge, the land and the sky each take their own clouds before
they are blended, and a sky pixel never blends in a texel that holds only
the hills' air.

## 20. The ground at our feet

- **One ground.** The open ground and the hills share one surface: rolling
  swells at three scales, each dropped as it grows finer than a pixel
  (filtered by how much ground a pixel spans, so the distance never
  shimmers). A hill's foot eases into the ground in front of it (measured
  against that crest's own height, so at the foot the blend is complete);
  a plain's rises are only gentler ground. The mist a row of hills stands
  in spreads over the ground nearing it.
- **Patterns up the slope.** A face's patterns vary up the slope as well as
  along it (the ground climbs away to the crest), so no vertical stripes.
- **Colour by distance.** Greener, denser grass at our feet, the gold
  opening out with distance; close by, a fine mottle of tufts and bare
  patches. Beyond ~1 km, a patchwork of plots (stubble, green crop,
  pasture, turned earth), strongest on a plain, averaging out far off.
- **Grass without blades.** Looking toward a low sun, light comes through
  the grass (a warm glow); with the sun behind us, a bright hot spot where
  every blade hides its own shadow.

## 21. Weather in the controls

The page's glass now carries the weather, as the sky behind it does.

- **Wind sheen.** A soft diagonal band of the sky's light (`--sky-light-color`) sweeps across every card and panel. The sweep repeats every 26 s in a calm and every 5 s in a gale. It moves the way the wind blows across the screen (`data-sky-wind`). Its brightness follows `--sky-light`, so a dull day gives only a faint glint. After each gust the glass rests until the next one.
- **Condensation.** On a humid day (the same fog that mists the window, `glassFog.js`), fine beads gather on the cards. They come from a seeded random SVG tile (`dewTile`), so they are scattered rather than gridded, the same every visit. They sit in a little mist that is thicker toward the bottom edge, and thin out up the card so the text stays clear.
- **Scrubber sky band.** The scrubber's rail shows the sky's colour through the day ahead (`skyBand.js`): night's deep blue, the violet and orange either side of sunrise and sunset, the golden hour, the day's blue. Each half hour is greyed by its cloud, cooled by its rain and paled by its fog or snow.
- **Low-power devices.** On the `low` and `lite` tiers (`data-sky-tier`), and with reduced motion, the sheen stays still and costs nothing. Beads and band are static by nature. Forced colours hides the layer.

Properties are set by `skyWeatherUi.js`, styled in `skyWeather.css`, and cleared when the sky stops.

## 22. Wind in the grass

Gusts run across the fields and the lower slopes as waves, shading only (no blades), in `landColor` (land/shaders.js).

- **What it is.** Where a gust presses the grass over, the blades lean and show their paler sides, so a lighter, silvery band runs downwind. Such bands are sharp at the front and trail off behind. The leaning grass also catches more of the sun behind it (the sheen rises with `bend`).
- **From the weather data** (`land/grassWind.js`, fed in `skyScene.js` each frame):
  - *how hard:* the city's mean wind (m/s) on a gentle curve. Calm leaves the field still, a 2–3 m/s breeze stirs it faintly, and 12 m/s and up is full.
  - *how often:* gust patches cross the field as each gust comes through (`gustAt`, the same swell that drives the rain). How many cross depends on how gusty the day is (gusts over the mean wind): a gusty day sends patch after patch, a steady one fewer, and a lull leaves only the odd one.
  - *which way:* the wind's real direction over the ground (its share across the screen and away from us), at the wind's own speed.
  - *with no wind data:* a guess from the weather (about 2–3 m/s), so the default is subtle, occasional gusts.
- **How it moves.** A steady wind ripples the whole field faintly. Gust patches are broad and wider across the wind than along it, with crests across the wind inside them: a ramp in phase, plus a finer ripple.
- **How far.** The fine waves fade out where a pixel spans them (`fp` over 4–30 m), and the broad patches carry on to about 250 m a pixel. Beyond that, a field averages out to its own colour, and the darker grass between the gusts keeps its average brightness.
- **Where.** Never on rock; it fades under snow. On the static tiers the sky holds still, so the grass does too.

## 23. Frost on the glass

The window ices over when its glass falls below freezing with moisture in the air to freeze onto it (`glassFrost.js`, drawn in `precipitation/glass.js`).

- **When.** The glass runs colder than the air on a clear, still night, because it loses its heat to the open sky: up to 3.5 °C colder, a quarter of that by day, none in wind or under cloud (`glassTemp`). It frosts from 1 °C at the glass down, heavier the damper the air. In deep cold (from −6 °C) the room's own moisture freezes on the inside of the pane, however dry the air outside. With no temperature data there is no frost.
- **How it grows.** Inward from the frame, where the glass is coldest: the edges first, then the corners, reaching up to about 40% of the screen in. It grows in over seconds (a still frame shows it grown). It grows as fern frost does: straight spines pointing in toward the warmer middle, thick at the root and tapering, with fine barbs off both sides at 60° (ice's hexagonal habit). Feathers come in three sizes: big near the frame, fine further in, and tiny ones in the white crust along the frame. The edge is ragged, with feathers reaching out past the glaze.
- **From photographs of window frost.** Frost on a pane grows three ways at once, and the shader draws all three:
  - *hoar:* fine, sandy, granular ice, dense in a crust by the frame (grain on turned grids, so no grid shows);
  - *starbursts:* serrated feathers radiating out of it from where the frost first took hold, seven to eleven arms each of its own length, many round a frozen droplet (a small matte dome), with pockets of clear glass between them. Barbs are packed close, each its own length, with finer teeth between, so a frond's edge is serrated, not combed;
  - *lace:* at the front, small six-armed dendrites packed in clumps, lopsided (every arm its own length, the odd one stunted), filled near the heart, thinning out to the holes of a lace as the frost ends, never out on clear glass.

  Smaller feathers still grow straight in from the frame.
- **Lace or starbursts, by the cold** (`frostStyle`). The colder the glass, the faster vapour freezes onto the few places it first takes hold (a frozen droplet, a scratch), and long feathers race out from them. In a milder frost crystals start everywhere at once and stay small. So a day of light snow just below freezing (down to −8 °C) frosts as lace, packed through the frost and densest by the frame, with only the odd small starburst. Extreme cold (−20 °C and below) frosts as starbursts with lace only in a band at the front. Between the two, a blend.
- **Feathers and mist, one field.** The crisp ice is not drawn over a haze. Each feather brings a halo of frost: a soft falloff round its spine, and a patchy fur of tiny crystals in the barbed zone either side. The misty ice *is* those halos, gathered along the feathers and thinner between them, thickening to a grainy crust by the frame. Its growing edge is pushed out along the halos, so the glaze ends in feather shapes. The crisp ice shows only where the mist is thin enough to see it: it sinks into the crust by the frame, stands clear in the middle band, and erodes into mist toward its tips at the front. That erosion runs against noise, so a tip frays rather than ends (the VFX dissolve technique: a soft mask with a crisp edge riding the same threshold). The density is shaded as relief toward the light (screen-space derivatives), so a feather reads as a ridge of ice standing in the frost.
- **Creeping in.** The pane starts clear and the frost creeps in at the pace the local air sets (`frostPace`): faster the further the glass is below freezing and the damper the air. It is paced to be watched: a damp hard frost grows two thirds of the way in about 8 s (most of it within 20 s), a frosty morning in about 15 s, a clear night just above freezing in about 25 s, and a dry or marginal frost in up to 40 s. It melts back steadily (15 s) when the sun climbs or the city changes to a warmer one. Each feather grows out from its root as the front passes it, to its own length, its tip tapering where it is still growing. The first thin rim is ragged at its own scale: patches along the frame, not a smooth line. With reduced motion, or in a still frame, it shows as it stands, grown.
- **Following the light.** The sun shining on the glass warms it: the frost thins and pulls back round the sun, and a higher sun clears more of the pane. Ice scatters light, so the frost glows warm near the sun. At night the city's lights blur through it, and the odd facet glints.
- **Text.** Kept lighter over the page's cards and headings.
- **Phones.** Its reach is measured against the screen's shorter side, so on a phone held upright the frost from either edge still leaves the middle clear.
- **At night.** It is lit from the room, as window frost is: a pale glow against the dark, the feathers catching it most. Without that, deep-cold frost (Yakutsk at −27 °C, checked live) all but vanished into the night.
- **Cost.** The frost's shape (density, crisp ice, droplets) is drawn into its own full-resolution texture only when it changes: when it has grown or melted a hair, the sun has moved across it, or the screen has changed. A settled frost costs one texture read a pixel, not the couple of hundred noise lookups its crystals take. The glass pass is skipped altogether without rain, mist or frost.

## 24. Cumulus from photographs

Refined against photographs of fair-weather cumulus over meadows and a golden-hour congestus.
- **Shape.** Fair-weather heaps stand about a kilometre tall; the strongest cells build into congestus towers of 3–4 km. Their sides draw in toward the top, so each heap is a dome that breaks into lobes, not a flat-topped pancake.
- **Shading.** Less of the even, fully diffused glow and darker folds between the lobes, so each billow has a lit side and a shaded crease (the cauliflower).
- **Note: a reverse-angle camera.** The view always faces the sun (atmosphere/view.js), so at golden hour the clouds are seen backlit: dark shapes with bright rims. The warm, front-lit towers of the photographs (sun behind the viewer) need a camera that can turn away from the sun. To do: a reverse angle, by choice or for moments such as golden hour, which would also bring back rainbows, dropped for the same reason.

## 25. Vegetation

Started from the same meadow photographs: cypresses on the crest, hedgerows, wildflowers in the grass. Still analytic: no geometry.
- **Trees on the skyline.** On the two nearest rows, trees stand on the crest: round broadleaf crowns (12–18 m across) in groves and hedgerows, and cypress spires (up to 23 m) dotted among them and alone between. They are part of the row's skyline, so the clouds stop at them, the sun's beams stream between them and the skyline's edge is antialiased as the hills' is. Each crown is dark foliage, cypress darker and bluer, shaded as a rounded form (lit on the sun's side) with clumps of leaves where a pixel can hold them.
- **Wildflowers.** Drifts of poppies, daisies and a little pink and yellow in the greener grass at our feet: each flower a speck where a pixel holds it, further off only their tint. None under snow, nor in the farmed plots.
- **Woods on the hills.** On hills, no cypresses (a spire beside a 300 m ridge turns the hill into a toy): the crests carry a low, lumpy wooded fringe about half the height, and woods spread down the faces, gathering in the gullies and on the lower slopes, thinning on the dry ground above, none on bare rock, and over the hilltops where the crest is wooded, so the crest and the slopes are one forest. Close by, a canopy of scattered crowns of mixed sizes, each lit on the sun's side; further off, the canopy's darker tone.
- **Hedgerows and gates.** On the plain, low lumpy hedgerows (3–6 m) run along the rises for a few hundred metres, broken every 150 m or so by a gate 6–10 m wide, and by half the gates a tree left standing at the field's corner, mostly round, now and then a cypress.
- **Edges.** A tree's sides are smoothed by their distance square to the outline (against the sky), and its foot blends into the slope below over a pixel: that edge is land against land, which the skyline's smoothing never sees, and at the sky's render scale it stepped like stairs. Along the skyline the clouds' coarse texture is read from the four texels bilinear filtering would blend, keeping only those on the pixel's own side of the skyline: no stairs, nothing across the edge.
- **The season.** land/season.js: how green the grass is and how much is in flower, from the latitude, the date and the humidity. Temperate grass green through summer, dormant in winter; Mediterranean green with the winter rains, gold in the dry summer, flowering in spring; tropical green in the wet, gold in the dry. The south half a year on.
- **Tussocks.** The grass at our feet in clumps half a metre across, each a little mound lit on the sun's side with its foot in shadow, some yellowing, some blue-green, their tops pale with seed heads in a dry season; their average is the grass beyond, so there is no seam where they fade out.
- **The eye stays at 25 m.** Decided: no standing-height camera. Grass and flowers are drawn as they read from there (tussocks, specks of colour), not blade by blade.
- **Direction.** The vegetation follows the area's own weather and season, and is refined that way. Next: snowfall on the plains and the hillsides (snow lying on the fields, the woods and the hedgerows, by how cold and how long it has snowed).

## 26. Snow on the land

- **Built up over time.** land/snowCover.js reads, for a saved city, Open-Meteo's modelled snow depth on the ground (which carries every snowfall and thaw of the past days), the snow fallen in the last 24 hours and the temperature now; rechecked every half hour. The viewer's own location is never sent. Without data, today's snowfall alone.
- **On the ground.** A dusting whitens it evenly with the grass showing through; drifts then fill the gullies and gentle ground; at ten centimetres it is white over, only steep crests and bare rock dark.
- **A thaw.** Above freezing it breaks into grey, wet patches, the slopes facing the sun bare first.
- **On the trees.** Only fresh snow (the last day's) sits on the tops of the crowns; older snow has slid off or melted. Where it has built up deep (past ~30 cm) the trees and hedgerows stay dark even after fresh snow: lines and blocks drawn across the white.
- **Drifts.** Where it has built up deep (15–50 cm), the wind banks the snow against the hedgerows: their foot buried in a lumpy bank up to ~1.6 m high, wavy along the hedge.
- **Alpenglow.** The land takes the sun's light through the air above it, from its own height: a low sun is redder in the valleys than on the heights, and once it has set for us the high slopes still catch it, rose and orange, for a few minutes. Snow shows it best. (Facing the sun, as the camera does, the slopes turned toward it are lit from behind; the full effect, on the peaks opposite the sun, waits for the reverse-angle camera.)
- **The most packed.** Past ~60 cm and fully by 2 m (a mountain winter) the land is buried and reshaped: small folds smoothed over and the gullies drifted in, bare rock mostly covered, the hedgerows buried to their tops (a broken dark line), every tree standing in a bank, the open snow carved by the wind into ridges, and on the hills' crests cornices: a bright lip of snow built out over the lee side with a thin band of shadow under it.
- **Blue in the shadows.** Snow in shadow is lit by the sky alone and takes its blue; in a hard, dry cold (−5 to −25 °C) a deeper, crisper blue. By moonlight it is a faint cold blue, as a night photograph shows it (chosen over the silver-grey the eye sees; ?moonsnow=silver), and it shines: a soft gloss where a slope mirrors the moon toward us, and glints off the ice crystals, specks close by (a few twinkling slowly), an even shimmer further off.
- **Glints.** One screen pixel each (the camera never moves, so they stay put on the snow), about one in 170 near pixels, fading out by about a kilometre (judged by the pixel's width across the view, not its stretched depth along flat ground). The brightest swell and fade over a few seconds.
- **Snowbound woods.** Deep snow lies white between the trunks: gaps close by, a pale share of the canopy's tone far off. The crowns stay dark but blur into one canopy, so a wooded hill still reads as snowbound.
- **Midday contrast.** White snow is drawn by its relief, not its colour: under deep snow the flat ground is tilted by broad drifts (tens of metres) and, close by, the wind's sastrugi, so a low sun gives each a bright side and a blue one. Not on the hills' faces: their ground coordinates stretch up the slope, and any ground pattern there (drifts, ripples, mottle, the benches under deep snow) draws contour lines round the hill.
- **Blizzard.** Flakes follow the wind as the rain does: across the screen and toward or away from the camera (each wrapping through its depth layer, faded at the ends), with the gusts; in a gale (4–16 m/s) they streak along its slant. How much sun shows through is the cloud cover's, as for any weather.

### Where the snow rendering stands

Built and seen in renders: buildup from the weather data, thaw, dark trees under a deep buildup, hedgerow drifts, alpenglow, the most packed (plain and hills), faint-blue moonlight with gloss and glints, snowbound woods, midday relief on the flat, the blizzard's wind.

Open:
- **Contour stripes on the near-left hill** under deep snow (land=hills, snowdepth=2, noon and moonlight). Not the sastrugi ripples, the drift relief, the mottle or the benches: removing each changed nothing. Likely in the face's shape itself (spurs, or the face normal's rise), hidden by grass and shown up by white. Next: render the same hill in summer and compare line for line.
- **Blizzard:** the nearest out-of-focus flakes streak as flat dashes; they should be soft smudges (snow.js: scale the gale's streak down by the flake's blur).
- **Twinkle and toward/away motion** only show live (test frames freeze time); worth a short recording once.
- Not yet rendered: the extreme-snow plain at noon after the relief was steepened (7658680), and a blizzard over the plain.

## 27. Flora by climate

The same plain and hills, dressed by their climate and season instead of a scene per region. land/flora.js gives, from the latitude and the date (later the city's own climate record, see below): the conifers' share, a Mediterranean land, a savanna, the broadleaves' autumn (turn, bare) and the climate's wetness. Debug: ?flora=boreal|temperate|med|savanna, ?turn=, ?bare=, ?wet=.
- **Scrub.** Gorse, broom, heather, bramble, juniper, maquis and savanna olive: on the hills between the woods and the grass, on the plain along the field margins and alone in the meadow. On open ground each bush is laid out in rings round the eye, so it stands upright from a fixed camera instead of lying flat on the ground.
- **Kinds of tree.** Skyline trees by kind: broadleaf, cypress, black spruce (a stepped spire), flat-top (stone pine, umbrella thorn) and baobab. A wooded crest is one canopy roof (a saw of spires in a conifer forest), not a row of domes.
- **Autumn.** Broadleaves turn gold, orange, rust and red from mid-September, fall through November and stay bare until April; the Mediterranean's are evergreen, the tropics' have no autumn, and in the boreal forest only the aspens and birches turn (gold).
- **Wet and dry.** A dry climate: paler, thinner grass, bare ground, more scrub and less wood; a wet one: lusher grass, fuller woods.
- **Savanna** (built from a photograph of umbrella thorns over golden grass):
  - Umbrella thorns stand in the grass at our feet, laid out in rings like the bushes: twice as wide as tall, a trunk a third of the way up, then three or four limbs bowing out to a flat, slightly domed canopy with a drooping rim, some in two tiers. Loose groups with open grass between, thick along the watercourses (bands of greener grass across the view).
  - On the skyline they match those on the grass in size (5–8 m), canopy and colour, lit from above. Between their limbs: the ground at their foot where land lies behind (the plain or a hill), the sky only on the skyline itself.
  - Baobabs, lone giants: at most one to a block of a dozen tree spots, the thorn cleared round it. 11–17 m (twice an acacia), a fluted grey-brown trunk 4–6 m through, round-shaded, limbs reaching out then up and forking into a crown two or three times the trunk's width; bare in the dry season, a full crown of leaves in the rains.
  - On hillsides: thorns scattered up the slopes (thicker in the gullies, thinning toward the tops), a lone baobab among them now and then, laid out on the face as we see it so each stands upright on any slope; no forest under them, the scrub thin.
  - The seasons: the rains follow the sun overhead (land/season.js), twice a year near the equator (March–May, October–December), once nearer the tropics (the Sahel's July–September), the day's humidity a nudge. In the rains the grass, the low rises and the canopies green, the acacias deeper and fuller; in the dry season the canopies thin and grey-olive, the grass golden.

Next: the climate from the city's own record (Open-Meteo's archive: twelve months of temperature and rain, soil moisture) in place of the latitude, for saved cities only; never the viewer's own location.

## 28. The land scenes: paused, and where they stand

The land and water are on hold while the sky is fine-tuned for release. The app ships the sky alone: the `skyScene` setting (`sky` | `land`, src/lib/settings.js) defaults to `sky`, which raises the camera so the horizon sits just under the screen (atmosphere/view.js, `SKY_ONLY_NDC`), and no land is drawn. The land is still all there behind Sky lab: Scene → *Sky and land* (tagged Experimental), then City · Sea · Hills · Plain. For screenshots, `?scene=land` or any `?land=` shows it.

### Built, and seen in renders

- **The boreal north** (a mix of the Finnish forest and the Canadian Shield, `?flora=boreal` or ~55° and up):
  - *Plain.* Open mire (moss, heath, lichen, pools, cotton grass), closing to forest at its edges. Upright trees at true scale out to the near distance, laid out in rings round the eye, each with its shadow: black spruce (stepped spires), Scots pine (orange stem, ragged crown, stunted on the wet moss), birch (white stem, airy crown) and larch.
  - *Hills.* Shield granite and bare fell tops; face woods clumped with deciduous stands, upright trees on the nearer rows.
  - *Skyline.* The plain's rises carry the forest's roof, serrated with spires, stands of different ages, gaps and the odd tall pine; on the hills the groves keep to their own and the fells stay bare.
- **Larches** (§27's flora): broad, open cones of level boughs. Bright green in summer, gold about 12 days after the birches, then a bare grey-brown cone. In loose stands of their own among the spruce, on the plain and the hills. They don't carry the spruce's winter snow.
- **Autumn by latitude.** Further north, autumn comes earlier and spring later, 2 days per degree past 50°: at 62° the birches are gold by early September and bare by mid-October (`leafYear`, land/flora.js).
- **Lakes.** Sparse dark lakes, a few in the foreground and one guaranteed near the eye. Ragged, domain-warped shores with boulders, reed and shrub at the edge. No tree stands with its foot in the water. The water mirrors the sky, with a dark band under the far shore, the near treeline mirrored, and glints.
- **Lake ice** (land/lakeIce.js). After a spell of cold, not one cold morning. The ice grows out from the shore: first a fringe with a grey thin edge and a white frill, the middle still open; then the whole lake. Black ice with cracks and bubbles. A dusting is blown into streaks with black ice between, and deep snow covers it.
- **Winter.** Snow on the boreal land (tykky clumps on the spruce, bare twigs on the birches, tree shadows on the snow), snowfall, and the aurora. The aurora only shows once the sun is 2–10° under the horizon, never over a sunlit land.
- **Blowing snow.** A ground blizzard under a clear sky, a low drifting layer from about 9 m/s over lying snow, with the tall treetops standing out of it. The forest breaks the wind: the drift is about 65% thinner over wooded ground than over the open bog, the lakes and the fells (`gShelter`, land/shaders.js, applied in skyScene.js's composite).

### Open (in the order to pick them up)

1. **The seam with the sky.** Inspected at 3× zoom and sound: the composite reads the cloud texture on each pixel's own side of the skyline. One look still fools the eye: a distant fell top under overcast hazes to almost the horizon sky's own tone and reads as a gap in the land. Give the far fells some mottle (rock and lichen) that survives the haze.
2. **Ice streaks** are blotchy; they should run with the wind, as long ridges (sastrugi).
3. **Forest shelter** is in but unproven: the blizzard frames were too even to judge it. Render one over a plain with an open bog beside a wood.
4. **From §26:** the contour stripes on the near-left hill under deep snow, and the out-of-focus blizzard flakes that streak as dashes instead of smudges.
5. **The climate from the city's own record** (§27's next step), for saved cities only.
6. **The cheapest tier** (`low`, the painted sky) has its own fixed horizon, so *Sky only* doesn't raise it there. Unchecked.

### Rendering the land while it's paused

The physical sky compiles for about 6 minutes in headless Chromium's software GPU. Swapping scenes on an already loaded page takes 12 s to 3 min: sky.jsx re-reads its debug URL on `popstate`, so a script can `history.pushState` a new query and dispatch `popstate` instead of reloading. Changing the snow costs the most, since it rebuilds more. `DRAFT=1` at 640×360 for quick looks.

Useful queries (all with `freeze=1&sky=mid`):
- Gold larches: `lat=62&date=2026-10-03&weather=1003&time=12:00&land=plain`
- Hills: the same with `land=hills`
- Dusted ice: `lat=62&date=2026-12-10&weather=1003&land=plain&snowdepth=0.01&temp=-12`
- Ground blizzard: `lat=62&date=2026-01-20&weather=1003&land=plain&snowdepth=0.3&snowfresh=20&temp=-15&wind=55&gust=80`
- Aurora night: `lat=62&date=2026-10-03&weather=1000&time=21:30&land=plain`

`snowdepth` is in metres (0.01 is a dusting).

## 29. Clouds, beams and motion: the refinement pass

A pass over every cloud genus, frames rendered at fixed sun heights (`?sun=`, degrees) and checked against the c0 audit set. Clouds in clouds/shaders.js, the beams in skyScene.js's composite.

### Fixed

- **The arc round a low sun.** The screen-space beams marched toward the sun, but only 1.1 screen heights' worth; pixels further out stopped short of it, and the change drew a hard circle round the sun. They now always march all the way, and fade out smoothly from 0.6 to 1.5 screen heights away.
- **Beams in a high sun.** Seen in motion only: a cloud edge crossing a sun 45° up threw a stiff, bright fan. Beams are a low sun's (its light crosses many km of hazy air): at full strength below ~9°, a quarter of it from ~37° up. Their brightest stripes are capped too (1.8, was 3).

### Cloud genera

- **Stratocumulus** breaks into cells along its rolls (a Worley field across and along the wind), with slots of sky between them. A cell's thickness follows its lump (0.3–1.7×), so thick hearts go dark and thin rims shine. Each cell is half a cumulus: smaller bubbles on its top, its crisp skin, a little more carving. It no longer looks moulded.
- **Deck bases** (stratocumulus, stratus, nimbostratus) hang in shallow lumps a km or two across, lower under rain (scud), instead of a flat ceiling. Stratus and rain sheets keep their thickness swings gentle, or thin spots show as bright specks.
- **Cumulonimbus**: its base hangs in the same lumps, deeper (up to ±0.45 km), and the lowest ones read darker (`gLump`, `hang`): they see less of the bright horizon. A dark lid is now a base with relief.
- **Lit from below through the deck**: under a deck or storm, the light that reaches its base is what came through it, `exp(-0.035 τ)` instead of `1/(1 + 0.08 τ)`. Thick hearts go much darker than thin rims, which is the relief of a grey sky.
- **Altocumulus** cloudlets are lumps, not paint: a step toward the sun across the sheet finds how much cloudlet lies between, so each has a lit side and a grey one.

### Light

- **Silver lining**: a narrow third phase lobe (g 0.95, weight 0.04), the droplets' diffraction peak, in the first (single-scattered) octave only. It lights thin backlit edges, not the body.
- **Sunsets**: the lumpy deck bases catch a sun just under the horizon, lit pink from below. Plain twilight skies were already right and are unchanged.

### Motion

- **Boiling tops**: the detail noise rises through the cloud, fastest in a growing heap's top (0.03 km/s), slow in a deck (0.006). Edges reshape as the cloud drifts instead of sliding by rigidly.
- **Wind shear**: wind grows 12% per km of height, so towers lean downwind and their shapes shear.
- High (2.5×) and mid (1.6×) sheets already ran faster than the low clouds.

### Debug

- `?rays=0` turns the screen-space beams off, to compare.
- With `?freeze=1`, `window.skyStep(seconds, passes)` sets the clock and draws one frame. It is how the time-lapse clips were made: `mv.js` (in the session scratchpad) steps 48 frames 2 s apart, then ffmpeg (12 fps, blended to 24).

### Still weak

- Stratocumulus is softer than cumulus; its edges could carry finer wisps.
- The motion is only seen in time-lapse; at real speed the boiling is untested.

## 30. The night sky: stars, the Milky Way, moonlight

An audit of moonlit, moonless and cloudy nights (`?moon=` 0–0.5, `?time=`), then fixes. The view always faces the sun's azimuth, so on a July midnight it looks north-northwest and the Milky Way is out of frame; in October at 21:00 the band crosses the view (galactic centre to the southwest). Use `lat=40&date=2026-10-15&time=21:00&moon=0` to see it.

### Audit

- **Strong:** the moon itself (LRO albedo and relief, Lommel–Seeliger, earthshine on a crescent), its aureole, the corona, the patch behind a deck, the watery moon through altostratus, moonlit cumulus with lit edges, moonless altocumulus as dark shapes against the band.
- **Weak:** the Milky Way was invisible on every night. Stars were soft blobs (drawn at the sky's reduced resolution, 0.75× or less, then scaled up) and showed just as many beside a full moon as on a dark night. The moonlit cirrostratus halo was a vivid rainbow.

### Fixed

- **Stars at full sharpness.** The sky composite runs at the reduced size, so the stars moved to the last pass, which runs at the screen's own resolution (post/shaders.js FINAL). The composite writes where a star gets through to its HDR alpha (`gStarVis`: the night's clear share, less the land, the clouds and the moon's disk). Post's composite carries it on, and the final pass adds the full-resolution star texture through it, in linear light, twinkling (most low down).
- **The limiting magnitude.** A star shows by its contrast with the sky behind it: `st *= L / (L + bg·k)`, k 0.12 on a dark night to 0.6 under a full moon. The faint ones go first by the moon, low in the city's glow and in twilight; the brightest stay.
- **The Milky Way** moved into the star texture's alpha, so the sky can show it as dark as the night is. It pales under a moon (a quarter takes most of it, a full moon nearly all) and against a bright sky. It is a narrower band (10–20°) with a faint skirt, star clouds with a fine grain, long, sharp dust lanes (the Great Rift toward the centre), and a dense speckle of faint stars along it, thinned in the lanes. Cream at its heart, cooler grey at the edges.
- **Moon halo** (cloud sheets): by moonlight nearly white, softer.
- **Debug:** `?moon=` now updates on a popstate scene swap.

### Still open

- Twinkle is per screen pixel, not per star.
- **Later, with a moving camera:** the galactic centre's bright bulge never comes into this fixed view (it faces the sun's azimuth). Fine for now.

### Light pollution (a scene setting)

Neither weather service reports it: WeatherAPI and Open-Meteo have no sky brightness, and the real sources (the World Atlas of Artificial Night Sky Brightness, NASA's VIIRS night lights) have no simple per-city API. So it is a choice in Sky lab, kept on the device (`settings.skyGlow`, `settings.skyLamps`), or `?glow=dark|rural|suburb|city&lamps=sodium|mixed|led`.

- **Amount:** dark sky 0.03, rural 0.15, suburb 0.45, city 1 (the level the sky was tuned at). The default is **dark sky** until real data picks it.
- **Lamps:** sodium amber, a mix (the old constant), or cool white LEDs, all at the same brightness.
- `CITY_GLOW` is now the uniform `uCityGlow` (atmosphere/shaders.js), set in the sky and the clouds by `setSkyGlow` from celestial/skyGlow.js. It lights the low sky, the fog and the clouds' undersides.
- It takes the stars with it: the Milky Way is kept by `1 − 0.7·amount^0.7` (almost all of it from a dark site, 30% from a city), and the limiting magnitude's sky term is scaled 0.5× (dark) to 1.6× (city).
- From a dark site, moonless clouds are black shapes against the Milky Way; over a city they glow amber (sodium) or grey (LED).

**Twinkle (scintillation).** Each catalogue star flickers on its own: three sine beats (9–41 Hz bands, per-star rates and phases hashed from its sky position, so deterministic), with strength growing with airmass (`0.07·X^1.5`, capped at 0.85): steady near the zenith, flashing low down. Low stars (airmass 2.5–6) also flicker in colour (per-channel beats) and shiver by up to about a pixel (seeing). The catalogue points now draw to their own full-resolution texture (`pointsTexture`), redrawn every sky frame while they twinkle; the Milky Way and faint-star texture is still redrawn only when the view moves. The final pass adds both. Off by day, with a still sky, and with reduced motion; `skyStep` (freeze) still shows it. The old per-pixel screen-noise twinkle is gone.

**Next (another day): real night-light data.** The app should learn each place's sky brightness itself rather than ask. Options found:
- *Population* from Open-Meteo's geocoding (a separate free API, saved cities' names only): over ~1 M a city, 100 k–1 M a suburb or city, under 10 k rural. But it names the town, not the spot: a town in a big city's sprawl reads rural while its sky is suburban.
- *A bundled grid of real sky brightness* (the World Atlas of Artificial Night Sky Brightness, or NASA's VIIRS night lights), a few hundred KB, looked up on the device. It works for the viewer's own location too, since nothing leaves the device. Check the data's licence first.
- Privacy holds either way: the viewer's own location goes only to WeatherAPI.

## 31. Rain, the glass and thunderstorms

Audit (baseline renders of day and night rain, storms and drizzle): the day rain and the glass drops read well; at night the drops on the glass all but vanished (lit only by a black sky); the storm's lightning was a 1-pixel `LineSegments` bolt placed with `Math.random`, invisible in a still and thin in motion; drizzle fell as long rain streaks.

**Lightning** (`precipitation/lightning.js`, new):
- The storm is a pure function of the clock and a seed: slots of 1.5 s, each may hold a flash (more often the stronger the storm), its shape and timing from its own seeded numbers (Park-Miller). A frozen, stepped or recorded sky shows the same storm; nothing is allocated per frame.
- About two flashes in three stay in the cloud (no bolt). A ground flash: the cloud flickers first; a stepped leader comes down in jerks, faint and branched; the return stroke lights the channel and its branches; 0-3 restrikes down the main channel only; the hot channel glows on as it cools.
- The channel is built in the world (km): a fractal path from the cloud base (1.2-1.7 km) over the lit spot to the ground, with branches and twigs, projected through the view and drawn as a screen-space ribbon: a white core ~1.4 px (scaled by the pixel ratio) and a violet-blue glow that widens and dims with rain; fainter the further off; its top lost in the cloud base. Drawn behind the rain, over the finished picture.
- The clouds' flash sits over the bolt's top, low in the cloud base, for a ground flash.
- Photosensitivity: only the thin channel flickers; the sky-wide brightening (clouds, land, glass, the page) is one smooth swell per flash. With reduced motion, no restrikes, a softer and slower swell.
- `?flash=1` (with freeze) holds a ground flash at its return stroke; `skyStep` plays the storm frame by frame.

**Glass**: at night each drop catches the room's lamp behind the viewer (a thin warm rim, a glint), so rain on a dark window still reads; a lightning flash lights every drop's lens at once (`uFlash`).

**Rain**: drop sizes follow the rain rate (Marshall-Palmer: drizzle a few tenths of a mm, a downpour up to ~4.5 mm), each falling at its terminal speed (Atlas et al. 1973, `v = 9.65 - 10.3 exp(-0.6 D)`): drizzle drifts down slow and fine. Heavy rain comes in sheets: denser curtains in the middle and far layers, carried along with the air.

**Tuning after renders and a slow-motion clip** (`mv.js` with `skyStep`, 0.01 s a frame):
- How close: a thunderstorm's strikes land 1.5-10 km off (most within 5); heavy rain (storm 0.12 now) has a distant storm's rare flashes, 10-22 km off, mostly in the cloud. Closer: a thicker, white-hot core with a tight bloom, a wider glow, and more light on everything.
- Balance: the channel is far brighter than what it lights. The clouds' and sky's flash were cut to about a third (at full they washed the night sky white and buried the bolt).
- The bolt is drawn over the glass: the storm presets fog the pane, and the mist hid it. The mist glows with each flash instead.
- The land is lit by the flash, most near the strike; in a downpour the low rain between us and it is lit (a wall of lit rain).
- Every point of the channel kinked (no straight runs); branches follow the field down.
- Bugs found on the way: the held flash's id clashed with "nothing built"; the ribbon needed `DoubleSide` (its winding flips with the channel's direction).

**Parked (another day): lightning on the sea.** A flash should glint across the water under a strike: the sea's surface mirroring the bolt and the lit cloud base, broken by the waves (`seaColor` in the sky shader).

## 32. The glass with the storm: the bolt in the drops, thunder

**The bolt in the drops.** `lightning.js` draws the bolt a second time into a half-resolution texture (`glowTexture`, only while there is one); the glass samples it: every drop, a tiny fisheye lens, holds a sharp flipped copy wherever its view reaches the bolt; the mist on the inner face scatters it into a soft band along it (a few wide taps). The bolt itself is drawn over the glass.

**Glass audit and fixes**:
- The finest beads were an even polka-dot grid, all one size. Now in patches (where the spray landed, wetter; between, drier glass) and with sizes spread wide.
- A runner gathers up the beads in its way: its track is swept clean but for the droplets it leaves itself (computed first; the beads fade where its track is).
- Runners lean with the wind across the pane (`uLean`, the rain's wind across the screen / 15 m/s), further the further they have come down.
- (earlier this pass: at night the room's lamp catches each drop's near face, a thin warm rim and a glint; a flash lights every lens and the mist.)

**Thunder** (`sound/thunder.js`, new): made on the device with Web Audio, no sound files, nothing fetched. Heard ~3 s per km after its flash (`km / 0.343`); close by (under ~2.5 km) a bright crack first; then a rumble of 5-9 noise swells arriving one after another (the channel's stretches at their different distances), each lower and softer; the air takes the high notes with distance (low-pass from ~4 kHz close to ~150 Hz far), and past ~22 km nothing. A flash in the cloud: later and softer. Seeded by the flash, so the same flash sounds the same. The sky calls `onStrike({ km, seed, inCloud })` as each flash strikes (live skies only). Off unless chosen: settings `skySound`, the sky lab's Sound section (on/off only); started from that click, as browsers require. Not heard with reduced motion (the sky is still: no lightning).

**Bolt shape**: the channel kept long flat or rising jogs (a cartoon zigzag). Now every step goes down (at least a third of a segment), with less sideways throw (main 0.13, branches 0.2 of their length).


**Drops that merge, splash and run** (after the glass clip: the runners were hard to find, drops overlapped as two circles):
- Every piece of water on the pane is a signed distance (reference units), combined with a smooth minimum (`keep()`, k = 0.45 × the smaller radius): touching beads flow into one body with a neck between them, a runner swallows the beads it meets, a splash's droplets are pulled back in. The lens is shaded from the merged outline (its normal's length from `1 + sd / r`), so a neck shades as an edge too.
- Landing: the bigger beads hit flattened and wide and pull round within ~0.2 s, wobbling; they throw a crown of up to six droplets that sag and are drawn back in within ~0.4 s (more often the harder it rains). Heavier rain lands more often.
- Runners: a third, finer set in heavy rain; faster with more water; each trailed by a faint wet sheen (a narrow lens, a third of a drop's strength, drying out before its cell ends); heads of many sizes; fainter over the header and the page's text, never gone (they were all but hidden there before).
- Found: the drops' and tracks' "clear the mist" values were never used. Right as it is: the rain is on the outer face, the mist on the inner.
- Splashes (after "I don't see any splashes at all": the crowns lasted a tenth of a second, a few pixels wide): a layer of their own, `impacts()`, hits ~0.8 per second per 74 px cell at full rain. Each hit lands flat and wide and settles round; for its first fifth of a second a thin, broken ring of water spreads out round it (the crown's rim, seen flat on); seven droplets are flung out, downwind, up to four radii, and most stay there as small beads; the hit thins away within a second. Fainter over the header and the page's text.
- Splashes catch the light: while a hit's water still moves (the ring, the flung droplets, the bead for its first ~0.2 s; `Drop.fresh`), its steep, tightly curved surfaces mirror the bright sky above as a sharp specular point or arc on the upward side (with Fresnel off the steep sides), gone as the water settles; flung specks too small to see into flash briefly.
- The glint takes the sky's colour: each facet mirrors the patch of sky it faces (the blurred view, higher the more it faces up, offset to its side), so the blue overhead, a sunset's orange low down or a storm's grey, plus any flash.

## 33. Eclipses in the scenes (parked)

The scrub tile shows eclipses (`sky/celestial/eclipses.js`, astronomy-engine loaded on demand; partial ones included, penumbral lunar left out). The page's sky behind it doesn't react yet. To pick up when refining the scenes:
- **Solar:** dim the sky by how much of the sun is covered (the tile uses `0.62 × cover^1.6`, a short dusk at totality); at totality, the sun a black disc in its corona, stars and planets out, a 360° sunset glow on the horizon, the land in deep blue. A partial eclipse: a crescent sun, and crescent-shaped light under trees.
- **Lunar:** the moon takes Earth's shadow from one side, copper-red at totality and its glow dimmed, so the stars come up around it.
- The scrubbed moment reaches the sky through `skyScrub`; it would need the eclipse (body, kind, cover, how far through) alongside the weather.
