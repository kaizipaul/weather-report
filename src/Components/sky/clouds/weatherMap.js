// Where the low clouds are: the weather map the cloud march builds its
// clouds from (clouds/shaders.js), shared with the land (land/shaders.js),
// so the shadows on the hills and the cloud settling on their peaks are
// the clouds overhead, not a pattern of their own.
//
// Needs: tShape (sampler3D), uTime, uWind, uCover, uDark, uStorm, uFlat,
// uCamFwd.
const WEATHER_MAP = /* glsl */`
  // the clouds drift with the wind and slowly boil
  vec3 windOffset() {
    float speed = 0.012 + uWind * 0.05;   // km/s
    return vec3(1.0, 0.0, 0.35) * uTime * speed;
  }

  // the weather over a spot: x how much cloud, y how tall (0 a flat
  // deck, 1 a full storm tower), z the low-frequency field an anvil
  // spreads over
  vec4 weatherAt(vec2 xz) {
    vec2 q = xz + windOffset().xz * 0.6;
    // (fair-weather cumulus come in cells a few km apart; decks and storms
    // in broader masses)
    float cellKm = mix(17.0, 38.0, max(uDark, uStorm));
    float cells = texture(tShape, vec3(q / cellKm, 0.17)).g;
    float fine = texture(tShape, vec3(q / 13.0, 0.61)).r;
    float broad = texture(tShape, vec3(q / 90.0, 0.83)).g;
    float w = cells * 0.6 + fine * 0.25 + broad * 0.35 - 0.1;
    float coverage = clamp((w - (1.0 - uCover * 1.05)) / 0.3, 0.0, 1.0);
    // a storm is a front: a dark ceiling overhead, breaking up 15–35 km
    // ahead into a bright gap at the horizon, under its anvil
    float ahead = dot(q - windOffset().xz * 0.6, normalize(uCamFwd.xz));
    float clearing = smoothstep(9.0, 24.0, ahead + (broad - 0.5) * 12.0);
    // the tallest towers rise where the field peaks; in a storm they are
    // cumulonimbus, otherwise fair-weather cumulus
    float tall = smoothstep(0.68, 0.84, w + broad * 0.1) * (1.0 - uFlat);
    coverage *= 1.0 - 0.95 * uStorm * clearing;
    return vec4(coverage, tall, broad, fine);
  }
`;

export default WEATHER_MAP;
