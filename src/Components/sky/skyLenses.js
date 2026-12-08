import {
  FramebufferTexture, HalfFloatType, LinearFilter, Mesh, NoBlending, NormalBlending,
  OrthographicCamera,
  PlaneGeometry, Scene, ShaderMaterial, Vector2, Vector4, WebGLRenderTarget,
} from 'three';

// The sky's glass lenses (see lenses.js for why they are drawn here).
// Once a frame is finished (sky, rain, the drops on the window) it is
// copied to a texture in one GPU blit, and a small, blurred copy is made
// of that for frost. Each panel then gets one quad over its box, which
// samples the copy: magnified toward its centre (zoom), bent near its
// rounded edge so the world beyond the rim is pulled in (bend), the three
// colours bent by slightly different amounts there (dispersion), softened
// (frost), and lit by a hairline and a faint sheen on the curve, brighter
// along the top left. No copy of the page per panel and no SVG filter.

// How each setting's levels read, on glisse's own scales (the values
// fullScreen.css gives it), so either engine looks alike at one setting.
// Bend is [strength, depth]: the curved rim is `depth` of the panel's
// shorter side wide, and bends the world in by up to `strength` × PULL
// of that width. Dispersion splits the colours by a share of the bend.
const LEVEL = {
  bend: {
    off: [0, 0], min: [1, 0.15], medium: [1.7, 0.22], max: [2.2, 0.32],
  },
  zoom: {
    off: 1, min: 1.04, medium: 1.12, max: 1.25,
  },
  dispersion: {
    off: 0, min: 0.6, medium: 1.4, max: 2.2,
  },
  frost: {
    off: 0, min: 0.3, medium: 0.65, max: 1,
  },
};
const PULL = 0.4;
const SPLIT = 0.07;
// the frost copy's size, as a share of the screen's
const SOFT_SCALE = 0.25;

const VERTEX = /* glsl */`
  uniform vec4 uRect;  // x, y (from the bottom), w, h in buffer pixels
  uniform vec2 uRes;
  void main() {
    vec2 px = uRect.xy + (position.xy * 0.5 + 0.5) * uRect.zw;
    gl_Position = vec4(px / uRes * 2.0 - 1.0, 0.0, 1.0);
  }
`;

// ±1 step of 8-bit colour, triangular, from an integer hash, at the
// screen's own pixels: the lens is drawn in 8 bits, and undithered the
// steps of a slow gradient (an overcast) show as bands across the glass
const DITHER_GLSL = /* glsl */`
  float hash12(vec2 p, uint salt) {
    uvec2 q = uvec2(ivec2(floor(p))) * uvec2(1597334673u, 3812015801u) + salt;
    uint n = (q.x ^ q.y) * 1597334673u;
    n ^= n >> 16u;
    n *= 2246822519u;
    n ^= n >> 13u;
    return float(n) * (1.0 / 4294967295.0);
  }
  float dither8(vec2 p) { return (hash12(p, 7919u) - hash12(p, 104729u)) / 255.0; }
`;

const LENS_FRAGMENT = /* glsl */`
  precision highp float;
  uniform sampler2D tFrame, tSoft;
  uniform vec4 uRect;
  uniform vec2 uRes;
  uniform float uRadius, uBevel, uBend, uZoom, uDisp, uFrost, uDpr;
  uniform vec4 uTint;
  ${DITHER_GLSL}
  uniform float uAlpha;

  vec3 look(vec2 px) {
    vec2 uv = clamp(px / uRes, vec2(0.0), vec2(1.0));
    vec3 sharp = texture2D(tFrame, uv).rgb;
    vec3 soft = texture2D(tSoft, uv).rgb;
    return mix(sharp, soft, uFrost);
  }

  void main() {
    vec2 p = gl_FragCoord.xy;
    vec2 hb = uRect.zw * 0.5;
    vec2 c = uRect.xy + hb;
    vec2 s = sign(p - c);
    // the rounded box: signed distance (negative inside) and its normal
    vec2 q = abs(p - c) - (hb - uRadius);
    float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRadius;
    float depth = max(0.0, -sd);
    float bevel = min(uBevel, min(hb.x, hb.y));
    // The bend's direction comes from the box with its corners rounded at
    // least a bevel's width (the plain box's direction flips along each
    // corner's diagonal, which shows as a crease); how far it bends comes
    // from the real edge, so it follows the panel's own corner and dies
    // away a bevel's width in (the rounder box's own edge cuts inside the
    // corner, where everything would bend at full strength: a bulge).
    float rr = min(max(uRadius, bevel), min(hb.x, hb.y));
    vec2 qr = abs(p - c) - (hb - rr);
    vec2 n = (qr.x > 0.0 || qr.y > 0.0)
      ? normalize(max(qr, 0.0)) * s
      : (qr.x > qr.y ? vec2(s.x, 0.0) : vec2(0.0, s.y));
    // 1 at the rim, easing to 0 a bevel's width in
    float rim = clamp(1.0 - depth / bevel, 0.0, 1.0);
    float curve = rim * rim;

    // zoom toward the centre, then pull in the world beyond the rim
    vec2 pull = n * curve * bevel * uBend;
    vec2 at = c + (p - c) / uZoom + pull;
    vec2 split = pull * uDisp;
    vec3 col = vec3(
      look(at + split).r,
      look(at).g,
      look(at - split).b
    );

    // glass lifts the colour a little (as glisse's saturate(1.5) does)
    col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, 1.5);

    // the glass's tint, over what shows through (as the panel's CSS
    // background would lie over it)
    col = mix(col, uTint.rgb, uTint.a);

    // a hairline of light round the rim, brighter where it faces the top left
    float line = smoothstep(1.4 * uDpr, 0.0, depth);
    float facing = 0.5 + 0.5 * dot(n, normalize(vec2(-0.6, 0.8)));
    col += line * mix(0.04, 0.16, facing);
    // and the curved rim catches a little light, as much as it bends
    col += pow(curve, 3.0) * facing * 0.05 * uBend / ${(PULL * 2.2).toFixed(3)};

    // antialiased edge
    float cover = clamp(0.5 - sd, 0.0, 1.0);
    gl_FragColor = vec4(col + dither8(gl_FragCoord.xy), cover * uAlpha);
  }
`;

