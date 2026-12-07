# Weather icons

## Origin

Asked for: the skill's Vellum style first, duotone second, to fit the app's glassy UI.
Sun in the brand orange, white frosted clouds, a moonlit-yellow moon and sparkles, a ❄️-pattern snowflake, the moon in its real
phase at night, and ✨ on new-moon nights. Cloud shape follows a reference the owner
gave: a flat pill base with a small bump on the left and a big one right of centre, the
sun or moon peeking out at the top right. Circles are true circles, to match Geist.

## Rules

- **Canvas:** `viewBox="0 0 20 20"`, 1 unit = 1 px at 20 px. Live area 0.5–19.5 for
  round, single objects (sun, moon, sparkles, big flake); about 2–18.5 for cloud icons.
  Nothing may leave the canvas.
- **Construction:** filled shapes only, no strokes. Lines (rays, rain, bolt, flake arms,
  fog bars) are strokes outlined to fills with round caps.
- **Tones (Vellum):** translucent "sheets" at 0.4 (`class="wx-sheet"`, see below), and
  full-tone parts. Layers never overlap: where two sheets cross, the overlap is its own
  full-tone shape cut from both (only in `clouds`).
- **Glow:** a full-tone sun or moon part behind a cloud shows through it at 0.6.
- **Colors:** every path is `fill="currentColor"` (the icon's tint, by weather tone).
  Parts with their own color carry a class: `wx-sun-part` (orange), `wx-moon-part`
  (moonlight yellow: the lit moon and sparkles), `wx-moon-shade` (the moon's unlit
  side, near-black on light, grey on dark), `wx-cloud-part` (white frost) and
  `wx-rim` / `wx-gloss` (the icons' edge on light / dark themes). The CSS in `weatherIcon.css` sets them.
- **Rim:** every icon's silhouette has a rim 0.5 wide, heavier underneath (shifted
  down 0.75), like the edge of a pane of frosted glass, cut wherever any part of the
  icon is. It's a cool grey at 50% in the light theme and transparent on dark.
- **Gloss:** the dark theme's edge instead: the silhouette grown 0.25 and shifted
  **up** 0.75, white at 16%, so light catches the top edges. Transparent on light.
  Snowflakes and sparkles have neither rim nor gloss (`rim: false` on the layer).
- **Weights:** 1.5 for rain, bolt and the big flake; 1.25 for rays beside a cloud;
  1 for small flake arms. Minimum gap 1 (it holds at 18 px).
- **Moon:** the lit part is full tone; the unlit rest of the disc is a sheet in the shade color. Waxing is lit on
  the right, waning on the left (northern view). Lit fraction: crescent 0.2, quarter
  0.5, gibbous 0.75. Full moon is one full-tone disc.
- **Sparkles (✨, new moon):** lens-flare stars after a reference the owner gave: eight
  tapered streaks of equal reach R (vertical, horizontal, two diagonals; diagonals
  thinner) over a full-tone core (0.13R). No halo. Small flares are the streaks alone,
  at sheet tone.
- **Signature:** white frosted clouds (denser sheet, `--wx-cloud-sheet` 0.85), one full-tone
  weather detail in the icon's tint.

## Pipeline

All 36 files come from `scripts/weather-icons.cjs` (the whole file is the pipeline:
shared parts, `compose()` for anything behind or in front of a cloud, and `toSvg()`).
Edit the geometry there and regenerate; don't hand-edit the SVGs.

```bash
npm i --no-save paper paperjs-offset
node scripts/weather-icons.cjs src/Components/weathericon/icons
```

## Sizes

Shown at 18 px (city cards, a day's 3-hour strip), 20 px (hourly strip) and 22 px
(hero, daily list). Under 1.5× apart, so one drawing at 20 serves all three.

## Shared parts

In the script: `cloudShape()` and its positions (`CLOUD`: alone, raised over
precipitation, beside a sun or moon), `SUN`, `MOON` and `SPARKLES` at the same three
placements, `STREAKS`/`SHOWER`/`DRIZZLE`, and `flake()`.

## Decisions

- **No shine cut-outs** in clouds or the sun: tried, dropped at the owner's request.
- **Sparkles are crossed needles, not a concave four-point star:** the concave star
  read as a classic ✨ glyph, not light. Halos (0.24R, 0.4R) and short
  diagonals were dropped at the owner's request: all limbs equal, no glow.
- **Light-theme rim on every icon:** it began on the clouds, because the owner asked
  for white clouds and white vanishes on the light cards (#f2f2f5). The owner liked it
  and asked for it everywhere. The earlier grey-frost set had no rim.
- **Dark gloss lit from above, thin:** the owner wanted the icons glossy on dark too.
  A dark shadow rim vanishes on dark cards, so dark flips it to a highlight. Tried 0.5
  growth at 22%: it read as a grey sticker outline. 0.25 at 16% reads as a glint.
- **No rim on snowflakes or sparkles:** tried it; it clogs the gaps between a flake's
  branches and thickens the sparkles' needles into fuzzy stars.
- **Clouds are denser than other sheets (0.85, both themes):** at 0.4–0.58, white
  frost reads as grey; at 0.85 it reads white and the sun or moon still glows through.
- **Moon and sparkles are yellow, not indigo:** the sun already has the orange.
  Clear-night icons take the same `--wx-moonlight` as their tint; the old indigo
  `--wx-moon` is gone.
- **Sheet opacity is themed:** 0.4 in the files and light theme, 0.58 on dark
  (`--wx-sheet` in `weatherIcon.css`), or clouds go muddy against black.
- **`--wx-sun` is the brand orange** (`#fc4c01`, `#ff6a2b` on dark), which also tints
  sunny city cards so card and icon match.
- **Night has three looks per phase** (clear, partly cloudy, showers), 8 phases each,
  `new` drawn as sparkles. A missing or unknown phase shows the full moon.
- **Snow under a cloud uses the ❄️ with branches at width 1**; the plain six-arm
  asterisk is only for sleet, where the flake is too small for branches.
- **The pipeline lives in a script, not in this file:** it's 200+ lines of geometry.

## Sun on the sun path

The Sun card's curve carries the sun icon itself, drawn inline in `sunCard.jsx`
(not from the script) because it moves along the curve every frame:

- **Geometry:** the `alone` sun at 2.4× (disc 4.25, rays 6.25–8.75 at width 1.5, all
  ×2.4) in the curve's 440×100 units, which show at about 0.7 px each on the details
  page. Below 2.4 it read as a dot again.
- **Tones:** disc full `--wx-sun`; rays a sheet (`--wx-sheet`, 0.4 light, 0.58 dark),
  round caps; the light rim and dark gloss as two circles behind the disc, ±1.2.
- **On the path:** the curve, its fill and the horizon are masked out to the disc's
  radius + 2.5, so the sun sits on the path; a painted ring in the card colour
  doesn't work, because cards are translucent over the sky.
- **Below the horizon:** no rays, the disc in `--glyph` at 0.45.
- **Motion:** the rays breathe to 1.12 every 4 s (off with reduced motion); the old
  halo pulse is gone.

## Neighbors

Render new icons beside `cloud-sun`, `rain` and `moon-first-quarter`.
