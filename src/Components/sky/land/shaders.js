// The land under the sky, by where the city is (land/landKind.js): the sea
// off a coast, or inland, rows of hills fading into the haze (or, on flat
// land, a low line of trees and rises). Both are analytic: nothing but the
// view ray, so they cost a few dozen instructions a pixel and no geometry.
//
// LAND_COMMON is shared by the sky shader and the cloud march (the clouds
// must stop at the hills, and only the sea mirrors them); LAND_SHADE, the
// look, is the sky shader's alone (it uses its sky lookups).

export const LAND_COMMON = /* glsl */`
  // uLand: 0 the sea, 1 land (eased between, when the city changes);
  // uHills: 0 flat land, 1 hills; uLandSeed: which hills
  uniform float uLand, uHills, uLandSeed;
  const float EYE_KM = 0.025;   // the eye above the water or the fields

  float landHash(float p) {
    p = fract(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
  }
  float landNoise(float x) {
    float i = floor(x), f = fract(x);
    return mix(landHash(i), landHash(i + 1.0), f * f * (3.0 - 2.0 * f));
  }
  // a skyline: rolling noise, its broad octaves folded into ridges
  float landProfile(float x, float sharp) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) {
      float n = landNoise(x);
      v += a * mix(n, 1.0 - abs(n * 2.0 - 1.0), sharp * a * 2.0);
      x = x * 2.03 + 3.7;
      a *= 0.48;
    }
    return v;
  }
  // a row of hills: its distance (km), the width of its features (km) and
  // its tallest (km)
  vec3 landLayer(int i) {
    if (i == 0) return vec3(0.6, 0.16, 0.11);
    if (i == 1) return vec3(1.8, 0.5, 0.3);
    if (i == 2) return vec3(5.0, 1.4, 0.67);
    return vec3(14.0, 4.0, 1.5);
  }
  // a row's skyline in the direction az, as the tangent of its elevation
  float landTop(int i, float az) {
    vec3 L = landLayer(i);
    // (on flat land, broad low rises: no sharp folds, the fine octaves
    // stretched out, so the line reads as land, not a cut-out)
    float n = landProfile(az * L.x / L.y * mix(0.45, 1.0, uHills) + float(i) * 17.31 + uLandSeed,
                          (0.3 + 0.12 * float(i)) * uHills);
    // hills, or on flat land rises of 30-60 m and a far low ridge
    float flatH = 0.04 + 0.02 * float(i) + (i == 3 ? 0.22 : 0.0);
    float h = n * mix(flatH, L.z, uHills);
    // (the Earth's curve lowers the far rows a little)
    return (h - EYE_KM - L.x * L.x / 12740.0) / L.x;
  }
  // what a view ray meets of the land: x the row (0-3; 4 the fields in
  // front; -1 nothing, the sky or the sea), y how far along the ray (km),
  // z how far below that row's skyline (km)
  // the direction across the view, from straight ahead (radians): the land
  // is laid out round the viewer, so its seam is behind them
  float landAz(vec3 dir) {
    vec2 f = normalize(uCamFwd.xz + 1e-5);
    return atan(dot(dir.xz, vec2(-f.y, f.x)), dot(dir.xz, f));
  }
  vec3 landHit(vec3 dir) {
    if (uLand < 0.001) return vec3(-1.0);
    float level = max(length(dir.xz), 1e-4);
    float tanEl = dir.y / level;
    float az = landAz(dir);
    float ground = tanEl < 0.0 ? EYE_KM / -tanEl : 1e9;
    for (int i = 0; i < 4; i++) {
      vec3 L = landLayer(i);
      if (ground < L.x) return vec3(4.0, ground / level, 0.0);
      float top = landTop(i, az);
      if (tanEl < top) return vec3(float(i), L.x / level, (top - tanEl) * L.x);
    }
    if (ground < 1e8) return vec3(4.0, ground / level, 0.0);
    return vec3(-1.0);
  }
`;

