import {
  BufferAttribute, CustomBlending, BufferGeometry, HalfFloatType, LinearFilter, Matrix3, Mesh,
  NoBlending, OneFactor, OrthographicCamera, PlaneGeometry, Points, RGBAFormat, Scene,
  ShaderMaterial, Vector2, WebGLRenderTarget,
} from 'three';

// The night sky behind the air and the clouds: the real stars (Yale Bright
// Star Catalogue, to magnitude 6) where they stand for the city's latitude
// and time, and the Milky Way along the true galactic plane. Drawn into a
// texture at the sky's resolution only when the view or the time moves;
// the sky shader adds it, fades it by the air (airmass) and twinkles it.
// Values are in display terms (the sky scales them by 1 / exposure): the
// stars in rgb, the Milky Way's glow (a luminance) in alpha.

const MILKY_VERTEX = /* glsl */`
  void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

// J2000 equatorial → galactic (IAU), as a column-major mat3
const GALACTIC = [
  -0.0548755604, 0.4941094279, -0.8676661490,
  -0.8734370902, -0.4448296300, -0.1980763734,
  -0.4838350155, 0.7469822445, 0.4559837762,
];

const MILKY_FRAGMENT = /* glsl */`
  precision highp float;
  uniform mat3 uEqToWorld, uGalactic;
  uniform vec3 uCamFwd, uCamRight, uCamUp;
  uniform vec2 uTan, uRes;

  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.07 + 13.1; a *= 0.5; }
    return v;
  }

  void main() {
    vec2 ndc = gl_FragCoord.xy / uRes * 2.0 - 1.0;
    vec3 dir = normalize(uCamFwd + ndc.x * uTan.x * uCamRight + ndc.y * uTan.y * uCamUp);
    if (dir.y < 0.0) { gl_FragColor = vec4(0.0); return; }
    // world → equatorial (the inverse of a rotation is its transpose) →
    // galactic longitude l (0 toward the centre, in Sagittarius), latitude b
    vec3 g = uGalactic * (transpose(uEqToWorld) * dir);
    float l = atan(g.y, g.x);
    float b = asin(clamp(g.z, -1.0, 1.0));
    // a glowing band, wider and brighter toward the centre, with the dark
    // dust lanes (the Great Rift) running along its middle
    float centre = exp(-l * l / 0.8);
    // (the bright river is narrow, 10–20°; a fainter skirt round it)
    float width = mix(0.1, 0.19, centre);
    float band = (exp(-b * b / (width * width)) * 0.8 + exp(-b * b / (4.0 * width * width)) * 0.2)
               * (0.3 + 0.7 * centre);
    vec2 q = vec2(l * 9.0, b * 14.0);
    // star clouds: big patches, and a fine grain within them, so the band
    // reads as countless faint stars and not as a mist
    float clouds = 0.3 + 1.5 * fbm(q * 1.3) * fbm(q * 0.6 + 7.0);
    clouds *= 0.65 + 0.7 * fbm(q * 5.0 + 1.7);
    // the dark lanes of dust: long, thin and sharp-edged, the Great Rift
    // splitting the band toward the centre
    float laneB = b + 0.025 * sin(l * 3.0) + 0.03 * (fbm(q * 0.7 + 9.0) - 0.5);
    float rift = 1.0 - 0.85 * exp(-pow(laneB / (0.025 + 0.03 * centre), 2.0))
               * smoothstep(0.35, 0.6, fbm(q * vec2(0.6, 1.4) + 3.0));
    rift *= 1.0 - 0.4 * smoothstep(0.55, 0.75, fbm(q * vec2(1.0, 2.5) + 5.0));
    // (the band alone goes in alpha: the sky shows it only as dark as the
    // night is, and tints it there, bluer at its edges, warmer at the centre)
    float glowBand = band * clouds * rift * 0.3;
    vec3 col = vec3(0.0);
    // the countless faint stars a long exposure picks up, beyond the
    // catalogue: a fixed 3D grid on the celestial sphere, a star in some
    // cells, many more of them along the galactic plane
    vec3 eq = transpose(uEqToWorld) * dir;
    float cells = uRes.y / (2.0 * uTan.y) * 0.8;
    vec3 cell = floor(eq * cells);
    float hc = hash(cell.xy + cell.z * 17.31);
    float hd = hash(cell.yz * 1.7 + cell.x * 3.1);
    // (in the star clouds a dense speckle, a cell in four: that grain is
    // what makes the band read as stars; thinned in the dust lanes)
    float density = 0.985 - 0.35 * min(glowBand, 0.7);
    if (hc > density) {
      vec3 at = (cell + 0.5 + (vec3(hd, hash(cell.zx), hash(cell.xy * 0.7)) - 0.5) * 0.6) / cells;
      float d = length(eq - at) * cells;
      float bright = pow(hash(cell.xz + 5.0), 3.0) * 0.5 + 0.06;
      col += mix(vec3(0.8, 0.86, 1.0), vec3(1.0, 0.88, 0.75), hd) * bright * exp(-d * d * 9.0);
    }
    // dimmed by the air low down, as the catalogue stars are
    float air = exp(-0.1 / max(dir.y, 0.04));
    gl_FragColor = vec4(col * air, glowBand * air);
  }
