import {
  HalfFloatType, LinearFilter, Mesh, NoBlending, NormalBlending, OrthographicCamera,
  PlaneGeometry, RGBAFormat, Scene, ShaderMaterial, Vector2, WebGLRenderTarget,
} from 'three';

// Rain on the glass: the screen is a window. Condensation fogs it (how
// heavily follows the air's humidity and temperature, see glassFog.js),
// so the world behind is soft, pale and grey. Beads of several sizes land,
// sit and slowly evaporate, each clearing a little ring of fog round it;
// bigger drops run down in stop-start jerks, wiping a clear track through
// the fog that stays beaded with droplets. Every drop is a lens: a sharp,
// flipped, magnified view of the world behind, a thin dark rim where the
// light bends away, a focused bright crescent low inside it and a pin of
// light from the sky above. Drawn last, at full resolution; procedural
// (hashed cells), nothing stored.

const VERTEX = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

// the world behind, softened as fogged glass shows it (a small, blurred
// copy of the sky, scaled up smoothly)
const BLUR_FRAGMENT = /* glsl */`
  precision highp float;
  uniform sampler2D tSky;
  uniform vec2 uTexel;
  varying vec2 vUv;
  void main() {
    vec3 c = vec3(0.0);
    float w = 0.0;
    for (int y = -3; y <= 3; y++)
    for (int x = -3; x <= 3; x++) {
      float k = exp(-float(x * x + y * y) / 6.0);
      c += texture2D(tSky, vUv + vec2(x, y) * uTexel).rgb * k;
      w += k;
    }
    gl_FragColor = vec4(c / w, 1.0);
  }
`;

