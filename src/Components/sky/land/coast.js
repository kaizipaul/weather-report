// A coast (land/landmarks.js `coast`): standing on a tropical beach,
// looking out over the sea. In front, the sand runs down to the water,
// the swash running up it and back; coconut palms frame the sides, and on
// the left the beach sweeps away to a point, its palm grove shrinking into
// the distance; out on the water, dhows under their lateen sails drift
// across, bobbing, mirrored in the sea. All lit by the sky as it is now:
// the real sun from where it truly stands, through the palms' fronds at
// sunrise, golden on the sails at sunset; lanterns on the dhows at night.
//
// Everything is drawn flat in its own upright plane (a palm, a dhow, the
// front of the grove), which is all a figure a few metres across shows of
// itself from tens of metres off; the sand and the water are the ground
// under the eye, which stands on the beach (COAST_EYE).
//
//   uCoast     how far the coast has come into view (0 none)
//   uCoastOut  the bearing straight out to sea (degrees)
const COAST = /* glsl */ `
  uniform float uCoast, uCoastOut;
  const float COAST_EYE = 1.8;
  // the water's edge: SHORE_W metres out straight ahead and to the right;
  // on the left it sweeps out to sea (SHORE_K metres out a metre along),
  // to a point on the horizon. The palm grove stands back from it, along
  // a line GROVE_S metres out at our feet, as steep
  const float SHORE_W = 24.0, SHORE_K = 3.73, GROVE_S = -10.0;

  // a level direction at a bearing from straight out to sea (degrees)
  vec3 coastDir(float rel) {
    float a = radians(uCoastOut + rel) - uSunAz;
    return vec3(sin(a), 0.0, -cos(a));
  }
  // how far out the water's edge is (m), a metres along the shore (+ to
  // the right, looking out)
  float shoreAt(float a) {
    return SHORE_W + SHORE_K * 0.5 * (-a + sqrt(a * a + 36.0));
  }
  // a thin line's cover of a pixel fp wide: d from its middle, w its half
  // width (a line thinner than a pixel covers that share of it)
  float coastLine(float d, float w, float fp) {
    return clamp((w - d) / fp + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / max(fp, 1e-4));
  }
  float coastSeg(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a, ba = b - a;
    return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
  }
  // signed distance to a triangle (Inigo Quilez's)
  float coastTri(vec2 p, vec2 p0, vec2 p1, vec2 p2) {
    vec2 e0 = p1 - p0, e1 = p2 - p1, e2 = p0 - p2;
    vec2 v0 = p - p0, v1 = p - p1, v2 = p - p2;
    vec2 q0 = v0 - e0 * clamp(dot(v0, e0) / dot(e0, e0), 0.0, 1.0);
    vec2 q1 = v1 - e1 * clamp(dot(v1, e1) / dot(e1, e1), 0.0, 1.0);
    vec2 q2 = v2 - e2 * clamp(dot(v2, e2) / dot(e2, e2), 0.0, 1.0);
    float s = sign(e0.x * e2.y - e0.y * e2.x);
    vec2 d = min(min(vec2(dot(q0, q0), s * (v0.x * e0.y - v0.y * e0.x)),
                     vec2(dot(q1, q1), s * (v1.x * e1.y - v1.y * e1.x))),
                     vec2(dot(q2, q2), s * (v2.x * e2.y - v2.y * e2.x)));
    return -sqrt(d.x) * sign(d.y);
  }

  // ---- the light, once a pixel: where it comes from, how strong (the
  // clouds over the sun and the storm's gloom taken in), and the sky's
  vec3 gcL = vec3(0.0, 1.0, 0.0), gcE = vec3(0.0), gcSky = vec3(0.0);
  void coastLight(vec3 hz, float sunSeen, float shade) {
    bool day = uSunDir.y > -0.06;
    gcL = day ? uSunDir : uMoonDir;
    gcE = lutTransmittance(tTransmittance, VIEW_POS, gcL) * (day ? uSunLight : uMoonLight)
        * smoothstep(-0.02, 0.03, gcL.y) * shade
        * (day ? mix(0.12, 1.0, sunSeen) : 1.0 - 0.85 * uCover);
    gcSky = skyRadiance(vec3(0.0, 1.0, 0.0)) * 0.75 + hz * 0.35;
  }

  // ---- a coconut palm, flat in its own plane: q metres from the foot of
  // its trunk (x to the right, y up); H how tall, lean how far its crown
  // stands out to the side (m), sid its own number, fp metres a pixel
  // spans, sway how hard the wind works it. x its cover, y how much of
  // that is crown, z across the trunk (-1 to 1, for its round shading),
  // w how much is dead, brown fronds
  vec4 palmShape(vec2 q, float H, float lean, float sid, float fp, float sway) {
    if (q.y < 0.0 || q.y > H + 4.5 || abs(q.x - lean) > 6.0 + abs(lean)) return vec4(0.0);
    // the trunk: a sweep, leaning from the foot and turning upright under
    // the crown; swollen at the foot, ringed with old leaf scars
    float f = clamp(q.y / H, 0.0, 1.0);
    float cx = lean * (1.0 - pow(1.0 - f, 1.7));
    float dxdy = lean * 1.7 * pow(1.0 - f, 0.7) / H;
    float w = mix(0.17, 0.11, f) + 0.12 * exp(-q.y * 2.5);
    float across = (q.x - cx) / sqrt(1.0 + dxdy * dxdy);
    float trunk = coastLine(abs(across), w, fp) * step(q.y, H);
    // the crown: fourteen fronds round the top, seen from the side, so
    // those pointing at us or away are short; each rising, then arching
    // over and drooping, its leaflets hanging down both sides of the rib
    vec2 p = q - vec2(lean, H);
    float frond = 0.0, dead = 0.0;
    if (abs(p.x) < 5.5 && p.y > -4.5 && p.y < 4.0) {
      float scale = pow(H / 10.0, 0.25);
      for (int i = 0; i < 14; i++) {
        float fi = float(i);
        float h1 = landHash(sid * 13.1 + fi * 7.7);
        float h2 = landHash(sid * 5.3 + fi * 3.9 + 1.0);
        float h3 = landHash(sid * 2.9 + fi * 11.3 + 2.0);
        float isDead = step(0.96, h3);
        float gust = sway * sin(uTime * (1.4 + h1) + fi * 1.7 + sid * 9.0);
        float phi = (fi + h1 * 0.6) * 0.4488 + sid * 6.0 + gust * 0.05;
        float len = mix(3.4, 4.8, h2) * scale * (1.0 - 0.25 * isDead);
        float ex = cos(phi) * len;
        if (abs(ex) < 0.3) continue;
        float u = p.x / ex;
        if (u < 0.0 || u > 1.0) continue;
        // (young fronds stand up, old ones droop; a dead one hangs)
        float rise = mix(0.75, -0.25, h3) - isDead * 1.2;
        float droop = mix(0.6, 1.05, h2) + isDead * 0.2 + gust * 0.12;
        float yc = len * (rise * u - droop * u * u);
        float slope = len * (rise - 2.0 * droop * u) / ex;
        float off = (p.y - yc) / sqrt(1.0 + slope * slope);
        float wl = 0.68 * (len / 4.5) * pow(sin(3.14159 * clamp(u * 1.1 + 0.05, 0.0, 1.0)), 0.6);
        float wv = wl * (off > 0.0 ? 0.4 : 1.0);
        float edge = clamp((wv - abs(off)) / fp + 0.5, 0.0, 1.0);
        // (the leaflets: a comb, each slanting out toward the tip; finer
        // than a pixel, their average)
        float ph = (u * len - abs(off) * 0.9) / 0.16;
        float aa = fp / 0.16;
        // (each leaflet its own length, a few torn away; a dead frond's
        // dry leaflets hang together in a ragged sheaf)
        float lh = landHash(floor(ph) * 1.13 + fi * 17.0 + sid * 3.0 + step(0.0, off) * 5.0);
        float leafLen = mix(0.7, 1.08, lh) * step(0.08, lh);
        float comb = smoothstep(0.8 + aa, 0.8 - aa, abs(fract(ph) - 0.5) * 2.0)
                   * clamp((leafLen * wv - abs(off)) / fp + 0.5, 0.0, 1.0);
        comb = mix(comb, 0.75, smoothstep(0.3, 1.0, aa));
        comb = mix(comb, 0.7 + 0.3 * landNoise(ph * 0.7), isDead);
        float c = max(edge * comb, coastLine(abs(off), 0.035, fp));
        frond = max(frond, c);
        dead = max(dead, c * isDead);
      }
      // the heart of the crown, and its coconuts
      float core = length((p + vec2(0.0, 0.2)) * vec2(1.0, 1.4));
      core = min(core - 0.5, length(p - vec2(-0.28, -0.5)) - 0.14);
      core = min(core, length(p - vec2(0.08, -0.62)) - 0.14);
      core = min(core, length(p - vec2(0.3, -0.42)) - 0.13);
      frond = max(frond, clamp(-core / fp + 0.5, 0.0, 1.0));
    }
    float cover = max(trunk, frond);
    return vec4(cover, frond / max(cover, 1e-4), clamp(across / w, -1.0, 1.0),
                dead / max(frond, 1e-4));
  }
  // its colour: right the direction across its plane (to the right),
  // toEye the level direction back to us
  vec3 palmColor(vec4 s, vec3 dir, vec3 right, vec3 toEye, float y, float sid) {
    vec3 L = gcL;
    // the trunk, round: lit on the sun's side
    vec3 n = toEye * sqrt(max(1.0 - s.z * s.z, 0.0)) + right * s.z;
    float rings = 0.8 + 0.2 * smoothstep(0.15, 0.45, abs(fract(y * 2.6 + sid) - 0.5));
    vec3 bark = vec3(0.21, 0.17, 0.13) * rings;
    // (an overhead sun grazes it, the bright sand lighting it from below)
    vec3 trunk = bark * (gcE * (max(dot(n, L), 0.0) * 0.75 + max(L.y, 0.0) * 0.3) / PI + gcSky * 0.65);
    // the fronds: tops lit by a high sun, faces by one behind us; a low sun
    // in front glows through them, a yellow green
    vec3 leaf = mix(vec3(0.05, 0.085, 0.025), vec3(0.13, 0.1, 0.06), s.w);
    float lit = 0.45 * max(L.y, 0.0) + 0.5 * max(dot(toEye, L), 0.0);
    float through = pow(max(dot(dir, L), 0.0), 3.0);
    vec3 crown = leaf * (gcE * lit / PI + gcSky * 0.6)
               + gcE * vec3(0.012, 0.02, 0.004) * through * (1.0 - s.w * 0.5) / PI;
    return mix(trunk, crown, s.y);
  }

  // ---- a dhow, flat in its own plane: q metres from the middle of its
  // waterline (x toward its bow, y up), L its length. x its cover, y the
  // sail's share, z the painted strake's, w the spars'
  vec4 dhowShape(vec2 q, float L, float fp) {
    float hl = L * 0.5;
    if (abs(q.x) > hl + 2.0 || q.y < -0.3 || q.y > L + 1.0) return vec4(0.0);
    // the hull: its sheer sweeping up to a high, raked stem, a transom
    // stern
    float xn = clamp(q.x / hl, -1.0, 1.0);
    float top = 0.8 + 0.4 * xn * xn + 0.55 * smoothstep(0.3, 1.0, xn);
    float rake = 1.4 * clamp(q.y / top, 0.0, 1.0);
    float dh = min(min(q.y + 0.3, top - q.y), min(q.x + hl, hl - 0.9 + rake - q.x));
    float hull = clamp(dh / fp + 0.5, 0.0, 1.0);
    float band = hull * smoothstep(0.34, 0.3, top - q.y) * smoothstep(0.1, 0.14, top - q.y);
    // the lateen sail: hung from a long yard slanting up and aft from the
    // stem head, its foot back to the stern
    vec2 A = vec2(hl - 0.2, 1.7), P = vec2(-0.45 * L, 0.88 * L), B = vec2(-0.3 * L, 1.6);
    float sail = clamp(-coastTri(q, A, P, B) / fp + 0.5, 0.0, 1.0);
    float yard = coastLine(coastSeg(q, A + (A - P) * 0.05, P + (P - A) * 0.04), 0.08, fp);
    vec2 M = mix(A, P, 0.42);
    float mast = coastLine(coastSeg(q, vec2(0.1 * L, 0.9), M), 0.09, fp);
    float spars = max(yard, mast);
    float cover = max(max(hull, sail), spars);
    float k = 1.0 / max(cover, 1e-4);
    return vec4(cover, sail * (1.0 - hull) * (1.0 - spars) * k, band * k, spars * (1.0 - hull) * k);
  }
  // the dhows: x the bearing (degrees from the sea's) it started from, y
  // how far (m), z its length (m), w its speed (m/s, + to the right)
  vec4 dhowAt(int i) {
    if (i == 0) return vec4(3.0, 520.0, 11.0, 1.5);
    if (i == 1) return vec4(22.0, 950.0, 15.0, -2.1);
    if (i == 2) return vec4(-8.0, 1800.0, 9.0, 2.4);
    if (i == 3) return vec4(35.0, 2900.0, 16.0, -1.3);
    return vec4(14.0, 210.0, 8.0, 1.0);
  }

  // ---- the parts, back to front, each over what is behind it ----
  vec3 coastDhows(vec3 dir, vec3 col, float pix, vec3 hz, float night, inout float opaque) {
    for (int i = 0; i < 5; i++) {
      vec4 d = dhowAt(i);
      // (sailing across; round again behind the point, or off the right)
      float rel = mod(d.x + degrees(d.w * uTime / d.y) + 20.0, 82.0) - 20.0;
      vec3 nB = coastDir(rel);
      float dn = dot(dir, nB);
      if (dn < 0.05) continue;
      float t = d.y / dn;
      vec3 H = dir * t;
      vec3 right = vec3(-nB.z, 0.0, nB.x);
      float side = d.w > 0.0 ? 1.0 : -1.0;
      float fi = float(i);
      // (riding the swell)
      float bob = 0.15 * sin(uTime * 1.1 + fi * 2.3);
      float roll = 0.03 * sin(uTime * 0.8 + fi * 1.3);
      vec2 q = vec2(dot(H, right) * side, H.y + COAST_EYE - bob);
      q = vec2(q.x + roll * q.y, q.y);
      if (abs(q.x) > d.z) continue;
      float fp = pix * t;
      // the dhow's colours, lit: the sail's canvas glows with a sun
      // behind it; a painted strake, white or sea green
      float psi = (landHash(fi * 3.7 + 1.0) - 0.5) * 1.2;
      vec3 toEye = -nB;
      vec3 nS = normalize(toEye * cos(psi) + right * sin(psi));
      float sunOn = dot(nS, gcL);
      float sailLit = max(sunOn, 0.0) + 0.55 * max(-sunOn, 0.0);
      float hullLit = max(dot(normalize(toEye + right * psi * 0.5), gcL), 0.0) * 0.8 + 0.2 * max(gcL.y, 0.0);
      vec3 paint = landHash(fi * 9.1) > 0.5 ? vec3(0.7, 0.7, 0.66) : vec3(0.08, 0.36, 0.36);
      float fade = 1.0 - exp(-t * 0.001 * 0.07 * uHaze);
      float lamp = night * smoothstep(0.3, 0.6, landHash(fi * 5.3 + 2.0) + 0.3);
      // (and mirrored in the water in front of it, broken by the waves)
      for (int m = 0; m < 2; m++) {
        vec2 qq = q;
        float k = 1.0;
        if (m == 1) {
          if (q.y >= 0.0) break;
          qq = vec2(q.x + gSeaSlope.x * 6.0, -q.y + gSeaSlope.y * 1.5);
          k = clamp(gSeaFres * 1.8, 0.25, 0.8) * smoothstep(-0.25 * d.z, 0.0, q.y * 1.5);
        } else if (q.y < -0.3) continue;
        // (a lantern hung on the mast at night: a point, its glow a pixel
        // or two whatever the distance; its gleam on the water too)
        float r = length(qq - vec2(0.1 * d.z, 2.4));
        vec3 lantern = vec3(1.0, 0.62, 0.3) * toHdr * 0.8 * (1.0 - fade * 0.7) * uCoast
                     * lamp * exp(-r * r / (fp * fp * 1.5 + 0.01)) * (m == 0 ? 1.0 : k * 0.6);
        vec4 s = dhowShape(qq, d.z, fp);
        if (s.x <= 0.0) { col += lantern; continue; }
        vec3 sailCol = vec3(0.78, 0.73, 0.62) * (0.9 + 0.1 * step(0.5, fract(qq.x * 0.9 + qq.y * 0.25)));
        vec3 c = mix(vec3(0.12, 0.08, 0.055), paint, s.z);
        c = mix(c, vec3(0.2, 0.14, 0.08), s.w);
        float lit = hullLit;
        c = mix(c, sailCol, s.y);
        lit = mix(lit, sailLit, s.y);
        vec3 shaded = c * (gcE * lit / PI + gcSky * 0.8);
        shaded = mix(shaded, hz, fade);
        if (m == 0) {
          col = mix(col, shaded, s.x * uCoast);
          opaque = max(opaque, s.x * uCoast);
        } else {
          col = mix(col, shaded, s.x * k * uCoast);
        }
        col += lantern;
      }
    }
    return col;
  }

  // the grove behind the beach, down the left: two rows of palms (the
  // back one denser, a dark undergrowth at its foot), along a line that
  // runs out to the point
  vec3 coastGrove(vec3 dir, vec3 col, float pix, vec3 hz, inout float opaque) {
    float level = max(length(dir.xz), 1e-4);
    vec3 fd = vec3(dir.x, 0.0, dir.z) / level;
    vec3 outV = coastDir(0.0);
    vec3 alongV = vec3(-outV.z, 0.0, outV.x);
    float da = dot(fd, alongV), ds = dot(fd, outV);
    float den = ds + SHORE_K * da;
    if (den > -1e-3) return col;
    vec2 v = vec2(-1.0, SHORE_K) / sqrt(1.0 + SHORE_K * SHORE_K);
    // (its upright plane faces out along the shore)
    vec3 right = normalize(alongV * v.x + outV * v.y);
    for (int row = 1; row >= 0; row--) {
      float G = GROVE_S - float(row) * 9.0;
      float tH = G / den;
      float tR = tH / level;
      float y = COAST_EYE + dir.y * tR;
      if (y < 0.0 || y > 21.0) continue;
      vec2 at = tH * vec2(da, ds);
      float u = dot(at - vec2(0.0, G), v);
      float sp = row == 0 ? 9.0 : 5.5;
      // (each palm square to the ray, as it is seen: along the line, the
      // grove is foreshortened, its palms crowding one behind another)
      float squash = clamp(length(cross(fd, right)), 0.08, 1.0);
      float fp = pix * tR;
      float cell = floor(u / sp);
      vec4 best = vec4(0.0);
      float bs = 0.0;
      for (int k = -3; k <= 3; k++) {
        float id = cell + float(k);
        float sid = id * 1.37 + float(row) * 17.0;
        float x0 = (id + 0.5 + (landHash(sid) - 0.5) * 0.6) * sp;
        float dx = (u - x0) * squash;
        if (abs(dx) > 7.5) continue;
        float H = mix(8.0, 15.0, landHash(sid + 3.1));
        float lean = (landHash(sid + 7.3) - 0.5) * 4.0;
        vec4 s = palmShape(vec2(dx, y), H, lean, sid, fp, uWind);
        if (s.x > best.x) { best = s; bs = sid; }
      }
      // (the undergrowth: bush and young palms under the back row, lower
      // scrub between the front row's trunks)
      float scrub = row == 1 ? 2.4 + 1.2 * noise(vec2(u * 0.4, 3.0)) : 0.6 + 0.9 * noise(vec2(u * 0.3, 8.0));
      float bush = clamp((scrub - y) / fp + 0.5, 0.0, 1.0);
      if (best.x <= 0.0 && bush <= 0.0) continue;
      vec3 c = palmColor(best, dir, right, -fd, y, bs);
      vec3 b = vec3(0.04, 0.06, 0.025) * (gcE * 0.3 * max(gcL.y, 0.0) / PI + gcSky * 0.45);
      float cov = max(best.x, bush);
      c = mix(b, c, best.x / max(cov, 1e-4));
      // (the shade inside the grove: the back row darker)
      c *= row == 1 ? 0.7 : 1.0;
      c = mix(c, hz, 1.0 - exp(-tR * 0.001 * 0.07 * uHaze));
      col = mix(col, c, cov * uCoast);
      opaque = max(opaque, cov * uCoast);
    }
    return col;
  }

  // the near palms, framing the view: placed across the screen (so on a
  // phone held upright too), on the sand either side, leaning to the sea
  // x across the screen (NDC), y how far (m), z height (m), w lean (m)
  vec4 palmAt(int i) {
    if (i == 0) return vec4(-0.8, 12.0, 9.5, 3.2);
    if (i == 1) return vec4(-0.45, 27.0, 11.5, 1.6);
    if (i == 2) return vec4(0.86, 15.0, 10.0, -2.8);
    return vec4(0.6, 24.0, 12.5, -1.2);
  }
  // where near palm i stands (its foot, m from the eye's), and its lean
  // (less on a narrow screen, lest the two sides' crowns meet)
  vec4 palmPlace(int i) {
    vec4 p = palmAt(i);
    float centre = mod(bearingOf(uCamFwd) - uCoastOut + 180.0, 360.0) - 180.0;
    vec3 foot = coastDir(centre + degrees(atan(p.x * uTan.x))) * p.y;
    return vec4(foot, p.w * clamp(uTan.x / 0.75, 0.35, 1.0));
  }
  // the near palms' shadows on the sand at P (m from the eye's foot):
  // each palm stood in a plane square to the sun, the ray from P back
  // toward the sun through it (soft: the sun is a disk, the crown moves)
  float palmShadow(vec3 P) {
    if (gcL.y < 0.03) return 0.0;
    vec3 nL = normalize(vec3(gcL.x, 0.0, gcL.z) + 1e-5);
    vec3 rL = vec3(-nL.z, 0.0, nL.x);
    float sh = 0.0;
    for (int i = 0; i < 4; i++) {
      vec4 pl = palmPlace(i);
      vec3 B = vec3(pl.x, -COAST_EYE, pl.z);
      vec3 Pw = P - vec3(0.0, COAST_EYE, 0.0);
      float lam = dot(B - Pw, nL) / max(dot(gcL, nL), 1e-3);
      if (lam <= 0.0) continue;
      vec3 Q = Pw + gcL * lam - B;
      vec2 q = vec2(dot(Q, rL), Q.y);
      sh = max(sh, palmShape(q, palmAt(i).z, pl.w, float(i) * 3.17 + 0.4, 0.12 + lam * 0.01, uWind).x);
    }
    return sh * 0.85;
  }

  // the sand under the eye: dry and pale up the beach, a line of washed-up
  // weed, darker and glassy where the waves have wet it, the swash's foam
  // at the water's edge
  vec3 coastBeach(vec3 dir, vec3 col, float pix, vec3 hz, inout float opaque) {
    if (dir.y > -1e-4) return col;
    float sD = -dir.y;
    float t = COAST_EYE / sD;
    vec2 g = dir.xz * t;
    vec3 outV = coastDir(0.0);
    vec3 alongV = vec3(-outV.z, 0.0, outV.x);
    float a = dot(g, alongV.xz), s = dot(g, outV.xz);
    float foot = t * pix / sD;
    float edge = shoreAt(a);
    // the swash: each wave running up the sand, then sliding back
    float run = pow(0.5 + 0.5 * sin(uTime * 0.55 + a * 0.015), 1.6);
    float reach = edge - 1.0 - 5.5 * run * (0.75 + 0.5 * noise(vec2(a * 0.12, uTime * 0.08)));
    vec3 white = 0.8 * (gcE * max(gcL.y, 0.0) / PI + gcSky);
    if (s > reach) {
      // the water: foam at the front of the swash, laced behind it; a
      // breaker's line of white coming in further out
      float lace = noise(vec2(a * 0.7, s * 1.3 - uTime * 0.3));
      float foam = smoothstep(reach + 2.5 + foot, reach, s) * mix(0.5, 1.0, lace);
      foam += smoothstep(0.55, 0.8, lace) * smoothstep(reach + 7.0, reach + 1.0, s) * 0.4;
      float crest = edge + 6.0 + 16.0 * (1.0 - fract(uTime * 0.06 + a * 0.004));
      foam += coastLine(abs(s - crest), 0.5, foot) * smoothstep(0.35, 0.7, noise(vec2(a * 0.25, crest))) * 0.6;
      foam *= 1.0 - smoothstep(30.0, 120.0, t);
      return mix(col, white, clamp(foam, 0.0, 0.9) * uCoast);
    }
    float cov = clamp((reach - s) / max(foot, 1e-3) + 0.5, 0.0, 1.0);
    // the sand: coral white, rippled, trodden
    vec3 alb = vec3(0.66, 0.6, 0.49) * (0.88 + 0.12 * noise(g * 0.9) + 0.05 * noise(g * 6.0));
    vec2 cellP = floor(g / 0.9);
    float h = landHash(cellP.x * 3.1 + cellP.y * 17.7);
    float print = step(0.82, h) * smoothstep(0.22, 0.1, length(fract(g / 0.9) - 0.5));
    alb *= 1.0 - 0.25 * print * smoothstep(0.08, 0.02, foot);
    // (the weed the tide left)
    float wrack = edge - 11.0 + 1.5 * noise(vec2(a * 0.1, 1.0));
    alb = mix(alb, vec3(0.16, 0.13, 0.09), coastLine(abs(s - wrack), 0.3, foot) * smoothstep(0.35, 0.6, noise(vec2(a * 0.6, 2.0))));
    // (wet where the waves reach, a film of water just behind the swash)
    float wet = smoothstep(edge - 9.0, edge - 2.0, s);
    float film = smoothstep(reach - 3.5, reach, s) * (1.0 - run * 0.5);
    alb *= 1.0 - 0.45 * wet;
    // (under the grove, in its shade)
    float under = smoothstep(-2.0, 4.0, GROVE_S + SHORE_K * -a - s);
    // (in the grove: its floor of fallen fronds and husks)
    alb = mix(alb, vec3(0.12, 0.1, 0.07) * (0.7 + 0.6 * noise(g * 1.3)), under);
    float sun = max(gcL.y, 0.0) * (1.0 - 0.9 * under) * (1.0 - palmShadow(vec3(g.x, 0.0, g.y)));
    vec3 c = alb * (gcE * sun / PI + gcSky * (1.0 - 0.4 * under));
    float fr = 0.02 + 0.98 * pow(1.0 - sD, 5.0);
    vec3 r = reflect(dir, vec3(0.0, 1.0, 0.0));
    c += skyRadiance(normalize(vec3(r.x, max(r.y, 0.01), r.z))) * fr * (wet * 0.25 + film * 0.7);
    c = mix(c, hz, 1.0 - exp(-t * 0.001 * 0.07 * uHaze));
    col = mix(col, c, cov * uCoast);
    opaque = max(opaque, cov * uCoast);
    return col;
  }

  vec3 coastPalms(vec3 dir, vec3 col, float pix, inout float opaque) {
    for (int i = 3; i >= 0; i--) {
      vec4 p = palmAt(i);
      vec4 pl = palmPlace(i);
      vec3 nB = normalize(pl.xyz);
      float dn = dot(dir, nB);
      if (dn < 0.05) continue;
      float t = p.y / dn;
      vec3 H = dir * t;
      vec3 right = vec3(-nB.z, 0.0, nB.x);
      vec2 q = vec2(dot(H, right), H.y + COAST_EYE);
      float sid = float(i) * 3.17 + 0.4;
      vec4 s = palmShape(q, p.z, pl.w, sid, pix * t, uWind);
      if (s.x <= 0.0) continue;
      vec3 c = palmColor(s, dir, right, -nB, q.y, sid);
      col = mix(col, c, s.x * uCoast);
      opaque = max(opaque, s.x * uCoast);
    }
    return col;
  }

  // the coast over what the sky and the sea have drawn: x the colour, w
  // how much of the pixel it hides (the sun's disk and the stars go)
  vec4 coastColor(vec3 dir, vec3 col, float pix, vec3 hz, float sunSeen, float shade, float night) {
    coastLight(hz, sunSeen, shade);
    float opaque = 0.0;
    col = coastDhows(dir, col, pix, hz, night, opaque);
    col = coastBeach(dir, col, pix, hz, opaque);
    col = coastGrove(dir, col, pix, hz, opaque);
    col = coastPalms(dir, col, pix, opaque);
    return vec4(col, opaque);
  }
`;

export default COAST;