`;

const STAR_VERTEX = /* glsl */`
  attribute vec3 aEq;
  attribute vec2 aStar;   // magnitude, spectral class 0..6 (O..M)
  uniform mat3 uEqToWorld;
  uniform vec3 uCamFwd, uCamRight, uCamUp;
  uniform vec2 uTan, uPx;
  uniform float uScale, uTime, uTwinkle;
  varying vec3 vColor;

  // a star's own random numbers, from where it is on the sky (fixed, so the
  // same star always twinkles the same way at the same time)
  vec3 hash3(vec3 p) {
    p = fract(p * vec3(443.897, 441.423, 437.195));
    p += dot(p, p.yzx + 19.19);
    return fract((p.xxy + p.yzz) * p.zyx);
  }

  // colour by temperature: blue-white O/B to orange-red M
  vec3 tint(float c) {
    vec3 cols[7];
    cols[0] = vec3(0.62, 0.72, 1.0); cols[1] = vec3(0.72, 0.8, 1.0);
    cols[2] = vec3(0.86, 0.9, 1.0);  cols[3] = vec3(1.0, 0.98, 0.94);
    cols[4] = vec3(1.0, 0.92, 0.8);  cols[5] = vec3(1.0, 0.8, 0.6);
    cols[6] = vec3(1.0, 0.68, 0.48);
    return cols[int(clamp(c, 0.0, 6.0))];
  }

  void main() {
    vec3 w = uEqToWorld * aEq;
    float z = dot(w, uCamFwd);
    if (w.y < 0.0 || z <= 0.01) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    gl_Position = vec4(dot(w, uCamRight) / z / uTan.x, dot(w, uCamUp) / z / uTan.y, 0.0, 1.0);
    // brightness from magnitude (each 5 magnitudes is 100×), dimmed by the
    // air the light crosses near the horizon (~0.25 mag per airmass)
    float airmass = 1.0 / max(w.y, 0.04);
    // (as a long exposure: the range compressed, so the faint ones the eye
    // misses still show; 10^(-0.4 × 0.7 × Δm) instead of 10^(-0.4 Δm))
    float flux = pow(10.0, -0.28 * (aStar.x + 0.25 * airmass - 1.0));
    // the brightest spread a little wider, as on a photograph
    float size = (1.6 + clamp(2.0 - aStar.x, 0.0, 3.5) * 0.7) * uScale;
    vec3 col = tint(aStar.y);

    // Scintillation: the starlight crosses pockets of air of slightly
    // different warmth, drifting on the wind, each a weak lens. A star is a
    // point, so the whole of it is focused and thrown off by turns: it
    // flickers, each star on its own. The more air, the more of it: barely
    // at the zenith, strong low down, where the brightest flash and change
    // colour (the air spreads the colours a little apart, and each takes a
    // different path). Three beats at a few hertz each, a different set per
    // star, under the sky's ~20 frames a second.
    if (uTwinkle > 0.0) {
      vec3 h = hash3(aEq * 7.31 + 3.7);
      vec3 hp = hash3(aEq * 13.1 + 1.9) * 6.2831853;
      float t = uTime;
      float n = 0.55 * sin(t * (9.0 + 8.0 * h.x) + hp.x)
              + 0.3 * sin(t * (17.0 + 10.0 * h.y) + hp.y)
              + 0.15 * sin(t * (29.0 + 12.0 * h.z) + hp.z);
      float amp = uTwinkle * min(0.85, 0.07 * pow(max(airmass, 1.0), 1.5));
      flux *= max(0.0, 1.0 + amp * n);
      size *= max(0.6, 1.0 + 0.3 * amp * n);
      // the colours, each on its own beat, only low down
      float chroma = uTwinkle * smoothstep(2.5, 6.0, airmass) * 0.45;
      float w = 11.0 + 9.0 * h.y;
      vec3 c = vec3(sin(t * w + hp.z), sin(t * w * 1.13 + hp.z + 2.1),
                    sin(t * w * 0.87 + hp.z + 4.2));
      col = max(col * (1.0 + chroma * c), vec3(0.0));
      // and the point itself shivers a little (seeing): under a pixel at
      // the zenith, about one low down
      vec2 jig = vec2(sin(t * (13.0 + 7.0 * h.z) + hp.x), cos(t * (15.0 + 6.0 * h.x) + hp.y));
      gl_Position.xy += jig * amp * 0.8 * uPx;
    }
    gl_PointSize = size;
    vColor = col * flux * 2.4;
  }
`;

const STAR_FRAGMENT = /* glsl */`
  precision highp float;
  varying vec3 vColor;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float g = exp(-dot(d, d) * 14.0);
    gl_FragColor = vec4(vColor * g, 1.0);
  }