const FRAGMENT = /* glsl */`
  precision highp float;
  uniform sampler2D tSky, tBlur;
  uniform float uTime, uRain, uFog, uAspect, uHeight, uNight;
  varying vec2 vUv;

  // hashes without sine (after Dave Hoskins), steady across GPUs
  vec3 hash32(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yxz + 33.33);
    return fract((q.xxy + q.yzz) * q.zyx);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash32(i).x, hash32(i + vec2(1.0, 0.0)).x, f.x),
               mix(hash32(i + vec2(0.0, 1.0)).x, hash32(i + vec2(1.0)).x, f.x), f.y);
  }

  // the city at night behind the glass: windows, street lamps and car
  // lights, low in the view and scattered, as out-of-focus discs (soft,
  // the bokeh a camera focused on the glass sees) or, through a drop's
  // lens, sharp points. Warm white, some amber, the odd red or green
  vec3 cityLights(vec2 uv, float soft) {
    vec3 sum = vec3(0.0);
    vec2 p = vec2(uv.x * uAspect, uv.y);
    for (int k = 0; k < 2; k++) {
      float cell = k == 0 ? 0.075 : 0.045;
      vec2 g = p / cell + float(k) * 7.3;
      vec2 id = floor(g);
      for (int j = -1; j <= 1; j++)
      for (int i = -1; i <= 1; i++) {
        vec2 c = id + vec2(i, j);
        vec3 r = hash32(c + float(k) * 31.7);
        vec2 at = (c + 0.2 + 0.6 * r.xy - float(k) * 7.3) * cell;
        // (low in the view: the city along the horizon and below)
        float low = smoothstep(0.62, 0.38, at.y);
        if (r.z > 0.3 * low) continue;
        vec3 h = hash32(c + 91.3);
        vec3 tint = h.x < 0.55 ? vec3(1.0, 0.86, 0.68)
                  : h.x < 0.8 ? vec3(1.0, 0.62, 0.3)
                  : h.x < 0.9 ? vec3(1.0, 0.25, 0.2) : vec3(0.45, 1.0, 0.6);
        float rad = mix(0.008, 0.024, h.y * h.y) * mix(0.2, 1.0, soft);
        float d = length(p - at);
        // (a bokeh disc: flat, with a slightly brighter rim; a point: a
        // tight core)
        float disc = soft > 0.5
          ? smoothstep(rad, rad * 0.55, d) * (0.8 + 0.2 * smoothstep(rad * 0.3, rad * 0.8, d))
          : exp(-d * d / (rad * rad * 0.15));
        sum += tint * disc * mix(0.15, 0.7, h.z * h.z);
      }
    }
    return sum;
  }

  // one drop, as the shading needs it: where across it (xy, -1..1), how
  // much of the pixel it covers (z), and how much fog it has cleared (w)
  // (and its radius in pixels, and the wet edge of a wiped track)
  struct Drop { vec2 n; float cover; float clear; float px; float edge; };

  void keep(inout Drop best, Drop d) {
    if (d.cover > best.cover) { best.n = d.n; best.cover = d.cover; best.px = d.px; }
    best.clear = max(best.clear, d.clear);
    best.edge = max(best.edge, d.edge);
  }

  // one layer of beads in cells "cell" screen heights across: each cell
  // may hold one, which lands at a random moment, sits and evaporates
  Drop beads(vec2 p, float cell, float rate, float density, float seed) {
    Drop o = Drop(vec2(0.0), 0.0, 0.0, 0.0, 0.0);
    vec2 g = p / cell;
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    vec3 r = hash32(id + seed);
    vec3 r2 = hash32(id + seed + 17.31);
    float cyc = uTime * rate + r.z * 9.0;
    float life = fract(cyc);
    vec3 rc = hash32(id + seed + floor(cyc) * 3.17);
    if (rc.x > density) return o;
    vec2 c = (rc.yz - 0.5) * 0.5;
    float rad = mix(0.1, 0.3, r2.x * r2.x) * smoothstep(0.0, 0.02, life) * (1.0 - life * 0.6);
    vec2 d = f - c;
    // (sitting on vertical glass: a flatter top, fuller below, never round)
    d.y *= d.y > 0.0 ? 1.12 : 0.94;
    float a = atan(d.y, d.x);
    rad *= 1.0 + 0.08 * sin(a * 2.0 + r2.z * 6.3) + 0.05 * sin(a * 3.0 + r.x * 6.3);
    float dist = length(d);
    float fade = smoothstep(1.0, 0.85, life);
    // (edge antialiased over about a pixel)
    // (about a pixel; capped, or the jump at a cell's edge draws a line)
    float aa = min(fwidth(dist), 0.05);
    o.cover = smoothstep(rad + aa, rad - aa, dist) * fade;
    o.n = d / max(rad, 1e-4);
    o.px = rad * cell * uHeight;
    // a drop gathers the mist round it as it grows
    o.clear = smoothstep(rad * 2.0, rad * 1.15, dist) * fade;
    return o;
  }

  // drops running down columns w wide and hgt tall (screen heights), a few
  // of them holding a drop that slides down its cell in jerks, wiping a
  // clear, beaded track through the fog behind it
  Drop runners(vec2 p, float w, float hgt, float seed) {
    Drop o = Drop(vec2(0.0), 0.0, 0.0, 0.0, 0.0);
    vec2 g = vec2(p.x / w, p.y / hgt);
    vec2 id = floor(g);
    vec2 f = fract(g);
    vec3 r = hash32(id + seed);
    if (r.x > 0.15 + uRain * 0.6) return o;
    // stop-start: the speed varies with a wobble that never runs backward
    float speed = mix(0.06, 0.16, r.y);
    float ph = uTime * speed + r.z * 5.0;
    float ph2 = ph - 0.045 * sin(ph * 14.0 + r.x * 30.0);
    float y = 1.0 - fract(ph2);
    float aspect = hgt / w;
    // its path wanders a little as it meets dry glass
    float pathX = 0.5 + 0.16 * sin(f.y * 9.0 + r.y * 40.0) * (0.4 + r.z);
    float x = 0.5 + 0.16 * sin(y * 9.0 + r.y * 40.0) * (0.4 + r.z);
    float rad = mix(0.2, 0.3, r.y);
    vec2 d = vec2(f.x - x, (f.y - y) * aspect);
    // (a round head below; above, it draws out where it pulls free)
    d.y *= d.y > 0.0 ? 0.62 : 1.08;
    d.x *= 1.0 + 0.25 * smoothstep(0.0, -rad, d.y);   // flatter, wider foot
    float dist = length(d);
    float alive = smoothstep(0.98, 0.9, y) * smoothstep(0.0, 0.05, y);
    float aa = min(fwidth(dist), 0.05);
    o.cover = smoothstep(rad + aa, rad - aa, dist) * alive;
    o.n = d / rad;
    o.px = rad * w * uHeight;
    o.clear = smoothstep(rad * 1.8, rad * 1.05, dist) * alive;
    // the track above it: wiped clear, narrowing and misting over again
    // the further back it is
    float above = f.y - y;
    float back = smoothstep(1.0 - y, 0.0, above);
    float off = abs(f.x - pathX);
    float track = smoothstep(rad * 1.25, rad * 0.95, off) * step(0.0, above);
    o.clear = max(o.clear, track * back * alive);
    // (its wet borders: a thin line where the film meets the mist)
    o.edge = smoothstep(rad * 0.18, 0.0, abs(off - rad * 1.12)) * step(0.0, above) * back * alive;
    // beaded with droplets left behind, smaller further back
    float n = aspect * 3.0;
    float ty = fract(f.y * n);
    vec3 tr = hash32(vec2(id.x, floor(f.y * n)) + seed);
    vec2 td = vec2(f.x - pathX + (tr.x - 0.5) * rad * 0.6, (ty - 0.5) * aspect / n);
    float trad = rad * mix(0.18, 0.42, tr.y) * back * step(0.35, tr.z);
    float taa = min(fwidth(length(td)), 0.05);
    float tm = smoothstep(trad + taa, trad - taa, length(td)) * track * alive;
    if (tm > o.cover) { o.n = td / max(trad, 1e-4); o.cover = tm; o.px = trad * w * uHeight; }
    return o;
  }

  void main() {
    vec2 p = vec2(vUv.x * uAspect, vUv.y);
    // the header (city, temperature) sits over the top of the screen: fewer,
    // smaller drops and lighter mist there, so it reads cleanly
    float header = smoothstep(0.55, 0.72, vUv.y);
    Drop best = Drop(vec2(0.0), 0.0, 0.0, 0.0, 0.0);
    if (uRain > 0.01) {
      Drop run = runners(p, 0.07, 0.42, 3.0);
      Drop run2 = runners(p + vec2(0.031, 0.17), 0.09, 0.55, 11.0);
      run.cover *= 1.0 - 0.85 * header;
      run2.cover *= 1.0 - 0.85 * header;
      float wiped = max(run.clear, run2.clear);
      Drop b;
      b = beads(p, 0.011, 0.09, 0.3 + uRain * 0.6, 23.0); b.cover *= 1.0 - wiped; keep(best, b);
      b = beads(p, 0.024, 0.06, uRain * 0.85, 7.0); b.cover *= 1.0 - wiped; keep(best, b);
      b = beads(p, 0.055, 0.035, uRain * 0.7 * (1.0 - 0.75 * header), 1.0);
      b.cover *= 1.0 - wiped; keep(best, b);
      keep(best, run);
      keep(best, run2);
    }

    // ---- the fog on the glass: the world behind softened, paler and
    // greyer, uneven (thicker low down, in patches, with a fine grain).
    // (light fog is a faint veil; only near-saturated air turns it milky)
    float f = uFog * uFog * (3.0 - 2.0 * uFog);
    float patchy = 0.75 + 0.5 * noise(p * 3.0 + 7.0) - 0.15 * vUv.y;
    float grain = 0.9 + 0.2 * noise(p * 140.0);
    float mist = clamp(f * patchy * grain, 0.0, 1.0) * (1.0 - best.clear) * (1.0 - 0.35 * header);
    vec3 soft = texture2D(tBlur, vUv).rgb;
    float l = dot(soft, vec3(0.2126, 0.7152, 0.0722));
    // (at night the mist is dark and cool, lit by the city's lights)
    vec3 bokeh = uNight > 0.01 ? cityLights(vUv, 1.0) * uNight : vec3(0.0);
    vec3 above = texture2D(tBlur, vec2(0.5, 0.92)).rgb;
    // (the mist's droplets scatter the bright sky above into it; at night
    // it keeps a little of its own glow rather than going murky)
    vec3 milk = vec3(l) * 1.08 + above * 0.22 + 0.03 * (1.0 - uNight);
    milk = mix(milk, vec3(l) * vec3(0.85, 0.92, 1.08) + 0.006, uNight);
    vec3 fogCol = mix(soft, milk, 0.35 + 0.45 * f);
    // the lights glow through the mist as soft discs
    fogCol += bokeh * mix(0.4, 0.22, f);
    float fogA = mist * 0.95;
    // the wet borders of a wiped track, a shade darker than the mist
    fogA = max(fogA, best.edge * f * 0.6);
    fogCol *= 1.0 - 0.18 * best.edge;

    // ---- the drops: lenses onto the sharp world behind
    vec3 dropCol = vec3(0.0);
    float a = best.cover;
    if (a > 0.003) {
      vec2 n = best.n;
      float r = min(length(n), 1.0);
      float z = sqrt(1.0 - r * r);
      vec3 sky = texture2D(tSky, vec2(0.5, 0.95)).rgb;
      // a lens gathers light from all round it, not just straight behind:
      // the blurred surroundings, so a drop never goes darker than the
      // glass it sits on (at night, when the sky above is near black,
      // that light is most of what makes it read as water, not ink)
      vec3 around = texture2D(tBlur, vUv).rgb;
      vec3 lit = max(sky, around * mix(1.0, 1.6, uNight));
      // a wide view of the world behind, flipped: strong magnification,
      // so the dark ground or sea shows at a drop's top, the sky below
      vec2 bend = -n * (0.05 + 0.11 * (1.0 - z));
      vec2 uv = clamp(vUv + bend * vec2(1.0 / uAspect, 1.0), 0.002, 0.998);
      vec3 seen = texture2D(tSky, uv).rgb;
      // (and the city's lights behind, as sharp points through the lens)
      // (cooler at night: the eye reads a lit window against the dark)
      if (uNight > 0.01) {
        seen *= mix(vec3(1.0), vec3(0.78, 0.88, 1.1), uNight);
        seen += cityLights(uv, 0.0) * uNight * 1.4;
      }
      if (best.px < 3.5) {
        // too small to see into: a faint lighter speck in the mist
        dropCol = fogCol * 1.18 + 0.004;
        a *= 0.5;
      } else {
        dropCol = mix(seen, around * 1.15, 0.12 + 0.2 * uNight) * 1.06;
        // the rim: light bends out of view at the sides, much less at the
        // top (lit from the sky above), and none along the bottom, where
        // the light focused through it makes a bright edge
        float edge = smoothstep(0.72, 1.0, r);
        float side = mix(0.25, 1.0, smoothstep(0.4, -0.3, n.y)) * smoothstep(-0.95, -0.55, n.y);
        dropCol *= 1.0 - mix(0.5, 0.32, uNight) * edge * side;
        float lip = smoothstep(0.8, 0.98, r) * smoothstep(-0.45, -0.9, n.y);
        dropCol += lit * mix(0.55, 0.9, uNight) * lip;
        // the bright sky above, focused into a soft crescent low inside
        float cres = smoothstep(0.35, 0.8, r) * smoothstep(-0.15, -0.75, n.y) * (1.0 - edge);
        dropCol += lit * mix(0.28, 0.45, uNight) * cres;
        // a small sharp glint near the top, from the sky behind the viewer
        float pin = smoothstep(0.14, 0.03, length(n - vec2(-0.25, 0.52)));
        dropCol += (lit * 0.7 + 0.15) * pin;
      }
    }

    // drops over the fog, both over the scene (premultiplied)
    vec3 col = dropCol * a + fogCol * fogA * (1.0 - a);
    float alpha = a + fogA * (1.0 - a);
    if (alpha < 0.003) discard;
    gl_FragColor = vec4(col / alpha, alpha);
  }
`;

