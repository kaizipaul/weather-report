// Physically based atmosphere, after Sébastien Hillaire, "A Scalable and
// Production Ready Sky and Atmosphere Rendering Technique" (EGSR 2020), and
// Andrew Helmer's compact WebGL reading of it. Four small lookup tables
// (LUTs) stand in for the expensive integrals, so the sky itself costs two
// texture reads a pixel:
//
//   transmittance   256×64  how much sunlight survives from a height toward
//                           the sun (Beer–Lambert through the air above)
//   multi-scatter   32×32   light scattered many times, folded into one
//                           isotropic term (Hillaire §5.5), which is what
//                           keeps twilight and the shadowed sky blue
//   sky-view        200×120 the radiance of every direction from the viewer,
//                           in coordinates relative to the light's azimuth;
//                           rebuilt as the sun moves or the haze changes
//   exposure        1×1     log-average luminance of the visible sky, for
//                           auto-exposure
//
// Units: lengths in km. Earth 6360 km, atmosphere top 6460 km. Coefficients
// are the Earth-like defaults from the paper (per km). Illuminance is
// relative: the sun is 1, and exposure brings it to display range.

export const ATMOSPHERE_COMMON = /* glsl */`
  // a city's light reflected off cloud and haze at night, by the scene's
  // light pollution (celestial/skyGlow.js): its lamps' colour times how
  // much there is; a city's mix of LEDs and sodium is vec3(0.8, 0.79, 0.8)
  uniform vec3 uCityGlow;
  #define CITY_GLOW uCityGlow
  // under a closed deck the light has scattered through a kilometre of
  // cloud, which whitens it: the low sun's warmth (and the warm horizon
  // facing it) is lost, leaving a cool neutral grey. amount 0..1
  vec3 overcastLight(vec3 c, float amount) {
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    return mix(c, l * vec3(0.95, 0.99, 1.05), amount);
  }

  #define PI 3.14159265358979
  const float GROUND_R = 6360.0;
  const float ATMO_R = 6460.0;
  // the viewer stands 200 m up, a rooftop
  const vec3 VIEW_POS = vec3(0.0, GROUND_R + 0.2, 0.0);

  // Rayleigh: air molecules, scatter blue most (λ⁻⁴), 8 km scale height
  const vec3 RAYLEIGH_SCAT = vec3(5.802, 13.558, 33.1) * 1e-3;
  const float RAYLEIGH_H = 8.0;
  // Mie: aerosols (dust, salt, water), grey, strongly forward, 1.2 km
  const float MIE_SCAT = 3.996e-3;
  const float MIE_ABS = 4.40e-3;
  const float MIE_H = 1.2;
  // ozone: absorbs orange/red a little, which keeps twilight blue rather
  // than grey (a tent of density centred at 25 km)
  const vec3 OZONE_ABS = vec3(0.650, 1.881, 0.085) * 1e-3;
  const vec3 GROUND_ALBEDO = vec3(0.3);

  // more aerosols for haze, mist and overcast: 1 is a clear day
  uniform float uHaze;

  float safeAcos(float x) { return acos(clamp(x, -1.0, 1.0)); }

  // scattering and extinction coefficients at radius r from Earth's centre
  void medium(float r, out vec3 rayleigh, out float mie, out vec3 extinction) {
    float alt = max(r - GROUND_R, 0.0);
    float rd = exp(-alt / RAYLEIGH_H);
    float md = exp(-alt / MIE_H) * uHaze;
    rayleigh = RAYLEIGH_SCAT * rd;
    mie = MIE_SCAT * md;
    float ozone = max(0.0, 1.0 - abs(alt - 25.0) / 15.0);
    extinction = rayleigh + vec3(mie + MIE_ABS * md) + OZONE_ABS * ozone;
  }

  // distance along a ray to a sphere around Earth's centre, -1 if missed;
  // from inside it gives the far side
  float raySphere(vec3 ro, vec3 rd, float r) {
    float b = dot(ro, rd);
    float c = dot(ro, ro) - r * r;
    if (c > 0.0 && b > 0.0) return -1.0;
    float disc = b * b - c;
    if (disc < 0.0) return -1.0;
    if (disc > b * b) return -b + sqrt(disc);
    return -b - sqrt(disc);
  }

  // Cornette–Shanks Mie phase (g 0.8: a strong forward lobe, the aureole
  // round the sun) and Rayleigh phase
  float miePhase(float c) {
    const float g = 0.8;
    float k = 3.0 / (8.0 * PI) * (1.0 - g * g) / (2.0 + g * g);
    return k * (1.0 + c * c) / pow(1.0 + g * g - 2.0 * g * c, 1.5);
  }
  float rayleighPhase(float c) { return 3.0 * (1.0 + c * c) / (16.0 * PI); }

  // transmittance LUT lookup: u = cos(sun zenith), v = height
  vec3 lutTransmittance(sampler2D lut, vec3 pos, vec3 dir) {
    float r = length(pos);
    float mu = dot(dir, pos / r);
    vec2 uv = vec2(0.5 + 0.5 * mu, (r - GROUND_R) / (ATMO_R - GROUND_R));
    return texture2D(lut, clamp(uv, 0.0, 1.0)).rgb;
  }
`;

