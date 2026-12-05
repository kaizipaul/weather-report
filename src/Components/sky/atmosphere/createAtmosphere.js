import {
  ClampToEdgeWrapping, HalfFloatType, LinearFilter, Mesh, NearestFilter, OrthographicCamera,
  PlaneGeometry, RepeatWrapping, RGBAFormat, Scene, ShaderMaterial, Vector2, Vector3,
  WebGLRenderTarget,
} from 'three';
import {
  EXPOSURE_FRAGMENT, LIGHT_FRAGMENT, LUT_VERTEX, MULTISCATTER_FRAGMENT, SKYVIEW_FRAGMENT,
  TRANSMITTANCE_FRAGMENT,
} from './shaders';

const SIZES = {
  transmittance: [256, 64],
  multiScatter: [32, 32],
  skyView: [200, 120],
};

// Rendering to half-float textures is what the LUTs need; most GPUs have it
// (WebGL2 + EXT_color_buffer_float), some mid-range Android ones do not.
export const canRenderAtmosphere = (renderer) => renderer.capabilities.isWebGL2
  && (renderer.extensions.has('EXT_color_buffer_float')
    || renderer.extensions.has('EXT_color_buffer_half_float'));

const target = ([w, h], wrapS = ClampToEdgeWrapping, filter = LinearFilter) => {
  const t = new WebGLRenderTarget(w, h, {
    type: HalfFloatType,
    format: RGBAFormat,
    minFilter: filter,
    magFilter: filter,
    depthBuffer: false,
    generateMipmaps: false,
  });
  t.texture.wrapS = wrapS;
  t.texture.wrapT = ClampToEdgeWrapping;
  return t;
};

/**
 * The atmosphere's lookup tables, rebuilt only when what they depend on
 * changes: transmittance and multi-scattering when the haze changes, the
 * sky-view tables when the sun, moon or haze move, the exposure and shared
 * light with them. Returns { textures, update({ sunDir, moonDir, camFwd,
 * sunLight, moonLight, haze }), dispose }.
 */
export default function createAtmosphere(renderer) {
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new Mesh(new PlaneGeometry(2, 2));
  const scene = new Scene();
  scene.add(quad);

  const haze = { value: 1 };
  const transmittance = target(SIZES.transmittance);
  const multiScatter = target(SIZES.multiScatter);
  const skySun = target(SIZES.skyView, RepeatWrapping);
  const skyMoon = target(SIZES.skyView, RepeatWrapping);
  const exposure = target([1, 1], ClampToEdgeWrapping, NearestFilter);
  const light = target([4, 1], ClampToEdgeWrapping, NearestFilter);

  const material = (fragmentShader, uniforms) => new ShaderMaterial({
    vertexShader: LUT_VERTEX,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
    uniforms: { uHaze: haze, ...uniforms },
  });
  const transMat = material(TRANSMITTANCE_FRAGMENT, {
    uSize: { value: new Vector2(...SIZES.transmittance) },
  });
  const multiMat = material(MULTISCATTER_FRAGMENT, {
    uSize: { value: new Vector2(...SIZES.multiScatter) },
    tTransmittance: { value: transmittance.texture },
  });
  const skyMat = material(SKYVIEW_FRAGMENT, {
    uSize: { value: new Vector2(...SIZES.skyView) },
    uLightDir: { value: new Vector3(0, 1, 0) },
    tTransmittance: { value: transmittance.texture },
    tMultiScatter: { value: multiScatter.texture },
  });
  const expoMat = material(EXPOSURE_FRAGMENT, {
    tSkySun: { value: skySun.texture },
    tSkyMoon: { value: skyMoon.texture },
    uSunDir: { value: new Vector3(0, 1, 0) },
    uMoonDir: { value: new Vector3(0, 1, 0) },
    uSunLight: { value: 1 },
    uMoonLight: { value: 0 },
    // night sky floor (airglow, starlight) so exposure never chases zero
    uFloor: { value: 2e-5 },
  });

  const lightMat = material(LIGHT_FRAGMENT, {
    tTransmittance: { value: transmittance.texture },
    tSkySun: { value: skySun.texture },
    tSkyMoon: { value: skyMoon.texture },
    uSunDir: { value: new Vector3(0, 1, 0) },
    uMoonDir: { value: new Vector3(0, 1, 0) },
    uCamFwd: { value: new Vector3(0, 0, -1) },
    uSunLight: { value: 1 },
    uMoonLight: { value: 0 },
  });

  const draw = (mat, into) => {
    quad.material = mat;
    renderer.setRenderTarget(into);
    renderer.render(scene, camera);
  };

  let lastHaze = -1;
  const lastSun = new Vector3(9, 9, 9);
  const lastMoon = new Vector3(9, 9, 9);
  let lastMoonLight = -1;
  const lastFwd = new Vector3(9, 9, 9);

  return {
    textures: {
      transmittance: transmittance.texture,
      skySun: skySun.texture,
      skyMoon: skyMoon.texture,
      exposure: exposure.texture,
      light: light.texture,
    },
    // returns true if anything was redrawn
    update({
      sunDir, moonDir, camFwd, sunLight = 1, moonLight = 0, haze: h = 1,
    }) {
      const prev = renderer.getRenderTarget();
      const hazeMoved = Math.abs(h - lastHaze) > 0.005;
      const sunMoved = hazeMoved || sunDir.distanceToSquared(lastSun) > 1e-7;
      const moonMoved = hazeMoved || moonDir.distanceToSquared(lastMoon) > 1e-7
        || Math.abs(moonLight - lastMoonLight) > 1e-9;
      const turned = camFwd.distanceToSquared(lastFwd) > 1e-7;
      if (!sunMoved && !moonMoved && !turned) return false;
      haze.value = h;
      if (hazeMoved) {
        draw(transMat, transmittance);
        draw(multiMat, multiScatter);
        lastHaze = h;
      }
      if (sunMoved) {
        skyMat.uniforms.uLightDir.value.copy(sunDir);
        draw(skyMat, skySun);
        lastSun.copy(sunDir);
      }
      if (moonMoved) {
        skyMat.uniforms.uLightDir.value.copy(moonDir);
        draw(skyMat, skyMoon);
        lastMoon.copy(moonDir);
        lastMoonLight = moonLight;
      }
      expoMat.uniforms.uSunDir.value.copy(sunDir);
      expoMat.uniforms.uMoonDir.value.copy(moonDir);
      expoMat.uniforms.uSunLight.value = sunLight;
      expoMat.uniforms.uMoonLight.value = moonLight;
      draw(expoMat, exposure);
      const lu = lightMat.uniforms;
      lu.uSunDir.value.copy(sunDir);
      lu.uMoonDir.value.copy(moonDir);
      lu.uCamFwd.value.copy(camFwd);
      lu.uSunLight.value = sunLight;
      lu.uMoonLight.value = moonLight;
      draw(lightMat, light);
      lastFwd.copy(camFwd);
      renderer.setRenderTarget(prev);
      return true;
    },
    dispose() {
      [transmittance, multiScatter, skySun, skyMoon, exposure, light].forEach((t) => t.dispose());
      [transMat, multiMat, skyMat, expoMat, lightMat].forEach((m) => m.dispose());
      quad.geometry.dispose();
    },
  };
}