export default function createGlass() {
  const blurTarget = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    format: RGBAFormat,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
    generateMipmaps: false,
  });
  const blur = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: BLUR_FRAGMENT,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
    uniforms: { tSky: { value: null }, uTexel: { value: new Vector2(1, 1) } },
  });
  const mat = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: NormalBlending,
    extensions: { derivatives: true },
    uniforms: {
      tSky: { value: null },
      tBlur: { value: blurTarget.texture },
      uTime: { value: 0 },
      uRain: { value: 0 },
      uFog: { value: 0 },
      uAspect: { value: 1 },
      uHeight: { value: 1 },
      uNight: { value: 0 },
    },
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), mat);
  const scene = new Scene();
  scene.add(quad);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  return {
    uniforms: mat.uniforms,
    render(renderer) {
      const u = mat.uniforms;
      if (u.uRain.value < 0.01 && u.uFog.value < 0.01) return;
      if (u.uFog.value >= 0.01) {
        // the softened world behind, from the latest sky
        const prev = renderer.getRenderTarget();
        blur.uniforms.tSky.value = u.tSky.value;
        quad.material = blur;
        renderer.setRenderTarget(blurTarget);
        renderer.render(scene, camera);
        renderer.setRenderTarget(prev);
        quad.material = mat;
      }
      renderer.render(scene, camera);
    },
    setSize(w, h) {
      mat.uniforms.uAspect.value = w / h;
      mat.uniforms.uHeight.value = h;
      // (an eighth of the screen, blurred again: a soft, cheap copy)
      const bw = Math.max(1, Math.round(w / 8));
      const bh = Math.max(1, Math.round(h / 8));
      blurTarget.setSize(bw, bh);
      blur.uniforms.uTexel.value.set(1 / bw, 1 / bh);
    },
    dispose() {
      [mat, blur].forEach((m) => m.dispose());
      blurTarget.dispose();
      quad.geometry.dispose();
    },
  };
}