const BLUR_VERTEX = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const BLUR_FRAGMENT = /* glsl */`
  precision highp float;
  uniform sampler2D tFrame;
  uniform vec2 uTexel;
  varying vec2 vUv;
  void main() {
    vec3 c = vec3(0.0);
    float w = 0.0;
    for (int y = -2; y <= 2; y++)
    for (int x = -2; x <= 2; x++) {
      float k = exp(-float(x * x + y * y) / 4.0);
      c += texture2D(tFrame, vUv + vec2(x, y) * uTexel).rgb * k;
      w += k;
    }
    gl_FragColor = vec4(c / w, 1.0);
  }
`;

export default function createSkyLenses(renderer) {
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const size = new Vector2();
  let frame = null;
  // half float where the GPU can draw it: an 8-bit copy this small,
  // magnified, rings in an overcast
  const ext = renderer.extensions;
  const soft = new WebGLRenderTarget(1, 1, {
    ...(ext.has('EXT_color_buffer_half_float') || ext.has('EXT_color_buffer_float')
      ? { type: HalfFloatType } : {}),
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
  });

  const lens = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: LENS_FRAGMENT,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: NormalBlending,
    uniforms: {
      tFrame: { value: null },
      tSoft: { value: soft.texture },
      uRect: { value: new Vector4() },
      uRes: { value: new Vector2(1, 1) },
      uRadius: { value: 0 },
      uBevel: { value: 1 },
      uBend: { value: 0 },
      uZoom: { value: 1 },
      uDisp: { value: 0 },
      uFrost: { value: 0 },
      uDpr: { value: 1 },
      uTint: { value: new Vector4(0.43, 0.43, 0.43, 0.28) },
      uAlpha: { value: 1 },
    },
  });
  const lensScene = new Scene();
  const quad = new Mesh(new PlaneGeometry(2, 2), lens);
  quad.frustumCulled = false;
  lensScene.add(quad);

  const blur = new ShaderMaterial({
    vertexShader: BLUR_VERTEX,
    fragmentShader: BLUR_FRAGMENT,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
    uniforms: { tFrame: { value: null }, uTexel: { value: new Vector2() } },
  });
  const blurScene = new Scene();
  const blurQuad = new Mesh(new PlaneGeometry(2, 2), blur);
  blurQuad.frustumCulled = false;
  blurScene.add(blurQuad);

  const fit = () => {
    renderer.getDrawingBufferSize(size);
    const w = Math.max(1, Math.floor(size.x));
    const h = Math.max(1, Math.floor(size.y));
    if (frame && frame.image.width === w && frame.image.height === h) return;
    frame?.dispose();
    frame = new FramebufferTexture(w, h);
    frame.minFilter = LinearFilter;
    frame.magFilter = LinearFilter;
    const sw = Math.max(1, Math.round(w * SOFT_SCALE));
    const sh = Math.max(1, Math.round(h * SOFT_SCALE));
    soft.setSize(sw, sh);
    lens.uniforms.tFrame.value = frame;
    lens.uniforms.uRes.value.set(w, h);
    blur.uniforms.tFrame.value = frame;
    blur.uniforms.uTexel.value.set(1 / sw, 1 / sh);
  };

  return {
    // `list` from readLenses (CSS pixels from the canvas's top left),
    // `look` the levels, `cssHeight` the canvas's height in CSS pixels.
    // Draws over what is on screen now.
    draw(list, look, cssHeight) {
      if (!list.length) return;
      fit();
      const dpr = renderer.getPixelRatio();
      const u = lens.uniforms;
      const [strength, depth] = LEVEL.bend[look.bend] ?? LEVEL.bend.medium;
      u.uBend.value = strength * PULL;
      u.uZoom.value = LEVEL.zoom[look.zoom] ?? LEVEL.zoom.medium;
      u.uDisp.value = (LEVEL.dispersion[look.dispersion] ?? LEVEL.dispersion.medium) * SPLIT;
      u.uFrost.value = LEVEL.frost[look.frost] ?? LEVEL.frost.min;
      u.uDpr.value = dpr;

      renderer.setRenderTarget(null);
      renderer.copyFramebufferToTexture(frame);
      if (u.uFrost.value > 0) {
        renderer.setRenderTarget(soft);
        renderer.render(blurScene, camera);
        renderer.setRenderTarget(null);
      }
      list.forEach(({
        x, y, w, h, r, tint, alpha = 1,
      }) => {
        u.uRect.value.set(x * dpr, (cssHeight - y - h) * dpr, w * dpr, h * dpr);
        u.uRadius.value = r * dpr;
        u.uTint.value.set(...tint);
        u.uAlpha.value = alpha;
        u.uBevel.value = Math.max(1, depth * Math.min(w, h) * dpr);
        renderer.render(lensScene, camera);
      });
    },
    dispose() {
      frame?.dispose();
      soft.dispose();
      lens.dispose();
      blur.dispose();
      quad.geometry.dispose();
      blurQuad.geometry.dispose();
    },
  };
}
