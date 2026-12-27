import { Vector3 } from 'three';

// The camera: standing still, looking out and a little up, toward the sun's
// side of the sky. Its horizon sits a fifth of the way up the screen, so the
// setting sun is still in view above the cards; the sun's azimuth is put
// right of centre (the camera turns with it, like a person facing it).
//
// The 2D layers (moon, clouds, mist) work in "p" space: x across the screen
// scaled by the aspect ratio, y from 0 at the bottom to 1 at the top.
const HORIZON_NDC = -0.6;
// (the sky alone: the horizon just under the screen's bottom edge, its
// glow still rising into view)
export const SKY_ONLY_NDC = -1.08;

export const createView = () => {
  const fwd = new Vector3();
  const right = new Vector3();
  const up = new Vector3();
  const tan = { x: 1, y: 1 };
  let aspect = 1;
  let yaw = 0;
  let pitch = 0;
  // how far the camera is turned from facing the sun (radians, + to the
  // left): to look at a landmark (land/landmarks.js)
  let turn = 0;
  // how far it is tilted up from its usual pitch (radians): to keep a
  // high moon in the frame at night (celestial/nightCamera.js)
  let tilt = 0;
  let horizonNdc = HORIZON_NDC;
  const aim = () => {
    const y = yaw + turn;
    const pt = pitch + tilt;
    fwd.set(-Math.sin(y) * Math.cos(pt), Math.sin(pt), -Math.cos(y) * Math.cos(pt));
    right.crossVectors(fwd, new Vector3(0, 1, 0)).normalize();
    up.crossVectors(right, fwd).normalize();
  };

  const dirAt = (ndcX, ndcY, out = new Vector3()) => out.copy(fwd)
    .addScaledVector(right, ndcX * tan.x)
    .addScaledVector(up, ndcY * tan.y)
    .normalize();

  return {
    fwd,
    right,
    up,
    tan,
    // where the horizon sits on screen (NDC y), the camera pitched to it
    setHorizon(ndc = HORIZON_NDC) {
      horizonNdc = ndc;
    },
    resize(width, height) {
      aspect = width / height;
      // a taller field of view on a phone held upright
      const portrait = 1 - Math.min(1, Math.max(0, (aspect - 0.7) / 0.5));
      const vfov = (50 + 22 * portrait) * (Math.PI / 180);
      tan.y = Math.tan(vfov / 2);
      tan.x = tan.y * aspect;
      pitch = Math.atan(-horizonNdc * tan.y);
      // the sun about 60% of the way to the right edge
      yaw = Math.atan(0.6 * tan.x);
      aim();
    },
    // turn the camera from facing the sun (radians, + to the left)
    setTurn(radians) {
      if (Math.abs(radians - turn) < 1e-6) return;
      turn = radians;
      aim();
    },
    // tilt the camera up from its usual pitch (radians)
    setTilt(radians) {
      if (Math.abs(radians - tilt) < 1e-6) return;
      tilt = radians;
      aim();
    },
    // the tilt that brings altitude `alt` (radians) up to `ndcY` on the
    // screen, if it is above it (never down, never past `most`)
    tiltFor(alt, ndcY = 0.6, most = 0.6) {
      return Math.min(most, Math.max(0, alt - Math.atan(ndcY * tan.y) - pitch));
    },
    // the turn that puts the world azimuth `az` (radians from the sun's,
    // + to the right) at `ndcX` across the screen
    turnToFace(az, ndcX = 0) {
      return Math.atan(ndcX * tan.x) - az - yaw;
    },
    // the sun at `elevation` (radians), at the azimuth the camera is set by
    sunDir(elevation, out = new Vector3()) {
      return out.set(0, Math.sin(elevation), -Math.cos(elevation));
    },
    // the world direction through a point in p space
    dirAtP(px, py, out) {
      return dirAt((px / aspect) * 2 - 1, py * 2 - 1, out);
    },
    // where a direction lands in p space (far off screen if behind)
    toP(dir) {
      const z = dir.dot(fwd);
      if (z <= 1e-4) return [-10, -10];
      const x = dir.dot(right) / z / tan.x;
      const y = dir.dot(up) / z / tan.y;
      return [((x + 1) / 2) * aspect, (y + 1) / 2];
    },
    // the moon's place on screen, as the sky shader draws it
    moonP() {
      const portrait = 1 - Math.min(1, Math.max(0, (aspect - 0.7) / 0.5));
      const mix = (a, b) => a + (b - a) * portrait;
      return [aspect * mix(0.78, 0.84), mix(0.8, 0.86)];
    },
  };
};

export default createView;
