import {
  CustomBlending, HalfFloatType, LinearFilter, Mesh, NoBlending, OneFactor, OrthographicCamera,
  PlaneGeometry, RGBAFormat, Scene, ShaderMaterial, Vector2, Vector3,
  WebGLRenderTarget,
} from 'three';
import {
  BLOOM_DOWN_FRAGMENT, BLOOM_UP_FRAGMENT, COMPOSITE_FRAGMENT, FINAL_FRAGMENT, POST_VERTEX,
} from './shaders';
import { identityLut, loadGradeLuts } from './gradeLuts';

const MIPS = 5;
export const GRADE_MODES = { none: 0, fn: 1, lut: 2 };

const target = (type) => new WebGLRenderTarget(1, 1, {
  type,
  format: RGBAFormat,
  minFilter: LinearFilter,
  magFilter: LinearFilter,
  depthBuffer: false,
  generateMipmaps: false,
});

/**
 * The HDR sky's post stack. `hdr` is the target the sky renders into;
 * compose() turns it into the graded `display` target, present() draws that
 * on screen. Returns { hdr, display, uniforms, setSize, compose, present,
 * setGrade, dispose }.
 */
export default function createPost(renderer, { exposure, gradeMode = 'lut' }) {
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new Mesh(new PlaneGeometry(2, 2));
  const scene = new Scene();
  scene.add(quad);

  const hdr = target(HalfFloatType);
  // half float, not 8 bits: the last pass stretches it to the screen, and a
  // slow gradient's 8-bit steps (an overcast) came out as rings; dithering
  // them here put a coarse grain on the sky instead
  const display = target(HalfFloatType);
  const mips = Array.from({ length: MIPS }, () => target(HalfFloatType));

  const material = (fragmentShader, uniforms, extra = {}) => new ShaderMaterial({
    vertexShader: POST_VERTEX,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
    ...extra,
  });
  const down = material(BLOOM_DOWN_FRAGMENT, {
    tSource: { value: null }, uTexel: { value: new Vector2() }, uKaris: { value: 0 },
  });
  // each upsample is added onto the next larger mip
  const up = material(BLOOM_UP_FRAGMENT, {
    tSource: { value: null }, uTexel: { value: new Vector2() }, uRadius: { value: 1 },
  }, {
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, transparent: true,
  });
  const identity = identityLut();
  const composite = material(COMPOSITE_FRAGMENT, {
    tHdr: { value: hdr.texture },
    tBloom: { value: mips[0].texture },
    tExposure: { value: exposure },
    // the smallest bloom mip: only ever downsampled, never added to
    tMeter: { value: mips[MIPS - 1].texture },
    // how far exposure follows the scene from the clear sky's (log space)
    uMeter: { value: 0.5 },
    tLutA: { value: identity },
    tLutB: { value: identity },
    tLutC: { value: identity },
    // bloom: a few percent of the light spread by the lens
    uBloom: { value: 0.045 },
    uExpoMax: { value: 60 },
    uExpoBias: { value: 1 },
    uLutMix: { value: 0 },
    uLutOver: { value: 0 },
    uVignette: { value: 0.22 },
    // the LUTs load after first paint; until then the same grade runs as a
    // function (the bake is verified to match it within 1/255)
    uGradeMode: { value: gradeMode === 'none' ? 0 : 1 },
  }, { blending: NoBlending });
  const final = material(FINAL_FRAGMENT, {
    tSky: { value: display.texture },
    // the stars at full sharpness (set by the sky), how much of a full
    // moon's light is up, and the clock
    tStars: { value: null },
    // and the brighter stars, twinkling, on a texture of their own
    tPoints: { value: null },
    uStars: { value: 0 },
    uMoonWash: { value: 0 },
    // and how much light pollution (0 a dark site, 1 a city)
    uGlow: { value: 1 },
    uTime: { value: 0 },
    uGrain: { value: 0.012 },
    uFilm: { value: 0 },
    uFilmSeed: { value: 0 },
    uFilmPx: { value: 1 },
    uHalftone: { value: 0 },
    uInk: { value: new Vector3(0.075, 0.17, 0.3) },
    uPaper: { value: new Vector3(0.93, 0.89, 0.75) },
    tUiMask: { value: null },
    uUiOn: { value: 0 },
  }, { blending: NoBlending });

  let luts = null;
  if (gradeMode === 'lut') {
    loadGradeLuts().then((loaded) => {
      luts = loaded;
      composite.uniforms.uGradeMode.value = GRADE_MODES.lut;
    }).catch(() => {}); // keep the function grade
  }

  const draw = (mat, into) => {
    quad.material = mat;
    renderer.setRenderTarget(into);
    renderer.render(scene, camera);
  };

  return {
    hdr,
    display,
    uniforms: composite.uniforms,
    film: final.uniforms,
    setSize(w, h) {
      hdr.setSize(w, h);
      display.setSize(w, h);
      mips.forEach((m, i) => {
        const f = 2 ** (i + 1);
        m.setSize(Math.max(1, Math.floor(w / f)), Math.max(1, Math.floor(h / f)));
      });
    },
    // time-of-day LUT pair and overcast amount, from gradeWeights()
    setGrade({
      a, b, mix, overcast,
    }) {
      if (!luts) return;
      const u = composite.uniforms;
      u.tLutA.value = luts[a];
      u.tLutB.value = luts[b];
      u.tLutC.value = luts.overcast;
      u.uLutMix.value = mix;
      u.uLutOver.value = overcast;
    },
    compose() {
      // bloom: down the chain...
      let source = hdr;
      mips.forEach((m, i) => {
        down.uniforms.tSource.value = source.texture;
        down.uniforms.uTexel.value.set(1 / source.width, 1 / source.height);
        down.uniforms.uKaris.value = i === 0 ? 1 : 0;
        draw(down, m);
        source = m;
      });
      // ...and back up, each level adding the blurred one below it
      for (let i = MIPS - 1; i > 0; i -= 1) {
        up.uniforms.tSource.value = mips[i].texture;
        up.uniforms.uTexel.value.set(1 / mips[i].width, 1 / mips[i].height);
        draw(up, mips[i - 1]);
      }
      draw(composite, display);
      renderer.setRenderTarget(null);
    },
    present() {
      quad.material = final;
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    },
    dispose() {
      [hdr, display, ...mips].forEach((t) => t.dispose());
      [down, up, composite, final].forEach((m) => m.dispose());
      identity.dispose();
      if (luts) Object.values(luts).forEach((t) => t.dispose());
      quad.geometry.dispose();
    },
  };
}