// a full-screen triangle pair; LUT shaders work from gl_FragCoord
export const LUT_VERTEX = /* glsl */`
  void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

export const TRANSMITTANCE_FRAGMENT = /* glsl */`
  precision highp float;
  ${ATMOSPHERE_COMMON}
  uniform vec2 uSize;

  void main() {
    vec2 uv = gl_FragCoord.xy / uSize;
    float mu = 2.0 * uv.x - 1.0;
    vec3 pos = vec3(0.0, mix(GROUND_R + 0.01, ATMO_R - 0.01, uv.y), 0.0);
    vec3 dir = vec3(0.0, mu, -sqrt(max(0.0, 1.0 - mu * mu)));
    // blocked by the Earth: no light
    if (raySphere(pos, dir, GROUND_R) > 0.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
    float dist = raySphere(pos, dir, ATMO_R);
    vec3 depth = vec3(0.0);
    float t = 0.0;
    const int STEPS = 40;
    for (int i = 0; i < STEPS; i++) {
      float nt = (float(i) + 0.3) / float(STEPS) * dist;
      float dt = nt - t;
      t = nt;
      vec3 rs; float ms; vec3 ext;
      medium(length(pos + t * dir), rs, ms, ext);
      depth += ext * dt;
    }
    gl_FragColor = vec4(exp(-depth), 1.0);
  }
`;

// Hillaire §5.5: from each point, gather second-order light over the whole
// sphere (8×8 directions), and the fraction f_ms that would be re-scattered;
// the geometric series 1 / (1 - f_ms) sums every further order.
export const MULTISCATTER_FRAGMENT = /* glsl */`
  precision highp float;
  ${ATMOSPHERE_COMMON}
  uniform vec2 uSize;
  uniform sampler2D tTransmittance;

  void main() {
    vec2 uv = gl_FragCoord.xy / uSize;
    float mu = 2.0 * uv.x - 1.0;
    vec3 pos = vec3(0.0, mix(GROUND_R + 0.01, ATMO_R - 0.01, uv.y), 0.0);
    vec3 sunDir = normalize(vec3(0.0, mu, -sqrt(max(0.0, 1.0 - mu * mu))));

    const int SQRT_DIRS = 8;
    const int STEPS = 20;
    float inv = 1.0 / float(SQRT_DIRS * SQRT_DIRS);
    vec3 lumTotal = vec3(0.0);
    vec3 fms = vec3(0.0);
    for (int i = 0; i < SQRT_DIRS; i++) {
      for (int j = 0; j < SQRT_DIRS; j++) {
        float theta = PI * (float(i) + 0.5) / float(SQRT_DIRS);
        float phi = safeAcos(1.0 - 2.0 * (float(j) + 0.5) / float(SQRT_DIRS));
        vec3 dir = vec3(sin(phi) * sin(theta), cos(phi), sin(phi) * cos(theta));
        float atmoDist = raySphere(pos, dir, ATMO_R);
        float groundDist = raySphere(pos, dir, GROUND_R);
        float tMax = groundDist > 0.0 ? groundDist : atmoDist;
        float c = dot(dir, sunDir);
        float mp = miePhase(c);
        float rp = rayleighPhase(-c);
        vec3 lum = vec3(0.0), lumFactor = vec3(0.0), trans = vec3(1.0);
        float t = 0.0;
        for (int s = 0; s < STEPS; s++) {
          float nt = (float(s) + 0.3) / float(STEPS) * tMax;
          float dt = nt - t;
          t = nt;
          vec3 p = pos + t * dir;
          vec3 rs; float ms; vec3 ext;
          medium(length(p), rs, ms, ext);
          vec3 stepTrans = exp(-dt * ext);
          vec3 scat = rs + ms;
          lumFactor += trans * (scat - scat * stepTrans) / ext;
          vec3 inScat = (rs * rp + ms * mp) * lutTransmittance(tTransmittance, p, sunDir);
          lum += trans * (inScat - inScat * stepTrans) / ext;
          trans *= stepTrans;
        }
        // light bouncing off the ground below
        if (groundDist > 0.0) {
          vec3 hit = normalize(pos + groundDist * dir) * GROUND_R;
          float lit = max(dot(normalize(hit), sunDir), 0.0);
          lum += trans * GROUND_ALBEDO * lit / PI * lutTransmittance(tTransmittance, hit, sunDir);
        }
        fms += lumFactor * inv;
        lumTotal += lum * inv;
      }
    }
    gl_FragColor = vec4(lumTotal / (1.0 - fms), 1.0);
  }
`;

// Sky-view LUT: u is azimuth relative to the light, v altitude with more
// rows near the horizon (v = 0.5 ± sqrt(|alt| / (π/2)) / 2), where the colour
// changes fastest (Hillaire §5.3).
export const SKYVIEW_FRAGMENT = /* glsl */`
  precision highp float;
  ${ATMOSPHERE_COMMON}
  uniform vec2 uSize;
  uniform vec3 uLightDir;
  uniform sampler2D tTransmittance;
  uniform sampler2D tMultiScatter;

  vec3 lutMulti(vec3 pos, vec3 dir) {
    float r = length(pos);
    vec2 uv = vec2(0.5 + 0.5 * dot(dir, pos / r), (r - GROUND_R) / (ATMO_R - GROUND_R));
    return texture2D(tMultiScatter, clamp(uv, 0.0, 1.0)).rgb;
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / uSize;
    float az = (uv.x - 0.5) * 2.0 * PI;
    float k = uv.y < 0.5 ? -(1.0 - 2.0 * uv.y) * (1.0 - 2.0 * uv.y)
                         : (2.0 * uv.y - 1.0) * (2.0 * uv.y - 1.0);
    float r = length(VIEW_POS);
    float horizon = safeAcos(sqrt(r * r - GROUND_R * GROUND_R) / r) - 0.5 * PI;
    float alt = k * 0.5 * PI - horizon;
    vec3 dir = vec3(cos(alt) * sin(az), sin(alt), -cos(alt) * cos(az));

    // the light at azimuth 0 (-z), at its true altitude
    float lightAlt = 0.5 * PI - safeAcos(dot(uLightDir, vec3(0.0, 1.0, 0.0)));
    vec3 light = vec3(0.0, sin(lightAlt), -cos(lightAlt));

    float atmoDist = raySphere(VIEW_POS, dir, ATMO_R);
    float groundDist = raySphere(VIEW_POS, dir, GROUND_R);
    float tMax = groundDist > 0.0 ? groundDist : atmoDist;
    float c = dot(dir, light);
    float mp = miePhase(c);
    float rp = rayleighPhase(-c);

    const int STEPS = 32;
    vec3 lum = vec3(0.0), trans = vec3(1.0);
    float t = 0.0;
    for (int i = 0; i < STEPS; i++) {
      // denser samples near the viewer, where the air is thickest
      float f = (float(i) + 0.3) / float(STEPS);
      float nt = f * f * tMax;
      float dt = nt - t;
      t = nt;
      vec3 p = VIEW_POS + t * dir;
      vec3 rs; float ms; vec3 ext;
      medium(length(p), rs, ms, ext);
      vec3 stepTrans = exp(-dt * ext);
      vec3 sunT = lutTransmittance(tTransmittance, p, light);
      vec3 psi = lutMulti(p, light);
      vec3 inScat = rs * (rp * sunT + psi) + ms * (mp * sunT + psi);
      lum += trans * (inScat - inScat * stepTrans) / ext;
      trans *= stepTrans;
    }
    gl_FragColor = vec4(lum, 1.0);
  }
`;

// Reads the sky-view LUT for a world direction, given the light it was
// built for. Shared by the exposure pass and the sky.
export const SKYVIEW_LOOKUP = /* glsl */`
  vec3 lutSkyView(sampler2D lut, vec3 dir, vec3 light) {
    float r = length(VIEW_POS);
    vec3 up = vec3(0.0, 1.0, 0.0);
    float horizon = safeAcos(sqrt(r * r - GROUND_R * GROUND_R) / r);
    float alt = horizon - safeAcos(dot(dir, up));
    float az = 0.0;
    vec3 level = dir - up * dot(dir, up);
    vec3 lightFlat = light - up * dot(light, up);
    // straight up or down, azimuth means nothing (and the maths would
    // divide by zero); the light's own azimuth is undefined at the zenith
    if (dot(level, level) > 1e-8) {
      vec3 fwd = dot(lightFlat, lightFlat) > 1e-8 ? normalize(lightFlat) : vec3(0.0, 0.0, -1.0);
      vec3 right = cross(fwd, up);
      vec3 f = normalize(level);
      az = atan(dot(f, right), dot(f, fwd));
    }
    float v = 0.5 + 0.5 * sign(alt) * sqrt(abs(alt) * 2.0 / PI);
    return texture2D(lut, vec2(az / (2.0 * PI) + 0.5, clamp(v, 0.0, 1.0))).rgb;
  }
`;

// 1×1: log-average luminance of the sky in view (sun and moon), for
// auto-exposure. 16×8 samples over the upper hemisphere, weighted by
// solid angle.
export const EXPOSURE_FRAGMENT = /* glsl */`
  precision highp float;
  ${ATMOSPHERE_COMMON}
  ${SKYVIEW_LOOKUP}
  uniform sampler2D tSkySun;
  uniform sampler2D tSkyMoon;
  uniform vec3 uSunDir, uMoonDir;
  uniform float uSunLight, uMoonLight, uFloor;

  void main() {
    float sum = 0.0, weight = 0.0;
    for (int i = 0; i < 16; i++) {
      for (int j = 0; j < 8; j++) {
        float az = (float(i) + 0.5) / 16.0 * 2.0 * PI;
        float alt = (float(j) + 0.5) / 8.0 * 0.5 * PI;
        vec3 dir = vec3(cos(alt) * sin(az), sin(alt), -cos(alt) * cos(az));
        vec3 L = lutSkyView(tSkySun, dir, uSunDir) * uSunLight
               + lutSkyView(tSkyMoon, dir, uMoonDir) * uMoonLight;
        float lum = dot(L, vec3(0.2126, 0.7152, 0.0722));
        float w = cos(alt);
        sum += log(max(lum, 0.0) + uFloor) * w;
        weight += w;
      }
    }
    gl_FragColor = vec4(exp(sum / weight), 0.0, 0.0, 1.0);
  }
`;

// 4×1: the light everything else shares, computed once per update instead
// of in every pixel: (0) zenith radiance, the ambient skylight; (1) horizon
// radiance in the camera's direction, for haze and fog; (2) sun and moon
// light reaching a cloud 3 km up, through the air in front of them.
export const LIGHT_FRAGMENT = /* glsl */`
  precision highp float;
  ${ATMOSPHERE_COMMON}
  ${SKYVIEW_LOOKUP}
  uniform sampler2D tTransmittance, tSkySun, tSkyMoon;
  uniform vec3 uSunDir, uMoonDir, uCamFwd;
  uniform float uSunLight, uMoonLight;

  vec3 sky(vec3 dir) {
    return lutSkyView(tSkySun, dir, uSunDir) * uSunLight + lutSkyView(tSkyMoon, dir, uMoonDir) * uMoonLight;
  }

  void main() {
    float i = floor(gl_FragCoord.x);
    vec3 c = vec3(0.0);
    if (i < 0.5) c = sky(vec3(0.0, 1.0, 0.0));
    else if (i < 1.5) c = sky(normalize(vec3(uCamFwd.x, 0.03, uCamFwd.z)));
    else if (i < 2.5) {
      vec3 cloud = VIEW_POS + vec3(0.0, 3.0, 0.0);
      c = lutTransmittance(tTransmittance, cloud, uSunDir) * uSunLight
        + lutTransmittance(tTransmittance, cloud, uMoonDir) * uMoonLight;
    }
    gl_FragColor = vec4(c, 1.0);
  }
`;