`;

// stars.bin (see scripts/sky/bake-stars.cjs) → geometry
const starGeometry = (buffer) => {
  const view = new DataView(buffer);
  const count = buffer.byteLength / 8;
  const eq = new Float32Array(count * 3);
  const star = new Float32Array(count * 2);
  for (let i = 0; i < count; i += 1) {
    const ra = (view.getUint16(i * 8, true) / 65535) * 2 * Math.PI;
    const dec = (view.getInt16(i * 8 + 2, true) / 32767) * (Math.PI / 2);
    eq[i * 3] = Math.cos(dec) * Math.cos(ra);
    eq[i * 3 + 1] = Math.cos(dec) * Math.sin(ra);
    eq[i * 3 + 2] = Math.sin(dec);
    star[i * 2] = view.getInt16(i * 8 + 4, true) / 1000;
    star[i * 2 + 1] = view.getInt16(i * 8 + 6, true);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('aEq', new BufferAttribute(eq, 3));
  geometry.setAttribute('aStar', new BufferAttribute(star, 2));
  // three needs a position attribute to know the count
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
  return geometry;
};

/**
 * Returns { texture, pointsTexture, setOrientation(mat3 array),
 * setSize(w, h, pixelScale), render(time, twinkle), dispose }; render()
 * only redraws when something moved (or the stars twinkle).
 * `onLoad` is called once the catalogue arrives (a still sky must redraw).
 */
export default function createStarField(renderer, {
  view, onLoad = () => {}, base = `${import.meta.env.BASE_URL}sky`,
}) {
  const target = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    format: RGBAFormat,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
    generateMipmaps: false,
  });
  const eqToWorld = new Matrix3();
  const shared = {
    uEqToWorld: { value: eqToWorld },
    uCamFwd: { value: view.fwd },
    uCamRight: { value: view.right },
    uCamUp: { value: view.up },
    uTan: { value: new Vector2(1, 1) },
  };
  const milky = new ShaderMaterial({
    vertexShader: MILKY_VERTEX,
    fragmentShader: MILKY_FRAGMENT,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
    uniforms: {
      ...shared,
      uGalactic: { value: new Matrix3().fromArray(GALACTIC) },
      uRes: { value: new Vector2(1, 1) },
    },
  });
  const starMat = new ShaderMaterial({
    vertexShader: STAR_VERTEX,
    fragmentShader: STAR_FRAGMENT,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    // (overlapping stars add up)
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneFactor,
    uniforms: {
      ...shared,
      uScale: { value: 1 },
      uPx: { value: new Vector2(1, 1) },
      uTime: { value: 0 },
      // how much they twinkle (0 with reduced motion)
      uTwinkle: { value: 1 },
    },
  });
  // the catalogue stars have a texture of their own: they twinkle, so it is
  // redrawn with each sky frame (a few thousand points), while the Milky
  // Way's costlier one is redrawn only when the view or the time moves
  const pointsTarget = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    format: RGBAFormat,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
    generateMipmaps: false,
  });
  const pointsScene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const scene = new Scene();
  const quad = new Mesh(new PlaneGeometry(2, 2), milky);
  quad.renderOrder = 0;
  scene.add(quad);
  let stars = null;
  let dirty = true;

  fetch(`${base}/stars.bin`)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('stars.bin'))))
    .then((buffer) => {
      stars = new Points(starGeometry(buffer), starMat);
      stars.frustumCulled = false;
      pointsScene.add(stars);
      dirty = true;
      onLoad();
    })
    .catch(() => {}); // the Milky Way alone, then

  return {
    // the Milky Way (alpha) and its faint stars (rgb)
    texture: target.texture,
    // the catalogue stars, twinkling
    pointsTexture: pointsTarget.texture,
    get loaded() { return stars !== null; },
    setOrientation(m) {
      eqToWorld.fromArray(m);
      dirty = true;
    },
    setSize(w, h, scale = 1) {
      target.setSize(w, h);
      pointsTarget.setSize(w, h);
      starMat.uniforms.uPx.value.set(2 / w, 2 / h);
      milky.uniforms.uRes.value.set(w, h);
      shared.uTan.value.set(view.tan.x, view.tan.y);
      starMat.uniforms.uScale.value = scale;
      dirty = true;
    },
    // the stars at `time` (seconds), twinkling by `twinkle` (0 to 1; only
    // redrawn each time while it twinkles). Returns true if it redrew.
    render(time = 0, twinkle = 0) {
      const u = starMat.uniforms;
      const moving = twinkle > 0 && stars !== null
        && (u.uTime.value !== time || u.uTwinkle.value !== twinkle);
      if (!dirty && !moving) return false;
      const prev = renderer.getRenderTarget();
      if (dirty) {
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
      }
      u.uTime.value = time;
      u.uTwinkle.value = twinkle;
      // (the renderer's clear colour is black: the stars add onto nothing)
      renderer.setRenderTarget(pointsTarget);
      renderer.clear();
      if (stars) renderer.render(pointsScene, camera);
      renderer.setRenderTarget(prev);
      dirty = false;
      return true;
    },
    dispose() {
      target.dispose();
      pointsTarget.dispose();
      [milky, starMat].forEach((m) => m.dispose());
      quad.geometry.dispose();
      stars?.geometry.dispose();
    },
  };
}
