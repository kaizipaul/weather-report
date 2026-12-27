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
  // the flora (land/flora.js), 0-1: uConifer the share of spruce and fir
  // in the woods; uMed a Mediterranean land (stone pines and cypress,
  // maquis); uSavanna open grass with flat-topped acacias, few woods
  uniform float uConifer, uMed, uSavanna;
  // how wet the land's climate is (0 arid, 0.5 as drawn, 1 wet): a dry
  // land trades its woods for scrub and bare ground, a wet one grows more
  uniform float uWet;
  const float EYE_KM = 0.025;   // the eye above the water or the fields
  // a landmark (land/landmarks.js): a real skyline behind the rows, baked
  // a bearing at a time into tMark (r the tangent of its elevation, g how
  // far, km, b how high above the sea, km), from uMarkB0 degrees in steps
  // of uMarkStep, uMarkN of them; uMark how far it has risen into view
  // (0 none). uSunAz: the sun's true bearing (radians from north through
  // east): the world is turned to it (-z), which sets every direction's
  // bearing. uMarkEye: the eye's height above the sea (km)
  uniform sampler2D tMark;
  uniform float uMark, uMarkB0, uMarkStep, uMarkN, uSunAz, uMarkEye;
  // the true compass bearing of a direction, degrees
  float bearingOf(vec3 dir) {
    return degrees(uSunAz + atan(dir.x, -dir.z));
  }
  // the landmark's skyline in the direction of bearing b: x the tangent of
  // its elevation (sunk below the horizon while it is coming or going), y
  // how far, z how high above the sea (km); x -1 outside the baked span
  vec3 markAt(float b) {
    float i = (mod(b - uMarkB0 + 180.0, 360.0) - 180.0) / uMarkStep;
    if (i < 0.0 || i > uMarkN - 1.0) return vec3(-1.0, 0.0, 0.0);
    vec3 m = texture2D(tMark, vec2((i + 0.5) / uMarkN, 0.5)).rgb;
    m.x -= (1.0 - uMark) * 0.25;
    return m;
  }
  // how far the face under that skyline is (km), at elevation tanEl: the
  // skyline's own distance at the top, nearer toward its foot (the lower
  // slopes are the near ground rising to it), so where the skyline steps
  // from a near ridge to the far peak the face below does not
  float markDepth(vec3 m, float tanEl) {
    float f = clamp(tanEl / max(m.x, 1e-4), 0.0, 1.0);
    return max(min(m.y, 14.0), m.y * pow(f, 0.7));
  }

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
  // trees standing on a row's crest: x their height over the bare land
  // (km), y where across the crown (-1 to 1), z the kind (0 a round
  // broadleaf, 1 a cypress spire), w its own random number. In groves and
  // hedgerows, with the odd lone tree between, as on farmland; only on the
  // two nearest rows (beyond, a tree is under a pixel)
  // where the woods are along a row's crest (0 open, 1 wooded): on hills
  // more of the crests are wooded, the woods on the faces below join them
  float landGrove(int i, float az) {
    float x = az * landLayer(i).x;
    float w = (0.5 - uWet) * 0.22;
    return smoothstep(mix(0.62, 0.48, uHills) + w, mix(0.8, 0.62, uHills) + w,
                      landNoise(x * 1.3 + float(i) * 9.1 + uLandSeed));
  }
  vec4 landTree(int i, float az) {
    if (i > 1) return vec4(0.0);
    vec3 L = landLayer(i);
    float x = az * L.x;                    // km along the row
    float cw = 0.03;
    float id0 = floor(x / cw);
    vec4 best = vec4(0.0);
    for (int k = -1; k <= 1; k++) {
      float id = id0 + float(k);
      float sd = id * 1.731 + float(i) * 57.3 + uLandSeed * 3.1;
      float h1 = landHash(sd), h2 = landHash(sd + 11.7), h3 = landHash(sd + 23.9);
      // groves and hedgerows where this slow noise is high; a lone tree
      // anywhere, rarely
      float grove = landGrove(i, az);
      // (on the savanna no groves, but lone trees all along)
      float stand = mix(grove * mix(0.85, 0.97, uHills), grove * 0.5, uSavanna * 0.85);
      if (h1 > max(stand, mix(mix(0.06, 0.015, uHills), 0.17, uSavanna))) continue;
      // (cypresses are farmland's, on a plain; on hills, woods: a low,
      // lumpy canopy along the crest, trees a fraction of the hill, never
      // spires that would make the ridge look like a toy)
      float cypress = step(mix(0.55, 0.85, grove), h2) * step(uHills, 0.5)
                    * (1.0 - step(0.5, uSavanna)) * (1.0 - step(0.5, uConifer));
      // the kind (z): 0 a round broadleaf, 1 a cypress, 2 a spruce or
      // fir, 3 a flat-topped tree (a stone pine by the Mediterranean, an
      // acacia on the savanna)
      float h4 = landHash(sd + 37.1);
      float kind = cypress;
      if (kind < 0.5) {
        if (h4 < uConifer) kind = 2.0;
        else if (h4 < uConifer + max(uSavanna, uMed * 0.35)) kind = 3.0;
        // (and on the savanna, now and then a baobab)
        if (landHash(sd + 51.3) < 0.14 * uSavanna) kind = 4.0;
      }
      float cx = (id + 0.2 + 0.6 * h3) * cw;
      // (broadleaf crowns wide enough to run together into a hedgerow;
      // a spruce narrow, a flat-top broad)
      float r = kind == 1.0 ? mix(0.0022, 0.003, h3)
              : kind == 2.0 ? mix(0.0022, 0.0032, h3)          // (black spruce: a pencil)
              // (an acacia the size of those out on the grass)
              : kind == 3.0 ? mix(0.009, 0.016, h2) * mix(1.0, 0.45, uSavanna)
              // (a baobab 12-18 m across its branches)
              : kind == 4.0 ? mix(0.006, 0.009, h2)
              : mix(0.008, 0.014, h2);
      float tall = (kind == 1.0 ? mix(0.014, 0.024, h2)
                  : kind == 2.0 ? mix(0.016, 0.026, h2)
                  // (an umbrella thorn 5-8 m tall; a baobab 10-16, twice it)
                  : kind == 3.0 ? mix(0.008, 0.013, h3) * mix(1.0, 0.62, uSavanna)
                  : kind == 4.0 ? mix(0.010, 0.016, h3)
                  : mix(0.008, 0.016, h3 * h3))
                  // (lower on hills, lest a ridge read as a toy; but not the
                  // savanna's thorns and baobabs, which keep their real size)
                  * mix(1.0, 0.55, uHills * (kind > 2.5 ? 1.0 - uSavanna : kind > 1.5 ? 1.0 - smoothstep(0.5, 0.8, uConifer) : 1.0));
      float u = (x - cx) / r;
      if (abs(u) >= 1.0) continue;
      // a round crown on a short trunk, its edge lumpy with boughs; a
      // cypress a narrow flame; a spruce a spire, its sides stepped with
      // its tiers of drooping boughs; a flat-top a parasol, flat above,
      // its rim dropping away steeply
      float h = kind == 1.0 ? tall * pow(1.0 - abs(u), 0.8)
              : kind == 2.0 ? tall * (1.0 - abs(u)) * (0.9 + 0.1 * fract((1.0 - abs(u)) * 5.0 + h3))
              : kind == 3.0 ? tall * smoothstep(1.0, 0.7, abs(u)) * (0.93 + 0.07 * landNoise(u * 5.0 + h3 * 20.0))
              // (a baobab: its outline the tips of its stubby branches, a
              // ragged dome; the trunk and the gaps are drawn in the shading)
              : kind == 4.0 ? tall * (0.72 + 0.28 * (1.0 - u * u)) * (0.85 + 0.15 * landNoise(u * 9.0 + h3 * 30.0))
              : tall * pow(1.0 - u * u, 0.6) * (0.88 + 0.12 * landNoise(u * 4.0 + h3 * 20.0));
      if (h > best.x) best = vec4(h, u, kind, h1 + h3);
    }
    // (on the hills, a wooded crest is one canopy, not a row of domes: the
    // crowns run together into a roof a few metres under their tops, with
    // only a little unevenness left above it, tapering at the wood's ends)
    // (and in the north the plain's rises carry the forest too: the taiga
    // a dark saw-edged wall along every rise)
    float roofOn = max(uHills, smoothstep(0.5, 0.8, uConifer));
    if (roofOn > 0.01) {
      // (the taiga's woods paint every rise's face on the plain, so its
      // crest carries their roof too, but for the gaps below; on hills the
      // groves keep to their own, the fells bare)
      float g = smoothstep(0.25, 0.75, landGrove(i, az) + 0.6 * smoothstep(0.5, 0.8, uConifer) * (1.0 - uHills)) * (1.0 - uSavanna);
      float roof = g * mix(0.0058, 0.016, smoothstep(0.5, 0.8, uConifer) * (1.0 - uHills)) * (0.8 + 0.2 * landNoise(x * 45.0 + float(i) * 4.0))
                 * (0.9 + 0.1 * landNoise(x * 160.0)) * roofOn;
      // (a conifer forest's roof is a saw of spires, one every few metres)
      float saw = 1.0 - abs(fract(x / 0.004 + landNoise(x * 30.0)) * 2.0 - 1.0);
      roof *= mix(1.0, 0.55 + 0.9 * saw * saw * (0.7 + 0.3 * landNoise(x * 400.0)), uConifer);
      // (and the taiga's skyline is never ruled: stands of different ages,
      // a young one half the height of the old beside it, a cut or a bog
      // a gap; now and then an old pine standing proud of the rest)
      float bo = smoothstep(0.5, 0.8, uConifer);
      float age = landNoise(x * 7.0 + float(i) * 13.0 + uLandSeed);
      float gap = smoothstep(0.78, 0.84, landNoise(x * 11.0 + float(i) * 3.1 + 40.0));
      roof *= mix(1.0, mix(0.55, 1.2, smoothstep(0.25, 0.75, age)) * (1.0 - 0.85 * gap), bo);
      float pc = x / 0.045;
      float pid = floor(pc);
      float ph = landHash(pid * 7.13 + float(i) * 31.0 + uLandSeed);
      float pu = (pc - pid - 0.2 - 0.6 * fract(ph * 17.0)) * 0.045 / 0.0035;
      if (ph < 0.35 * bo && abs(pu) < 1.0 && roof > 0.004)
        roof = max(roof, roof * 1.35 * pow(1.0 - pu * pu, 0.5));
      // (the crowns above it only show their tops, softened)
      float lump = best.x > roof ? roof + (best.x - roof) * 0.45 : roof;
      if (lump > 0.0) best = vec4(lump, best.x > roof ? best.y : (landNoise(x * 220.0) - 0.5) * 1.4,
                                  best.x > roof ? best.z : (uConifer > 0.5 ? 2.0 : 0.0),
                                  best.x > roof ? best.w : 0.37);
    }
    // hedgerows on a plain's farmland: a low, lumpy line of bushes 3-6 m
    // tall running along the rise for a few hundred metres, the trees
    // standing out of it
    float hedge = smoothstep(0.64, 0.68, landNoise(x * 4.3 + float(i) * 5.7 + uLandSeed * 2.0))
                * (1.0 - uHills) * (1.0 - uSavanna) * (1.0 - 0.85 * uMed);
    // (broken by gaps, gates between the fields: one every 150 m or so,
    // 6-10 m wide, now and then left out)
    float gc = x / 0.15;
    float gid = floor(gc);
    float gk = landHash(gid * 3.7 + float(i) * 19.1 + uLandSeed);
    float gate = abs(gc - gid - 0.25 - 0.5 * gk) * 0.15;
    hedge *= gk < 0.75 ? smoothstep(0.003, 0.0045, gate) : 1.0;
    // (and by half the gates a tree, left standing at the field's corner:
    // mostly a round one, now and then a cypress)
    float gt = landHash(gid * 5.3 + float(i) * 7.7 + uLandSeed + 0.5);
    if (hedge > 0.0 && gk < 0.75 && gt < 0.5) {
      float gx = (gid + 0.25 + 0.5 * gk) * 0.15 + (gt < 0.25 ? -0.008 : 0.008);
      float cyp = step(0.4, fract(gt * 7.0));
      float r = mix(0.011, 0.0028, cyp);
      float tall = mix(0.013, 0.02, cyp);
      float u = (x - gx) / r;
      if (abs(u) < 1.0) {
        float h = cyp > 0.5 ? tall * pow(1.0 - abs(u), 0.8)
                            : tall * pow(1.0 - u * u, 0.6) * (0.88 + 0.12 * landNoise(u * 4.0 + gt * 20.0));
        if (h > best.x) best = vec4(h, u, cyp, gt);
      }
    }
    if (hedge > 0.0) {
      // (bush by bush: lumpy, now and then a taller one)
      float hh = hedge * (0.003 + 0.003 * landNoise(x * 140.0 + float(i) * 3.0))
               * (0.7 + 0.3 * landNoise(x * 300.0));
      // (w past 10 marks a hedge)
      if (hh > best.x) best = vec4(hh, (landNoise(x * 260.0) - 0.5) * 1.4, 0.0, 10.0 + landNoise(x * 37.0));
    }
    return best;
  }
  // the land itself, without its trees
  float landBare(int i, float az) {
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
  // a row's skyline in the direction az, as the tangent of its elevation
  float landTop(int i, float az) {
    return landBare(i, az) + landTree(i, az).x / landLayer(i).x;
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
    // the landmark, behind them all (row 5): where the ground in front
    // doesn't reach as far
    if (uMark > 0.001) {
      vec3 m = markAt(bearingOf(dir));
      if (tanEl < m.x && ground >= m.y) return vec3(5.0, markDepth(m, tanEl) / level, (m.x - tanEl) * m.y);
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
  // the wind in the grass (skyScene.js: grassWindFor)
  uniform float uGrassWind, uGrassGust, uGrassRun, uBlow;
  // the lakes frozen (land/lakeIce.js), 0 open to 1 ice
  uniform float uIce;
  // the season (land/season.js): how green the grass is, how much in flower
  uniform float uGreen, uBloom;
  // the broadleaves' year (land/flora.js): uTurn how far their leaves
  // have turned (gold, orange, red), uBare how many have fallen
  uniform float uTurn, uBare;
  // the larches' year: (turned, bare), a fortnight behind the birches
  uniform vec2 uLarch;
  // a broadleaf's leaves through the year: green, then turning (each tree
  // in its own time, t its random number: gold, orange, rust, red, some
  // still green), then falling to the bare twigs, a purple-brown haze
  // (evergreen in a Mediterranean land: holm oak and olive)
  vec3 leafYear(vec3 green, float t) {
    float ev = uMed * 0.85;
    vec3 fall = t < 0.3 ? vec3(0.30, 0.22, 0.035)        // gold (birch, field maple)
              : t < 0.55 ? vec3(0.32, 0.13, 0.03)        // orange (beech)
              : t < 0.72 ? vec3(0.20, 0.10, 0.045)       // rust (oak)
              : t < 0.86 ? vec3(0.26, 0.05, 0.03)        // red (cherry, rowan)
              : green * 1.05;                            // late to turn
    // (in the boreal forest the broadleaves are aspen and birch: all gold)
    fall = mix(fall, vec3(0.33, 0.25, 0.03), smoothstep(0.4, 0.7, uConifer) * step(t, 0.86));
    float turned = smoothstep(t * 0.55, t * 0.55 + 0.45, uTurn) * (1.0 - ev);
    vec3 c = mix(green, fall, turned);
    float bare = smoothstep(t * 0.5, t * 0.5 + 0.5, uBare) * (1.0 - ev);
    return mix(c, vec3(0.095, 0.08, 0.075), bare);
  }
  // the snow lying on the land (land/snowCover.js): cover, fresh snow on
  // the trees, a thaw
  uniform float uSnowCover, uSnowTrees, uThaw, uSnowDeep, uSnowMost, uSnowCold;
  // moonlit snow: 1 a faint cold blue (as a night photograph shows it, the
  // look chosen), 0 silver-grey (as the eye sees it)
  uniform float uMoonBlue;
  uniform vec2 uGrassDir;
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
  // (the eye above the water, m: lower on a beach, land/coast.js)
  float gSeaEyeM = EYE_KM * 1000.0;
  vec3 seaColor(vec3 dir, float pix, vec3 hazeCol, vec3 deck, float grey, float sunSeen) {
    float sD = max(-dir.y, 2e-4);
    float t = gSeaEyeM / sD;           // metres along the ray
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
  // the open ground: rolling swells at three scales (2 km, 600 m, 200 m),
  // each dropped as it grows finer than a pixel can hold (fp: km of
  // ground a pixel spans), so the distance stays calm, never shimmering
  vec3 groundN(vec2 gp, float fp, float amp) {
    vec2 g = vec2(0.0);
    float f = 0.55, a = amp;
    for (int i = 0; i < 3; i++) {
      float keep = 1.0 - smoothstep(0.12, 0.45, fp * f);
      if (keep > 0.0) {
        vec2 q = gp * f + float(i) * 17.3;
        float e = 0.08;
        float hc = noise(q);
        g += vec2(noise(q + vec2(e, 0.0)) - hc, noise(q + vec2(0.0, e)) - hc) / e * a * keep;
      }
      f *= 2.9;
      a *= 0.55;
    }
    return normalize(vec3(-g.x, 1.0, -g.y));
  }
  // how much of this pixel the land lets the sky through (under a
  // flat-topped tree's crown, beside its trunk): the caller blends it out
  float gSeeThru = 0.0;
  // the lakes of the north: the shield is pocked with them, scraped out
  // by the ice. A few here and there on the open ground, none at our feet
  // (1 open water, 0 land; its edge a shore)
  // (a field: open water above 0.745, its shore from 0.725)
  float landLakeK(vec2 g) {
    float r = length(g);
    // (the big lakes out on the open ground)
    float k = (noise(g * 0.9 + 33.0) * 0.8 + noise(g * 4.0 + 7.0) * 0.2) * smoothstep(0.12, 0.25, r);
    // (and close in, a few ponds and tarns, a hundred metres or so, one
    // of them always in front of us, a little off to the side)
    float near = 1.0 - smoothstep(0.5, 0.9, r);
    // (its outline ragged: points and bays, a narrow inlet, the shore a
    // tangle of rock and moss, never an oval)
    vec2 gw = g + (vec2(noise(g * 9.0 + 1.0), noise(g * 9.0 + 8.0)) - 0.5) * 0.05
                + (vec2(noise(g * 31.0 + 4.0), noise(g * 31.0 + 13.0)) - 0.5) * 0.012;
    float edge = noise(gw * 40.0 + 5.0) * 0.6 + noise(gw * 120.0 + 2.0) * 0.4;
    float kP = (noise(gw * 5.0 + 91.0) * 0.85 + edge * 0.15 - 0.02) * near;
    vec2 fw = normalize(uCamFwd.xz + 1e-5);
    vec2 sd = vec2(-fw.y, fw.x);
    vec2 o = gw - (fw * 0.24 - sd * 0.07);
    float d = length(vec2(dot(o, fw) / 0.04, dot(o, sd) / 0.085));
    float kG = 0.745 + 0.06 * (1.0 - d) + (edge - 0.5) * 0.04 + (noise(gw * 14.0 + 21.0) - 0.5) * 0.08;
    k = max(k, max(kP, kG) * smoothstep(0.035, 0.06, r));
    return k;
  }
  float landLake(vec2 g) {
    float bor = smoothstep(0.5, 0.8, uConifer) * (1.0 - uSavanna) * (1.0 - uMed);
    if (bor < 0.01) return 0.0;
    return smoothstep(0.735, 0.745, landLakeK(g)) * bor;
  }
  float gLake = 0.0;
  // how much of the air marched to the ground behind this pixel lies in
  // front of what is drawn here: under 1 for a treetop standing up out of
  // a ground blizzard, which the march (stopping at the ground beyond it)
  // would bury in the drift behind
  float gAirK = 1.0;
  // how wooded the ground about this pixel is: the forest breaks the wind,
  // the snow lifting only off the open bog, the lakes and the bare tops
  float gShelter = 0.0;
  vec3 landColor(vec3 dir, vec3 hit, vec3 hazeCol, float shadow, float pix, float night) {
    gSeeThru = 0.0;
    gLake = 0.0;
    gAirK = 1.0;
    gShelter = 0.0;
    float seeThru = 0.0;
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
    // (against this crest's own height: at the face's foot, where it
    // meets the ground in front, exactly 1)
    // (the bare land's: a tree on the crest stands above it)
    float tanEl = dir.y / level;
    float bareTan = face ? landBare(ri, az) : 0.0;
    float topH = face ? bareTan * Ly.x + EYE_KM : 1.0;
    float down = face ? clamp((bareTan - tanEl) * Ly.x / max(topH, 0.004), 0.0, 1.0) : 1.0;
    // a tree on the skyline: this pixel is above the bare crest
    vec4 tr = face ? landTree(ri, az) : vec4(0.0);
    // (blended over a pixel where the trees meet the slope below: that
    // edge is land against land, which the skyline's smoothing never sees)
    float tree = 0.0;
    // (how near the top of a crown, for the snow it holds)
    float crownTop = 0.0;
    if (face && tr.x > 0.0) {
      float dBare = (landBare(ri, az + pix) - landBare(ri, az - pix)) / (2.0 * pix);
      tree = smoothstep(-0.5, 0.5, (tanEl - bareTan) / pix / sqrt(1.0 + dBare * dBare));
    }
    // (on a face, the ground climbs away from us up to the crest: its
    // patterns must vary up the slope too, not only along it, or they run
    // in vertical stripes; at the foot it is the ground in front)
    if (face) gp += flatDir.xz * (1.0 - down) * Ly.y * 0.6;
    // km of ground one pixel spans (a face looks back at us; the open
    // ground is seen at a slant, stretched along the view)
    float fp = face ? t * pix : t * pix * level / max(-dir.y, 0.002);
    // the ground's own swells, bigger on a plain (it rolls, as hills
    // would if they had been worn down)
    vec3 gN = groundN(gp, fp, mix(0.16, 0.11, uHills));

    // ---- the shape: a normal for every pixel ----
    vec3 n;
    float gully = 0.0;
    if (face) {
      // near the skyline the face turns with the skyline itself; lower,
      // with the spurs
      float e = 0.0025;
      float dTop = (landBare(ri, az + e) - landBare(ri, az - e)) / (2.0 * e);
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
      // (deep snow drifts the benches in: on white they read as
      // contour lines round the hill)
      rise *= mix(0.7 + 0.6 * bench, 1.0, 0.8 * max(uSnowDeep, uSnowMost) * uSnowCover);
      n = normalize(up - across * lat - flatDir * rise);
      gully = smoothstep(0.55, 0.25, s0) * smoothstep(0.05, 0.3, down);
      // the foot of a hill runs out into the open ground in front of it,
      // no seam: its slope eases into the ground's swells. On a plain the
      // rises are only gentler ground
      float foot = mix(1.0, smoothstep(0.5, 1.0, down), uHills);
      n = normalize(mix(n, gN, foot));
      gully *= 1.0 - foot;
    } else {
      n = gN;
    }

    // under the most packed snow (a mountain winter, metres of it) the
    // land is buried and rounded: its small folds smoothed over, the
    // gullies drifted in
    if (uSnowMost > 0.001) {
      n = normalize(mix(n, normalize(n * 0.45 + up), uSnowMost * 0.4));
      gully *= 1.0 - 0.85 * uSnowMost;
    }

    // ---- the colour of the ground ----
    // grassland: tawny gold where it is dry and open, olive and green in
    // the gullies and hollows, dark scrub here and there
    float big = noise(gp * 0.9 + row * 7.0);
    float fine = noise(gp * vec2(6.0, 3.0) + row * 3.1);
    vec3 gold = vec3(0.30, 0.22, 0.095);
    vec3 olive = vec3(0.11, 0.14, 0.05);
    vec3 scrub = vec3(0.05, 0.065, 0.032);
    float mid = noise(gp * 4.0 + 2.7) * 0.6 + noise(gp * 11.0 + 8.1) * 0.4;
    float dry = smoothstep(0.3, 0.75, big * 0.5 + mid * 0.32 + fine * 0.18) * (1.0 - 0.7 * gully);
    // (the grass at our feet greener and denser, the gold opening out
    // with distance, as in a meadow seen standing in it)
    dry *= mix(0.55, 1.0, smoothstep(0.15, 0.9, length(gp)));
    // (the season: lush in a green one, the gold spreading over all but
    // the wettest hollows in a dry one)
    dry = clamp(dry * mix(1.8, 0.4, uGreen) + mix(0.45, -0.15, uGreen), 0.0, 1.0);
    // (a continental autumn: gold, ochre rather than sand, with olive left
    // in the hollows; a Mediterranean summer or a savanna dry season goes
    // all the way to straw)
    dry = min(dry, mix(0.82, 1.0, max(uMed, uSavanna)) - 0.2 * gully);
    // (the climate's own wetness: a dry land's grass thinner and paler all
    // year, a wet land's lusher)
    dry = clamp(dry + (0.5 - uWet) * 0.55, 0.0, 1.0);
    // (the savanna's low rises as golden as the plain round them)
    // (in the dry season: in the rains they green with it)
    if (face) dry = mix(dry, max(dry, 0.8 - 0.3 * gully),
                        uSavanna * (1.0 - uHills) * (1.0 - smoothstep(0.3, 0.8, uGreen)));
    gold = mix(gold, vec3(0.31, 0.2, 0.07), (1.0 - max(uMed, uSavanna)) * 0.6);
    olive = mix(olive, vec3(0.075, 0.15, 0.035), smoothstep(0.5, 1.0, uGreen));
    // East Africa: the plains tawny and gold, swept with short-grass
    // flushes of fresh green where rain or a burn has passed; the plateau
    // and the escarpments up to it, with more rain, green the year round,
    // deeper green toward the tops and the further heights, only muted to
    // olive in the dry season
    float hiland = 0.0;      // (the highland farms' share, below)
    float woodlot = 0.0;     // (their scattered pine and eucalyptus)
    if (uSavanna > 0.01) {
      float flush = smoothstep(0.5, 0.72, noise(gp * 1.3 + 4.4)) * (face ? 0.35 : 0.7);
      float plat = face ? mix(0.35, 0.9, uHills) * mix(0.6, 1.0, smoothstep(0.0, 2.0, row))
                        * mix(1.0, 0.55, down) : 0.0;
      dry = mix(dry, dry * mix(0.6, 0.3, uGreen), flush * uSavanna);
      dry = mix(dry, dry * mix(0.3, 0.1, uGreen), plat * uSavanna);
      vec3 plateauG = mix(vec3(0.085, 0.105, 0.045), vec3(0.055, 0.1, 0.032), uGreen);
      vec3 flushG = mix(vec3(0.105, 0.125, 0.05), vec3(0.085, 0.145, 0.04), uGreen);
      olive = mix(olive, mix(flushG, plateauG, plat / max(plat + flush, 1e-3)),
                  min(plat + flush, 1.0) * uSavanna);
      // the green heights farmed, as in the Kenyan highlands and Iringa,
      // Mbeya and Morogoro: a patchwork over the plateau tops and the
      // further heights, the steep lower slopes left to the bush
      hiland = smoothstep(0.3, 0.6, plat) * smoothstep(0.35, 0.6, noise(gp * 0.8 + 12.0) + 0.25) * uSavanna;
      // (woodlots of pine and eucalyptus scattered over the heights,
      // strung out along the ridges, not laid in a grid)
      woodlot = smoothstep(0.7, 0.76, noise(gp * vec2(18.0, 9.0) + 21.0) + 0.1 * (1.0 - down)
                                       + 0.08 * noise(gp * 30.0 + 3.0))
              * smoothstep(0.3, 0.6, plat) * uSavanna;
    }
    vec3 alb = mix(olive, gold, dry);
    alb = mix(alb, scrub, smoothstep(0.62, 0.85, noise(gp * 3.3 + 9.0)) * 0.6 + gully * 0.25);
    // on the open ground, and most of all on a plain: a patchwork of
    // fields, irregular plots of stubble, green crop, pasture and turned
    // earth with soft edges; it averages out where a pixel spans several
    // (in the middle distance: close by, the wild grass at our feet)
    float plots = (face ? 0.85 * (1.0 - uHills) : mix(0.85, 0.3, uHills))
                * smoothstep(0.4, 2.5, length(gp)) * (1.0 - 0.85 * uSavanna) * (1.0 - 0.9 * smoothstep(0.5, 0.8, uConifer));
    float plotsLow = plots;
    plots = max(plots, hiland * 0.95);
    if (plots > 0.0) {
      // (the highland shambas small, a few hundred metres at most: a
      // finer grid than the lowland's fields)
      float pS = hiland > plotsLow ? 7.5 : 2.4;
      vec2 pq = gp * pS + vec2(noise(gp * 0.7 * pS / 2.4), noise(gp * 0.7 * pS / 2.4 + 5.0)) * 1.2;
      vec2 cell = floor(pq);
      vec2 fc = fract(pq);
      float k = landHash(cell.x * 7.31 + cell.y * 113.7 + uLandSeed);
      vec3 crop = k < 0.3 ? vec3(0.29, 0.22, 0.10)        // stubble
                : k < 0.55 ? vec3(0.10, 0.15, 0.05)       // green crop
                : k < 0.85 ? vec3(0.15, 0.16, 0.07)       // pasture
                : vec3(0.14, 0.10, 0.07);                 // turned earth
      // (and with the season: in a dry one the crops are harvested to
      // stubble and the pasture burnt gold; only the odd plot stays green)
      float sere = (1.0 - uGreen) * step(0.3, k) * step(k, 0.85) * step(mix(0.2, 0.06, uMed), fract(k * 13.7));
      crop = mix(crop, vec3(0.27, 0.205, 0.095), sere * 0.85);
      // (a darker margin where plots meet)
      float edge = smoothstep(0.0, 0.06, min(min(fc.x, 1.0 - fc.x), min(fc.y, 1.0 - fc.y)));
      crop *= mix(0.75, 1.0, edge);
      float sharp = 1.0 - smoothstep(0.2, 0.7, fp * pS);
      vec3 avg = mix(vec3(0.17, 0.155, 0.075), vec3(0.24, 0.185, 0.09), (1.0 - uGreen) * 0.75);
      // (the highlands' own: tea estates a bright even green all year;
      // maize shambas green in the rains, dry stalks after; red earth
      // turned for planting; dark woodlots of pine and eucalyptus; rough
      // grazing)
      if (hiland > plotsLow) {
        vec3 maize = mix(vec3(0.2, 0.16, 0.075), vec3(0.1, 0.14, 0.045), uGreen);
        // (sunflowers: sown with the rains, a sea of yellow heads as they
        // end, then bare brown stalks and seed heads awaiting harvest; out
        // of season, stubble)
        float sunG = smoothstep(0.35, 0.75, uGreen);
        float sunB = smoothstep(0.35, 0.6, uBloom) * sunG;
        // (never an even sheet: patches sown a week apart, some heads
        // turned away showing their green backs, gaps where the rain ran
        // off; the finer mottle only where a pixel is small enough to see it)
        float sDet = 1.0 - smoothstep(0.003, 0.01, fp);
        float blotch = noise(gp * 40.0 + 6.1) * 0.55
                     + mix(0.5, noise(gp * 160.0 + 2.4), sDet) * 0.3
                     + mix(0.5, noise(gp * 520.0 + 8.8), 1.0 - smoothstep(0.0008, 0.003, fp)) * 0.15;
        float yel = sunB * smoothstep(0.25, 0.7, blotch) * 0.9;
        vec3 sunfl = mix(mix(vec3(0.17, 0.13, 0.075), vec3(0.08, 0.125, 0.04), sunG),
                         mix(vec3(0.34, 0.25, 0.025), vec3(0.45, 0.33, 0.035), smoothstep(0.5, 0.9, blotch)), yel);
        // (the heads' green backs and leaves darker where they crowd)
        sunfl *= mix(1.0, 0.82 + 0.3 * blotch, sunG);
        // (banana groves: evergreen, glossy, in clumps a few metres across
        // with dark shade between; their leaves tattered and yellowing a
        // little in the dry season)
        float bClump = smoothstep(0.35, 0.65, noise(gp * 260.0 + 19.0));
        float bDetail = 1.0 - smoothstep(0.002, 0.007, fp);
        vec3 banana = mix(vec3(0.045, 0.085, 0.03), vec3(0.068, 0.082, 0.034), (1.0 - uGreen) * 0.45);
        banana *= mix(0.85, mix(0.55, 1.25, bClump), bDetail);
        vec3 hcrop = k < 0.18 ? vec3(0.06, 0.145, 0.032)                 // tea
                   : k < 0.4 ? maize
                   : k < 0.52 ? sunfl
                   : k < 0.64 ? banana
                   : k < 0.74 ? mix(vec3(0.21, 0.1, 0.055), vec3(0.15, 0.1, 0.05), uGreen)   // red earth
                   : mix(vec3(0.15, 0.14, 0.065), vec3(0.09, 0.13, 0.045), uGreen);         // grazing
        // (tea and bananas are dense to their edges: no darker margin)
        hcrop *= (k < 0.18 || (k > 0.52 && k < 0.64)) ? 1.0 : mix(0.82, 1.0, edge);
        crop = hcrop;
        avg = mix(vec3(0.12, 0.12, 0.055), vec3(0.075, 0.11, 0.04), uGreen);
      }
      alb = mix(alb, mix(avg, crop, sharp), plots);
    }
    if (woodlot > 0.001) {
      vec3 wl = mix(vec3(0.028, 0.045, 0.024), vec3(0.05, 0.058, 0.042),
                    smoothstep(0.4, 0.6, noise(gp * 5.0 + 40.0)));      // pine, eucalyptus
      wl *= 0.8 + 0.4 * mix(0.5, noise(gp * 150.0 + 7.0), 1.0 - smoothstep(0.004, 0.02, fp));
      alb = mix(alb, wl, woodlot);
    }
    // terraces on the farmed heights, as about Mbeya and Iringa: benches
    // following the contour, a few metres up each, a grassed riser below
    // each lip. Each is shaped, not painted: the bench faces the sky, the
    // riser the slope's way only steeper, so the light finds them as it
    // finds the hills; and with the sun behind the hill each riser throws
    // its shadow across the bench below, longer as the sun drops. Where a
    // pixel spans several, only the slope's own tone
    if (face && hiland > 0.01) {
      vec2 nh = normalize(n.xz + 1e-5);              // (downhill, outward)
      // (farm by farm, on the shambas' own grid: each terraced or not as
      // its owner chose, with its own step and its own start)
      vec2 tq = gp * 7.5 + vec2(noise(gp * 2.19), noise(gp * 2.19 + 5.0)) * 1.2;
      vec2 tc = floor(tq);
      float f1 = landHash(tc.x * 7.31 + tc.y * 113.7 + uLandSeed + 41.0);
      float f2 = fract(f1 * 37.3), f3 = fract(f1 * 91.7), f4 = fract(f1 * 13.1);
      // (a soft edge where one farm meets the next, a pixel or so)
      vec2 tf = fract(tq);
      float inFarm = smoothstep(0.0, 0.04, min(min(tf.x, 1.0 - tf.x), min(tf.y, 1.0 - tf.y)));
      float terr = hiland * (1.0 - woodlot) * smoothstep(0.06, 0.2, 1.0 - n.y)
                 * step(f1, 0.62) * mix(0.6, 1.0, inFarm) * (1.0 - uSnowCover);
      float riseKm = mix(0.0032, 0.0075, f2);
      float pxH = pix * t / riseKm;                  // a pixel, in terraces
      float vis = terr * (1.0 - smoothstep(0.3, 0.85, pxH));
      if (vis > 0.001) {
        // (along the contour, wavering gently as the ground does)
        float u = (bareTan - tanEl) * Ly.x / riseKm + f3 * 7.0
                + (noise(gp * mix(3.0, 8.0, f4) + 3.3 + f1 * 20.0) - 0.5) * mix(0.8, 2.4, f4);
        float f = fract(u);
        float aaF = clamp(pxH * 0.6, 0.02, 0.5);
        // (going down a step: the bench, then the riser at its lip; a
        // steep farm's risers taller against narrower benches)
        float rf = mix(0.3, 0.48, f3);
        float riser = smoothstep(1.0 - rf - aaF, 1.0 - rf + aaF, f) * (1.0 - smoothstep(1.0 - aaF, 1.0, f));
        // (the riser's own shadow on the bench beneath it: none with the
        // sun on the slope's face)
        vec3 sdT = normalize(uSunDir);
        float behindT = max(-dot(sdT.xz, nh), 0.0);
        float sl = clamp(0.3 * behindT / max(sdT.y, 0.05), 0.0, 1.0 - rf);
        float castT = (1.0 - smoothstep(sl - aaF, sl + aaF, f)) * (1.0 - riser) * step(0.0, sdT.y);
        // (the lip of each bench: a bund of rank grass, darker)
        float bund = smoothstep(1.0 - rf - 0.08 - aaF, 1.0 - rf - 0.02, f) * (1.0 - riser);
        vec3 nB = normalize(mix(n, up, 0.75));
        vec3 nR = normalize(vec3(nh.x, 0.3, nh.y));
        n = normalize(mix(n, normalize(mix(nB, nR, riser)), vis));
        alb = mix(alb, alb * vec3(0.62, 0.78, 0.6), max(riser * 0.7, bund * 0.5) * vis);
        alb *= 1.0 - 0.72 * castT * vis;
      }
    }
    // sisal estates out on the savanna plains, as about Tanga and
    // Morogoro: blocks a kilometre or two across, cleared of the bush,
    // in straight rows of blue-grey rosettes with red earth between them;
    // further off, only their tone
    // the Mediterranean plain's farming (Andalusia, Tuscany, the Greek
    // lowlands): olive groves, vineyards, wheat between; the ground under
    // them ploughed pale in the dry summer, green with weeds after the
    // winter rains. (Trees and vines drawn below; here their ground)
    float grove = 0.0, vine = 0.0;
    if (!face && uMed > 0.01) {
      // (a ragged edge, not a ruled line: the grove's last trees
      // straggling out into the grass)
      float zone = noise(gp * 1.1 + 50.0) * 0.75 + noise(gp * 4.0 + 13.0) * 0.17 + noise(gp * 14.0 + 2.0) * 0.08;
      // (we stand at the edge of an olive grove: it fills the near ground
      // ahead, a few hundred metres, before the farms beyond)
      zone -= 0.35 * (1.0 - smoothstep(0.12, 0.35, length(gp)));
      grove = smoothstep(0.5, 0.42, zone) * uMed;
      vine = smoothstep(0.5, 0.53, zone) * smoothstep(0.64, 0.6, zone) * uMed;
      // (not right at our feet: we stand at a field's edge)
      float near = smoothstep(0.035, 0.05, length(gp));
      grove *= near; vine *= near * smoothstep(0.08, 0.14, length(gp));
      // (the soil a warm ochre of a piece with the straw round it)
      vec3 soil = mix(vec3(0.28, 0.215, 0.13), vec3(0.27, 0.2, 0.115), smoothstep(0.4, 0.6, noise(gp * 2.0 + 3.0)));
      // (furrows from the plough, a little darker, fine)
      soil *= 0.92 + 0.12 * mix(0.5, noise(gp * vec2(900.0, 90.0)), 1.0 - smoothstep(0.0005, 0.002, fp));
      vec3 underG = mix(soil, vec3(0.1, 0.13, 0.05), smoothstep(0.45, 0.85, uGreen) * 0.75);
      // (not all ploughed: under the old trees strips and patches of
      // the dry grass are left, more toward the grove's edge)
      float tilled = smoothstep(0.25, 0.65, noise(gp * 7.0 + 21.0) * 0.7 + noise(gp * 30.0 + 4.0) * 0.3 + 0.25 * grove);
      alb = mix(alb, underG, max(grove * mix(0.35, 0.95, tilled), vine) * (1.0 - uSnowCover));
      // vines: rows two and a half metres apart, each a hedge of leaves on
      // its wire, the soil between; each vineyard its own way. Green from
      // May, gold and rust in October, bare stocks over winter
      if (vine > 0.0) {
        // (in blocks a hundred-odd metres across, tracks and grass
        // between, the odd one fallow; each its own way, its own variety
        // and age)
        vec2 vq = gp * 6.5 + vec2(noise(gp * 1.9), noise(gp * 1.9 + 5.0)) * 1.2;
        vec2 vc = floor(vq);
        vec2 vf = fract(vq);
        float vEdge = min(min(vf.x, 1.0 - vf.x), min(vf.y, 1.0 - vf.y));
        float hb = landHash(vc.x * 3.7 + vc.y * 19.1 + 4.0);
        vine *= smoothstep(0.015, 0.07, vEdge) * step(0.12, fract(hb * 7.3));
        float ang = (hb < 0.5 ? 0.0 : 1.5708) + (fract(hb * 29.0) - 0.5) * 0.5 + 0.4;
        vec2 ax = vec2(cos(ang), sin(ang));
        float uu = dot(gp, ax) / 0.0025;
        float fr = fract(uu);
        float vis = 1.0 - smoothstep(0.3, 0.7, fwidth(uu));
        // (each vine variety its own autumn: gold, or red)
        float redV = step(0.5, landHash(vc.x * 1.3 + vc.y * 7.9 + 2.0));
        float age = fract(hb * 53.0);
        // (a summer vine's green is dusty, olive, never a lawn's)
        vec3 vleaf = mix(mix(vec3(0.085, 0.1, 0.042), vec3(0.105, 0.115, 0.05), age),
                         mix(vec3(0.29, 0.2, 0.05), vec3(0.24, 0.085, 0.045), redV),
                         smoothstep(0.1, 0.6, uTurn) * mix(0.35, 1.0, fract(hb * 17.0)));
        float leafed = 1.0 - smoothstep(0.3, 0.9, uBare);
        vec3 vrow = mix(vec3(0.12, 0.1, 0.08), vleaf, leafed);          // (bare: the stocks)
        // (a hedge on its wire a metre and a half tall stands up off the
        // ground: looking across the rows from our height, each hides the
        // soil behind it, so a vineyard further off is all leaves; looking
        // along them, the soil shows down each alley)
        float cotE = level / max(-dir.y, 0.002);
        float across = abs(dot(normalize(dir.xz + 1e-6), ax));
        float hw = mix(0.15, 0.32, leafed);                               // (its width, in rows)
        float cov = clamp(hw + mix(0.2, 0.6, leafed) * cotE * across, 0.0, 0.9);
        // (resolved: the hedge's lit top and its shaded side, the alley's
        // soil; else their mix)
        float onH = 1.0 - smoothstep(cov - 0.06, cov + 0.02, fr);
        float topH = 1.0 - smoothstep(hw - 0.05, hw + 0.03, fr);
        vec3 hedgeC = vrow * mix(0.72, 1.12, topH);
        vec3 nearV = mix(alb, hedgeC, onH);
        // (and where they merge, the rows still show as long streaks of
        // stronger and weaker vines running their way)
        vec2 rd = vec2(-ax.y, ax.x);
        float streak = noise(vec2(dot(gp, rd) * 25.0, dot(gp, ax) * 160.0) + hb * 40.0);
        vec3 farV = mix(alb, vrow * mix(0.72, 0.95, hw / max(cov, 0.01)) * (0.85 + 0.3 * streak), cov);
        alb = mix(alb, mix(farV, nearV, vis),
                  vine * (1.0 - uSnowCover));
      }
    }
    // the northern plain: a mire in a clearing of the taiga. Sphagnum
    // moss, yellow-green and rusty red, rust and orange in the autumn;
    // drier hummocks of dwarf heath and pale reindeer lichen; dark pools;
    // in July the cotton grass white over it
    float bor = smoothstep(0.5, 0.8, uConifer);
    if (bor > 0.01) {
      float hum = noise(gp * 22.0 + 3.0) * 0.6 + noise(gp * 70.0 + 9.0) * 0.4;
      float autumnB = smoothstep(0.1, 0.6, uTurn);
      vec3 moss = mix(vec3(0.15, 0.15, 0.06), vec3(0.15, 0.1, 0.055), smoothstep(0.5, 0.75, noise(gp * 4.0 + 1.0)) * 0.8);
      moss = mix(moss, mix(vec3(0.19, 0.1, 0.045), vec3(0.22, 0.15, 0.05), noise(gp * 3.0)), autumnB * 0.7);
      vec3 heath = mix(vec3(0.075, 0.07, 0.05), vec3(0.12, 0.06, 0.045), autumnB);
      vec3 lichen = vec3(0.3, 0.3, 0.25);
      vec3 mire = mix(moss, heath, face ? 0.4 + 0.5 * smoothstep(0.3, 0.6, hum) : smoothstep(0.5, 0.7, hum));
      mire = mix(mire, lichen, smoothstep(0.7, 0.85, noise(gp * 160.0 + 5.0) * 0.5 + hum * 0.5) * (face ? 0.15 : 0.45));
      // (pools, dark, the sky faint in them)
      float pool = smoothstep(0.66, 0.7, noise(gp * 12.0 + 40.0)) * smoothstep(0.5, 0.3, hum) * (face ? 0.0 : 1.0);
      mire = mix(mire, vec3(0.035, 0.045, 0.06), pool * 0.85);
      // (the cotton grass: a white haze over the wet moss in high summer)
      float cotton = smoothstep(0.55, 0.75, uGreen) * (1.0 - autumnB) * smoothstep(0.5, 0.35, hum)
                   * smoothstep(0.5, 0.7, noise(gp * 40.0 + 6.0));
      mire = mix(mire, vec3(0.34, 0.34, 0.31), cotton * (face ? 0.0 : 0.35) * (1.0 - pool));
      // (snow over it all in winter, as elsewhere: drawn below)
      alb = mix(alb, mire, bor * 0.9);
      if (!face) {
        float kL = landLakeK(gp);
        float nearOk = bor * (1.0 - uSavanna) * (1.0 - uMed);
        // (a shore of granite and pale sand, boulders, a few metres)
        float shore = smoothstep(0.725, 0.735, kL) * nearOk;
        vec3 shoreC = mix(vec3(0.24, 0.21, 0.18), vec3(0.12, 0.11, 0.1), smoothstep(0.4, 0.6, noise(gp * 300.0)));
        alb = mix(alb, shoreC, shore * 0.9);
        gLake = smoothstep(0.735, 0.745, kL) * nearOk;
        // (boulders of granite in the shallows, grey, a dark wet foot)
        float shallow = 1.0 - smoothstep(0.745, 0.765, kL);
        float boulder = smoothstep(0.62, 0.66, noise(gp * 380.0 + 17.0)) * shallow * gLake
                      * (1.0 - smoothstep(0.004, 0.012, fp));
        alb = mix(alb, mix(vec3(0.07, 0.065, 0.06), vec3(0.26, 0.24, 0.22), smoothstep(0.66, 0.74, noise(gp * 380.0 + 17.0))), boulder);
        gLake *= 1.0 - boulder;
        // (frozen and snowed over in the winter: the snow lies on it below)
        alb = mix(alb, vec3(0.2, 0.21, 0.22), gLake);
      }
    }
    float sisal = 0.0;
    if (!face && uSavanna > 0.01) {
      vec2 ax = vec2(0.8, 0.6);
      vec2 eq = vec2(dot(gp, ax), dot(gp, vec2(-ax.y, ax.x))) / 1.6;
      vec2 ec = floor(eq), ef = fract(eq);
      float he = landHash(ec.x * 11.3 + ec.y * 71.9 + uLandSeed + 3.0);
      float inset = min(min(ef.x, 1.0 - ef.x), min(ef.y, 1.0 - ef.y));
      sisal = step(he, 0.28) * smoothstep(0.04, 0.06, inset) * uSavanna
            * smoothstep(0.45, 0.7, length(gp)) * (1.0 - uSnowCover);
      if (sisal > 0.0) {
        float pitch = 0.004;                      // km, row to row
        float uu = eq.y * 1.6 / pitch;
        float ru = fract(uu);
        // (and plant by plant along the row)
        float pv = fract(eq.x * 1.6 / 0.0025);
        float plant = smoothstep(0.42, 0.28, abs(ru - 0.5)) * mix(1.0, smoothstep(0.5, 0.3, abs(pv - 0.5)), 0.5);
        // (rows seen end-on stay sharp a long way; side-on they merge)
        float vis = 1.0 - smoothstep(0.25, 0.6, fwidth(uu));
        vec3 agave = mix(vec3(0.115, 0.145, 0.13), vec3(0.085, 0.13, 0.1), uGreen);
        vec3 between = mix(vec3(0.21, 0.115, 0.06), vec3(0.15, 0.12, 0.06), uGreen);
        // (a young block among the mature ones, the rosettes small)
        float mature = step(0.08, he);
        vec3 avgS = mix(between, agave, mix(0.35, 0.65, mature));
        vec3 rows = mix(between, agave * (0.8 + 0.4 * smoothstep(0.42, 0.1, abs(ru - 0.5))),
                        plant * mix(0.6, 1.0, mature));
        alb = mix(alb, mix(avgS, rows, vis), sisal);
      }
    }
    // the savanna's red earth, bare between the grass clumps, more of it
    // in a dry season
    if (uSavanna > 0.01) {
      float earth = smoothstep(0.55, 0.8, noise(gp * 5.0 + 2.2) * 0.6 + noise(gp * 40.0) * 0.4)
                  * uSavanna * mix(0.25, 0.08, uGreen);
      alb = mix(alb, vec3(0.22, 0.12, 0.065), earth);
    }
    // a dry land's bare ground: dusty brown earth between the grass
    if (uWet < 0.4) {
      float bare = smoothstep(0.5, 0.75, noise(gp * 6.0 + 9.9) * 0.6 + noise(gp * 45.0 + 2.0) * 0.4)
                 * smoothstep(0.4, 0.05, uWet) * (1.0 - plots * 0.5);
      alb = mix(alb, mix(vec3(0.2, 0.16, 0.11), vec3(0.22, 0.12, 0.065), uSavanna), bare * 0.8);
    }
    // tussocks in the grass at our feet: clumps half a metre across, each
    // a little mound (lit on the sun's side, its foot in shadow among its
    // neighbours), some yellowing, some blue-green; in a dry season their
    // tops pale with seed heads. Where a pixel spans several, only their
    // average (the mottle below carries on further out)
    float tuft = face ? 0.0 : (1.0 - smoothstep(0.0004, 0.0016, fp)) * (1.0 - uSnowCover * 0.8);
    if (tuft > 0.001) {
      float ts = 0.0005;                          // km between tussocks
      vec2 cq = gp / ts;
      vec2 id0 = floor(cq);
      float d = 9.0;
      vec2 fc = vec2(0.0);
      float tk = 0.5;
      for (int k = 0; k < 9; k++) {
        vec2 id = id0 + vec2(float(k - (k / 3) * 3) - 1.0, float(k / 3) - 1.0);
        vec2 jit = vec2(landHash(id.x * 3.3 + id.y * 15.1), landHash(id.y * 7.9 - id.x * 2.7));
        float rad = 0.5 + 0.55 * landHash(id.x * 5.1 + id.y * 3.9);
        vec2 o = (cq - id - jit) / rad;
        float dd = length(o);
        if (dd < d) { d = dd; fc = o; tk = landHash(id.x * 8.3 + id.y * 4.7 + 0.3); }
      }
      vec3 hue = tk < 0.35 ? vec3(1.12, 1.05, 0.75)       // yellowing
               : tk < 0.65 ? vec3(0.86, 1.04, 0.98)       // blue-green
               : vec3(1.0);
      vec3 tAlb = alb * hue * mix(0.62, 1.05, smoothstep(1.0, 0.35, d));
      tAlb += vec3(0.06, 0.052, 0.035) * dry * smoothstep(0.55, 0.1, d);
      // (their average, so the near grass is no brighter or darker than
      // the grass beyond it)
      vec3 tAvg = alb * (0.9 + 0.025 * dry);
      alb = mix(alb, alb + (tAlb - tAvg), tuft);
      fc = clamp(fc, -1.0, 1.0);
      n = normalize(n + vec3(fc.x, 0.0, fc.y) * 0.5 * tuft);
    }
    // wildflowers in the meadow at our feet: drifts of red poppies, white
    // daisies, a little pink and yellow, in the greener grass; each flower
    // a speck where a pixel can hold it, further off only their tint
    float bloom = face ? 0.0 : min(uBloom * 1.4, 1.0) * (1.0 - 0.5 * dry) * (1.0 - uSnowCover) * (1.0 - plots)
                * smoothstep(0.35, 0.65, noise(gp * 55.0 + 3.3))
                * (1.0 - smoothstep(0.004, 0.02, fp));
    if (bloom > 0.001) {
      vec2 fc = gp * 2500.0;                      // 40 cm cells
      vec2 id = floor(fc);
      float hh = landHash(id.x * 3.1 + id.y * 71.7 + 0.5);
      float hk = landHash(id.y * 5.7 - id.x * 13.3 + 0.25);
      vec2 jit = vec2(landHash(id.x * 7.7 + id.y * 1.3), landHash(id.y * 9.1 + id.x * 2.9));
      float speck = smoothstep(0.3, 0.16, length(fract(fc) - 0.2 - 0.6 * jit))
                  * step(1.0 - 0.85 * bloom, hh);
      vec3 petal = hk < 0.45 ? vec3(0.40, 0.025, 0.04)      // poppy
                 : hk < 0.78 ? vec3(0.50, 0.50, 0.45)       // daisy
                 : hk < 0.9 ? vec3(0.42, 0.08, 0.22)        // pink
                 : vec3(0.50, 0.38, 0.04);                  // buttercup
      float sharp = 1.0 - smoothstep(0.0003, 0.0012, fp);
      alb = mix(alb, mix(vec3(0.42, 0.24, 0.17), petal, sharp),
                mix(0.13 * bloom, speck, sharp));
    }
    // close by, the ground's own mottle: tufts and bare patches, too fine
    // to draw far off
    float near = 1.0 - smoothstep(0.004, 0.02, fp);
    if (near > 0.0) {
      float m = noise(gp * vec2(90.0, 35.0)) * 0.6 + noise(gp * vec2(260.0, 90.0)) * 0.4;
      alb *= 1.0 + (m - 0.5) * 0.7 * near;
    }
    // the far range, and the upper slopes of the middle one: bare rock,
    // grey-brown, with scree pale in the gullies
    float rock = !face ? 0.0 : row > 2.5 ? 1.0 : row > 1.5 ? (1.0 - smoothstep(0.15, 0.55, down)) * 0.7 : 0.0;
    rock *= uHills;
    vec3 stone = mix(vec3(0.17, 0.155, 0.14), vec3(0.24, 0.22, 0.2), gully);
    alb = mix(alb, stone, rock);
    // (a Mediterranean hillside: pale limestone breaking through the thin
    // soil on the upper slopes and crests, garrigue between)
    if (face && uMed > 0.01) {
      float lime = smoothstep(0.55, 0.8, noise(gp * 7.0 + 4.4) * 0.65 + noise(gp * 30.0) * 0.35)
                 * (1.0 - smoothstep(0.2, 0.7, down)) * uMed * uHills;
      alb = mix(alb, vec3(0.3, 0.28, 0.24), lime * 0.8);
      rock = max(rock, lime * 0.6);
    }
    // (the northern hills: the old shield breaking through, whalebacks of
    // pink-grey granite scraped bare by the ice, black with lichen in
    // streaks, most on the crests and shoulders; and the far fells bare
    // above the trees, a brown heath of crowberry and lichen, rust in
    // the autumn)
    if (face && bor > 0.01) {
      float gran = smoothstep(0.58, 0.72, noise(gp * 5.0 + 17.0) * 0.6 + noise(gp * 22.0 + 3.0) * 0.4
                                          + (1.0 - smoothstep(0.1, 0.6, down)) * 0.12 - gully * 0.2)
                 * bor * uHills * (1.0 - rock);
      vec3 granite = mix(vec3(0.22, 0.19, 0.175), vec3(0.3, 0.27, 0.25), noise(gp * 90.0 + 2.0));
      granite *= 1.0 - 0.55 * smoothstep(0.55, 0.75, noise(gp * vec2(40.0, 260.0) + 9.0));
      alb = mix(alb, granite, gran * 0.9);
      vec3 fell = mix(vec3(0.13, 0.115, 0.085), vec3(0.16, 0.085, 0.05), smoothstep(0.1, 0.6, uTurn));
      fell = mix(fell, vec3(0.26, 0.25, 0.21), smoothstep(0.6, 0.8, noise(gp * 14.0 + 6.0)) * 0.5);
      alb = mix(alb, fell, rock * bor * 0.75);
      rock = max(rock, gran * 0.85);
    }
    // the trees: dark foliage, cypress darker and bluer, each crown in
    // clumps of leaves (lit tufts, dark hollows) where a pixel holds them,
    // and rounded: lit on the sun's side, shaded below and on the other
    vec3 albGround = alb;
    if (tree > 0.0) {
      float tv = clamp((tanEl - bareTan) * Ly.x / max(tr.x, 1e-4), 0.0, 1.0);
      float spire = (tr.z > 0.5 && tr.z < 2.5) ? 1.0 : 0.0;
      vec3 broad = mix(vec3(0.07, 0.10, 0.035), vec3(0.07, 0.08, 0.05), uMed);
      vec3 leaf = tr.z > 3.5 ? vec3(0.17, 0.14, 0.12)
                : tr.z > 2.5 ? mix(vec3(0.06, 0.085, 0.04), vec3(0.085, 0.095, 0.04), uSavanna)
                : tr.z > 1.5 ? vec3(0.038, 0.062, 0.048)
                : tr.z > 0.5 ? vec3(0.05, 0.075, 0.035)
                : leafYear(broad, fract(tr.w * 3.7));
      leaf *= 0.8 + 0.4 * fract(tr.w * 7.3);
      float leafPx = Ly.x * pix * 900.0;
      float clump = noise(vec2(az * Ly.x, tanEl * Ly.x) * 900.0 + tr.w * 13.0);
      leaf *= 1.0 + (clump - 0.5) * 0.9 * (1.0 - smoothstep(0.5, 1.5, leafPx));
      alb = mix(alb, leaf * mix(0.75, 1.0, tv), tree);
      // (a flat-topped tree is a parasol: a thin crown on a bare trunk,
      // the sky, or the land beyond, seen under it)
      if (tr.z > 3.5) {
        // a baobab: a vast bottle of a trunk, grey-pink, swelling to its
        // middle and pinched at the top, then its branches, stubby and
        // splayed like roots in the air, the sky between them; in the wet
        // season a thin green crown on them
        float tw = 0.32 * (1.0 + 0.2 * sin(tv * 3.2)) * (1.0 - 0.35 * smoothstep(0.45, 0.62, tv));
        bool trunk = abs(tr.y) < tw && tv < 0.62;
        float br = landNoise(tr.y * 9.0 + floor(tv * 5.0) * 3.7 + tr.w * 11.0);
        float fork = smoothstep(0.5, 0.62, br + 0.25 * (1.0 - abs(tr.y)));
        float leafy = smoothstep(0.4, 0.8, uGreen);
        float crown = tv >= 0.62 ? max(fork, leafy * 0.85) : 0.0;
        seeThru = tree * (trunk ? 0.0 : 1.0 - crown);
        vec3 bark = vec3(0.17, 0.138, 0.105) * (0.8 + 0.3 * smoothstep(-tw, tw, tr.y));
        alb = mix(alb, mix(bark, vec3(0.07, 0.09, 0.04), leafy * step(0.62, tv) * (1.0 - fork * 0.5)), tree);
      } else if (tr.z > 2.5) {
        // (an umbrella thorn: its canopy a thin, flat layer, thinnest at
        // its drooping rim; under it a short trunk forking into a fan of
        // three or four thin branches, the sky between them)
        float aLeaf = smoothstep(0.3, 0.8, uGreen);
        float under = 0.78 - 0.1 * tr.y * tr.y - 0.05 * aLeaf;   // the canopy's underside
        float fan = 9.0;
        float bh = clamp((tv - 0.18) / max(under - 0.18, 0.05), 0.0, 1.0);
        for (int b = 0; b < 4; b++) {
          float sp = (float(b) - 1.5) * 0.5 + (fract(tr.w * (3.1 + float(b))) - 0.5) * 0.2;
          fan = min(fan, abs(tr.y - sp * bh));
        }
        float stem = tv < 0.18 ? abs(tr.y) : fan;
        float limb = 1.0 - smoothstep(0.03, 0.06, stem);
        float canopy = smoothstep(under - 0.03, under + 0.03, tv);
        seeThru = tree * (1.0 - max(canopy, limb));
        alb = mix(alb, vec3(0.05, 0.04, 0.035), tree * limb * (1.0 - canopy));
        // (the canopy as the acacias' out on the grass: dark below, olive
        // on top where the sun is on it)
        float ct = smoothstep(under, 1.0, tv);
        vec3 cc = mix(mix(vec3(0.034, 0.034, 0.022), vec3(0.085, 0.08, 0.048), ct),
                      mix(vec3(0.024, 0.04, 0.015), vec3(0.06, 0.1, 0.03), ct), aLeaf);
        alb = mix(alb, cc, tree * canopy * uSavanna);
      }
      // (what shows between the limbs: land, if any lies behind, the plain
      // running on to the horizon or a row of hills; drawn as the ground at
      // the tree's foot, which is near enough the same. Else the sky, which
      // the caller has)
      if (seeThru > 0.0) {
        float behind = -0.0028;                      // the plain's horizon
        for (int j = 0; j < 4; j++) {
          if (j > ri) behind = max(behind, landTop(j, az));
        }
        if (behind > tanEl) {
          alb = mix(alb, albGround, seeThru);
          tree *= 1.0 - seeThru;
          seeThru = 0.0;
        }
      }
      crownTop = mix(tv, 1.0 - abs(tr.y), 0.35);
      float side = tr.y;
      float lean = mix(tv - 0.45, 0.25, spire);
      vec3 tn = normalize(across * side + up * lean - flatDir * sqrt(max(1.0 - side * side, 0.05)));
      // (an acacia's flat canopy faces the sky, as the ground does: lit
      // as those out on the grass are)
      if (tr.z > 2.5 && tr.z < 3.5) tn = normalize(mix(tn, up, 0.8 * uSavanna));
      // (a baobab's round trunk, far off, half to the sky: its shaded side
      // lit warm by the grass round it too, never a cold blue cut-out)
      if (tr.z > 3.5) tn = normalize(mix(tn, up, 0.55));
      // (so too a Mediterranean skyline's oaks and cypress: their shaded
      // side lit by the bright dry ground round them, not a black cut-out)
      if (tr.z < 2.5) tn = normalize(mix(tn, up, 0.45 * uMed));
      n = normalize(mix(n, tn, tree));
      gully *= 1.0 - tree;
      rock *= 1.0 - tree;
      dry *= 1.0 - tree;
    }
    // woods down the hills' faces: they follow the water, so they gather
    // in the gullies and on the lower slopes and thin out on the dry ground
    // above, ragged at their edges, none on the bare rock. Close by, every
    // crown is a small dome lit on the sun's side with shadow between the
    // crowns; further off, only the canopy's darker tone
    float wood = 0.0;
    float woodGap = 0.0, woodSharp = 0.0;
    float layW = 0.0;              // (the woods' lay, for the scrub at their edge)
    if (face && tree < 0.5 && max(uHills, bor) > 0.01) {
      float lay = noise(gp * 1.6 + row * 4.3) * 0.55 + noise(gp * 6.0 + 1.7) * 0.25
                + gully * 0.45 + smoothstep(0.2, 0.8, down) * 0.15 - dry * 0.2;
      // (and over the hilltops, from the woods on the crest: one forest
      // running from the skyline down into the folds)
      if (ri < 2) lay += landGrove(ri, az) * (1.0 - smoothstep(0.05, 0.6, down)) * 0.7;
      // (in the north the forest closes over nearly all, but for bogs in
      // the hollows and the bare rock)
      lay += bor * (0.22 + dry * 0.2 - 0.6 * smoothstep(0.66, 0.76, noise(gp * 4.5 + 51.0)) * smoothstep(0.65, 0.9, down));
      layW = lay;
      // (the boreal forest covers the hills but for bogs and bare tops)
      float wl = mix(0.47, 0.36, smoothstep(0.5, 0.9, uConifer)) + (0.5 - uWet) * 0.3;
      wood = smoothstep(wl, wl + 0.1, lay) * (1.0 - rock) * max(uHills, bor)
           * (1.0 - uSavanna) * (1.0 - 0.3 * uMed);
      gShelter = wood;
      if (wood > 0.001) {
        // (crowns scattered as a canopy grows, not on a grid: the nearest
        // of the neighbouring crowns, each its own size, packed close)
        float cs0 = 0.008;                          // km between crowns
        vec2 cq = gp / cs0;
        vec2 id0 = floor(cq);
        float d = 9.0;
        vec2 fc = vec2(0.0);
        float tone = 0.5;
        for (int k = 0; k < 9; k++) {
          vec2 id = id0 + vec2(float(k - (k / 3) * 3) - 1.0, float(k / 3) - 1.0);
          vec2 jit = vec2(landHash(id.x * 4.1 + id.y * 17.3), landHash(id.y * 6.7 - id.x * 3.3));
          float rad = 0.55 + 0.5 * landHash(id.x * 2.9 + id.y * 8.3);
          vec2 o = (cq - id - jit) / rad;
          float dd = length(o);
          if (dd < d) { d = dd; fc = o; tone = landHash(id.x * 9.7 + id.y * 2.3); }
        }
        // (spruce and fir among the broadleaves, by their share)
        bool con = fract(tone * 13.1) < uConifer - bor * 0.9 * (smoothstep(0.42, 0.68, noise(gp * 5.0 + 13.0)) - 0.25);
        // (under fresh snow the crowns' own pattern is lost in it: white
        // on the boughs against dark gaps would draw every crown as a
        // cobble)
        float sharp = (1.0 - smoothstep(0.3, 1.0, fp / cs0)) * (1.0 - 0.85 * max(uSnowTrees, uSnowMost));
        woodGap = smoothstep(0.7, 1.0, d);
        woodSharp = sharp;
        vec3 leaf = con ? vec3(0.033, 0.055, 0.042)
                  : leafYear(mix(vec3(0.055, 0.08, 0.032), vec3(0.062, 0.07, 0.045), uMed), fract(tone * 7.9));
        leaf *= 0.85 + 0.3 * tone;
        // (the gaps between crowns in shadow; at a distance, their share;
        // a spruce a cone, lit down its sunny flank with a sharp ridge)
        float lit = con ? 0.45 + 0.55 * smoothstep(0.2, -0.4, fc.x) * smoothstep(1.0, 0.4, d) : smoothstep(1.0, 0.5, d);
        leaf *= mix(0.82, mix(con ? 0.5 : 0.62, 1.0, lit), sharp);
        // (and a far wood's tone: its share of spruce, its share turned or
        // bare, averaged)
        if (sharp < 0.999) {
          vec3 far = mix(leafYear(mix(vec3(0.055, 0.08, 0.032), vec3(0.062, 0.07, 0.045), uMed), 0.45),
                         vec3(0.033, 0.055, 0.042), uConifer) * 0.82;
          leaf = mix(mix(far, leaf, 0.35), leaf, sharp);
        }
        alb = mix(alb, leaf, wood);
        // (a canopy's snow is not crown by crown: see the blotches below)
        crownTop = -1.0;
        fc = clamp(fc, -1.0, 1.0);
        vec3 cn = normalize(vec3(fc.x, 1.0, fc.y));
        n = normalize(mix(n, normalize(n + cn - up), wood * sharp * 0.4 * (1.0 - 0.85 * bor * smoothstep(0.1, 0.5, uSnowCover))));
      }
    }
    // shrubs and scrub, a metre or two high and a few across: on the
    // hills a ragged fringe where the woods give out, and patches of gorse
    // and heather on the dry open slopes, juniper among the rock; on the
    // open ground, bramble and hawthorn along the field margins (with
    // gaps) and the odd bush out in the meadow. Each bush a low dome, lit
    // on the sun's side, its foot in shadow; further off, only their share
    // of the ground's tone. Evergreen mostly, so in a dry season they stand
    // dark on the gold; gorse and broom flower yellow in spring, heather
    // purple at summer's end
    float shrub = 0.0, shrubDome = 0.0;
    // (the north's upright trees, and their shadows on the ground: the
    // snow holds to them as to trees, and their shadows lie on it)
    float upTree = 0.0, upShad = 0.0, upCon = 0.0;
    if (tree < 0.5 && wood < 0.95) {
      float place = 0.0;
      float onHill = face ? uHills : 0.0;
      if (onHill > 0.01) {
        float fringe = smoothstep(0.36 - max(0.5 - uWet, 0.0) * 0.4, 0.48, layW) * (1.0 - wood);
        float dryC = (0.5 - uWet) * 0.3;     // (a drier land: more scrub, less wood)
        float heath = smoothstep(0.46 - dryC, 0.68 - dryC, noise(gp * 2.2 + 31.0)) * (0.55 + 0.45 * dry);
        // (scrub grows in clumps, a few tens of metres across, with open
        // grass between: not an even scatter)
        float clump = smoothstep(0.34, 0.56, noise(gp * 11.0 + 3.7));
        place = max(fringe * mix(0.55, 1.0, clump), heath * 0.95 * clump) * (1.0 - 0.6 * rock) * onHill;
        // (a Mediterranean hillside is maquis: dense evergreen scrub over
        // most of it; the savanna's, thorn bushes scattered thin)
        place = mix(place, max(place, smoothstep(0.42, 0.68, noise(gp * 4.0 + 8.0)) * 0.9), uMed * (1.0 - rock));
        // (the savanna's hillsides open grass under their thorns: a bush
        // here and there, fewer toward the tops)
      } else if (!face || uHills < 0.5) {
        // (the plots' own grid: a margin where two meet, broken by gates
        // and gaps)
        vec2 pq = gp * 2.4 + vec2(noise(gp * 0.7), noise(gp * 0.7 + 5.0)) * 1.2;
        vec2 fq = fract(pq);
        float edge = min(min(fq.x, 1.0 - fq.x), min(fq.y, 1.0 - fq.y));
        float margin = (1.0 - smoothstep(0.02, 0.06, edge)) * smoothstep(0.35, 0.55, noise(gp * 30.0 + 2.0))
                     * smoothstep(0.3, 0.8, length(gp));
        float lone = smoothstep(0.66 - max(0.5 - uWet, 0.0) * 0.4, 0.82, noise(gp * 14.0 + 5.0)) * mix(0.6, 0.85, uHills) * (1.0 - 0.75 * uSavanna) * (1.0 - 0.45 * uMed);
        place = max(margin * 0.9 * (1.0 - 0.7 * uMed) * (1.0 - bor), lone * (1.0 - 0.6 * bor)) * (1.0 - 0.6 * uHills * float(face)) * (1.0 - sisal) 
              * (1.0 - max(grove, vine));
      }
      // (the savanna's slopes: thick thorn scrub and evergreen thicket in
      // clumps between the trees, banked along the gullies, thinner on
      // the exposed tops but never gone)
      if (face && uSavanna > 0.01) {
        float thick = (smoothstep(0.36, 0.64, noise(gp * 6.0 + 1.0)) * 0.7
                       + smoothstep(0.5, 0.7, noise(gp * 17.0 + 4.0)) * 0.25 + gully * 0.4)
                    * mix(0.45, 1.0, smoothstep(0.1, 0.7, down)) * (1.0 - 0.6 * rock);
        place = mix(place, max(place * 0.3, min(thick, 0.95)), uSavanna) * (1.0 - 0.8 * max(hiland, woodlot));
      }
      // (the taiga's slopes: forest, bog and rock, little scrub)
      if (face) place *= 1.0 - 0.85 * bor;
      if (face && uMed > 0.01) {
        // (the Mediterranean hills' foot farmed: the olive groves climbing
        // the first of the slope, the maquis above them)
        place *= 1.0 - 0.8 * uMed * smoothstep(0.65, 0.92, down);
      }
      if (place > 0.01) {
        // km between bushes (out on the open ground, hawthorns and
        // elders, bigger and further apart than the hill scrub)
        float cs = face ? 0.0028 : mix(0.007, 0.0042, uMed);
        // (on open ground the bushes are seen side-on: a bush shows about
        // as tall as it is wide, while the ground it stands on is squashed
        // to a sliver. So they are laid out in rings round the eye, each
        // ring as deep as a bush there shows tall (deeper the further off),
        // and across each ring a bush's width apart: every bush reads
        // upright, not as a brick on the ground. The camera never moves, so
        // the rings stay put; their seam is behind us)
        float sinT = max(-dir.y, 0.002) / level;
        float d = 9.0;
        vec2 fc = vec2(0.0);
        float tone = 0.5;
        if (face) {
          vec2 cq = gp / cs;
          vec2 id0 = floor(cq);
          for (int k = 0; k < 9; k++) {
            vec2 id = id0 + vec2(float(k - (k / 3) * 3) - 1.0, float(k / 3) - 1.0);
            // (a bush only where the scrub reaches: patchy at its edges)
            if (landHash(id.x * 1.7 + id.y * 23.1 + 0.37) > place * 1.15) continue;
            vec2 jit = vec2(landHash(id.x * 5.3 + id.y * 11.9), landHash(id.y * 3.1 - id.x * 7.7));
            float rad = 0.45 + 0.45 * landHash(id.x * 6.1 + id.y * 2.2);
            vec2 o = (cq - id - jit) / rad;
            float dd = length(o);
            if (dd < d) { d = dd; fc = o; tone = landHash(id.x * 2.3 + id.y * 9.1 + 0.6); }
          }
        } else {
          vec2 fw = normalize(uCamFwd.xz + 1e-6);
          float r = max(length(gp), 0.01);
          float phi = atan(dot(gp, vec2(-fw.y, fw.x)), dot(gp, fw));
          // (rings per unit of log distance: a ring at r is r * 0.6 cs / eye
          // deep, which the eye sees about 0.6 of a spacing tall)
          float sr = EYE_KM / (cs * 0.6);
          float yq = log(r) * sr;
          float row0 = floor(yq);
          for (int ky = -1; ky <= 1; ky++) {
            float rowi = row0 + float(ky);
            float rr = exp((rowi + 0.5) / sr);
            float xq = phi * rr / cs;
            float col0 = floor(xq);
            for (int kx = -1; kx <= 1; kx++) {
              vec2 id = vec2(col0 + float(kx), rowi);
              // (even at the heart of a patch, bushes with grass between)
              if (landHash(id.x * 1.7 + id.y * 23.1 + 0.37) > place * 0.42) continue;
              vec2 jit = vec2(landHash(id.x * 5.3 + id.y * 11.9), landHash(id.y * 3.1 - id.x * 7.7));
              // (none standing in a lake: by its own foot)
              if (bor > 0.01) {
                float phF = (id.x + jit.x) * cs / rr;
                if (landLakeK((fw * cos(phF) + vec2(-fw.y, fw.x) * sin(phF)) * rr) > 0.725) continue;
              }
              float rad = 0.45 + 0.45 * landHash(id.x * 6.1 + id.y * 2.2);
              vec2 o = (vec2(xq, yq) - id - jit) / rad;
              float dd = length(o);
              if (dd < d) { d = dd; fc = o; tone = landHash(id.x * 2.3 + id.y * 9.1 + 0.6); }
            }
          }
        }
        // (its outline ragged: a bush is twigs, not a disc)
        // (in the bush's own frame, so it holds its shape however the
        // ground is squashed)
        float rag = noise(fc * 2.5 + tone * 50.0);
        float dome = smoothstep(1.0, 0.72, d + (rag - 0.5) * 0.35);
        // (close by each bush; where a pixel spans several, their share)
        // (a bush stands up off the ground: seen across flat ground it
        // shows about as tall as it is wide, not squashed to its footprint,
        // so it holds its own further off than a pattern painted on the
        // ground would; between the pixel's width and its depth)
        float fpB = face ? fp : fp * sinT;
        // (on a slope, given up sooner: a bush a pixel across sparkles)
        float sharp = 1.0 - (face ? smoothstep(0.2, 0.8, fpB / cs) : smoothstep(0.3, 1.0, fpB / cs));
        // (far off, a thicket's share of the slope: dark and clumped, as
        // its patches run, not a smooth wash)
        shrub = mix(place * (face ? mix(0.5, 0.8, uSavanna) : 0.2), dome, sharp);
        shrubDome = mix(0.5, smoothstep(1.0, 0.3, d), sharp);
        // the kinds, by patch (a patch is one kind, as scrub grows)
        float kn = noise(gp * 1.7 + 17.0);
        vec3 gorse = vec3(0.042, 0.068, 0.028);
        vec3 broom = vec3(0.068, 0.092, 0.034);
        vec3 heather = mix(vec3(0.085, 0.066, 0.058), vec3(0.06, 0.07, 0.04), uGreen * 0.6);
        vec3 bramble = vec3(0.05, 0.06, 0.032);
        vec3 juniper = vec3(0.038, 0.062, 0.05);
        vec3 bush = onHill > 0.01
          ? (rock > 0.2 ? juniper : kn < 0.35 ? gorse : kn < 0.62 ? heather : kn < 0.82 ? broom : juniper)
          : (kn < 0.55 ? bramble : kn < 0.8 ? gorse : broom);
        bush = mix(bush, vec3(0.058, 0.066, 0.044), uMed * 0.7);     // maquis, grey-green
        // (out on the plain, garrigue: rosemary, thyme, cistus; low, grey,
        // dusty, near the straw's own tone)
        if (onHill < 0.01) bush = mix(bush, vec3(0.1, 0.1, 0.07), uMed * 0.6);
        // (thorn scrub olive, the thicket's evergreens deeper)
        bush = mix(bush, kn < 0.5 ? vec3(0.072, 0.08, 0.038) : vec3(0.045, 0.068, 0.03), uSavanna * 0.85);
        // (the open ground's hawthorn and bramble are deciduous: they turn
        // and fall with the woods, if a little behind them)
        if (onHill < 0.01) bush = mix(bush, leafYear(bush, fract(tone * 5.3)), 0.7);
        bush *= 0.85 + 0.3 * tone;
        // (lit on top, dark at the foot and in the gaps between twigs)
        bush *= mix(0.78, mix(0.5, 1.08, smoothstep(1.0, 0.35, d)) * (0.85 + 0.3 * rag), sharp);
        // (side-on: its top, the far half, in the light; its foot, the
        // near half, in its own shade)
        if (!face) bush *= mix(1.0, 0.8 + 0.3 * smoothstep(-0.8, 0.6, fc.y), sharp);
        // flowers: gorse and broom yellow in spring, heather purple late
        // in a summer as it turns; specks on the tops close by, a tint
        // further off
        bool yellowK = onHill > 0.01 ? (kn < 0.35 || (kn >= 0.62 && kn < 0.82)) : kn >= 0.8;
        bool heatherK = onHill > 0.01 && rock <= 0.2 && kn >= 0.35 && kn < 0.62;
        float flower = yellowK ? min(uBloom * 1.6, 1.0)
                     : heatherK ? clamp(1.0 - abs(uGreen - 0.4) * 3.0, 0.0, 1.0) * 0.8 : 0.0;
        flower *= 1.0 - uSnowCover;
        if (flower > 0.001) {
          vec3 petal = heatherK ? vec3(0.22, 0.08, 0.2) : vec3(0.5, 0.38, 0.03);
          float specks = smoothstep(0.55, 0.75, noise(gp * 3600.0 + tone * 9.0))
                       * smoothstep(0.9, 0.4, d);
          // (each flower a speck only where a pixel is a hand's width; any
          // coarser and the specks would be noise)
          float pk = 1.0 - smoothstep(0.00012, 0.0004, fpB);
          // (far off, the flowers only tint the bush: the green still under it)
          bush = mix(bush, petal, flower * mix(heatherK ? 0.35 : 0.04, specks, pk));
        }
        alb = mix(alb, bush, shrub);
        // (a dome's normal, as the woods' crowns; on a face, about the
        // face's own)
        fc = clamp(fc, -1.0, 1.0);
        vec3 bn = face ? normalize(vec3(fc.x, 1.0, fc.y))
                       : normalize(across * fc.x + up + flatDir * fc.y);
        n = normalize(mix(n, face ? normalize(n + bn - up) : bn, shrub * sharp * 0.5));
        gully *= 1.0 - shrub;
        dry *= 1.0 - 0.7 * shrub;
      }
    }
    // the savanna's trees on the open ground: umbrella thorns standing in
    // the grass, scattered loose, gathered into bands along the dry
    // watercourses. Laid out in rings round the eye as the bushes are,
    // each ring as deep as a tree shows tall, so each stands upright:
    // painted over the ground behind it, which shows between its limbs
    if (!face && uSavanna > 0.01) {
      float cs = 0.022;                                  // km between trees
      vec2 fw = normalize(uCamFwd.xz + 1e-6);
      float r = max(length(gp), 0.01);
      float phi = atan(dot(gp, vec2(-fw.y, fw.x)), dot(gp, fw));
      float sr = EYE_KM / (cs * 0.45);                   // a ring 0.45 cs tall
      float yq = log(r) * sr;
      float row0 = floor(yq);
      float fpw = fp * max(-dir.y, 0.002) / level;       // km across a pixel
      // (loose over the plain, thick along the watercourses)
      float creek = smoothstep(0.52, 0.7, noise(vec2(dot(gp, fw) * 2.2, dot(gp, vec2(-fw.y, fw.x)) * 0.35) + 6.6));
      // (in loose groups with open grass between, not evenly spread)
      float grp = smoothstep(0.35, 0.75, noise(gp * 9.0 + 2.2));
      float dens = (0.04 + 0.3 * grp + 0.9 * creek) * uSavanna * (1.0 - sisal);
      // (the grass greener along them, the water nearer)
      alb = mix(alb, vec3(0.08, 0.095, 0.04), creek * 0.55 * uSavanna * (1.0 - uSnowCover));
      float cover = 0.0;
      vec3 tcol = vec3(0.0);
      // (the sun in the eye's frame, ahead and across, for their shadows)
      vec3 sdP = normalize(uSunDir);
      vec2 sunB = vec2(dot(sdP.xz, fw), dot(sdP.xz, vec2(-fw.y, fw.x)));
      vec2 gB = vec2(cos(phi), sin(phi));
      // (each shadow's reach per km of height: away from the sun, along the
      // ground radially and across; held to three heights at a low sun)
      vec2 shK = -vec2(dot(sunB, vec2(-gB.y, gB.x)), dot(sunB, gB)) / max(sdP.y, 0.1);
      shK *= min(1.0, 3.0 / max(length(shK), 1e-4));
      float shLitP = smoothstep(-0.02, 0.06, sdP.y) * (1.0 - uSnowCover * 0.5);
      float shadP = 0.0;
      for (int ky = -2; ky <= 1; ky++) {
        float rowi = row0 + float(ky);
        float rr = exp((rowi + 0.5) / sr);
        float xq = phi * rr / cs;
        float col0 = floor(xq);
        for (int kx = -1; kx <= 1; kx++) {
          vec2 id = vec2(col0 + float(kx), rowi);
          float hp = landHash(id.x * 2.71 + id.y * 31.3 + 0.19);
          // (the baobabs lone giants: at most one to a block of a dozen
          // spots, the ground round it cleared of thorn)
          vec2 blk = floor(id / vec2(4.0, 3.0));
          float hB = landHash(blk.x * 3.9 + blk.y * 17.3 + 0.71);
          vec2 bpos = blk * vec2(4.0, 3.0)
                    + floor(vec2(landHash(blk.x * 6.1 + blk.y * 2.3), landHash(blk.y * 4.7 - blk.x * 1.1)) * vec2(3.99, 2.99));
          bool hasB = hB < 0.2 * uSavanna;
          bool isB = hasB && id.x == bpos.x && id.y == bpos.y;
          if (hasB && !isB && abs(id.x - bpos.x) <= 1.0 && abs(id.y - bpos.y) <= 1.0) continue;
          if (!isB && hp > dens) continue;
          vec2 jit = vec2(landHash(id.x * 4.9 + id.y * 1.7), landHash(id.y * 8.3 - id.x * 2.9));
          // (x across, in tree spacings; h up the tree, 0 its foot, 1 its top)
          float sz = 0.6 + 0.8 * pow(landHash(id.x * 9.1 + id.y * 4.3), 1.5);
          vec2 q = vec2(xq, yq) - id - 0.5 - (jit - 0.5) * vec2(0.9, 0.8);
          // its shadow on the grass round its foot: worked on the ground
          // itself (km across, km out from the eye), where the crown's
          // shadow is round, then seen squashed as the ground is; a leafy
          // crown's dense, a bare one's a thin lace of limbs, and the trunk's
          // a bar from the foot to it
          if (shLitP > 0.0) {
            float bsS = 0.85 + 0.35 * fract(hp * 13.0);
            float hKm = (isB ? 1.45 * bsS : 0.85 * sz) * 0.45 * cs;
            float rKm = (isB ? 0.42 * bsS : 0.3 * sz) * cs;
            vec2 a = vec2(q.x * cs, (q.y + 0.4) * rr / sr);
            vec2 S = shK * hKm * (isB ? 0.8 : 0.88);
            float e = length((a - S) / vec2(rKm, rKm * 0.9));
            // (softened by the pixel's footprint on the ground, deep as it
            // is across; a shadow smaller than that fades to its share)
            float aaE = 0.6 * fp / rKm + 0.03;
            float leafS = isB ? mix(0.3, 0.85, smoothstep(0.4, 0.8, uGreen))
                              : mix(0.62, 0.9, smoothstep(0.3, 0.8, uGreen));
            float sc = (1.0 - smoothstep(1.0 - aaE, 1.0 + aaE, e)) * leafS * min(1.0, 1.6 * rKm / max(fp, 1e-6));
            float tt = clamp(dot(a, S * 0.75) / max(dot(S, S) * 0.5625, 1e-12), 0.0, 1.0);
            float twK = (isB ? 0.1 * bsS : 0.016 * sz) * cs;
            float dT = length(a - S * 0.75 * tt);
            float aaT = 0.5 * fpw + 0.25 * fp * abs(S.y) / max(length(S), 1e-6) + 1e-6;
            float st = (1.0 - smoothstep(twK - aaT, twK + aaT, dT)) * min(1.0, twK / aaT + 0.2);
            shadP = max(shadP, max(sc, st));
          }
          // now and then a baobab: 11-17 m, twice an umbrella thorn; a
          // grey-brown bottle of a trunk 4-6 m through, fluted, swelling to
          // its middle and rounding at its shoulder into a crown of limbs
          // that reach out near flat before they climb and fork, two or
          // three times the trunk's width; bare in the dry season, a thin
          // green crown on them in the rains
          if (isB) {
            float bs = 0.85 + 0.35 * fract(hp * 13.0);
            float Hb = 1.45 * bs;
            float hb = (q.y + 0.4) / Hb;
            if (hb < 0.0 || hb > 1.05) continue;
            float x = q.x;
            float pxx = max(fpw / cs, 0.002);
            float tw0 = 0.12 * bs;
            float tw = tw0 * (1.0 + 0.14 * sin(hb * 4.0 + 0.6 + hp * 9.0))
                     * sqrt(clamp((0.64 - hb) / 0.14, 0.0, 1.0) * 0.6 + 0.4);
            float inT = smoothstep(tw + pxx, tw - pxx, abs(x)) * smoothstep(0.66, 0.6, hb);
            float br = 0.0;
            float dLeaf = 9.0;          // (to the outer half of the nearest limb)
            for (int b = 0; b < 7; b++) {
              float fb = float(b);
              float ang = (fb - 3.0) / 3.0;
              float jb = fract(hp * (7.1 + fb * 3.3));
              float h0 = 0.5 + 0.06 * jb;
              float h1 = 0.8 + 0.16 * fract(jb * 7.0) - 0.1 * ang * ang;
              float x0 = ang * tw0 * 0.7;
              float x1 = ang * 0.4 * bs + (jb - 0.5) * 0.08;
              float t = clamp((hb - h0) / (h1 - h0), 0.0, 1.0);
              // (out first, then up)
              float xl = mix(x0, x1, 1.0 - (1.0 - t) * (1.0 - t));
              // (distance across the limb, not along the row: a limb near
              // flat is as thick as one standing up)
              float slope = (x1 - x0) * 2.0 * (1.0 - t) / ((h1 - h0) * Hb * 0.45);
              float bw = mix(0.035, 0.011, t) * bs;
              // (forking past half way)
              float fk = smoothstep(0.5, 1.0, t) * 0.05 * bs * (0.6 + 0.8 * jb);
              float d = min(abs(x - xl - fk), abs(x - xl + fk)) / sqrt(1.0 + slope * slope);
              br = max(br, smoothstep(bw + pxx, max(bw - pxx, 0.0), d) * min(1.0, bw / pxx + 0.25)
                           * step(h0, hb) * step(hb, h1));
              // (the leaves on the outer limbs and their forks, and a little
              // over their tips)
              float tipD = max(hb - h1, 0.0) * Hb * 0.45;
              if (hb > h0 + 0.35 * (h1 - h0)) dLeaf = min(dLeaf, length(vec2(d, tipD)));
            }
            float leafy = smoothstep(0.4, 0.8, uGreen);
            // (in the rains a full crown: clumps of leaves along the outer
            // limbs that run together into a broad, flat-topped dome, the
            // sky through it here and there)
            float lump = noise(vec2(x * 45.0, hb * 16.0) + id * 5.3);
            float onLimbs = smoothstep(0.085 * bs, 0.035 * bs, dLeaf - (lump - 0.5) * 0.05 * bs);
            float dome = smoothstep(1.0, 0.85, length(vec2(x / (0.46 * bs), (hb - 0.84) / 0.15)))
                       * smoothstep(0.3, 0.42, lump);
            float crown = leafy * max(onLimbs, dome);
            float c = max(max(inT, br), crown);
            if (c > cover) {
              cover = c;
              // (the bark grey-brown, the trunk round: lit on the sun's
              // side, darker at its edges, its folds running up it)
              float sunX = dot(normalize(uSunDir.xz + 1e-5), vec2(-fw.y, fw.x));
              float ux = clamp(x / max(tw, 1e-4), -1.0, 1.0);
              float rnd = sqrt(max(1.0 - ux * ux, 0.0));
              float folds = 1.0 + 0.12 * sin(ux * 9.0 + hp * 20.0) * smoothstep(0.3, 0.1, pxx / tw0);
              // (a warm grey, coppery where the sun is on it)
              float lit = smoothstep(-1.0, 1.0, ux * sign(sunX + 1e-4));
              vec3 bark = mix(vec3(0.14, 0.108, 0.08), vec3(0.18, 0.135, 0.09), lit)
                        * (0.42 + 0.3 * rnd + 0.45 * lit) * folds;
              bark = mix(bark, vec3(0.115, 0.095, 0.075), br * (1.0 - inT));
              // (the leaves dark below, lit on top)
              vec3 leafB = mix(vec3(0.03, 0.045, 0.018), vec3(0.065, 0.095, 0.035), smoothstep(0.72, 0.98, hb));
              tcol = mix(bark, leafB, crown * (1.0 - inT * 0.7));
            }
            continue;
          }
          float Ht = 0.85 * sz;
          float h = (q.y + 0.4) / Ht;
          if (h < 0.0 || h > 1.05) continue;
          // (twice as wide as tall, or more: an umbrella seen side on)
          // (crowns 7-20 m across, 5-12 m tall)
          float R = 0.3 * sz * (0.9 + 0.25 * fract(hp * 17.0));
          float x = q.x;
          float xr = x / R;
          // the canopy: a flat slab, a little domed, its rim drooping; in
          // one tier or two (the lower narrower), feathery at its edge
          float top = 1.0 - 0.1 * xr * xr - 0.08 * xr * xr * xr * xr;
          // (fuller in the rains: the canopy deeper, its holes closing)
          float aLeaf = smoothstep(0.3, 0.8, uGreen);
          float bot = 0.74 - 0.1 * xr * xr - 0.05 * aLeaf;
          float edge = noise(vec2(x * 50.0, h * 16.0) + id * 3.1);
          float pxx = max(fpw / cs, 0.002);
          float rim = abs(x) + (edge - 0.5) * 0.06 * R;
          float inC = smoothstep(R + pxx, R - pxx, rim)
                    * smoothstep(bot - 0.03, bot + 0.02, h) * smoothstep(top + 0.02, top - 0.02, h);
          // (in the dry season thin: the sky and the limbs through its
          // holes; a pixel spanning many sees their share)
          float holes = noise(vec2(x * 90.0, h * 30.0) + id * 7.7);
          float thin = mix(0.42, 0.08, aLeaf);
          inC *= mix(smoothstep(thin - 0.06, thin + 0.06, holes), 1.0 - thin * 0.6,
                     smoothstep(0.004, 0.012, pxx));
          if (fract(hp * 29.0) < 0.4) {
            float R2 = R * 0.6;
            float t2 = bot - 0.04, b2 = bot - 0.15 + 0.04 * xr * xr;
            inC = max(inC, smoothstep(R2 + pxx, R2 - pxx, rim)
                         * smoothstep(b2 - 0.03, b2 + 0.02, h) * smoothstep(t2 + 0.02, t2 - 0.02, h));
          }
          // the trunk, a third of the way up, then its limbs: three or four,
          // bowed outward as they climb to the canopy's underside (a pixel
          // wide at least, fading as they thin past one)
          float fork = 0.3 + 0.1 * fract(hp * 41.0);
          float bh = clamp((h - fork) / max(bot - fork, 0.05), 0.0, 1.0);
          float fan = 9.0;
          float lean = (fract(hp * 53.0) - 0.5) * 0.06;
          for (int b = 0; b < 4; b++) {
            float sp = ((float(b) - 1.5) * 0.5 + (fract(hp * (5.3 + float(b) * 2.1)) - 0.5) * 0.2) * R;
            fan = min(fan, abs(x - lean - sp * pow(bh, 0.6)));
          }
          float w = h < fork ? abs(x - lean * h / fork) : fan;
          float hw = (h < fork ? 0.016 - 0.006 * h / fork : 0.008 - 0.004 * bh) * sz;
          float inB = smoothstep(hw + pxx, max(hw - pxx, 0.0), w) * min(1.0, hw / pxx + 0.25)
                    * step(h, bot + 0.02);
          float c = max(inC, inB);
          if (c > cover) {
            cover = c;
            // (the canopy dark olive, its top catching the light; the limbs
            // near-black)
            // (dark underneath, the sun on the top, olive)
            // (grey-olive in the dry season, a fresher green in the rains)
            vec3 leafC = mix(mix(vec3(0.034, 0.034, 0.022), vec3(0.085, 0.08, 0.048), smoothstep(bot, top, h)),
                             mix(vec3(0.024, 0.04, 0.015), vec3(0.06, 0.1, 0.03), smoothstep(bot, top, h)),
                             aLeaf);
            tcol = mix(vec3(0.04, 0.033, 0.028), leafC, inC);
          }
        }
      }
      // (shade: lit by the sky alone)
      alb *= 1.0 - 0.78 * shadP * shLitP;
      alb = mix(alb, tcol, cover);
      shrub = max(shrub, cover);
    }
    // the Mediterranean plain's trees. Olives in their groves, planted in
    // rows some nine metres apart, every one a squat gnarled trunk under a
    // round, ragged, see-through crown of grey-green leaves silvered on
    // their undersides, four to six metres tall. And lanes of cypress,
    // dark flames twelve to eighteen metres tall, five metres apart along
    // a track. Laid out in rings round the eye as the acacias are, so each
    // stands upright; each casts its shadow on the ground at its foot
    if (!face && uMed > 0.01) {
      vec2 fw = normalize(uCamFwd.xz + 1e-6);
      float r = max(length(gp), 0.01);
      float phi = atan(dot(gp, vec2(-fw.y, fw.x)), dot(gp, fw));
      float fpw = fp * max(-dir.y, 0.002) / level;       // km across a pixel
      float aaM = fpw * 1000.0;                           // ... in metres
      vec3 sdP = normalize(uSunDir);
      vec2 sunB = vec2(dot(sdP.xz, fw), dot(sdP.xz, vec2(-fw.y, fw.x)));
      vec2 gB = vec2(cos(phi), sin(phi));
      vec2 shK = -vec2(dot(sunB, vec2(-gB.y, gB.x)), dot(sunB, gB)) / max(sdP.y, 0.1);
      shK *= min(1.0, 3.0 / max(length(shK), 1e-4));
      float shLitP = smoothstep(-0.02, 0.06, sdP.y) * (1.0 - uSnowCover * 0.5);
      float sunX = sign(dot(normalize(sdP.xz + 1e-5), vec2(-fw.y, fw.x)) + 1e-4);
      // (laid over one another nearest last, whatever order they come in:
      // their colour premultiplied, how much they cover, how far the
      // nearest of them is)
      float cover = 0.0, shad = 0.0, depthT = 1e9;
      vec3 tcol = vec3(0.0);
      // (the olives)
      if (grove > 0.01) {
        float cs = 0.009;
        float sr = EYE_KM / (cs * 0.45);
        float yq = log(r) * sr;
        float row0 = floor(yq);
        for (int ky = -2; ky <= 1; ky++) {
          float rowi = row0 + float(ky);
          float rr = exp((rowi + 0.5) / sr);
          float xq = phi * rr / cs;
          float col0 = floor(xq);
          for (int kx = -1; kx <= 1; kx++) {
            vec2 id = vec2(col0 + float(kx), rowi);
            float hp = landHash(id.x * 2.31 + id.y * 17.9 + 0.43);
            // (a gap now and then where a tree has died)
            if (hp > grove * 0.95) continue;
            vec2 jit = vec2(landHash(id.x * 4.1 + id.y * 1.3), landHash(id.y * 7.3 - id.x * 2.1));
            vec2 q = vec2(xq, yq) - id - 0.5 - (jit - 0.5) * vec2(0.12, 0.1);
            // (in metres: across, and up from its foot)
            float X = q.x * cs * 1000.0;
            float Y = (q.y + 0.4) * cs * 0.45 * 1000.0;
            float sz = 0.8 + 0.4 * fract(hp * 13.0);
            float Hm = 5.0 * sz, Rm = 2.6 * sz * (0.9 + 0.25 * fract(hp * 7.0));
            // its shadow, worked on the ground (km)
            if (shLitP > 0.0) {
              vec2 a = vec2(q.x * cs, (q.y + 0.4) * rr / sr);
              vec2 S = shK * Hm * 0.0006;
              float e = length((a - S) / vec2(Rm * 0.001, Rm * 0.0009));
              float aaE = 0.6 * fp / (Rm * 0.001) + 0.03;
              shad = max(shad, (1.0 - smoothstep(1.0 - aaE, 1.0 + aaE, e)) * 0.8
                               * min(1.0, 1.6 * Rm * 0.001 / max(fp, 1e-6)));
            }
            if (Y < -aaM || Y > Hm * 1.1) continue;
            // the crown: not a ball, a cluster of four or five lobes, each a
            // limb's own mass of leaves, spread wider than tall, with dark
            // hollows and the light coming through between them
            float cy = Hm * 0.6;
            float dC = 9.0, lobeId = 0.0;
            for (int L = 0; L < 5; L++) {
              float fl = float(L);
              float hl = fract(hp * (11.3 + fl * 7.7));
              vec2 lc = vec2((fl - 2.0) * 0.42 * Rm + (hl - 0.5) * 0.5 * Rm,
                             cy + (0.5 - abs(fl - 2.0) * 0.22) * Hm * 0.3 + (fract(hl * 5.1) - 0.5) * 0.3 * Hm);
              vec2 lr = vec2(Rm * mix(0.42, 0.62, fract(hl * 3.7)), Hm * mix(0.2, 0.28, fract(hl * 9.3)));
              float dl = length((vec2(X, Y) - lc) / lr);
              if (dl < dC) { dC = dl; lobeId = fl; }
            }
            float lumpO = noise(vec2(X * 1.6, Y * 1.6) + id * 3.7);
            dC += (lumpO - 0.5) * 0.35;
            float aaL = aaM / (Rm * 0.5);
            float inC = smoothstep(1.0 + aaL, 1.0 - aaL, dC);
            // (holes through it, the sky or the grove beyond; where a pixel
            // holds many, their share)
            float holes = noise(vec2(X * 3.2, Y * 3.2) + id * 9.1);
            inC *= mix(smoothstep(0.24, 0.36, holes + 0.15 * (dC - 0.6)), 0.85, smoothstep(0.12, 0.4, aaM));
            float ry = Hm * 0.4;
            // the trunk: thick, short, twisted and hollowed, often two or
            // three stems parting to the lobes
            float lean = (fract(hp * 31.0) - 0.5) * 0.5;
            float tx = X - lean * Y - 0.2 * sin(Y * 2.2 + hp * 10.0);
            float tw = (0.3 + 0.1 * sin(Y * 3.0 + hp * 7.0)) * sz;
            float split = step(0.35, fract(hp * 23.0)) * smoothstep(0.5, 1.8, Y) * 0.45 * Y;
            float dT = min(abs(tx - split), abs(tx + split * 0.8));
            float inT = smoothstep(tw + aaM, max(tw - aaM, 0.0), dT) * min(1.0, tw / aaM + 0.25)
                      * step(Y, cy - Hm * 0.05);
            float c = max(inC, inT);
            if (c > 0.002) {
              // (grey-green, silvered where the sun and the wind turn the
              // leaves; dark in the crown's heart and underneath)
              float topL = smoothstep(cy - ry * 0.6, cy + ry, Y);
              float side = smoothstep(-1.0, 1.0, X / Rm * sunX);
              float sil = smoothstep(0.55, 0.8, noise(vec2(X * 5.0, Y * 5.0) + id * 2.2));
              // (each lobe lit on its top and sun side, dark in its heart
              // and where it meets its neighbours)
              float rim = smoothstep(0.35, 0.95, dC);
              float lobeL = clamp(topL * 0.5 + side * 0.35 + (1.0 - rim) * 0.15, 0.0, 1.0);
              vec3 leafO = mix(vec3(0.032, 0.04, 0.026), vec3(0.1, 0.11, 0.072), lobeL);
              leafO *= mix(1.0, 0.75, smoothstep(0.8, 1.0, dC) * (1.0 - topL));
              leafO = mix(leafO, vec3(0.135, 0.145, 0.115), sil * 0.4 * lobeL * (1.0 - smoothstep(0.15, 0.5, aaM)));
              leafO *= 0.85 + 0.3 * lumpO + 0.06 * (fract(lobeId * 0.37 + hp) - 0.5);
              vec3 bark = mix(vec3(0.07, 0.062, 0.052), vec3(0.11, 0.1, 0.085), smoothstep(-1.0, 1.0, tx / tw * sunX));
              vec3 colT = mix(bark, leafO, inC) * c;
              if (rr < depthT) { tcol = colT + tcol * (1.0 - c); cover = c + cover * (1.0 - c); depthT = rr; }
              else { tcol += colT * (1.0 - cover); cover += c * (1.0 - cover); }
            }
          }
        }
      }
      // (the cypress lanes: a lane is a ring of the cypresses' own layout,
      // now and then, where the farms put one)
      {
        float cs = 0.005;
        float sr = EYE_KM / (cs * 0.45);
        float yq = log(r) * sr;
        float row0 = floor(yq);
        for (int ky = -8; ky <= 0; ky++) {
          float rowi = row0 + float(ky);
          if (landHash(rowi * 7.77 + 3.1) > 0.07 * uMed) continue;
          float rr = exp((rowi + 0.5) / sr);
          if (rr < 0.06) continue;
          float xq = phi * rr / cs;
          // (the lane runs a few hundred metres, then stops)
          float laneX = xq * cs / rr;                       // (radians)
          float lane = smoothstep(0.45, 0.55, noise(vec2(laneX * 3.0, rowi * 0.37)));
          if (lane < 0.5) continue;
          float col0 = floor(xq);
          for (int kx = -1; kx <= 1; kx++) {
            vec2 id = vec2(col0 + float(kx), rowi);
            float hp = landHash(id.x * 5.13 + id.y * 2.7 + 0.9);
            if (hp > 0.92) continue;
            vec2 q = vec2(xq, yq) - id - 0.5;
            q.x -= (landHash(id.x * 1.9 + id.y) - 0.5) * 0.15;
            float X = q.x * cs * 1000.0;
            float Y = (q.y + 0.5) * cs * 0.45 * 1000.0;
            float Hm = mix(12.0, 18.0, fract(hp * 11.0));
            float W = Hm * mix(0.09, 0.13, fract(hp * 17.0));
            if (shLitP > 0.0) {
              vec2 a = vec2(q.x * cs, (q.y + 0.5) * rr / sr);
              vec2 S = shK * Hm * 0.001;
              float tt = clamp(dot(a, S) / max(dot(S, S), 1e-12), 0.0, 1.0);
              float wS = W * 0.0004 * (1.0 - tt * 0.8);
              float dS = length(a - S * tt);
              float aaS = 0.5 * fpw + 0.25 * fp * abs(S.y) / max(length(S), 1e-6) + 1e-6;
              shad = max(shad, (1.0 - smoothstep(wS - aaS, wS + aaS, dS)) * min(1.0, wS / aaS + 0.2) * 0.9);
            }
            if (Y < -aaM || Y > Hm) continue;
            float h = Y / Hm;
            // (a flame: widest a third of the way up, to a point)
            float w = W * 0.5 * pow(max(1.0 - h, 0.0), 0.75) * smoothstep(-0.05, 0.25, h)
                    * (1.0 + 0.12 * (noise(vec2(h * 14.0, id.x)) - 0.5));
            float c = smoothstep(w + aaM, max(w - aaM, 0.0), abs(X)) * min(1.0, w / aaM + 0.3);
            if (c > 0.002) {
              float side = smoothstep(-1.0, 1.0, X / max(w, 0.01) * sunX);
              vec3 colT = mix(vec3(0.018, 0.03, 0.02), vec3(0.045, 0.065, 0.035), side * 0.8 + 0.2 * h)
                   * (0.85 + 0.3 * noise(vec2(X * 3.0, Y * 1.5) + id)) * c;
              if (rr < depthT) { tcol = colT + tcol * (1.0 - c); cover = c + cover * (1.0 - c); depthT = rr; }
              else { tcol += colT * (1.0 - cover); cover += c * (1.0 - cover); }
            }
          }
        }
      }
      // (stone pines out on the plain, near enough to see: lone ones and
      // little stands by the tracks and the field corners, 12-18 m tall,
      // the umbrella 10-14 m across held on a bare trunk that forks under
      // it into a few limbs; the bark orange-grey in plates)
      {
        float cs = 0.02;
        float sr = EYE_KM / (cs * 0.45);
        float yq = log(r) * sr;
        float row0 = floor(yq);
        for (int ky = -3; ky <= 1; ky++) {
          float rowi = row0 + float(ky);
          float rr = exp((rowi + 0.5) / sr);
          if (rr < 0.05) continue;
          float xq = phi * rr / cs;
          float col0 = floor(xq);
          for (int kx = -1; kx <= 1; kx++) {
            vec2 id = vec2(col0 + float(kx), rowi);
            float hp = landHash(id.x * 6.71 + id.y * 13.3 + 0.27);
            // (where they grow: in stands, and none in the vines)
            float stand = smoothstep(0.42, 0.62, noise(vec2(id.x * cs / rr * 5.0, rowi * 0.12) + 90.0));
            if (hp > (0.04 + 0.55 * stand) * uMed) continue;
            vec2 jit = vec2(landHash(id.x * 2.9 + id.y * 8.1), landHash(id.y * 3.3 - id.x * 5.7));
            vec2 q = vec2(xq, yq) - id - 0.5 - (jit - 0.5) * vec2(0.7, 0.6);
            float X = q.x * cs * 1000.0;
            float Y = (q.y + 0.4) * cs * 0.45 * 1000.0;
            float Hm = mix(12.0, 18.0, fract(hp * 13.0 * 7.0));
            float Rm = mix(5.0, 7.0, fract(hp * 19.0 * 7.0));
            if (shLitP > 0.0) {
              vec2 a = vec2(q.x * cs, (q.y + 0.4) * rr / sr);
              vec2 S = shK * Hm * 0.00085;
              float e = length((a - S) / vec2(Rm * 0.001, Rm * 0.0009));
              float aaE = 0.6 * fp / (Rm * 0.001) + 0.03;
              float sc = (1.0 - smoothstep(1.0 - aaE, 1.0 + aaE, e)) * 0.85 * min(1.0, 1.6 * Rm * 0.001 / max(fp, 1e-6));
              float tt = clamp(dot(a, S * 0.8) / max(dot(S, S) * 0.64, 1e-12), 0.0, 1.0);
              float dS = length(a - S * 0.8 * tt);
              float aaS = 0.5 * fpw + 0.25 * fp * abs(S.y) / max(length(S), 1e-6) + 1e-6;
              float st = (1.0 - smoothstep(0.0003 - aaS, 0.0003 + aaS, dS)) * min(1.0, 0.0003 / aaS + 0.05);
              shad = max(shad, max(sc, st));
            }
            if (Y < -aaM || Y > Hm * 1.05) continue;
            // the umbrella: flat beneath, a broad low dome above, lumpy
            // along its top with the clumps at its branch ends, its rim
            // ragged
            float xr = X / Rm;
            float lumpT = noise(vec2(X * 0.5, 0.0) + id * 2.3);
            float rimN = noise(vec2(X * 0.8, Y * 0.8) + id * 4.1);
            // (a dome: highest at its middle, its edge drooping a little
            // below the flat underside's level at the rim)
            float bot = Hm * (0.66 - 0.03 * xr * xr);
            float top = Hm * (1.0 - 0.22 * xr * xr - 0.06 * xr * xr * xr * xr + (lumpT - 0.5) * 0.07);
            float inC = smoothstep(Rm + aaM, Rm - aaM, abs(X) + (rimN - 0.5) * 0.18 * Rm)
                      * smoothstep(bot - aaM, bot + aaM, Y) * smoothstep(top + aaM, top - aaM, Y);
            float holes = noise(vec2(X * 1.8, Y * 1.8) + id * 6.3);
            inC *= mix(smoothstep(0.2, 0.3, holes + 0.25 * (abs(xr) - 0.5)), 0.92, smoothstep(0.2, 0.6, aaM));
            // the trunk, leaning a little, forking into limbs that spread
            // to the umbrella's underside
            float lean = (fract(hp * 61.0) - 0.5) * 0.12;
            float fk = Hm * (0.42 + 0.1 * fract(hp * 41.0));
            float bh = clamp((Y - fk) / max(bot - fk, 0.5), 0.0, 1.0);
            float tx = X - lean * Y;
            float limb = 9.0;
            for (int b = 0; b < 3; b++) {
              float sp = (float(b) - 1.0) * 0.55 * Rm + (fract(hp * (3.1 + float(b) * 1.7)) - 0.5) * 0.3 * Rm;
              limb = min(limb, abs(tx - sp * pow(bh, 0.8)));
            }
            float dT = Y < fk ? abs(tx) : limb;
            float tw = Y < fk ? 0.28 : 0.16;
            float inT = smoothstep(tw + aaM, max(tw - aaM, 0.0), dT) * min(1.0, tw / aaM + 0.05) * step(Y, bot + 0.3);
            float c = max(inC, inT);
            if (c > 0.002) {
              float topL = smoothstep(bot, top, Y);
              float side = smoothstep(-1.0, 1.0, xr * sunX);
              // (dark, the light catching the clumps of needles along its
              // top, deep shadow between and beneath)
              float clumpP = noise(vec2(X * 0.9, Y * 1.4) + id * 1.7);
              vec3 leafP = mix(vec3(0.018, 0.028, 0.016), vec3(0.055, 0.075, 0.032), topL * 0.6 + side * 0.4);
              leafP *= 0.7 + 0.6 * smoothstep(0.3, 0.7, clumpP) * (0.5 + 0.5 * topL);
              vec3 barkP = mix(vec3(0.09, 0.065, 0.05), vec3(0.16, 0.11, 0.075),
                               smoothstep(-1.0, 1.0, tx / max(tw, 0.05) * sunX));
              barkP *= 0.85 + 0.3 * step(0.5, fract(Y * 1.5 + 0.3 * sin(tx * 9.0)));
              vec3 colT = mix(barkP, leafP, inC) * c;
              if (rr < depthT) { tcol = colT + tcol * (1.0 - c); cover = c + cover * (1.0 - c); depthT = rr; }
              else { tcol += colT * (1.0 - cover); cover += c * (1.0 - cover); }
            }
          }
        }
      }
      alb *= 1.0 - 0.75 * shad * shLitP;
      alb = alb * (1.0 - cover) + tcol;
      shrub = max(shrub, cover);
    }
    // the taiga's trees out on the mire and round it: black spruce,
    // pencil-thin spires with their tiers of drooping boughs; Scots pine,
    // a straight orange trunk under a small ragged crown, stunted to a few
    // metres out on the wet moss; and birch, white-stemmed, an airy oval
    // crown that turns gold in September. Sparse on the open mire, closing
    // to forest at its edge. Laid out in rings round the eye, upright, each
    // with its shadow, nearest drawn last
    if (!face && bor > 0.01 && tree < 0.5) {
      vec2 fw = normalize(uCamFwd.xz + 1e-6);
      float r = max(length(gp), 0.01);
      float phi = atan(dot(gp, vec2(-fw.y, fw.x)), dot(gp, fw));
      float fpw = fp * max(-dir.y, 0.002) / level;
      float aaM = fpw * 1000.0;
      vec3 sdP = normalize(uSunDir);
      vec2 sunB = vec2(dot(sdP.xz, fw), dot(sdP.xz, vec2(-fw.y, fw.x)));
      vec2 gB = vec2(cos(phi), sin(phi));
      vec2 shK = -vec2(dot(sunB, vec2(-gB.y, gB.x)), dot(sunB, gB)) / max(sdP.y, 0.1);
      shK *= min(1.0, 3.0 / max(length(shK), 1e-4));
      float shLitP = smoothstep(-0.02, 0.06, sdP.y) * (1.0 - uSnowCover * 0.5);
      float sunX = sign(dot(normalize(sdP.xz + 1e-5), vec2(-fw.y, fw.x)) + 1e-4);
      float cover = 0.0, shad = 0.0, depthT = 1e9;
      vec3 tcol = vec3(0.0);
      float conB = 0.0, frontY = 0.0;
      float cs = 0.008;
      float sr = EYE_KM / (cs * 0.45);
      float yq = log(r) * sr;
      float row0 = floor(yq);
      float autumnB = smoothstep(0.1, 0.6, uTurn);
      float bareB = smoothstep(0.3, 0.9, uBare);
      float larchA = smoothstep(0.1, 0.6, uLarch.x);
      float larchB = smoothstep(0.3, 0.9, uLarch.y);
      for (int ky = -6; ky <= 1; ky++) {
        float rowi = row0 + float(ky);
        float rr = exp((rowi + 0.5) / sr);
        if (rr < 0.04) continue;
        float xq = phi * rr / cs;
        float col0 = floor(xq);
        // (how thick they stand here: the open mire, a fringe, the forest)
        vec2 gT = vec2(cos(phi), sin(phi)) * rr;
        float forest = smoothstep(0.5, 0.7, noise(gT * 1.6 + 70.0) * 0.75 + noise(gT * 7.0 + 3.0) * 0.25 + 0.15 * smoothstep(0.2, 0.8, rr) - 0.35 * smoothstep(0.35, 0.08, rr));
        float dens = mix(0.06, 0.85, forest) * bor;
        for (int kx = -1; kx <= 1; kx++) {
          vec2 id = vec2(col0 + float(kx), rowi);
          float hp = landHash(id.x * 3.71 + id.y * 19.3 + 0.61);
          if (hp > dens) continue;
          vec2 jit = vec2(landHash(id.x * 5.9 + id.y * 2.7), landHash(id.y * 4.3 - id.x * 6.1));
          // (none standing in the water: its foot, on the ground)
          float phF = (id.x + 0.5 + (jit.x - 0.5) * 0.8) * cs / rr;
          vec2 footW = (fw * cos(phF) + vec2(-fw.y, fw.x) * sin(phF)) * rr;
          if (landLakeK(footW) > 0.725) continue;
          vec2 q = vec2(xq, yq) - id - 0.5 - (jit - 0.5) * vec2(0.8, 0.7);
          float X = q.x * cs * 1000.0;
          float Y = (q.y + 0.4) * cs * 0.45 * 1000.0;
          float kh = fract(hp * 37.0);
          // (0 spruce, 1 pine, 2 birch; birch in its own stands)
          float birchy = smoothstep(0.45, 0.65, noise(gT * 6.0 + 11.0));
          float kind = kh < 0.25 + 0.5 * birchy ? 2.0 : kh < 0.55 + 0.3 * birchy ? 1.0 : 0.0;
          // (3 larch: among the spruce, in loose stands of their own)
          if (kind == 0.0 && fract(hp * 61.0) < 0.75 * smoothstep(0.42, 0.66, noise(gT * 3.0 + 29.0))) kind = 3.0;
          // (out on the open mire stunted: a few metres)
          float grow = mix(0.3, 1.0, forest) * mix(0.75, 1.15, fract(hp * 13.0));
          float Hm = (kind == 0.0 ? 20.0 : kind == 1.0 ? 18.0 : kind == 3.0 ? 22.0 : 14.0) * grow;
          float Wm = kind == 0.0 ? Hm * 0.17 : kind == 1.0 ? mix(3.0, 5.0, fract(hp * 7.0)) * grow
                   : kind == 3.0 ? Hm * mix(0.26, 0.34, fract(hp * 11.0)) : Hm * mix(0.42, 0.55, fract(hp * 11.0));
          if (shLitP > 0.0) {
            vec2 a = vec2(q.x * cs, (q.y + 0.4) * rr / sr);
            vec2 S = shK * Hm * 0.001;
            float tt = clamp(dot(a, S) / max(dot(S, S), 1e-12), 0.0, 1.0);
            float wS = Wm * 0.0005 * (kind == 0.0 || kind == 3.0 ? (1.0 - tt) : kind == 1.0 ? step(0.6, tt) : step(0.3, tt) * 0.8) + 0.00015;
            float dS = length(a - S * tt);
            float aaS = 0.5 * fpw + 0.25 * fp * abs(S.y) / max(length(S), 1e-6) + 1e-6;
            shad = max(shad, (1.0 - smoothstep(wS - aaS, wS + aaS, dS)) * min(1.0, wS / aaS + 0.05)
                             * (kind == 2.0 ? mix(0.4, 0.75, 1.0 - bareB) : kind == 3.0 ? mix(0.3, 0.65, 1.0 - larchB) : 0.85));
          }
          if (Y < -aaM || Y > Hm * 1.02) continue;
          float h = Y / Hm;
          float c = 0.0, inC = 0.0;
          vec3 col;
          float lum = noise(vec2(X * 2.0, Y * 2.0) + id * 3.1);
          if (kind == 0.0) {
            // (a spire: its edge stepped with the tiers of boughs, each
            // drooping, a short bare stem at its foot)
            float tier = fract(Y / mix(0.9, 1.4, fract(hp * 5.0)) + hp * 3.0);
            float w = Wm * 0.5 * pow(max(1.0 - h, 0.0), 0.9) * (0.7 + 0.4 * tier) * smoothstep(0.0, 0.06, h);
            inC = smoothstep(w + aaM, max(w - aaM, 0.0), abs(X)) * min(1.0, w / aaM + 0.05);
            c = inC;
            float side = smoothstep(-1.0, 1.0, X / max(w, 0.05) * sunX);
            col = mix(vec3(0.016, 0.026, 0.021), vec3(0.045, 0.065, 0.042), side * 0.7 + tier * 0.3) * (0.85 + 0.3 * lum);
          } else if (kind == 1.0) {
            // (the pine: a clean straight stem, the crown a few ragged
            // clumps on top, flat-ish)
            float cb = mix(0.5, 0.65, fract(hp * 9.0));
            vec2 cc = vec2(0.0, mix(cb, 1.0, 0.55) * Hm);
            float dC = length(vec2(X / (Wm * 0.5), (Y - cc.y) / ((1.0 - cb) * Hm * 0.55)))
                     + (noise(vec2(X * 1.3, Y * 1.3) + id * 7.0) - 0.5) * 0.7;
            inC = smoothstep(1.0 + aaM / Wm, 1.0 - aaM / Wm, dC)
                * mix(smoothstep(0.25, 0.4, noise(vec2(X * 2.6, Y * 2.6) + id)), 0.9, smoothstep(0.1, 0.4, aaM));
            float tw = 0.16 * grow + 0.04;
            float trunk = smoothstep(tw + aaM, max(tw - aaM, 0.0), abs(X - 0.06 * sin(Y * 0.7 + hp * 9.0)))
                        * min(1.0, tw / aaM + 0.05) * step(Y, cc.y);
            c = max(inC, trunk);
            float side = smoothstep(-1.0, 1.0, X / max(Wm * 0.5, 0.1) * sunX);
            vec3 needles = mix(vec3(0.022, 0.035, 0.022), vec3(0.06, 0.08, 0.04), side * 0.6 + 0.4 * smoothstep(cb, 1.0, h));
            vec3 bark = mix(vec3(0.1, 0.075, 0.06), vec3(0.24, 0.13, 0.07), smoothstep(0.3, 0.6, h))
                      * mix(0.6, 1.1, smoothstep(-1.0, 1.0, X / tw * sunX));
            col = mix(needles * (0.85 + 0.3 * lum), bark, trunk * (1.0 - inC) / max(c, 1e-4));
          } else if (kind == 3.0) {
            // (the larch: a broad, open cone of level boughs with sky
            // through them, the soft needles bright green, gold in
            // October; then a bare grey-brown cone of twigs round the
            // stem)
            float tier = fract(Y / mix(1.2, 1.7, fract(hp * 5.0)) + hp * 3.0);
            float w = Wm * 0.5 * pow(max(1.0 - h, 0.0), 0.8) * (0.55 + 0.55 * tier) * smoothstep(0.0, 0.12, h);
            float edge = smoothstep(w + aaM, max(w - aaM, 0.0), abs(X)) * min(1.0, w / aaM + 0.05);
            float lacy = mix(smoothstep(0.32, 0.5, noise(vec2(X * 2.8, Y * 3.2) + id * 4.0) + 0.3 * tier - 0.15),
                             0.78, smoothstep(0.08, 0.3, aaM));
            lacy = mix(lacy, 0.45 + 0.25 * noise(vec2(X * 9.0, Y * 9.0) + id), larchB);
            inC = edge * lacy;
            float tw = 0.14 * grow + 0.03;
            float trunk = smoothstep(tw + aaM, max(tw - aaM, 0.0), abs(X)) * min(1.0, tw / aaM + 0.05) * step(h, 0.96);
            c = max(inC, trunk);
            float side = smoothstep(-1.0, 1.0, X / max(w, 0.05) * sunX);
            vec3 nd = mix(vec3(0.07, 0.11, 0.035), mix(vec3(0.46, 0.29, 0.035), vec3(0.4, 0.22, 0.03), fract(hp * 3.0)), larchA);
            nd = mix(nd, mix(vec3(0.045, 0.032, 0.028), vec3(0.075, 0.055, 0.045), tier), larchB);
            nd *= mix(0.6, 1.1, side * 0.6 + tier * 0.4) * (0.85 + 0.3 * lum);
            vec3 bark = vec3(0.13, 0.085, 0.06) * mix(0.6, 1.1, smoothstep(-1.0, 1.0, X / tw * sunX));
            col = mix(nd, bark, trunk * (1.0 - inC) / max(c, 1e-4));
          } else {
            // (the birch: an airy oval of small leaves, gold in September,
            // then twigs; a white stem marked black)
            float dC = length(vec2(X / (Wm * 0.5), (h - 0.62) / 0.4)) + (lum - 0.5) * 0.4;
            float leafy = 1.0 - bareB;
            inC = smoothstep(1.0 + aaM / Wm, 1.0 - aaM / Wm, dC)
                * mix(mix(smoothstep(0.3, 0.45, noise(vec2(X * 3.5, Y * 3.5) + id * 2.0)), 0.8, smoothstep(0.08, 0.3, aaM)),
                      0.62 + 0.3 * noise(vec2(X * 9.0, Y * 9.0) + id), bareB)
                * mix(0.95, 1.0, leafy);
            float tw = 0.11 * grow + 0.03;
            float trunk = smoothstep(tw + aaM, max(tw - aaM, 0.0), abs(X - 0.1 * sin(Y * 0.5 + hp * 5.0)))
                        * min(1.0, tw / aaM + 0.05) * step(h, 0.85);
            c = max(inC, trunk);
            vec3 lv = mix(vec3(0.075, 0.11, 0.035), mix(vec3(0.42, 0.3, 0.025), vec3(0.38, 0.19, 0.03), fract(hp * 3.0) * 0.6), autumnB);
            // (bare: the fine twigs a purple-brown haze, darker toward the
            // crown's heart)
            lv = mix(lv, mix(vec3(0.03, 0.018, 0.02), vec3(0.06, 0.04, 0.04), smoothstep(0.5, 1.0, dC)), bareB);
            float side = smoothstep(-1.0, 1.0, X / max(Wm * 0.5, 0.1) * sunX);
            lv *= mix(0.65, 1.1, side * 0.6 + 0.4 * h) * (0.85 + 0.3 * lum);
            float marks = step(0.82, noise(vec2(X * 6.0, Y * 2.5) + id));
            vec3 bark = mix(vec3(0.34, 0.33, 0.31), vec3(0.04, 0.035, 0.03), marks)
                      * mix(0.55, 1.05, smoothstep(-1.0, 1.0, X / tw * sunX));
            col = mix(lv, bark, trunk * (1.0 - inC) / max(c, 1e-4));
          }
          if (c > 0.002) {
            vec3 colT = col * c;
            float cc = kind < 1.5 ? c : 0.0;
            if (rr < depthT) { tcol = colT + tcol * (1.0 - c); conB = cc + conB * (1.0 - c); cover = c + cover * (1.0 - c); depthT = rr; frontY = Y; }
            else { tcol += colT * (1.0 - cover); conB += cc * (1.0 - cover); cover += c * (1.0 - cover); }
          }
        }
      }
      upCon = max(upCon, conB);
      // (the wind dropping among the trees: the forest's lay here, as the
      // rings above space them, but none over the lakes)
      float forH = smoothstep(0.5, 0.7, noise(gp * 1.6 + 70.0) * 0.75 + noise(gp * 7.0 + 3.0) * 0.25
                              + 0.15 * smoothstep(0.2, 0.8, r));
      gShelter = forH * bor * (1.0 - smoothstep(0.7, 0.74, landLakeK(gp)));
      // (a treetop above the drift: only the thin air in front of it)
      gAirK = mix(1.0, mix(0.85, 0.12, smoothstep(5.0, 16.0, frontY)), cover);
      alb *= 1.0 - 0.7 * shad * shLitP;
      alb = alb * (1.0 - cover) + tcol;
      shrub = max(shrub, cover);
      upTree = max(upTree, cover);
      upShad = max(upShad, 0.7 * shad * shLitP);
    }
    // the savanna up the hillsides: umbrella thorns scattered over the
    // slopes, now and then a lone baobab twice their height among them.
    // Laid out on the face as we see it (along the skyline, and up it),
    // so each stands upright whatever the slope; drawn over the ground
    // behind, which shows round them
    if (face && uSavanna > 0.01 && tree < 0.5 && ri < 3) {
      float kmPx = fp;                                   // km across a pixel
      // (at the slope's own distance: its foot is nearer than its crest)
      vec2 P = vec2(az, tanEl) * t;
      vec2 cell = vec2(0.03, 0.012);
      vec2 c0 = floor(P / cell);
      float aLeafH = smoothstep(0.3, 0.8, uGreen);
      float densH = (0.12 + 0.5 * smoothstep(0.35, 0.75, noise(gp * 5.0 + 1.3)) + 0.3 * gully)
                  * uSavanna * (1.0 - rock)
                  // (thinning toward the tops, the ridges exposed and dry,
                  // grass there with a thorn here and there)
                  * mix(0.12, 1.0, smoothstep(0.05, 0.65, down))
                  * (1.0 - 0.85 * hiland) * (1.0 - woodlot);
      float hcov = 0.0;
      vec3 hcol = vec3(0.0);
      // (their shadows on the slope: a crown's height carried away from
      // the sun, across the view by the sun's side, up or down the slope
      // by whether it is behind us or beyond the hills, foreshortened by a
      // slope of some 20 degrees; none where the slope itself is in shade)
      vec2 fwH = normalize(uCamFwd.xz + 1e-5);
      vec3 sdH = normalize(uSunDir);
      vec2 shOff = -vec2(dot(sdH.xz, vec2(-fwH.y, fwH.x)), dot(sdH.xz, fwH) * 0.36) / max(sdH.y, 0.12);
      // (a low sun's longer than the cells searched: held to 2.5 heights)
      shOff *= min(1.0, 2.5 / max(length(shOff), 1e-4));
      float shLit = smoothstep(0.0, 0.15, dot(n, sdH)) * smoothstep(-0.02, 0.06, sdH.y);
      float shad = 0.0;
      for (int ky = -3; ky <= 1; ky++) {
        for (int kx = -1; kx <= 1; kx++) {
          vec2 id = c0 + vec2(float(kx), float(ky));
          float hp = landHash(id.x * 3.13 + id.y * 27.7 + float(ri) * 9.1);
          bool bao = fract(hp * 37.0) < 0.06;
          if (!bao && hp > densH) continue;
          vec2 jit = vec2(landHash(id.x * 5.7 + id.y * 2.9 + 1.0), landHash(id.y * 6.1 - id.x * 3.3 + 2.0));
          vec2 foot = (id + 0.2 + 0.6 * jit) * cell;
          float sz = 0.7 + 0.6 * fract(hp * 13.0);
          float dx = P.x - foot.x, dy = P.y - foot.y;
          float H = (bao ? 0.014 : 0.0075) * sz;         // km tall
          if (shLit > 0.0) {
            vec2 a = vec2(dx, dy);
            vec2 seg = shOff * H * (bao ? 0.75 : 0.85);
            // (the crown's: a flattened oval on the slope, a thin canopy
            // letting some light through)
            float Rs = (bao ? 0.008 : 0.0062) * sz;
            float s1 = smoothstep(1.0, 0.5, length((a - seg) / vec2(Rs * 1.05, Rs * 0.32))) * 0.85
                     * (bao ? mix(0.55, 0.9, aLeafH) : mix(0.82, 0.96, aLeafH));
            // (and the trunk's, from its foot to the crown's)
            float tt = clamp(dot(a, seg) / max(dot(seg, seg), 1e-12), 0.0, 1.0);
            float tw = (bao ? 0.0024 : 0.0004) * sz;
            float s2 = smoothstep(tw + kmPx * 0.7, max(tw - kmPx * 0.7, 0.0), length(a - seg * tt))
                     * min(1.0, tw / (kmPx * 0.7) + 0.2);
            shad = max(shad, max(s1, s2));
          }
          if (dy < 0.0 || dy > H) continue;
          float hh = dy / H;
          float aa = kmPx * 0.7;
          float c = 0.0;
          vec3 tc;
          if (bao) {
            // (a fat trunk, then a crown of limbs: past a pixel or two, a
            // ragged grey mass, leafed in the rains)
            float tw = 0.0026 * sz * (1.0 + 0.12 * sin(hh * 4.0)) * (hh < 0.55 ? 1.0 : 0.7);
            float trunk = smoothstep(tw + aa, tw - aa, abs(dx)) * step(hh, 0.62);
            float cw = 0.008 * sz * smoothstep(0.45, 0.85, hh) * (1.0 - 0.3 * smoothstep(0.85, 1.0, hh));
            float limbs = smoothstep(cw + aa, cw - aa, abs(dx)) * step(0.5, hh)
                        * mix(0.25, 0.9, aLeafH) * (0.7 + 0.6 * noise(vec2(dx, dy) * 3000.0 + id));
            c = max(trunk, min(limbs, 1.0));
            tc = mix(vec3(0.11, 0.092, 0.072), vec3(0.055, 0.075, 0.032), aLeafH * (1.0 - trunk) * step(0.5, hh));
          } else {
            // (a flat crown on a thin trunk; the trunk a share of a pixel
            // far off)
            float R = 0.0062 * sz;
            float xr = dx / R;
            // (not a disc: a ragged rim, a lumpy top of a few clumps, the
            // underside flat; leaning a little, as the wind sets them)
            float lumpH = noise(vec2(xr * 2.2, 0.0) + id * 1.7);
            float rimN = noise(vec2(xr * 3.0, hh * 4.0) + id * 2.9);
            float bot = 0.7 - 0.06 * xr * xr - 0.05 * aLeafH + (fract(hp * 61.0) - 0.5) * 0.06 * xr;
            float top = 1.0 - 0.12 * xr * xr + (lumpH - 0.5) * 0.16;
            float rimX = abs(dx) + (rimN - 0.5) * 0.35 * R;
            float crown = smoothstep(R + aa, R - aa, rimX) * smoothstep(bot - 0.05, bot + 0.05, hh)
                        * smoothstep(top + 0.05, top - 0.05, hh) * mix(0.75, 1.0, aLeafH);
            float tw = 0.0004 * sz;
            // (never quite lost: a crown on nothing reads as a floating disc)
            float trunk = smoothstep(tw + aa, max(tw - aa, 0.0), abs(dx)) * min(1.0, tw / aa + 0.4) * step(hh, bot);
            c = max(crown, trunk);
            // (dark beneath, the sun on its top, as the acacias on the plain)
            float ctH = smoothstep(bot, top, hh);
            vec3 leafH = mix(mix(vec3(0.03, 0.031, 0.02), vec3(0.08, 0.076, 0.045), ctH),
                             mix(vec3(0.024, 0.042, 0.016), vec3(0.06, 0.098, 0.03), ctH), aLeafH);
            tc = mix(vec3(0.04, 0.035, 0.028), leafH, crown);
          }
          if (c > hcov) { hcov = c; hcol = tc; }
        }
      }
      // (shade: lit by the sky alone)
      alb *= 1.0 - 0.82 * shad * shLit * (1.0 - hcov);
      alb = mix(alb, hcol, hcov);
      shrub = max(shrub, hcov);
    }
    // the Mediterranean hills' trees, standing up out of the maquis:
    // holm oaks, dark round domes, most of them; stone pines, their
    // umbrellas held high on bare trunks, more of them toward the ridges;
    // and the odd cypress. Thickest in the gullies and low down, thinning
    // to the bare limestone above. Laid out on the face as the savanna's
    // are, each upright, each with its shadow on the slope
    if (face && uMed > 0.01 && tree < 0.5 && ri < 3) {
      float kmPx = fp;
      vec2 P = vec2(az, tanEl) * t;
      vec2 cell = vec2(0.022, 0.01);
      vec2 c0 = floor(P / cell);
      float densM = (0.08 + 0.45 * smoothstep(0.4, 0.7, noise(gp * 4.0 + 7.7)) + 0.35 * gully)
                  * uMed * (1.0 - rock) * mix(0.25, 1.0, smoothstep(0.0, 0.5, down));
      vec2 fwH = normalize(uCamFwd.xz + 1e-5);
      vec3 sdH = normalize(uSunDir);
      vec2 shOff = -vec2(dot(sdH.xz, vec2(-fwH.y, fwH.x)), dot(sdH.xz, fwH) * 0.36) / max(sdH.y, 0.12);
      shOff *= min(1.0, 2.5 / max(length(shOff), 1e-4));
      float shLit = smoothstep(0.0, 0.15, dot(n, sdH)) * smoothstep(-0.02, 0.06, sdH.y);
      float sunXH = sign(dot(normalize(sdH.xz + 1e-5), vec2(-fwH.y, fwH.x)) + 1e-4);
      float shad = 0.0, hcov = 0.0;
      vec3 hcol = vec3(0.0);
      float aa = kmPx * 0.7;
      for (int ky = -3; ky <= 1; ky++) {
        for (int kx = -1; kx <= 1; kx++) {
          vec2 id = c0 + vec2(float(kx), float(ky));
          float hp = landHash(id.x * 4.13 + id.y * 21.7 + float(ri) * 5.3 + 0.6);
          // (low on the slope, olive groves in rows along the contour, as
          // on the plain below: a regular planting, small grey trees)
          float footZ = smoothstep(0.62, 0.88, down) * uMed * (1.0 - rock);
          bool oliveH = fract(hp * 71.0) < footZ;
          if (oliveH ? hp > 0.85 : hp > densM + 0.15 * uMed * smoothstep(0.5, 0.7, noise(gp * 6.0 + 31.0)) * (1.0 - rock)) continue;
          vec2 jit = vec2(landHash(id.x * 3.7 + id.y * 5.9 + 1.0), landHash(id.y * 2.1 - id.x * 6.3 + 2.0));
          vec2 foot = (id + (oliveH ? 0.45 + 0.1 * jit : 0.2 + 0.6 * jit)) * cell;
          float sz = 0.75 + 0.5 * fract(hp * 13.0);
          float kh = fract(hp * 37.0);
          // (0 holm oak, 1 stone pine, 2 cypress)
          // (the pines in stands, pinetas along the ridges and shoulders)
          float pineta = smoothstep(0.45, 0.65, noise(gp * 6.0 + 31.0)) * (0.4 + 0.6 * (1.0 - down));
          float kind = oliveH ? 3.0 : kh < 0.12 + 0.6 * pineta ? 1.0 : kh > 0.93 ? 2.0 : 0.0;
          // (at their usual sizes, against hills a hundred-odd metres
          // high: a stone pine 12-16 m tall, its umbrella 9-12 m across; a
          // holm oak 6-9 m, 6-8 m across; a cypress 12-16 m, 2 m through)
          float H = kind == 3.0 ? mix(0.0045, 0.006, fract(hp * 13.0))
                  : kind == 1.0 ? mix(0.012, 0.016, fract(hp * 13.0))
                  : kind == 2.0 ? mix(0.012, 0.016, fract(hp * 13.0))
                  : mix(0.006, 0.009, fract(hp * 13.0));
          float Rc = kind == 3.0 ? mix(0.0025, 0.0032, fract(hp * 19.0))
                   : kind == 1.0 ? mix(0.0045, 0.006, fract(hp * 19.0))
                   : kind == 2.0 ? 0.001
                   : mix(0.003, 0.004, fract(hp * 19.0));
          float dx = P.x - foot.x, dy = P.y - foot.y;
          if (shLit > 0.0) {
            vec2 a = vec2(dx, dy);
            vec2 seg = shOff * H * (kind == 1.0 ? 0.85 : 0.65);
            float s1 = smoothstep(1.0, 0.5, length((a - seg) / vec2(Rc * 1.05, Rc * 0.32))) * 0.85;
            float tt = clamp(dot(a, seg) / max(dot(seg, seg), 1e-12), 0.0, 1.0);
            float tw = kind == 0.0 ? 0.0003 : 0.0004;
            float s2 = smoothstep(tw + aa, max(tw - aa, 0.0), length(a - seg * tt)) * min(1.0, tw / aa + 0.05);
            shad = max(shad, max(s1, s2));
          }
          if (dy < 0.0 || dy > H) continue;
          float hh = dy / H;
          float c = 0.0, inC = 0.0;
          vec3 cA, cB;
          float lum = noise(vec2(dx, dy) * 2500.0 + id * 3.3);
          if (kind == 1.0) {
            // (the umbrella: a broad flat dome on the top third, its rim
            // ragged, a slightly leaning bare trunk under it)
            float xr = dx / Rc;
            // (thick: a third of its height, lumpy along its top in the
            // clumps of its branch ends, flat beneath)
            float lumpT = noise(vec2(xr * 3.0, 0.0) + id * 2.3);
            float bot = 0.62 + 0.04 * xr * xr;
            float top = 1.0 - 0.1 * xr * xr * xr * xr + (lumpT - 0.5) * 0.1;
            inC = smoothstep(Rc + aa, Rc - aa, abs(dx) + (lum - 0.5) * 0.25 * Rc)
                * smoothstep(bot - 0.04, bot + 0.04, hh) * smoothstep(top + 0.04, top - 0.04, hh);
            float lean = (fract(hp * 61.0) - 0.5) * 0.25 * Rc;
            // (its share of the pixel, no more: a trunk thicker than it is
            // reads the tree as a giant)
            float tw = 0.0004;
            float trunk = smoothstep(tw + aa, max(tw - aa, 0.0), abs(dx - lean * hh)) * min(1.0, tw / aa + 0.05)
                        * step(hh, bot + 0.02);
            c = max(inC, trunk);
            cA = vec3(0.026, 0.042, 0.022); cB = vec3(0.075, 0.1, 0.04);
          } else if (kind == 2.0) {
            float w = Rc * pow(max(1.0 - hh, 0.0), 0.75) * smoothstep(-0.05, 0.25, hh);
            inC = smoothstep(w + aa, max(w - aa, 0.0), abs(dx)) * min(1.0, w / aa + 0.05);
            c = inC;
            cA = vec3(0.018, 0.032, 0.02); cB = vec3(0.042, 0.06, 0.032);
          } else {
            // (the holm oak: a dense round crown, lumpy, near to the ground)
            float d = length(vec2(dx / Rc, (hh - 0.55) / 0.45)) + (lum - 0.5) * 0.3;
            inC = smoothstep(1.0 + aa / Rc, 1.0 - aa / Rc, d);
            float tw = 0.0003;
            float trunk = smoothstep(tw + aa, max(tw - aa, 0.0), abs(dx)) * min(1.0, tw / aa + 0.05) * step(hh, 0.3);
            c = max(inC, trunk);
            cA = vec3(0.03, 0.038, 0.025); cB = vec3(0.068, 0.078, 0.042);
            // (an olive: the same round crown, grey-green, silvered)
            if (kind == 3.0) { cA = vec3(0.045, 0.05, 0.036); cB = vec3(0.105, 0.11, 0.08); }
          }
          if (c > hcov) {
            hcov = c;
            float side = smoothstep(-1.0, 1.0, dx / Rc * sunXH);
            vec3 leaf = mix(cA, cB, clamp(hh * 0.6 + side * 0.4, 0.0, 1.0)) * (0.85 + 0.3 * lum);
            hcol = mix(vec3(0.06, 0.05, 0.042), leaf, inC);
          }
        }
      }
      alb *= 1.0 - 0.8 * shad * shLit * (1.0 - hcov);
      alb = mix(alb, hcol, hcov);
      shrub = max(shrub, hcov);
    }
    // the northern hills' trees, standing up: spruce, a dark narrow spire
    // eighteen metres or so with its tiers; pine, a tall clean stem and a
    // small crown; birch. Close packed in the forest, their tips a saw
    // along every edge, scattered out over the bogs and the granite
    if (face && bor > 0.01 && tree < 0.5 && ri < 2) {
      float kmPx = fp;
      vec2 P = vec2(az, tanEl) * t;
      vec2 cell = vec2(0.0065, 0.005);
      vec2 c0 = floor(P / cell);
      float densB = (0.1 + 0.8 * wood) * bor * (1.0 - 0.8 * rock) * max(uHills, bor);
      vec2 fwH = normalize(uCamFwd.xz + 1e-5);
      vec3 sdH = normalize(uSunDir);
      vec2 shOff = -vec2(dot(sdH.xz, vec2(-fwH.y, fwH.x)), dot(sdH.xz, fwH) * 0.36) / max(sdH.y, 0.12);
      shOff *= min(1.0, 2.5 / max(length(shOff), 1e-4));
      float shLit = smoothstep(0.0, 0.15, dot(n, sdH)) * smoothstep(-0.02, 0.06, sdH.y);
      float sunXH = sign(dot(normalize(sdH.xz + 1e-5), vec2(-fwH.y, fwH.x)) + 1e-4);
      float shad = 0.0, hcov = 0.0;
      vec3 hcol = vec3(0.0);
      float aa = kmPx * 0.7;
      float autumnB = smoothstep(0.1, 0.6, uTurn);
      float hcon = 0.0;
      float decid = smoothstep(0.42, 0.68, noise(gp * 5.0 + 13.0));
      for (int ky = -4; ky <= 0; ky++) {
        for (int kx = -1; kx <= 1; kx++) {
          vec2 id = c0 + vec2(float(kx), float(ky));
          float hp = landHash(id.x * 5.31 + id.y * 23.9 + float(ri) * 7.1 + 0.2);
          if (hp > densB) continue;
          vec2 jit = vec2(landHash(id.x * 3.1 + id.y * 7.7 + 4.0), landHash(id.y * 2.9 - id.x * 5.3 + 1.0));
          vec2 foot = (id + 0.15 + 0.7 * jit) * cell;
          float kh = fract(hp * 37.0);
          // (0 spruce, 1 pine, 2 birch; birch and aspen in stands; pine on
          // the dry rock)
          float kind = kh < 0.6 * decid ? 2.0 : kh < 0.25 + 0.5 * rock ? 1.0 : 0.0;
          // (3 larch, in loose stands among the spruce)
          if (kind == 0.0 && fract(hp * 61.0) < 0.75 * smoothstep(0.42, 0.66, noise(gp * 3.0 + 29.0))) kind = 3.0;
          float grow = mix(0.55, 1.0, wood) * mix(0.8, 1.15, fract(hp * 13.0));
          float H = (kind == 0.0 ? 0.02 : kind == 1.0 ? 0.019 : kind == 3.0 ? 0.022 : 0.015) * grow;
          float Rc = kind == 0.0 ? H * 0.11 : kind == 1.0 ? 0.002 : kind == 3.0 ? H * 0.15 : H * 0.22;
          float dx = P.x - foot.x, dy = P.y - foot.y;
          if (shLit > 0.0 && wood < 0.5) {
            vec2 a = vec2(dx, dy);
            vec2 seg = shOff * H * 0.8;
            float tt = clamp(dot(a, seg) / max(dot(seg, seg), 1e-12), 0.0, 1.0);
            float tw = Rc * (kind == 0.0 || kind == 3.0 ? (1.0 - tt) : step(0.5, tt)) * 0.9 + 0.0002;
            float s2 = smoothstep(tw + aa, max(tw - aa, 0.0), length(a - seg * tt)) * min(1.0, tw / aa + 0.05);
            shad = max(shad, s2 * 0.8);
          }
          if (dy < 0.0 || dy > H) continue;
          float hh = dy / H;
          float c = 0.0, inC = 0.0;
          vec3 cA, cB, bark = vec3(0.05, 0.04, 0.035);
          float lum = noise(vec2(dx, dy) * 2500.0 + id * 3.3);
          if (kind == 0.0) {
            float tier = fract(dy * 900.0 + hp * 3.0);
            float w = Rc * pow(max(1.0 - hh, 0.0), 0.9) * (0.75 + 0.35 * tier) * smoothstep(0.0, 0.08, hh);
            inC = smoothstep(w + aa, max(w - aa, 0.0), abs(dx)) * min(1.0, w / aa + 0.05);
            c = inC;
            cA = vec3(0.014, 0.024, 0.019); cB = vec3(0.04, 0.058, 0.038);
          } else if (kind == 1.0) {
            float d = length(vec2(dx / Rc, (hh - 0.82) / 0.16)) + (lum - 0.5) * 0.5;
            inC = smoothstep(1.0 + aa / Rc, 1.0 - aa / Rc, d);
            float tw = 0.00025;
            float trunk = smoothstep(tw + aa, max(tw - aa, 0.0), abs(dx)) * min(1.0, tw / aa + 0.05) * step(hh, 0.8);
            c = max(inC, trunk);
            cA = vec3(0.022, 0.034, 0.022); cB = vec3(0.055, 0.075, 0.038);
            bark = vec3(0.2, 0.11, 0.06);
          } else if (kind == 3.0) {
            float tier = fract(dy * 750.0 + hp * 3.0);
            float w = Rc * pow(max(1.0 - hh, 0.0), 0.8) * (0.6 + 0.5 * tier) * smoothstep(0.0, 0.12, hh);
            float lB = smoothstep(0.3, 0.9, uLarch.y);
            inC = smoothstep(w + aa, max(w - aa, 0.0), abs(dx)) * min(1.0, w / aa + 0.05)
                * mix(mix(0.85, 1.0, tier), 0.55, lB);
            float tw = 0.00025;
            float trunk = smoothstep(tw + aa, max(tw - aa, 0.0), abs(dx)) * min(1.0, tw / aa + 0.05) * step(hh, 0.95);
            c = max(inC, trunk);
            float lA = smoothstep(0.1, 0.6, uLarch.x);
            cA = mix(vec3(0.05, 0.08, 0.025), vec3(0.26, 0.15, 0.02), lA);
            cB = mix(vec3(0.09, 0.13, 0.042), vec3(0.47, 0.3, 0.035), lA);
            cA = mix(cA, vec3(0.04, 0.03, 0.026), lB); cB = mix(cB, vec3(0.08, 0.06, 0.048), lB);
            bark = vec3(0.12, 0.08, 0.06);
          } else {
            float d = length(vec2(dx / Rc, (hh - 0.6) / 0.42)) + (lum - 0.5) * 0.4;
            inC = smoothstep(1.0 + aa / Rc, 1.0 - aa / Rc, d) * mix(1.0, 0.6, smoothstep(0.3, 0.9, uBare));
            float tw = 0.0002;
            float trunk = smoothstep(tw + aa, max(tw - aa, 0.0), abs(dx)) * min(1.0, tw / aa + 0.05) * step(hh, 0.85);
            c = max(inC, trunk);
            cA = mix(vec3(0.045, 0.07, 0.022), vec3(0.24, 0.15, 0.02), autumnB);
            cB = mix(vec3(0.09, 0.12, 0.04), vec3(0.44, 0.31, 0.03), autumnB);
            // (an aspen here and there red-orange)
            if (fract(hp * 91.0) < 0.2) { cA = mix(cA, vec3(0.2, 0.06, 0.02), autumnB); cB = mix(cB, vec3(0.38, 0.12, 0.03), autumnB); }
            float bareH = smoothstep(0.3, 0.9, uBare);
            cA = mix(cA, vec3(0.04, 0.026, 0.028), bareH); cB = mix(cB, vec3(0.08, 0.055, 0.052), bareH);
            bark = vec3(0.3, 0.29, 0.27);
          }
          if (c > hcov) {
            hcov = c;
            hcon = kind < 1.5 ? c : 0.0;
            float side = smoothstep(-1.0, 1.0, dx / max(Rc, 1e-4) * sunXH);
            vec3 leaf = mix(cA, cB, clamp(hh * 0.4 + side * 0.6, 0.0, 1.0)) * (0.85 + 0.3 * lum);
            hcol = mix(bark, leaf, inC / max(c, 1e-4));
          }
        }
      }
      alb *= 1.0 - 0.75 * shad * shLit * (1.0 - hcov);
      alb = mix(alb, hcol, hcov);
      shrub = max(shrub, hcov);
      upTree = max(upTree, hcov);
      upCon = max(upCon, hcon);
      upShad = max(upShad, 0.75 * shad * shLit);
    }
    // the snow lying on the land, built up over the past days
    // (land/snowCover.js). On the ground: a dusting first whitens it
    // evenly with the grass showing through, then drifts fill the gullies
    // and the gentle ground, and at ten centimetres it is white over, only
    // the steepest crests and bare rock dark. A thaw breaks it into
    // patches, the slopes facing the sun bare first. On the trees only
    // fresh snow lies, on the tops of the crowns: older snow has slid off
    // or melted from them, and the woods stand dark on the white hills
    float onTree = max(tree, wood);
    float snowAmt = 0.0;     // (how much of this pixel is snow, for its light)
    if (uSnowCover > 0.001 || uSnowTrees > 0.001) {
      float patchy = noise(gp * 9.0 + 4.1) * 0.6 + noise(gp * 40.0 + 1.3) * 0.4;
      float lie = smoothstep(0.3, 0.8, n.y) * 0.55 + gully * 0.3 + patchy * 0.35;
      vec2 sunAz2 = normalize(uSunDir.xz + 1e-5);
      float sunny = max(dot(n.xz, sunAz2), 0.0) * step(0.0, uSunDir.y);
      lie -= uThaw * (sunny * 0.6 + (0.5 - patchy) * 0.6);
      // (a thin cover doesn't pool: the threshold rises as it thins)
      float thr = 1.0 - uSnowCover * 1.25 + 0.3 * (1.0 - uSnowCover);
      // (a dusting is fine-grained: a powdering with every tussock's tip
      // dark through it, which averages to a pale veil far off)
      float grainOk = 1.0 - smoothstep(0.0005, 0.004, fp);
      float grain = mix(0.5, noise(gp * 1300.0) * 0.55 + noise(gp * 380.0) * 0.45, grainOk);
      float dust = clamp(uSnowCover * 2.2, 0.0, 1.0) * mix(0.45, 1.0, grain) * 0.85;
      float ground = max(smoothstep(thr, thr + 0.22, lie), dust)
                   * (1.0 - 0.6 * rock * smoothstep(0.6, 0.3, n.y) * (1.0 - 0.7 * uSnowMost));
      // (on a crown: clumps on the upper boughs, dark between them and on
      // the sides, never a white cap)
      float clumps = smoothstep(0.35, 0.75, noise(gp * 2600.0 + vec2(tanEl * Ly.x * 2600.0, 0.0)));
      float crown = uSnowTrees * smoothstep(0.5, 0.95, crownTop) * mix(0.35, 0.8, clumps);
      // (over a wood: blotches a couple of metres across that pay the
      // crowns no heed, white, grey and dark, as a snowy forest is seen)
      if (crownTop < 0.0) {
        float blotch = noise(gp * 520.0 + 3.1) * 0.6 + noise(gp * 1500.0 + 8.2) * 0.4;
        crown = uSnowTrees * mix(0.18, 0.72, smoothstep(0.35, 0.7, blotch));
        // (and the forest floor: deep snow lies white between the trunks,
        // in the gaps close by, a share of the canopy's tone far off. The
        // crowns stay dark, but a wooded hill still reads as snowbound)
        float floorSnow = mix(0.6, 0.4 + 0.45 * woodGap * (1.0 - 0.7 * bor), woodSharp)
                        * smoothstep(0.3, 0.8, uSnowCover) * (0.5 + 0.5 * max(uSnowDeep, uSnowMost));
        // (under the taiga's close spruce little of the floor shows; and
        // the snow stays on its boughs all winter, heavy clumps of it)
        floorSnow *= mix(1.0, 0.5, bor);
        crown = max(crown, bor * smoothstep(0.2, 0.7, uSnowCover) * mix(0.1, 0.55, smoothstep(0.45, 0.75, blotch)));
        crown = max(crown, floorSnow);
      }
      float amt = clamp(mix(ground * uSnowCover / max(uSnowCover, 0.15), crown, onTree), 0.0, 0.96);
      // (the scrub: its tops dark through a moderate cover, a little fresh
      // snow caught on them; under a deep one, buried)
      float poke = shrub * smoothstep(0.3, 0.9, shrubDome) * (1.0 - max(uSnowDeep, uSnowMost));
      amt = mix(amt, max(amt * 0.35, uSnowTrees * 0.55), poke);
      // (the northern trees standing up out of it: snow in clumps on the
      // spruce's tiers (it stays there all winter in the north), the
      // birches' twigs bare)
      if (upTree > 0.001) {
        float tyk = max(uSnowTrees, 0.45 * bor * smoothstep(0.2, 0.7, uSnowCover));
        float cl = smoothstep(0.45, 0.72, noise(gl_FragCoord.xy * 0.45 + 3.0) * 0.6 + noise(gl_FragCoord.xy * 1.3) * 0.4);
        amt = mix(amt, tyk * mix(0.1, 0.8, cl), upCon);
        amt = mix(amt, 0.04, max(upTree - upCon, 0.0));
      }
      // (wet and greyer in a thaw)
      // drifts: where it has built up deep, the wind banks the snow against
      // the hedgerows, burying their foot in a lumpy bank up to ~1.6 m
      // high, wavy along the hedge
      // (and under the most packed snow the hedges are buried to their
      // tops, a broken dark line, and every tree stands in a bank)
      if (face && tr.x > 0.0 && (uSnowDeep > 0.001 || uSnowMost > 0.001)) {
        float hx = az * Ly.x;
        bool hedgeK = tr.w >= 10.0;
        float dh = hedgeK ? uSnowDeep * (0.0007 + 0.0009 * landNoise(hx * 90.0 + row * 3.0))
                          * (0.75 + 0.25 * landNoise(hx * 400.0)) : 0.0;
        dh = mix(dh, hedgeK ? tr.x * mix(0.65, 0.9, landNoise(hx * 70.0))
                            : 0.0018 * (0.7 + 0.3 * landNoise(hx * 60.0)), uSnowMost);
        float above = (tanEl - bareTan) * Ly.x;          // km over the bare crest
        // (a bank at the foot only, a short apron down the slope: not the
        // whole column under the tree)
        float bank = (1.0 - smoothstep(dh * 0.8, dh, above)) * smoothstep(-dh * 4.0, -dh, above);
        amt = max(amt, 0.96 * bank * step(above, dh));
      }
      vec3 snowCol = mix(vec3(0.78, 0.8, 0.84), vec3(0.6, 0.62, 0.64), uThaw * 0.6);
      // (wind-packed: soft ripples across the wind and a faint mottle, so
      // open snow reads as ground, not as fog)
      float ripple = noise(vec2(dot(gp, vec2(0.8, 0.6)) * 160.0, dot(gp, vec2(-0.6, 0.8)) * 35.0));
      float mott = noise(gp * 22.0 + 7.7);
      // (the most packed: carved by the wind into ridges, sastrugi)
      snowCol *= 0.9 + 0.08 * (1.0 + 2.0 * uSnowMost) * (ripple - 0.5 * uSnowMost)
                 * (1.0 - smoothstep(0.002, 0.012, fp)) * (face ? 0.0 : 1.0) + 0.07 * mott * (face ? 0.3 : 1.0);
      alb = mix(alb, snowCol, amt);
      // (the trees' shadows across it, blue)
      alb *= 1.0 - upShad * amt * (1.0 - upTree);
      // (in a gale, snow streamers racing over it: long ribbons of drift
      // snow, white over the darker wind-scoured crust between, the
      // shadows lost under the moving haze)
      if (uBlow > 0.01 && !face) {
        vec2 bd = uGrassDir, bp = vec2(-bd.y, bd.x);
        float a = dot(gp, bd) * 1000.0 - uGrassRun * 1000.0;
        float c = dot(gp, bp) * 1000.0;
        float ok = 1.0 - smoothstep(0.003, 0.015, fp);
        float rib = noise(vec2(a * 0.06, c * 0.9)) * 0.6 + noise(vec2(a * 0.2, c * 2.6) + 7.0) * 0.4;
        float streamer = smoothstep(0.45, 0.75, rib) * ok;
        // (the crust between scoured hard and glazed, a shade darker and
        // bluer; the streamers soft, bright, their edges feathered)
        alb *= mix(vec3(1.0), vec3(0.72, 0.78, 0.88), uBlow * amt * (1.0 - streamer) * ok);
        alb = mix(alb, snowCol * 1.12, uBlow * amt * streamer * 0.85);
      }
      snowAmt = amt;
      // relief: snow is white, so it is drawn by its light and shade, not
      // its colour. Under a low winter sun every drift and wind-ridge has
      // a bright side and a blue one: the broad drifts (tens of metres)
      // everywhere snow lies deep, the sastrugi close by. Tilting the
      // surface, not painting it, so the shade follows the sun
      float deepS = max(uSnowDeep, uSnowMost) * amt * (1.0 - onTree) * (1.0 - upTree);
      if (deepS > 0.001) {
        vec2 e = vec2(0.0006, 0.0);
        vec2 dg = vec2(noise(gp * 26.0 + e.xy * 26.0) - noise(gp * 26.0 - e.xy * 26.0),
                       noise(gp * 26.0 + e.yx * 26.0) - noise(gp * 26.0 - e.yx * 26.0)) / (2.0 * e.x * 26.0);
        vec2 sa = vec2(0.8, 0.6), sb = vec2(-0.6, 0.8);
        vec2 sq = vec2(dot(gp, sa) * 160.0, dot(gp, sb) * 35.0);
        float h = 0.0015;
        float sx = (noise(sq + vec2(h * 160.0, 0.0)) - noise(sq - vec2(h * 160.0, 0.0))) / (2.0 * h);
        float sy = (noise(sq + vec2(0.0, h * 35.0)) - noise(sq - vec2(0.0, h * 35.0))) / (2.0 * h);
        vec2 rg = sa * sx + sb * sy;
        // (not on the hills' faces: seen end-on there, the ridges would
        // draw contour lines round the hill)
        float nearS = (1.0 - smoothstep(0.002, 0.012, fp)) * (face ? 0.0 : 1.0);
        vec2 slope = dg * 0.25 * (1.0 - 0.5 * smoothstep(0.02, 0.1, fp))
                   + rg * 0.0012 * nearS * (0.4 + 0.6 * uSnowMost);
        vec3 sn = normalize(n - vec3(slope.x, 0.0, slope.y) * deepS);
        // (not on the hills' faces: their ground coordinates stretch up the
        // slope, and the drifts would lie round it as contour lines)
        if (!face) n = sn;
        // (old wind-packed snow is the whitest thing in the land)
        alb = mix(alb, alb * 1.08, deepS * (1.0 - uThaw));
      }
      // cornices: on the hills' crests the wind builds a lip of snow out
      // over the lee side; under it, a thin band of shadow. Along most of
      // the crests, a few metres deep
      if (face && uSnowMost > 0.001 && tree < 0.5) {
        float under = (bareTan - tanEl) * Ly.x;          // km under the bare crest
        float cx = az * Ly.x;
        float lip = 0.004 * (0.6 + 0.8 * landNoise(cx * 40.0 + row * 7.0));
        float band = smoothstep(lip * 0.55, lip, under) * (1.0 - smoothstep(lip * 1.4, lip * 3.0, under));
        float lee = smoothstep(0.3, 0.55, landNoise(cx * 6.0 + row * 2.0)) * uHills;
        alb *= 1.0 - 0.3 * band * lee * uSnowMost * (1.0 - smoothstep(lip * 0.25, lip * 0.8, fp));
        alb = mix(alb, snowCol * 1.06, (1.0 - smoothstep(0.0, lip * 0.55, under)) * lee * uSnowMost * 0.8);
      }
    }
    // wet ground is darker and greener-grey
    alb *= 1.0 - uRain * 0.3;
    // the wind in the grass, from the city's own wind (skyScene.js:
    // grassWindFor): uGrassWind how hard it blows, uGrassGust how much of a
    // gust is passing now, uGrassRun how far the air has carried the
    // pattern (km), uGrassDir the way it blows over the ground.
    // Where a gust presses the grass over, the blades lean and show their
    // pale sides: a lighter, silvery patch that travels downwind, its
    // waves sharp at the front and trailing off behind. A steady wind
    // ripples the whole field faintly; a gust is a patch that comes, runs
    // across and goes, more of them and brighter the gustier the day; a
    // light breeze brings only the odd one. Fine waves fade out where a
    // pixel spans them; the broad patches carry on into the distance.
    float bend = 0.0;
    float gusty = uGrassWind * (1.0 - rock) * (1.0 - uSnowCover * 0.9) * (1.0 - max(max(tree, wood), shrub));
    if (gusty > 0.001) {
      vec2 wd = uGrassDir;
      vec2 wq = vec2(dot(gp, wd), dot(gp, vec2(-wd.y, wd.x)));
      float run = uGrassRun;
      // the gust patches, broad and longer across the wind than along it;
      // how many cross the field follows the gust passing now (a lull
      // leaves only the odd one)
      float field = noise(vec2(wq.x - run * 0.85, wq.y * 1.6) * 4.0 + vec2(0.0, uTime * 0.015));
      float thr = mix(0.86, 0.42, uGrassGust);
      float gust = smoothstep(thr, thr + 0.22, field);
      // the waves: crests across the wind, a ramp (steep front, long back)
      // so the bands lean the way they go, and a finer ripple
      float ph = (wq.x - run) * 28.0 + noise(wq * vec2(6.0, 14.0)) * 3.0;
      float wave = pow(fract(ph), 2.2) * smoothstep(0.0, 0.08, 1.0 - fract(ph));
      float wave2 = noise(vec2((wq.x - run * 1.15) * 70.0, wq.y * 30.0));
      float fineOk = 1.0 - smoothstep(0.004, 0.03, fp);
      float broadOk = 1.0 - smoothstep(0.03, 0.25, fp);
      float waves = wave * 0.5 + wave2 * 0.3;
      // (a steady wind: a faint ripple everywhere; a gust: the patch)
      bend = gusty * (fineOk * waves * 0.3 + gust * (broadOk * 0.55 + fineOk * waves));
      // (pale, a little silvery: the blades' undersides catch the sky;
      // measured from the average, so a windy field is no lighter overall,
      // only moving: between the gusts the grass stands up)
      float share = 0.9 * (1.0 - thr);
      float mean = gusty * (fineOk * 0.28 * 0.3 + share * (broadOk * 0.55 + fineOk * 0.28));
      alb *= 1.0 + 0.45 * (bend - mean);
      alb += vec3(0.012, 0.013, 0.01) * max(bend - mean, 0.0);
    }

    // ---- the light ----
    vec3 L = uSunDir.y > -0.06 ? uSunDir : uMoonDir;
    // the height of this bit of land (km above the eye's ground)
    float hK = dir.y * t + EYE_KM + t * t * level * level / 12740.0;
    // the light as it reaches this bit of land, through the air above it
    // (from its own height): a low sun is redder down in the valleys than
    // on the heights, and once it has set for us the high slopes still
    // catch it, rose and orange, for a few minutes; the alpenglow, which
    // snow shows best
    vec3 E = lutTransmittance(tTransmittance, VIEW_POS + vec3(0.0, max(hK - EYE_KM, 0.0), 0.0), L)
           * (uSunDir.y > -0.06 ? uSunLight : uMoonLight);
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
    // grass, even unseen blade by blade: looking toward a low sun the
    // light comes through it, a warm glow; with the sun behind us a bright
    // hot spot, where every blade hides its own shadow
    float grass = (1.0 - rock) * (1.0 - uSnowCover * 0.8) * (1.0 - 0.6 * max(max(tree, wood), shrub));
    float toward = max(dot(dir, L), 0.0);
    float away = max(dot(-dir, L), 0.0);
    float sheen = grass * (pow(toward, 3.0) * 0.7 * (0.4 + 0.6 * dry) + pow(away, 10.0) * 0.45);
    // (bent over, the grass also shines more where the sun is behind it)
    sheen *= 1.0 + bend * 0.8;
    // (while it snows the sun barely reaches the ground: the falling
    // snow scatters it away, the light comes softly from everywhere)
    float sun = lambert * shadow * (1.0 - cs * 0.88) * (1.0 + sheen) * (1.0 - 0.7 * smoothstep(0.1, 0.6, uSnow));
    // skylight from the open sky above: less of it in the gullies and on
    // faces turned down toward the valley
    // (under cloud, the deck's grey glow instead of the blue: an overcast
    // sky lights the land softly from everywhere, it does not darken it)
    vec3 sky = mix(skyRadiance(up) * 0.75 + hazeCol * 0.35, gLandDeck * 1.1,
                   smoothstep(0.25, 0.9, uCover));
    float open = (0.55 + 0.45 * n.y) * (1.0 - 0.35 * gully);
    vec3 amb = sky * open;
    // snow in shadow is lit by the sky alone and takes its blue; in a hard,
    // dry cold, a deeper, crisper blue (the light scattered inside the snow
    // comes out bluer too)
    // (by day: under the moon the eye sees no colour in it, see below)
    float moonlit = 1.0 - smoothstep(-0.12, -0.04, uSunDir.y);
    amb *= mix(vec3(1.0), vec3(0.8, 0.93, 1.22), snowAmt * (0.3 + 0.7 * uSnowCold) * (1.0 - moonlit));
    vec3 col = alb * (E * sun / PI + amb);
    // open water on a lake: calm, a mirror of the sky, the dark forest of
    // the far shore along its foot, the sun's glitter on it; a trace of
    // wind ripple. Trees standing in front of it hide it
    float water = gLake * (1.0 - clamp(shrub, 0.0, 1.0)) * (1.0 - tree) * (1.0 - smoothstep(0.05, 0.3, uSnowCover) * mix(1.0, 0.15, uIce));
    if (water > 0.001) {
      vec2 wq = gp * 1000.0;
      vec2 rip = vec2(noise(wq * vec2(0.08, 0.5) + uTime * 0.2), noise(wq * vec2(0.5, 0.08) - uTime * 0.17)) - 0.5;
      float ripOk = 1.0 - smoothstep(0.002, 0.01, fp);
      vec3 wn = normalize(vec3(rip.x * 0.04 * ripOk, 1.0, rip.y * 0.04 * ripOk));
      float cosI = max(dot(wn, -dir), 0.0);
      float fres = 0.02 + 0.98 * pow(1.0 - cosI, 5.0);
      vec3 r = reflect(dir, wn);
      float ry = r.y;
      r = normalize(vec3(r.x, max(r.y, 0.003), r.z));
      vec3 refl = mix(skyRadiance(r), gLandDeck, smoothstep(0.25, 0.9, uCover) * 0.6);
      // (the far shore's trees and hills, dark in it, a band along the foot)
      float shoreH = 0.022 + 0.03 * uHills;
      refl = mix(amb * vec3(0.04, 0.06, 0.045), refl * 0.55, smoothstep(shoreH * 0.5, shoreH * 1.6, ry));
      // (close by, the trees on the shore beyond mirrored upside down in
      // the water before them: a dark ragged band along the far edge)
      if (!face) {
        vec2 fd = flatDir.xz;
        float beyond = landLakeK(gp + fd * (0.012 + 0.012 * noise(vec2(az * 900.0, 0.0))));
        float mirrorT = (1.0 - smoothstep(0.735, 0.75, beyond)) * (1.0 - smoothstep(0.004, 0.02, fp));
        refl = mix(refl, amb * vec3(0.05, 0.07, 0.05), mirrorT * 0.85);
      }
      vec3 body = vec3(0.008, 0.012, 0.01) * skyRadiance(up) * 2.2;
      vec3 wcol = mix(body, refl, fres);
      vec3 hv = normalize(-dir + L);
      float rough = 0.002 + 0.004 * clamp(uWind, 0.0, 1.0);
      vec2 dv = hv.xz / max(hv.y, 0.05) - wn.xz / wn.y;
      float D = exp(-dot(dv, dv) / (2.0 * rough)) / (6.2831853 * rough * pow(max(hv.y, 0.05), 4.0));
      float fh = 0.02 + 0.98 * pow(1.0 - max(dot(hv, -dir), 0.0), 5.0);
      wcol += E * fh * D / (4.0 * max(cosI, 0.08)) * smoothstep(-0.01, 0.03, L.y) * shadow * 0.5;
      // frozen: black ice, clear and dark, a dull mirror (its face rough
      // with frost, no ripple); white cracks running across it, frozen
      // bubbles in it, the shore a rim of white slush ice; and a little
      // snow driven over it in streaks along the wind, more as it falls
      if (uIce > 0.01) {
        vec2 iq = gp * 1000.0;
        float crk = abs(noise(iq * 0.05) - 0.5) * 2.0;
        float crk2 = abs(noise(iq * 0.17 + 9.0) - 0.5) * 2.0;
        float detail = 1.0 - smoothstep(0.002, 0.012, fp);
        float cracks = (smoothstep(0.05, 0.0, crk) + 0.6 * smoothstep(0.04, 0.0, crk2)) * detail;
        float bub = smoothstep(0.62, 0.82, noise(iq * 0.4 + 3.0)) * detail;
        float kIn = landLakeK(gp);
        float rimI = 1.0 - smoothstep(0.745, 0.755, kIn);
        // (the ice grows out from the shore as the cold sets in: first a
        // fringe in the shallows and the sheltered bays, the middle still
        // open, dark and rippled; then the whole lake)
        float reach = mix(0.0, 0.07, smoothstep(0.0, 0.85, uIce)) + step(0.85, uIce);
        float ragged = (noise(gp * 60.0 + 2.0) - 0.5) * 0.012;
        float iced = 1.0 - smoothstep(reach - 0.002, reach + 0.002, kIn - 0.745 + ragged);
        // (new ice at its open edge: grey, thin, a white frill of frozen
        // slush where the ripples break on it)
        float frill = smoothstep(0.004, 0.0, abs(kIn - 0.745 + ragged - reach)) * step(uIce, 0.85);
        // (snow on it: the wind sweeps the bare ice clean, a dusting lying
        // only in thin streaks and ridges with black ice between; as it
        // deepens the streaks widen and join, the ice a few scoured
        // patches in the white)
        vec2 bd = uGrassDir, bp = vec2(-bd.y, bd.x);
        float cov = clamp(uSnowCover * 2.2 + uBlow * 0.3 + uSnow * 0.15, 0.0, 1.0);
        float dn = noise(vec2(dot(gp, bd) * 30.0, dot(gp, bp) * 260.0)) * 0.7 + noise(gp * 12.0 + 4.0) * 0.3;
        float drift = smoothstep(mix(0.74, 0.4, cov), mix(0.84, 0.6, cov), dn);
        drift = max(drift, smoothstep(0.35, 0.8, uSnowCover) * mix(0.75, 0.97, dn));
        float dust = smoothstep(0.0, 0.25, cov);
        vec3 lit = E * max(L.y, 0.0) * shadow / PI + amb;
        vec3 iceRefl = mix(amb * vec3(0.05, 0.065, 0.07), refl * 0.8, smoothstep(shoreH * 0.5, shoreH * 1.6, ry));
        vec3 iceCol = mix(vec3(0.006, 0.009, 0.012) * skyRadiance(up) * 2.2, iceRefl, fres * 0.45);
        iceCol += E * fh * D * 0.15 / (4.0 * max(cosI, 0.08)) * smoothstep(-0.01, 0.03, L.y) * shadow;
        iceCol = mix(iceCol, vec3(0.5, 0.53, 0.56) * lit, clamp(cracks * 0.55 + bub * 0.2, 0.0, 0.7));
        iceCol = mix(iceCol, vec3(0.62, 0.65, 0.68) * lit, rimI * 0.8);
        iceCol = mix(iceCol, vec3(0.8, 0.82, 0.86) * lit, drift * dust);
        // (falling snow settling between: a faint sugaring, soon swept off)
        iceCol = mix(iceCol, vec3(0.55, 0.58, 0.62) * lit, 0.12 * smoothstep(0.1, 0.6, uSnow) * (1.0 - drift));
        // (thin new ice: grey and matte, the dark water seen through it)
        float thin = smoothstep(0.85, 0.4, uIce) * (1.0 - rimI);
        iceCol = mix(iceCol, mix(vec3(0.02, 0.024, 0.028) * skyRadiance(up) * 2.2, iceRefl * 0.5, fres * 0.5), thin * 0.6);
        iceCol = mix(iceCol, vec3(0.6, 0.63, 0.66) * lit, frill * 0.7);
        wcol = mix(wcol, iceCol, iced);
      }
      col = mix(col, wcol, water);
    }
    // snow by moonlight: silver-grey, as the eye sees it at night (too dim
    // for colour), not the blue a long exposure would show
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    vec3 moonSnow = vec3(lum) * mix(vec3(0.98, 0.99, 1.01), vec3(0.86, 0.95, 1.16), uMoonBlue);
    col = mix(col, moonSnow, snowAmt * moonlit * 0.85);
    // and it shines: a soft gloss where a slope mirrors the moon toward us
    // (a faint moon path over the snow), and glints off the ice crystals,
    // a speck here and there close by (a few twinkling, slowly), an even
    // shimmer further off where a pixel holds many
    if (snowAmt > 0.001 && moonlit > 0.001) {
      vec3 rv = reflect(dir, n);
      float rl = max(dot(rv, L), 0.0);
      float gloss = pow(rl, 28.0) * 0.8 + pow(rl, 5.0) * 0.12;
      // (each glint a point of light about a pixel across, wherever it is:
      // a crystal is far smaller than a pixel, but it is its flash that is
      // seen. Thinning out into the shimmer with distance)
      // (by the pixel's width across the view: on the flat its depth along
      // the ground stretches far, so a field a few hundred metres off
      // would count as distant)
      float fpw = face ? fp : fp * max(-dir.y, 0.002) / level;
      float gOk = 1.0 - smoothstep(0.0006, 0.002, fpw);
      // (cells of the screen: the camera never moves, so they stay put on
      // the snow; each bright one swells and fades over a few seconds)
      vec2 gc = floor(gl_FragCoord.xy);
      float gh = fract(sin(dot(gc, vec2(12.9898, 78.233))) * 43758.5453);
      float gr = fract(sin(dot(gc, vec2(39.35, 11.13))) * 24634.63);
      float tw = 0.5 + 0.5 * sin(uTime * (0.6 + 0.9 * gr) + gr * 40.0);
      float glint = step(0.994, gh) * mix(1.0, 0.15 + 1.7 * tw * tw, step(0.997, gh)) * gOk
                  + 0.02 * (1.0 - gOk);
      float facing = clamp(dot(n, L) + 0.35, 0.0, 1.0);
      col += E * vec3(0.9, 0.96, 1.08) * (gloss * 0.3 + glint * 2.2 * facing)
           * snowAmt * moonlit * shadow * (1.0 - cs * 0.88) / PI;
    }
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
    // (and over the open ground, as it nears the hills' foot, so the
    // ground runs into the mist they stand in)
    float pool = face ? smoothstep(0.15, 0.8, down) : smoothstep(0.25, 0.6, t) * 0.8;
    // (the faint everyday mist lighter looking toward the sun, where the
    // haze it takes on is brightest and it would wash the slopes out)
    float sunward = smoothstep(0.2, 0.9, dot(normalize(dir.xz + 1e-5), normalize(uSunDir.xz + 1e-5))) * step(0.0, uSunDir.y);
    float mist = clamp(((0.1 - 0.065 * sunward) + uFog * 0.8 + uRain * 0.25) * uHills * pool, 0.0, 0.85);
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
    vec3 res = col * T + inAir * (1.0 - T);
    // (the sky between a skyline tree's limbs)
    gSeeThru = seeThru;
    return res;
  }

  // ---- a landmark (land/landmarks.js): a real mountain behind the rows ----
  // the snow line on it (km above the sea): about where the air freezes
  uniform float uMarkSnow;
  // its face: the slope straight under its skyline, at the skyline's
  // distance (a face seen from far off is near enough upright in depth).
  // Its belts as a tropical mountain's are, by height: forest, heath and
  // moorland, the bare grey-brown alpine desert, the summit's scree; the
  // snow above the freezing level and the summit's last glaciers, ice
  // cliffs and fields on the south side. Lit by the real sun, from where
  // it truly stands, through the air at the slope's own height (so the
  // summit keeps the light, rose and gold, after the plain has lost it);
  // the clouds' shadows on it; the haze thinner the higher up, so the
  // summit stands clear over a hazy foot.
  vec3 markColor(vec3 dir, vec3 hit, vec3 hazeCol, float shadow, float pix, float night) {
    gSeeThru = 0.0;
    gLake = 0.0;
    gAirK = 1.0;
    gShelter = 0.0;
    float level = max(length(dir.xz), 1e-4);
    float tanEl = dir.y / level;
    vec3 flatDir = vec3(dir.x, 0.0, dir.z) / level;
    vec3 across = vec3(-flatDir.z, 0.0, flatDir.x);
    vec3 up = vec3(0.0, 1.0, 0.0);
    float b = bearingOf(dir);
    vec3 m = markAt(b);
    float d = markDepth(m, tanEl);
    float t = hit.y;
    // its height above the sea here (km), and above the eye
    float hS = uMarkEye + tanEl * d + d * d / (2.0 * 7326.0);
    float hK = hS - uMarkEye + EYE_KM;
    // how far under the skyline (km), and how far down the mountain from it
    float below = max(m.z - hS, 0.0);
    vec2 gp = dir.xz * t;
    // ---- the shape: ribs and gullies running down from the top, the
    // skyline's own slope near it; steep under the summit, easing out
    float db = 0.4;
    float dSky = (markAt(b + db).x - markAt(b - db).x) / (2.0 * radians(db));
    // (the ribs wander as they run down, and come and go with height, so
    // the face reads as rock and not as a curtain)
    float v = hS * 2.2;
    float u = b * 1.6 + (noise(vec2(b * 0.7, v * 0.6)) - 0.5) * 1.4;
    float rib = noise(vec2(u, v * 0.9)) * 0.55 + noise(vec2(u * 2.7, v * 1.8 + 3.0)) * 0.3
              + noise(vec2(u * 7.0, v * 4.0 + 7.0)) * 0.15;
    float dRib = (noise(vec2(u + 0.08, v * 0.9)) - noise(vec2(u - 0.08, v * 0.9))) * 2.0;
    float lat = mix(clamp(dSky * 2.0, -1.2, 1.2), dRib, smoothstep(0.0, 0.5, below));
    float rise = mix(0.55, 0.18, smoothstep(0.2, 3.5, below));
    vec3 n = normalize(-flatDir + up * rise + across * lat * 0.9);
    float gully = smoothstep(0.55, 0.3, rib);
    // ---- the belts, their edges ragged
    float jag = (noise(vec2(b * 3.0, hS * 3.0)) - 0.5) * 0.35;
    float hz = hS + jag;
    vec3 forest = vec3(0.035, 0.05, 0.03);
    vec3 heath = vec3(0.075, 0.075, 0.045);
    vec3 desert = vec3(0.13, 0.11, 0.09);
    vec3 scree = vec3(0.16, 0.15, 0.14);
    vec3 alb = mix(forest, heath, smoothstep(2.6, 3.1, hz));
    alb = mix(alb, desert, smoothstep(3.9, 4.3, hz));
    alb = mix(alb, scree, smoothstep(5.0, 5.4, hz));
    alb *= 0.85 + 0.3 * rib;
    // snow: a cap down to the snow line, its edge ragged, reaching a little
    // further down the gullies and bare on the steepest rock; the
    // glaciers above ~5.6 km in broken fields
    float snowL = uMarkSnow + (noise(vec2(b * 4.0, 1.7)) - 0.5) * 0.3
                + (noise(vec2(b * 14.0, hS * 9.0)) - 0.5) * 0.12;
    float snow = smoothstep(snowL - 0.04, snowL + 0.1, hz + gully * 0.18);
    snow *= 1.0 - 0.45 * smoothstep(0.62, 0.8, rib) * (1.0 - smoothstep(snowL + 0.15, snowL + 0.5, hz));
    float ice = smoothstep(5.55, 5.7, hz) * smoothstep(0.3, 0.55, noise(vec2(b * 6.0, hS * 5.0)) + 0.2);
    float snowAmt = clamp(max(snow, ice), 0.0, 1.0);
    alb = mix(alb, vec3(0.82, 0.84, 0.88), snowAmt);
    // ---- the light
    vec3 L = uSunDir.y > -0.06 ? uSunDir : uMoonDir;
    vec3 E = lutTransmittance(tTransmittance, VIEW_POS + vec3(0.0, max(hK - EYE_KM, 0.0), 0.0), L)
           * (uSunDir.y > -0.06 ? uSunLight : uMoonLight);
    // (the clouds' shadows: up from here to the clouds' middle, if the
    // mountain is under them; over the deck, in the open sun)
    float baseK = 1.2 - 0.45 * smoothstep(0.75, 1.0, uFlat);
    float deck = uFlat * smoothstep(0.6, 0.95, uCover);
    float up2 = max(baseK + 0.5 - hK, 0.0);
    vec2 toCloud = L.xz / max(L.y, 0.06) * up2;
    toCloud *= min(1.0, 40.0 / max(length(toCloud), 1e-3));
    float overhead = weatherAt(gp + toCloud).x;
    float cloudy = (max(smoothstep(0.38, 0.78, overhead), deck) + uAs * 0.45 + uCs * 0.15)
                 * (1.0 - smoothstep(baseK + 0.6, baseK + 1.6, hK));
    float cs = clamp(cloudy, 0.0, 1.0);
    float nl = dot(n, L);
    float lambert = max(nl * 0.85 + 0.15 * smoothstep(-0.1, 0.25, nl), 0.0);
    float sun = lambert * shadow * (1.0 - cs * 0.88);
    vec3 sky = mix(skyRadiance(up) * 0.75 + hazeCol * 0.35, gLandDeck * 1.1,
                   smoothstep(0.25, 0.9, uCover) * (1.0 - smoothstep(baseK + 0.6, baseK + 1.6, hK)));
    vec3 amb = sky * (0.55 + 0.45 * n.y) * (1.0 - 0.35 * gully);
    float moonlit = 1.0 - smoothstep(-0.12, -0.04, uSunDir.y);
    amb *= mix(vec3(1.0), vec3(0.82, 0.93, 1.2), snowAmt * (1.0 - moonlit));
    vec3 col = alb * (E * sun / PI + amb);
    // (sunlit snow catches a soft sheen toward the light)
    col += E * snowAmt * pow(max(dot(reflect(dir, n), L), 0.0), 6.0) * 0.05 * shadow * (1.0 - cs);
    // a low sun behind it: a bright rim along the skyline
    float toward = max(dot(dir, L), 0.0);
    float underSky = (m.x - tanEl) / max(pix, 1e-5);
    col += E * exp(-underSky / mix(1.2, 3.0, pow(toward, 40.0))) * (0.003 + 0.04 * pow(toward, 24.0))
         * shadow * (1.0 - cs * 0.9) * smoothstep(-0.02, 0.02, L.y);
    // lights on its lower slopes at night: farms and villages in the forest
    // belt's clearings, none higher up
    if (night > 0.05) {
      float cell = pix * 2.5;
      vec2 c = vec2(radians(b), tanEl) / cell;
      vec2 id = floor(c);
      float h = landHash(id.x * 1.37 + id.y * 91.3 + 5.1);
      float low = 1.0 - smoothstep(1.8, 2.4, hS);
      float lit = step(1.0 - 0.12 * low, h) * smoothstep(0.3, 0.08, length(fract(c) - 0.5));
      col += CITY_GLOW * vec3(1.15, 0.85, 0.6) * lit * night * 0.04 * toHdr;
    }
    // ---- the air between: thick near the ground, thinner with height (a
    // scale height of ~1.5 km), so the foot goes pale and blue and the top
    // stands clear
    vec3 airBlue = skyRadiance(normalize(vec3(dir.x, 0.06, dir.z)));
    vec3 inAir = mix(hazeCol, mix(hazeCol, airBlue, 0.55), 1.0 - grey01());
    float thin = mix(1.0, 0.22, smoothstep(0.0, 4.0, hK));
    vec3 T = exp(-t * 0.06 * uHaze * thin * mix(vec3(0.7, 0.9, 1.25), vec3(1.0), grey01()));
    return col * T + inAir * (1.0 - T);
  }
  `;
