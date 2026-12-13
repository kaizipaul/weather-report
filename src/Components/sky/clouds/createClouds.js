import {
  HalfFloatType, LinearFilter, Mesh, NoBlending, OrthographicCamera, PlaneGeometry, RGBAFormat,
  RedFormat, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget,
} from 'three';
import createCloudNoise from './noise';
import {
  CLOUD_FRAGMENT, CLOUD_VERTEX, RESOLVE_FRAGMENT, SUNMAP_FRAGMENT, SUNMASK_FRAGMENT,
} from './shaders';

// how finely the clouds are marched, per quality tier (and the share of the
// sky texture's resolution they render at)
// (lite, also: the light march toward the sun in 5 longer steps, not 6,
// over the same reach; 12 fine steps through a cloud's skin, not 16; the
// fog and its shafts in 10 samples, not 16. Fewer than that showed: 8
// fine steps hatched an overcast with fine diagonal lines, 4 light steps
// hardened its contrast)
export const CLOUD_TIERS = {
  lite: {
    steps: 40, scale: 0.4, mask: 192, light: [5, 0.08, 2.3], fine: 12, fog: 10,
  },
  mid: { steps: 56, scale: 0.5, mask: 256 },
  high: { steps: 96, scale: 0.75, mask: 384 },
};

// the clouds' shadow map (sunVisible in shaders.js): its texels across,
// the half-width of ground it covers (km), and how many bands of rows it
// is redrawn in, one a frame (the clouds drift a few metres meanwhile)
// (lite: in twice as many bands, so each frame's share stays small beside
// its smaller march)
export const SUN_MAP = { n: 1024, r: 48, bands: 8 };
export const SUN_MAP_BANDS = { lite: 16 };
// (redrawn whole when the light turns further than this, in radians, or
// the clock jumps more than this, in seconds: the sun handing over to the
// moon, a scrub across the day, a new place)
const REDRAW_TURN = 0.005;
const REDRAW_JUMP = 0.5;

// the shader defines for a tier's inner loops (none: the shader's own)
export const cloudDefines = ({ light, fine, fog } = {}) => ({
  ...(light ? {
    LIGHT_STEPS: light[0], LIGHT_FIRST: light[1].toFixed(3), LIGHT_GROW: light[2].toFixed(3),
  } : {}),
  ...(fine ? { FINE_STEPS: fine } : {}),
  ...(fog ? { FOG_STEPS: fog } : {}),
});

// the sun close-up's half-width, in screen heights
export const MASK_RADIUS = 0.22;

const target = () => new WebGLRenderTarget(1, 1, {
  type: HalfFloatType,
  format: RGBAFormat,
  minFilter: LinearFilter,
  magFilter: LinearFilter,
  depthBuffer: false,
  generateMipmaps: false,
});

/**
 * The volumetric clouds: marched into a small half-float target (rgb light,
 * a transmittance), accumulated over frames. render() returns the latest
 * result for the sky shader to composite. Returns { texture, uniforms,
 * setSize, render(blend), reset, dispose }.
 */
