import {
  LinearFilter, Mesh, OrthographicCamera, PlaneGeometry, RepeatWrapping, RGBAFormat, Scene,
  ShaderMaterial, UnsignedByteType, WebGL3DRenderTarget,
} from 'three';

// The two tiling 3D noise textures the clouds are carved from (after
// Schneider, "The Real-Time Volumetric Cloudscapes of Horizon Zero Dawn",
// SIGGRAPH 2015), generated on the GPU one slice at a time at start-up:
//   shape  64³: R Perlin-Worley (billowy lumps), GBA Worley at 3 rising
//          frequencies (the fbm that erodes them)
//   detail 32³: RGB Worley at 3 frequencies, for wispy edges
// About 100 draw calls of small quads: a few milliseconds, once.

const NOISE_VERTEX = /* glsl */`
  void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const NOISE_FRAGMENT = /* glsl */`
  precision highp float;
  uniform float uZ, uSize;
  uniform int uKind;   // 0 shape, 1 detail

  vec3 hash3(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
  }

  // Worley (cellular) noise that tiles every 'period' cells: 1 at feature
  // points, falling to 0 between them (inverted, so it reads as lumps)
  float worley(vec3 p, float period) {
    p *= period;
    vec3 id = floor(p), f = fract(p);
    float d = 1.0;
    for (int z = -1; z <= 1; z++)
    for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec3 o = vec3(x, y, z);
      vec3 cell = mod(id + o, period);
      vec3 r = o + hash3(cell) - f;
      d = min(d, dot(r, r));
    }
    return 1.0 - sqrt(d);
  }

  // gradient noise tiling every 'period' cells
  float perlin(vec3 p, float period) {
    p *= period;
    vec3 i = floor(p), f = fract(p);
    vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float n[8];
    for (int k = 0; k < 8; k++) {
      vec3 o = vec3(k & 1, (k >> 1) & 1, (k >> 2) & 1);
      vec3 g = hash3(mod(i + o, period)) * 2.0 - 1.0;
      n[k] = dot(normalize(g), f - o);
    }
    return mix(mix(mix(n[0], n[1], u.x), mix(n[2], n[3], u.x), u.y),
               mix(mix(n[4], n[5], u.x), mix(n[6], n[7], u.x), u.y), u.z) * 0.5 + 0.5;
  }

  float perlinFbm(vec3 p, float period) {
    return perlin(p, period) * 0.5 + perlin(p, period * 2.0) * 0.25
         + perlin(p, period * 4.0) * 0.125 + perlin(p, period * 8.0) * 0.0625;
  }
  float worleyFbm(vec3 p, float period) {
    return worley(p, period) * 0.625 + worley(p, period * 2.0) * 0.25
         + worley(p, period * 4.0) * 0.125;
  }
  float remap(float v, float a, float b, float c, float d) {
    return c + (v - a) / (b - a) * (d - c);
  }

  void main() {
    vec3 p = vec3(gl_FragCoord.xy / uSize, uZ);
    if (uKind == 0) {
      float w = worleyFbm(p, 4.0);
      float pw = remap(perlinFbm(p, 4.0), 0.0, 1.0, w, 1.0);  // Perlin-Worley
      gl_FragColor = vec4(clamp(pw, 0.0, 1.0), worleyFbm(p, 4.0), worleyFbm(p, 8.0),
                          worleyFbm(p, 16.0));
    } else {
      gl_FragColor = vec4(worleyFbm(p, 2.0), worleyFbm(p, 4.0), worleyFbm(p, 8.0), 1.0);
    }
  }
`;

const volume = (size) => {
  const t = new WebGL3DRenderTarget(size, size, size, {
    format: RGBAFormat,
    type: UnsignedByteType,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
    generateMipmaps: false,
  });
  t.texture.wrapS = RepeatWrapping;
  t.texture.wrapT = RepeatWrapping;
  t.texture.wrapR = RepeatWrapping;
  return t;
};

export const SHAPE_SIZE = 64;
export const DETAIL_SIZE = 32;

// returns { shape, detail } 3D render targets (dispose them when done)
export default function createCloudNoise(renderer) {
  const material = new ShaderMaterial({
    vertexShader: NOISE_VERTEX,
    fragmentShader: NOISE_FRAGMENT,
    depthTest: false,
    depthWrite: false,
    uniforms: { uZ: { value: 0 }, uSize: { value: 1 }, uKind: { value: 0 } },
  });
  const scene = new Scene();
  const quad = new Mesh(new PlaneGeometry(2, 2), material);
  scene.add(quad);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const prev = renderer.getRenderTarget();

  const fill = (target, size, kind) => {
    material.uniforms.uSize.value = size;
    material.uniforms.uKind.value = kind;
    for (let z = 0; z < size; z += 1) {
      material.uniforms.uZ.value = (z + 0.5) / size;
      renderer.setRenderTarget(target, z);
      renderer.render(scene, camera);
    }
  };
  const shape = volume(SHAPE_SIZE);
  const detail = volume(DETAIL_SIZE);
  fill(shape, SHAPE_SIZE, 0);
  fill(detail, DETAIL_SIZE, 1);

  renderer.setRenderTarget(prev);
  material.dispose();
  quad.geometry.dispose();
  return { shape, detail };
}
