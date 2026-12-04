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
    float n = landProfile(az * L.x / L.y + float(i) * 17.31 + uLandSeed, 0.3 + 0.12 * float(i));
    // hills, or on flat land tree lines and rises of 20-40 m
    float h = n * mix(0.045 + 0.02 * float(i), L.z, uHills);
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
// uSnow, uFog, uCover, uHaze, toHdr.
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
  // Each row of hills faces us, leaning back; the fields lie flat. Woods
  // and fields in patches, cloud shadows drifting over, mist pooling in
  // the valleys, the air thickening into blue with distance (the further
  // rows paler, as in an ink-wash painting), and town lights at night.
  vec3 landColor(vec3 dir, vec3 hit, vec3 hazeCol, float shadow, float pix, float night) {
    float row = hit.x;
    float t = hit.y;
    float level = max(length(dir.xz), 1e-4);
    vec3 flatDir = vec3(dir.x, 0.0, dir.z) / level;
    vec3 n = row > 3.5 ? vec3(0.0, 1.0, 0.0) : normalize(vec3(0.0, 0.8, 0.0) - flatDir * 0.6);
    float az = landAz(dir);
    vec2 gp = dir.xz * t;                         // km, on the ground

    // woods and fields in patches; snow when it is snowing
    float patchN = noise(gp * 2.2 + row * 7.0) * 0.6 + noise(gp * 9.0) * 0.4;
    vec3 alb = mix(vec3(0.045, 0.065, 0.03), vec3(0.13, 0.13, 0.07), patchN);
    alb = mix(alb, vec3(0.7, 0.73, 0.78), uSnow * 0.85);
    // wet ground is darker
    alb *= 1.0 - uRain * 0.3;

    // lit by the sun, or by the moon once it is down
    vec3 L = uSunDir.y > -0.06 ? uSunDir : uMoonDir;
    vec3 E = lutTransmittance(tTransmittance, VIEW_POS, L)
           * (uSunDir.y > -0.06 ? uSunLight : uMoonLight);
    // cloud shadows drifting across, under broken cloud
    float drift = uTime * (0.012 + uWind * 0.05);
    float cs = smoothstep(0.42, 0.62, noise(gp * 0.35 + vec2(drift, drift * 0.35) * 0.35));
    float broken = smoothstep(0.08, 0.35, uCover) * (1.0 - smoothstep(0.75, 1.0, uCover));
    float sun = max(dot(n, L), 0.0) * shadow * (1.0 - cs * 0.8 * broken);
    vec3 amb = (skyRadiance(vec3(0.0, 1.0, 0.0)) * 0.8 + hazeCol * 0.4) * mix(1.0, 0.5, uCover);
    vec3 col = alb * (E * sun / PI + amb);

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
    float pool = row > 3.5 ? 0.0 : smoothstep(0.15, 0.8, hit.z / max(landLayer(int(row)).z * mix(0.03, 1.0, uHills), 0.01));
    float mist = clamp((0.1 + uFog * 0.8 + uRain * 0.25) * uHills * pool, 0.0, 0.85);
    col = mix(col, hazeCol * 1.05, mist);

    // the air between: everything sinks toward the horizon's colour
    float T = exp(-t * 0.085 * uHaze);
    return col * T + hazeCol * (1.0 - T);
  }
`;