export default function createClouds(renderer, {
  view, light, transmittance, sunDir, moonDir, tier = 'mid', landmark = {}, sunMap: useMap = true,
}) {
  const tierSet = CLOUD_TIERS[tier] || CLOUD_TIERS.mid;
  const { steps, scale, mask: maskSize } = tierSet;
  const bands = SUN_MAP_BANDS[tier] || SUN_MAP.bands;
  const mapDefines = {
    ...cloudDefines(tierSet), SUN_MAP_N: SUN_MAP.n, SUN_MAP_R: SUN_MAP.r.toFixed(1),
  };
  const defines = useMap ? { ...mapDefines, SUN_MAP: 1 } : mapDefines;
  const noise = createCloudNoise(renderer);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new Mesh(new PlaneGeometry(2, 2));
  const scene = new Scene();
  scene.add(quad);

  const current = target();
  let history = target();
  let resolved = target();

  const march = new ShaderMaterial({
    vertexShader: CLOUD_VERTEX,
    fragmentShader: CLOUD_FRAGMENT,
    defines,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
    uniforms: {
      tShape: { value: noise.shape.texture },
      tDetail: { value: noise.detail.texture },
      tLight: { value: light },
      uCamFwd: { value: view.fwd },
      uCamRight: { value: view.right },
      uCamUp: { value: view.up },
      uTan: { value: new Vector2(1, 1) },
      uRes: { value: new Vector2(1, 1) },
      uLightDir: { value: new Vector3(0, 1, 0) },
      uFlashPos: { value: new Vector3(0, 4, -12) },
      uFlash: { value: 0 },
      uTime: { value: 0 },
      uCover: { value: 0 },
      uDark: { value: 0 },
      uStorm: { value: 0 },
      tTransmittance: { value: transmittance },
      uSunDir: { value: sunDir },
      uMoonDir: { value: moonDir },
      uSunLight: { value: 1 },
      uMoonLight: { value: 0 },
      uFlat: { value: 0 },
      uCi: { value: 0 },
      uCc: { value: 0 },
      uCs: { value: 0 },
      uAc: { value: 0 },
      uAs: { value: 0 },
      uWind: { value: 0 },
      uNight: { value: 0 },
      // the city's light pollution (celestial/skyGlow.js)
      uCityGlow: { value: new Vector3(0.8, 0.79, 0.8) },
      uHaze: { value: 1 },
      uFog: { value: 0 },
      uRain: { value: 0 },
      uSnow: { value: 0 },
      uBlow: { value: 0 },
      uBlowRun: { value: 0 },
      uBlowDir: { value: new Vector2(-1, 0) },
      uFrame: { value: 0 },
      uSteps: { value: steps },
      uLand: { value: 0 },
      uHills: { value: 0 },
      uLandSeed: { value: 0 },
      uConifer: { value: 0.15 },
      uMed: { value: 0 },
      uSavanna: { value: 0 },
      uWet: { value: 0.5 },
      // (the landmark's: shared with the sky's, the same objects)
      ...landmark,
    },
  });
  // the sun close-up: a small, sharp window of cloud round the sun, for
  // the crepuscular stripes (see SUNMASK_FRAGMENT)
  const maskTarget = target();
  maskTarget.setSize(maskSize, maskSize);
  const sunMask = new ShaderMaterial({
    vertexShader: CLOUD_VERTEX,
    fragmentShader: SUNMASK_FRAGMENT,
    defines,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
    uniforms: {
      ...march.uniforms,
      uRes: { value: new Vector2(maskSize, maskSize) },
      uMaskC: { value: new Vector2() },
      uMaskR: { value: MASK_RADIUS },
      uAspect: { value: 1 },
    },
  });
  // the shadow map, and the pass that draws it (a band at a time)
  const sunMap = useMap ? new WebGLRenderTarget(SUN_MAP.n, SUN_MAP.n, {
    format: RedFormat,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
    generateMipmaps: false,
  }) : null;
  const mapPass = sunMap ? new ShaderMaterial({
    vertexShader: CLOUD_VERTEX,
    fragmentShader: SUNMAP_FRAGMENT,
    defines: mapDefines,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
    uniforms: march.uniforms,
  }) : null;
  if (sunMap) march.uniforms.tSunMap = { value: sunMap.texture };
  const resolve = new ShaderMaterial({
    vertexShader: CLOUD_VERTEX,
    fragmentShader: RESOLVE_FRAGMENT,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
    uniforms: {
      tCurrent: { value: current.texture },
      tHistory: { value: history.texture },
      uTexel: { value: new Vector2(1, 1) },
      uBlend: { value: 1 },
    },
  });

  let fresh = true;
  let frame = 0;
  const draw = (mat, into) => {
    quad.material = mat;
    renderer.setRenderTarget(into);
    renderer.render(scene, camera);
  };
  // the next band of the shadow map to redraw, and the light and clock it
  // was last drawn whole for
  let band = 0;
  const drawnFor = new Vector3(0, -1, 0);
  let drawnAt = -1e9;
  const drawMap = () => {
    const u = march.uniforms;
    const whole = fresh || drawnFor.angleTo(u.uLightDir.value) > REDRAW_TURN
      || Math.abs(u.uTime.value - drawnAt) > REDRAW_JUMP * bands;
    const rows = SUN_MAP.n / bands;
    if (whole) {
      sunMap.viewport.set(0, 0, SUN_MAP.n, SUN_MAP.n);
      drawnFor.copy(u.uLightDir.value);
      drawnAt = u.uTime.value;
    } else {
      sunMap.viewport.set(0, band * rows, SUN_MAP.n, rows);
      band = (band + 1) % bands;
      // (the clock it is current for: the oldest band's)
      if (band === 0) drawnAt = u.uTime.value;
    }
    draw(mapPass, sunMap);
  };

  const api = {
    // the latest result (it swaps between two targets every frame)
    get texture() { return history.texture; },
    uniforms: march.uniforms,
    setSize(w, h) {
      const cw = Math.max(1, Math.round(w * scale));
      const ch = Math.max(1, Math.round(h * scale));
      [current, history, resolved].forEach((t) => t.setSize(cw, ch));
      march.uniforms.uRes.value.set(cw, ch);
      march.uniforms.uTan.value.set(view.tan.x, view.tan.y);
      resolve.uniforms.uTexel.value.set(1 / cw, 1 / ch);
      fresh = true;
    },
    // one jittered march, blended into the history (`blend` is how much of
    // this frame to take: ~0.2 for a steady sky, 1 to start over)
    render(blend = 0.2) {
      const prev = renderer.getRenderTarget();
      march.uniforms.uFrame.value = frame;
      frame = (frame + 1) % 1024;
      if (sunMap) {
        if (blend >= 1) fresh = true;
        drawMap();
      }
      draw(march, current);
      resolve.uniforms.tHistory.value = history.texture;
      resolve.uniforms.uBlend.value = fresh ? 1 : blend;
      draw(resolve, resolved);
      // the result is next frame's history
      [history, resolved] = [resolved, history];
      fresh = false;
      renderer.setRenderTarget(prev);
      return history.texture;
    },
    // the sun close-up round screen point (x, y) (0–1), at this aspect
    get mask() { return maskTarget.texture; },
    renderMask(x, y, aspect) {
      const prev = renderer.getRenderTarget();
      sunMask.uniforms.uMaskC.value.set(x, y);
      sunMask.uniforms.uAspect.value = aspect;
      draw(sunMask, maskTarget);
      renderer.setRenderTarget(prev);
      return maskTarget.texture;
    },
    reset() { fresh = true; },
    dispose() {
      [current, history, resolved, maskTarget, noise.shape, noise.detail, sunMap]
        .forEach((t) => t && t.dispose());
      [march, resolve, sunMask, mapPass].forEach((m) => m && m.dispose());
      quad.geometry.dispose();
    },
  };
  return api;
}
