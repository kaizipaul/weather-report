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
  // that is crown, z across the trunk (-1 to 1, for its round shading).
  // What the crown's cover is made of is left in these, for palmColor:
  //   gPalmH    its height
  //   gPalmAge  the frond's age, 0 the youngest at the heart, 1 the
  //             oldest (2 and over: a dead one, hanging)
  //   gPalmUp   1 the upper arm of a frond's V of leaflets, 0 the lower
  //   gPalmIn   how open to the sky (the heart of the crown is shaded)
  //   gPalmNut  how much is coconuts
  float gPalmH = 10.0, gPalmAge = 0.5, gPalmUp = 0.0, gPalmIn = 1.0, gPalmNut = 0.0;
  // the leaflets through a point, at n leaflets along the rib (spacing
  // sp), their half width w: a single blade, or past a pixel's width
  // their average, how densely they hang
  float palmLeaflets(float n, float sp, float w, float fp) {
    float one = coastLine(abs(fract(n) - 0.5) * sp, w, fp);
    return mix(one, min(1.0, 2.0 * w / sp), smoothstep(0.4 * sp, 1.4 * sp, fp));
  }
  vec4 palmShape(vec2 q, float H, float lean, float sid, float fp, float sway) {
    float scale = pow(max(H, 0.6) / 10.0, 0.25);
    float reach = 5.6 * scale;
    gPalmH = H;
    if (q.y < 0.0 || q.y > H + reach * 0.85
        || q.x < min(0.0, lean - reach) - 0.6 || q.x > max(0.0, lean + reach) + 0.6) return vec4(0.0);
    float hT = landHash(sid * 7.7);
    // the trunk: a sweep, leaning from the foot and turning upright under
    // the crown, a gentle kink or two where storms bent it; a bole swollen
    // over the roots at the foot; the scars of old fronds a ring every
    // ten centimetres, catching the edge
    float f = clamp(q.y / H, 0.0, 1.0);
    float wob = 0.35 * sin(q.y * 0.5 + sid * 5.0) * f * (1.0 - f) * min(H / 10.0, 1.2);
    float cx = lean * (1.0 - pow(1.0 - f, 1.7)) + wob;
    float dxdy = lean * 1.7 * pow(1.0 - f, 0.7) / H;
    float w = mix(0.16, 0.11, f) * mix(0.85, 1.15, hT) + 0.11 * exp(-q.y * 1.4)
            + 0.14 * pow(max(1.0 - q.y / 0.4, 0.0), 2.0);
    w += 0.007 * smoothstep(0.75, 0.95, fract(q.y * 9.0 + hT * 3.0)) * smoothstep(0.03, 0.01, fp);
    float across = (q.x - cx) / sqrt(1.0 + dxdy * dxdy);
    float trunk = coastLine(abs(across), w, fp) * step(q.y, H - 0.15);
    // the crown: some twenty fronds, round the top on the golden angle,
    // seen side on (those pointing at us or away foreshortened). The
    // youngest spike up from the heart, the mature arch out, the oldest
    // droop and hang; now and then a dead one, brown, straight down. Each
    // is a rib with its leaflets: long, narrow, in a V from its two edges,
    // the lower arm hanging like a fringe, slanting out toward the tip,
    // longest mid-frond, torn by the wind into bunches
    vec2 p = q - vec2(lean, H);
    float frond = 0.0, best = 0.0, nut = 0.0;
    float age = 0.5, upSide = 0.0;
    if (abs(p.x) < reach + 0.2 && p.y > -reach * 0.95 && p.y < reach * 0.85) {
      // (far off, half the fronds: the rest are under the same pixels)
      float nF = fp > 0.12 ? 11.0 : 21.0;
      for (int i = 0; i < 21; i++) {
        float fi = float(i);
        if (fi >= nF) break;
        float h1 = landHash(sid * 13.1 + fi * 7.7);
        float h2 = landHash(sid * 5.3 + fi * 3.9 + 1.0);
        float h3 = landHash(sid * 2.9 + fi * 11.3 + 2.0);
        float t = pow((fi + h1 * 0.8) / nF, 0.7);
        float dead = step(0.94, t) * step(0.6, h3);
        float gust = sway * sin(uTime * (1.3 + h1 * 0.6) + fi * 1.9 + sid * 9.0);
        float phi = fi * 2.39996 + sid * 6.0 + gust * 0.05;
        float len = mix(4.2, 5.4, h2) * scale * mix(0.7, 1.0, smoothstep(0.0, 0.35, t))
                  * (1.0 - 0.2 * dead);
        float cphi = cos(phi);
        float ex = sign(cphi) * max(abs(cphi), 0.4) * len;
        len *= mix(0.6, 1.0, smoothstep(0.25, 0.7, abs(cphi)));
        float dirX = sign(ex);
        float u = p.x / ex;
        if (u < -0.03 || u > 1.05) continue;
        float rise = mix(1.05, -0.2, t) + (h3 - 0.5) * 0.3 - dead * 1.4;
        float droop = mix(0.35, 0.85, t) + gust * 0.1 + dead * 0.3;
        float yr = len * (rise * u - droop * u * u);
        float slope = len * (rise - 2.0 * droop * u) / ex;
        float c = coastLine(abs(p.y - yr) / sqrt(1.0 + slope * slope), mix(0.03, 0.01, clamp(u, 0.0, 1.0)), fp)
                * step(0.0, u) * step(u, 1.0);
        float below = yr - p.y;
        float side = 0.0;
        // (spacing: a leaflet each 7 cm along each edge, the two edges'
        // overlapping side on)
        float sp = 0.045;
        if (below > 0.0) {
          // the lower arm: the leaflet hanging through this point left the
          // rib nearer the base, and droops as it goes
          float sl = mix(0.5, 0.25, dead);
          float x0 = p.x - dirX * (sl * below - 0.08 * below * below);
          float u0 = x0 / ex;
          if (u0 > 0.04 && u0 < 1.0) {
            float drop = len * (rise * u0 - droop * u0 * u0) - p.y;
            float ll = 1.0 * scale * pow(sin(3.14159 * clamp(u0 * 1.04, 0.0, 1.0)), 0.75);
            float n = u0 * len / sp;
            float hl = landHash(floor(n) * 1.37 + fi * 13.0 + sid * 3.1);
            float bunch = smoothstep(0.2, 0.5, landNoise(n * 0.12 + fi * 5.0 + sid));
            float lk = mix(0.6, 1.05, hl) * step(0.05, hl) * mix(0.45, 1.0, bunch);
            float inLeaf = clamp((ll * lk - drop) / max(fp, 1e-3) + 0.5, 0.0, 1.0) * step(0.0, drop);
            float bw = mix(0.024, 0.011, clamp(drop / max(ll, 0.05), 0.0, 1.0)) * (1.0 + 0.6 * dead);
            c = max(c, palmLeaflets(n, sp, bw, fp) * inLeaf);
          }
        } else {
          // the upper arm: shorter, angled up and out
          float above = -below;
          float x0 = p.x - dirX * above * 1.3;
          float u0 = x0 / ex;
          if (u0 > 0.04 && u0 < 1.0) {
            float rose = p.y - len * (rise * u0 - droop * u0 * u0);
            float ll = 0.42 * scale * pow(sin(3.14159 * clamp(u0 * 1.04, 0.0, 1.0)), 0.75) * (1.0 - dead);
            float n = u0 * len / sp + 0.5;
            float hl = landHash(floor(n) * 2.11 + fi * 7.0 + sid * 5.3);
            float inLeaf = clamp((ll * mix(0.6, 1.05, hl) - rose) / max(fp, 1e-3) + 0.5, 0.0, 1.0) * step(0.0, rose);
            float cu = palmLeaflets(n, sp, mix(0.02, 0.009, clamp(rose / max(ll, 0.05), 0.0, 1.0)), fp) * inLeaf;
            if (cu > c) side = 1.0;
            c = max(c, cu);
          }
        }
        if (c > best) { best = c; age = t + dead * 2.0; upSide = side; }
        frond = 1.0 - (1.0 - frond) * (1.0 - c);
      }
      // the heart: the fronds' bases wrapped in brown fibre, the coconuts
      // hanging in a bunch under them
      float heart = length((p - vec2(0.0, 0.05)) * vec2(1.0, 0.8)) - 0.42 * scale;
      for (int k = 0; k < 6; k++) {
        float fk = float(k);
        vec2 at = vec2((landHash(sid + fk * 3.3) - 0.5) * 0.8, -0.3 - landHash(sid + fk * 5.1) * 0.45) * scale;
        nut = max(nut, clamp((0.12 * scale - length(p - at)) / fp + 0.5, 0.0, 1.0)
                       * step(0.25, landHash(sid * 3.0 + fk)));
      }
      float hc = clamp(-heart / fp + 0.5, 0.0, 1.0);
      if (hc > best) { best = hc; age = 0.6; upSide = 0.0; }
      frond = max(frond, max(hc, nut));
    }
    gPalmAge = age;
    gPalmUp = upSide;
    gPalmIn = mix(0.5, 1.0, smoothstep(0.2, 2.6, length(p * vec2(1.0, 1.3))));
    gPalmNut = nut / max(frond, 1e-4);
    float cover = max(trunk, frond);
    return vec4(cover, frond / max(cover, 1e-4), clamp(across / w, -1.0, 1.0), 0.0);
  }
  // its colour: right the direction across its plane (to the right),
  // toEye the level direction back to us (with gPalm* as palmShape left
  // them)
  vec3 palmColor(vec4 s, vec3 dir, vec3 right, vec3 toEye, float y, float sid) {
    vec3 L = gcL;
    // the trunk: weathered grey-brown, its ring scars dark lines, split
    // with fine fissures, blotched with grey lichen; darker at the damp
    // foot; under the crown the brown fibre of old fronds' bases, in the
    // crown's shade. Lit round, a bright rim when the sun is behind it
    float a = s.z;
    vec3 n = normalize(toEye * sqrt(max(1.0 - a * a, 0.0)) + right * a);
    float hT = landHash(sid * 7.7);
    float ring = smoothstep(0.72, 0.95, fract(y * 9.0 + hT * 3.0));
    float fiss = noise(vec2(a * 5.0 + sid * 3.0, y * 1.5));
    vec3 bark = vec3(0.25, 0.22, 0.18) * (0.8 + 0.35 * fiss) * (1.0 - 0.3 * ring);
    bark = mix(bark, vec3(0.34, 0.33, 0.3), smoothstep(0.62, 0.8, noise(vec2(a * 3.0 + sid * 2.0, y * 0.6))) * 0.5);
    bark *= mix(0.6, 1.0, smoothstep(0.0, 1.4, y));
    bark = mix(bark, vec3(0.2, 0.13, 0.07) * (0.8 + 0.4 * fiss), smoothstep(gPalmH - 1.0, gPalmH - 0.35, y));
    float ao = mix(1.0, 0.4, smoothstep(gPalmH - 2.2, gPalmH, y));
    float diff = max(dot(n, L), 0.0) * 0.8 + max(L.y, 0.0) * 0.25;
    vec3 trunk = bark * (gcE * diff / PI + gcSky * 0.42) * ao
               + bark * gcE * pow(abs(a), 5.0) * pow(max(dot(dir, L), 0.0), 2.0) * 0.8 / PI;
    // the fronds: the young ones a fresh yellow green, the mature a deep
    // glossy green, the oldest yellowing, the dead brown. The upper arms
    // face the sky; the hanging leaflets face us. Thin, so a sun behind
    // them shines through, the green deepening and warming; glossy, so a
    // sun behind us glints on them. Shaded deep in the crown
    float t = fract(gPalmAge);
    vec3 leaf = mix(vec3(0.13, 0.17, 0.05), vec3(0.06, 0.095, 0.03), smoothstep(0.0, 0.45, t));
    leaf = mix(leaf, vec3(0.12, 0.13, 0.045), smoothstep(0.75, 1.0, t));
    float dead = step(1.5, gPalmAge);
    leaf = mix(leaf, vec3(0.23, 0.17, 0.1), dead);
    vec3 nl = gPalmUp > 0.5 ? normalize(vec3(0.0, 0.85, 0.0) + toEye * 0.35)
                            : normalize(toEye + vec3(0.0, 0.2, 0.0));
    float face = dot(nl, L);
    float through = max(-face, 0.0) * 0.15 + pow(max(dot(dir, L), 0.0), 6.0) * 0.3;
    vec3 crown = leaf * (gcE * (max(face, 0.0) + 0.12) / PI + gcSky * (0.4 + 0.3 * nl.y))
               + leaf * vec3(1.5, 1.8, 0.7) * gcE * through * (1.0 - dead * 0.6) * 0.5 / PI;
    crown += gcE * pow(max(dot(reflect(dir, nl), L), 0.0), 20.0) * 0.035 * (1.0 - dead);
    crown *= gPalmIn;
    // (the coconuts: green going gold and brown)
    vec3 nutC = mix(vec3(0.16, 0.17, 0.04), vec3(0.22, 0.13, 0.05), hT);
    crown = mix(crown, nutC * (gcE * (max(dot(toEye, L), 0.0) * 0.5 + 0.2) / PI + gcSky * 0.4) * gPalmIn, gPalmNut);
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
      if (y < 0.0 || y > 25.0) continue;
      vec2 at = tH * vec2(da, ds);
      float u = dot(at - vec2(0.0, G), v);
      float sp = row == 0 ? 9.0 : 5.5;
      // (each palm square to the ray, as it is seen: along the line, the
      // grove is foreshortened, its palms crowding one behind another)
      float squash = clamp(length(cross(fd, right)), 0.08, 1.0);
      float fp = pix * tR;
      float cell = floor(u / sp);
      vec4 best = vec4(0.0);
      float bs = 0.0, bH = 10.0, bAge = 0.5, bUp = 0.0, bIn = 1.0, bNut = 0.0;
      // (a clump to a spot: an old palm, often a younger beside it, now and
      // then a juvenile at their feet; heights from a few metres to twenty,
      // most leaning out to the light over the sand)
      for (int k = -3; k <= 3; k++) {
        float id = cell + float(k);
        for (int j = 0; j < 2; j++) {
          float sid = id * 1.37 + float(row) * 17.0 + float(j) * 31.7;
          float hj = landHash(sid + 3.1);
          if (j == 1 && landHash(sid + 9.9) < 0.45) continue;
          float x0 = (id + 0.5 + (landHash(id * 1.37 + float(row) * 17.0) - 0.5) * 0.6) * sp
                   + float(j) * (landHash(sid) - 0.5) * 3.0;
          float dx = (u - x0) * squash;
          if (abs(dx) > 8.0) continue;
          float H = j == 0 ? mix(7.0, 19.0, pow(hj, 0.8))
                  : (landHash(sid + 4.4) < 0.4 ? mix(0.8, 1.6, hj) : mix(3.0, 9.0, hj));
          float lean = (0.3 + 2.8 * landHash(sid + 7.3)) * (landHash(sid + 2.2) < 0.75 ? 1.0 : -1.0)
                     * min(H / 10.0, 1.0);
          vec4 s = palmShape(vec2(dx, y), H, lean, sid, fp, uWind);
          if (s.x > best.x) {
            best = s; bs = sid; bH = gPalmH; bAge = gPalmAge; bUp = gPalmUp; bIn = gPalmIn; bNut = gPalmNut;
          }
        }
      }
      gPalmH = bH; gPalmAge = bAge; gPalmUp = bUp; gPalmIn = bIn; gPalmNut = bNut;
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
  // phone held upright too), on the sand either side, leaning to the sea;
  // in clumps of all ages, as they grow: an old one with a younger beside
  // it, a juvenile still all fronds out of the sand. x across the screen
  // (NDC), y how far (m), z height (m), w lean (m); furthest first
  const int PALMS = 7;
  vec4 palmAt(int i) {
    if (i == 0) return vec4(-0.45, 27.0, 13.5, 1.6);
    if (i == 1) return vec4(0.6, 24.0, 15.0, -1.4);
    if (i == 2) return vec4(0.5, 22.0, 1.1, 0.1);
    if (i == 3) return vec4(0.75, 16.5, 5.5, -1.2);
    if (i == 4) return vec4(0.86, 15.0, 10.5, -2.8);
    if (i == 5) return vec4(-0.66, 13.4, 4.0, 1.1);
    return vec4(-0.8, 12.0, 9.5, 3.2);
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
    for (int i = 0; i < PALMS; i++) {
      vec4 pl = palmPlace(i);
      vec3 B = vec3(pl.x, -COAST_EYE, pl.z);
      vec3 Pw = P - vec3(0.0, COAST_EYE, 0.0);
      float lam = dot(B - Pw, nL) / max(dot(gcL, nL), 1e-3);
      if (lam <= 0.0) continue;
      vec3 Q = Pw + gcL * lam - B;
      vec2 q = vec2(dot(Q, rL), Q.y);
      sh = max(sh, palmShape(q, palmAt(i).z, pl.w, float(i) * 3.17 + 0.4, 0.13 + lam * 0.01, uWind).x);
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
    for (int i = 0; i < PALMS; i++) {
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