// Needs, from the sky shader: skyRadiance, noise, uSunDir, uMoonDir,
// uSunLight, uMoonLight, tTransmittance, uCamFwd, uTime, uWind, uRain,
// uSnow, uFog, uCover, uDark, uHaze, toHdr, and the clouds' weather map
// (clouds/weatherMap.js: weatherAt, uFlat).
export const LAND_SHADE = /* glsl */`
  // ---- the sea ----
  // Nine trains of waves (deep-water speeds, ω² = g k) rolling in toward
  // the shore, long swells to short chop. A wave too fine for a pixel to
  // hold is dropped, and its slopes become roughness instead (LEAN-style),
  // so the water far out goes from waves to a sheen with no shimmer; that
  // roughness is what spreads the sun into a glittering path.
  // (for the clouds' reflection: to ripple with the waves, and to be as
  // strong as the water's own reflectance there)
  vec2 gSeaSlope = vec2(0.0);
  float gSeaFres = 0.0;
  vec3 seaColor(vec3 dir, float pix, vec3 hazeCol, vec3 deck, float grey, float sunSeen) {
    float sD = max(-dir.y, 2e-4);
    float t = EYE_KM * 1000.0 / sD;           // metres along the ray
    vec2 wp = dir.xz * t;
    float foot = t * pix / sD;                  // metres of water a pixel spans
    float wind = clamp(uWind, 0.0, 1.0);
    float steep = mix(0.05, 0.2, wind);
    vec2 shore = normalize(-uCamFwd.xz + 1e-5);
    vec2 slope = vec2(0.0);
    float hgt = 0.0, amp = 0.0, lost = 0.0;
    float lam = 90.0;
    for (int i = 0; i < 9; i++) {
      float fi = float(i);
      // (the short ones cross at wider angles: a chop, not corduroy)
      float a = (landHash(fi * 7.13 + 1.3) - 0.5) * mix(1.0, 2.6, fi / 8.0);
      vec2 d = vec2(shore.x * cos(a) - shore.y * sin(a), shore.x * sin(a) + shore.y * cos(a));
      float k = 6.2831853 / lam;
      float s = steep * (0.6 + 0.4 * landHash(fi * 3.1 + 0.7));
      float ph = k * dot(d, wp) - sqrt(9.81 * k) * uTime + landHash(fi * 11.7) * 6.2831853;
      float vis = 1.0 - smoothstep(lam * 0.12, lam * 0.45, foot);
      slope += d * (s * cos(ph) * vis);
      hgt += sin(ph) * s * vis;
      amp += s * vis;
      lost += 0.5 * s * s * (1.0 - vis);
      lam *= 0.63;
    }
    // rain stipples it
    lost += uRain * 0.012;
    gSeaSlope = slope;
    float rough = 0.0015 + lost;
    vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
    vec3 v = -dir;
    float cosI = max(dot(n, v), 0.0);
    float fres = 0.02 + 0.98 * pow(1.0 - cosI, 5.0);
    gSeaFres = fres;
    vec3 r = reflect(dir, n);
    r = normalize(vec3(r.x, max(r.y, 0.003), r.z));
    vec3 refl = mix(skyRadiance(r), deck, grey * 0.35);

    // what comes up from inside the water: a deep blue-green, lit by the sky
    vec3 zen = skyRadiance(vec3(0.0, 1.0, 0.0));
    vec3 sunT = lutTransmittance(tTransmittance, VIEW_POS, uSunDir) * uSunLight;
    vec3 body = vec3(0.025, 0.085, 0.1) * (zen * 2.2 + sunT * max(uSunDir.y, 0.0) * 0.3);
    vec3 col = mix(body, refl, fres);

    // the sun (and moon) on the water: a slope distribution as wide as the
    // roughness, so near the shore single glints and far out a path
    vec3 lights[2];
    lights[0] = uSunDir;
    lights[1] = uMoonDir;
    for (int j = 0; j < 2; j++) {
      vec3 L = lights[j];
      if (L.y < -0.01) continue;
      vec3 E = lutTransmittance(tTransmittance, VIEW_POS, L) * (j == 0 ? uSunLight : uMoonLight);
      vec3 hv = normalize(v + L);
      vec2 dv = hv.xz / max(hv.y, 0.05) - n.xz / n.y;
      float D = exp(-dot(dv, dv) / (2.0 * rough)) / (6.2831853 * rough * pow(max(hv.y, 0.05), 4.0));
      float fh = 0.02 + 0.98 * pow(1.0 - max(dot(hv, v), 0.0), 5.0);
      col += E * fh * D / (4.0 * max(cosI, 0.08)) * smoothstep(-0.01, 0.03, L.y) * sunSeen;
    }

    // whitecaps once the wind freshens: on the crests near by, an even
    // pale share far out
    float caps = smoothstep(0.4, 0.85, wind);
    if (caps > 0.0) {
      float crest = smoothstep(0.55, 0.95, hgt / max(amp, 1e-3));
      float far = smoothstep(4.0, 40.0, foot);
      float foam = caps * mix(crest * smoothstep(0.4, 0.7, noise(wp * 0.15)), 0.12, far);
      vec3 white = 0.7 * (zen + sunT * max(uSunDir.y, 0.0) / PI);
      col = mix(col, white, foam);
    }

    // haze far out, into the horizon's colour
    float fade = 1.0 - exp(-t * 0.001 * 0.07 * uHaze);
    return mix(col, hazeCol, fade);
  }

  // ---- the land ----
  // Bare land, as a painter blocks it in: no blades or trees, only form,
  // colour and air. Each row of hills is a face leaning back toward us,
  // folded into spurs and gullies running down from its peaks, so a low
  // sun lights one flank and leaves the other in shadow; the nearer slopes
  // tawny gold and olive grassland, the far range bare rock; the fields in
  // front swelling gently. The air between turns everything bluer and
  // paler with distance (more blue light scattered in, more red getting
  // through), as the far ranges in a photograph do.

  // the cloud deck's own glow (set by the sky shader before the land):
  // under cloud, the dome the land is lit by
  vec3 gLandDeck = vec3(0.0);
  // how grey the weather is (as the sky shader reckons it)
  float grey01() { return clamp(uCover * 0.6 + uDark * 0.5, 0.0, 1.0); }
  // spurs on a hill face: a ridged profile across it, drifting sideways as
  // it runs down, so the folds fan out from the peaks
  float landSpur(float u, float v, float i) {
    // (wandering, so they never read as stripes)
    float w = noise(vec2(u * 0.5, v * 1.5 + i)) * 0.45;
    return landProfile(u + v * 0.35 + w + i * 5.3 + uLandSeed * 0.37, 0.9);
  }
  vec3 landColor(vec3 dir, vec3 hit, vec3 hazeCol, float shadow, float pix, float night) {
    float row = hit.x;
    float t = hit.y;
    float level = max(length(dir.xz), 1e-4);
    vec3 flatDir = vec3(dir.x, 0.0, dir.z) / level;
    vec3 across = vec3(-flatDir.z, 0.0, flatDir.x);
    vec3 up = vec3(0.0, 1.0, 0.0);
    float az = landAz(dir);
    vec2 gp = dir.xz * t;                         // km, on the ground
    bool face = row < 3.5;
    int ri = int(row);
    vec3 Ly = face ? landLayer(ri) : vec3(1.0);
    // how far down the face (0 the skyline, 1 its foot)
    float down = face ? clamp(hit.z / max(Ly.z * mix(0.06, 1.0, uHills), 0.01), 0.0, 1.0) : 1.0;

    // ---- the shape: a normal for every pixel ----
    vec3 n;
    float gully = 0.0;
    if (face) {
      // near the skyline the face turns with the skyline itself; lower,
      // with the spurs
      float e = 0.0025;
      float dTop = (landTop(ri, az + e) - landTop(ri, az - e)) / (2.0 * e);
      // (gullies fan out and multiply down the slope, as streams join)
      float u = az * Ly.x / Ly.y * 3.2 * mix(1.0, 1.7, down);
      float du = 0.05;
      float s0 = landSpur(u, down, row);
      float ds = (landSpur(u + du, down, row) - landSpur(u - du, down, row)) / (2.0 * du);
      float spur = ds * Ly.z / Ly.y * 0.55 * mix(1.0, 0.35, smoothstep(0.45, 1.0, down));
      float lat = mix(dTop * 1.3, spur, smoothstep(0.0, 0.25, down)) * mix(0.3, 1.0, uHills);
      // steep under the crest, easing out to the valley floor
      float rise = mix(1.25, 0.3, smoothstep(0.0, 1.0, down)) * mix(0.35, 1.0, uHills);
      // benches and shoulders across the slope, so the folds don't run
      // down it in even stripes
      float bench = noise(vec2(u * 0.45 + row * 3.0, down * 5.0));
      rise *= 0.7 + 0.6 * bench;
      n = normalize(up - across * lat - flatDir * rise);
      gully = smoothstep(0.55, 0.25, s0) * smoothstep(0.05, 0.3, down);
    } else {
      // the fields: long low swells
      vec2 q = gp * 1.6;
      float hc = noise(q), hx = noise(q + vec2(0.05, 0.0)), hz = noise(q + vec2(0.0, 0.05));
      vec2 g = vec2(hx - hc, hz - hc) / 0.05 * 0.12;
      n = normalize(vec3(-g.x, 1.0, -g.y));
    }

    // ---- the colour of the ground ----
    // grassland: tawny gold where it is dry and open, olive and green in
    // the gullies and hollows, dark scrub here and there
    float big = noise(gp * 0.9 + row * 7.0);
    float fine = noise(gp * vec2(6.0, 3.0) + row * 3.1);
    vec3 gold = vec3(0.30, 0.22, 0.095);
    vec3 olive = vec3(0.11, 0.14, 0.05);
    vec3 scrub = vec3(0.05, 0.065, 0.032);
    float dry = smoothstep(0.3, 0.75, big * 0.75 + fine * 0.25) * (1.0 - 0.7 * gully);
    vec3 alb = mix(olive, gold, dry);
    alb = mix(alb, scrub, smoothstep(0.62, 0.85, noise(gp * 3.3 + 9.0)) * 0.6 + gully * 0.25);
    // the far range, and the upper slopes of the middle one: bare rock,
    // grey-brown, with scree pale in the gullies
    float rock = !face ? 0.0 : row > 2.5 ? 1.0 : row > 1.5 ? (1.0 - smoothstep(0.15, 0.55, down)) * 0.7 : 0.0;
    rock *= uHills;
    vec3 stone = mix(vec3(0.17, 0.155, 0.14), vec3(0.24, 0.22, 0.2), gully);
    alb = mix(alb, stone, rock);
    // snow lies on the gentler ground and fills the gullies, the steep
    // crests stay dark
    float lie = smoothstep(0.35, 0.8, n.y) * 0.7 + gully * 0.5 + 0.2;
    alb = mix(alb, vec3(0.72, 0.75, 0.8), clamp(uSnow * 0.95 * lie, 0.0, 0.92));
    // wet ground is darker and greener-grey
    alb *= 1.0 - uRain * 0.3;

    // ---- the light ----
    vec3 L = uSunDir.y > -0.06 ? uSunDir : uMoonDir;
    vec3 E = lutTransmittance(tTransmittance, VIEW_POS, L)
           * (uSunDir.y > -0.06 ? uSunLight : uMoonLight);
    // the height of this bit of land (km above the eye's ground)
    float hK = dir.y * t + EYE_KM + t * t * level * level / 12740.0;
    // the cloud base: lower, and the deck closed, under stratus
    float baseK = 1.2 - 0.45 * smoothstep(0.75, 1.0, uFlat);
    float deck = uFlat * smoothstep(0.6, 0.95, uCover);
    // the shadows of the very clouds overhead: follow the light up from
    // this spot to the clouds' middle and see how much cloud is there
    float up2 = max(baseK + 0.5 - hK, 0.0);
    vec2 toCloud = L.xz / max(L.y, 0.06) * up2;
    toCloud *= min(1.0, 40.0 / max(length(toCloud), 1e-3));
    float overhead = weatherAt(gp + toCloud).x;
    float cloudy = max(smoothstep(0.38, 0.78, overhead), deck) + uAs * 0.45 + uCs * 0.15;
    float cs = clamp(cloudy, 0.0, 1.0);
    float nl = dot(n, L);
    // (a soft terminator: grass and rock are rough, not mirror-flat)
    float lambert = max(nl * 0.85 + 0.15 * smoothstep(-0.1, 0.25, nl), 0.0);
    float sun = lambert * shadow * (1.0 - cs * 0.88);
    // skylight from the open sky above: less of it in the gullies and on
    // faces turned down toward the valley
    // (under cloud, the deck's grey glow instead of the blue: an overcast
    // sky lights the land softly from everywhere, it does not darken it)
    vec3 sky = mix(skyRadiance(up) * 0.75 + hazeCol * 0.35, gLandDeck * 1.1,
                   smoothstep(0.25, 0.9, uCover));
    float open = (0.55 + 0.45 * n.y) * (1.0 - 0.35 * gully);
    vec3 amb = sky * open;
    vec3 col = alb * (E * sun / PI + amb);
    // a low sun behind a ridge: the light scatters through the grass and
    // the thin air along its crest, a bright rim a few pixels deep, widest
    // and hottest nearest the sun
    if (face) {
      float below = hit.z / Ly.x;                 // radians under the crest
      float toward = max(dot(dir, L), 0.0);
      float rim = exp(-below / (pix * mix(1.2, 3.5, pow(toward, 40.0))));
      col += E * rim * (0.004 + 0.05 * pow(toward, 24.0)) * shadow * (1.0 - cs * 0.9)
           * smoothstep(-0.02, 0.02, L.y);
    }

    // town lights in the valleys at night: specks a pixel or two across,
    // fixed to the land (cells of the view's angle)
    if (night > 0.05 && row > 0.5) {
      float cell = pix * 2.5;
      vec2 c = vec2(az, dir.y / level) / cell;
      vec2 id = floor(c);
      // (each light somewhere in its cell, not on a grid)
      vec2 jit = vec2(landHash(id.x * 3.7 + id.y * 1.9), landHash(id.y * 5.3 - id.x * 2.1)) - 0.5;
      float h = landHash(id.x * 1.37 + id.y * 91.3 + row * 13.1);
      // (in towns: clusters on the lower slopes and out on the plain,
      // none in the fields at our feet)
      float low = row > 3.5 ? smoothstep(1.5, 4.0, t) : smoothstep(0.01, 0.06, hit.z);
      low *= smoothstep(0.5, 0.72, noise(gp * 0.6 + row * 3.1));
      float lit = step(1.0 - 0.2 * low, h) * smoothstep(0.3, 0.08, length(fract(c) - 0.5 - jit * 0.5));
      col += CITY_GLOW * vec3(1.15, 0.85, 0.6) * lit * night * 0.06 * toHdr;
    }

    // mist pooling at the foot of each row, thick in fog, in rain and
    // after a damp night
    float pool = face ? smoothstep(0.15, 0.8, down) : 0.0;
    float mist = clamp((0.1 + uFog * 0.8 + uRain * 0.25) * uHills * pool, 0.0, 0.85);
    col = mix(col, hazeCol * 1.05, mist);

    // peaks reaching into the clouds: lost in them where the cloud is
    // (their base ragged, wisps trailing below it), white-grey, lit as
    // the cloud's underside is
    // (air pushed up the slopes cools and condenses lower than over the
    // open plain: under a closed deck, cloud hangs on the hills well below
    // its base)
    float capK = baseK - 0.35 * deck * uHills;
    if (face && hK > capK - 0.5) {
      float here = max(smoothstep(0.3, 0.7, weatherAt(gp).x), deck);
      float ragged = (noise(gp * 3.0 + vec2(uTime * 0.01, 0.0)) - 0.5) * 0.22;
      float inCloud = smoothstep(capK - 0.4, capK + 0.05, hK + ragged) * here;
      vec3 cloudCol = mix(skyRadiance(up) * 1.1 + E * max(L.y, 0.0) * 0.2, gLandDeck, deck);
      col = mix(col, cloudCol, inCloud * 0.95);
    }

    // the air between: blue light scattered in, red let through, so the
    // far ranges go blue and pale (in grey weather, simply grey)
    vec3 airBlue = skyRadiance(normalize(vec3(dir.x, 0.06, dir.z)));
    vec3 inAir = mix(hazeCol, mix(hazeCol, airBlue, 0.55), 1.0 - grey01());
    // the air in front of the hills lies in their shadow when the sun is
    // behind and below their crests: it is not lit by it, so the hills
    // stand dark against the glow instead of dissolving into it. (Away from
    // the sun the haze is the sky's light alone, so take its colour there.)
    vec3 sunFlat = normalize(vec3(uSunDir.x, 0.0, uSunDir.z) + 1e-5);
    float sunAz = landAz(sunFlat);
    float sunTan = uSunDir.y / max(length(uSunDir.xz), 1e-4);
    float hid = 0.0;
    for (int i = 0; i < 4; i++) {
      if (float(i) > row) break;
      hid = max(hid, smoothstep(-0.004, 0.012, landTop(i, sunAz) - sunTan));
    }
    hid *= uHills * step(-0.1, uSunDir.y);
    vec3 side = normalize(vec3(-sunFlat.z, 0.06, sunFlat.x));
    vec3 shaded = mix(skyRadiance(side), airBlue, 0.3) * 0.85;
    float forward = smoothstep(-0.2, 0.9, dot(flatDir, sunFlat));
    inAir = mix(inAir, mix(inAir, shaded, 0.85), hid * forward);
    vec3 T = exp(-t * 0.06 * uHaze * mix(vec3(0.7, 0.9, 1.25), vec3(1.0), grey01()));
    return col * T + inAir * (1.0 - T);
  }
  `;
