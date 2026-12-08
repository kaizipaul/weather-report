import {
  autoStepDown, createFrameWatch, lower, pickTier, stepDown,
} from './quality';

describe('the first guess', () => {
  test('software rendering paints the sky', () => {
    expect(pickTier({ gpu: 'Google SwiftShader' })).toBe('low');
    expect(pickTier({ gpu: 'llvmpipe (LLVM 15.0.7, 256 bits)' })).toBe('low');
  });

  test('weak GPUs and little memory start on lite', () => {
    expect(pickTier({ gpu: 'Mali-G52 MC2', mobile: true })).toBe('lite');
    expect(pickTier({ gpu: 'Adreno (TM) 610', mobile: true })).toBe('lite');
    expect(pickTier({ gpu: 'Intel(R) HD Graphics 520' })).toBe('lite');
    expect(pickTier({ gpu: 'ANGLE (NVIDIA GeForce RTX 3060)', memory: 2 })).toBe('lite');
  });

  test('phones never start on high', () => {
    expect(pickTier({
      gpu: 'Apple GPU', mobile: true, memory: 8, cores: 6,
    })).toBe('mid');
    expect(pickTier({ gpu: 'Adreno (TM) 740', mobile: true, cores: 4 })).toBe('lite');
  });

  test('strong desktop GPUs start on high, unknown ones on mid', () => {
    expect(pickTier({ gpu: 'ANGLE (NVIDIA GeForce RTX 4070)', memory: 8 })).toBe('high');
    expect(pickTier({ gpu: 'Apple M2 Pro' })).toBe('high');
    expect(pickTier({ gpu: '' })).toBe('mid');
    expect(pickTier({ gpu: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics)' })).toBe('mid');
  });
});

test('tiers step down one at a time and stop at low', () => {
  expect(stepDown('high')).toBe('mid');
  expect(stepDown('mid')).toBe('lite');
  expect(stepDown('lite')).toBe('low');
  expect(stepDown('low')).toBe('low');
  expect(lower('high', 'lite')).toBe('lite');
});

describe('the frame watch', () => {
  const run = (watch, seconds, dt) => {
    let slow = false;
    for (let t = 0; t < seconds; t += dt) slow = watch.feed(dt) || slow;
    return slow;
  };

  test('smooth frames pass', () => {
    expect(run(createFrameWatch(), 20, 1 / 60)).toBe(false);
  });

  test('a slow warm-up is forgiven', () => {
    const watch = createFrameWatch();
    expect(run(watch, 2.9, 0.1)).toBe(false);
    expect(run(watch, 10, 1 / 60)).toBe(false);
  });

  test('steady slow frames are caught', () => {
    expect(run(createFrameWatch(), 10, 0.05)).toBe(true);
  });

  test('an occasional hitch is not', () => {
    const watch = createFrameWatch();
    let slow = false;
    for (let i = 0; i < 1200; i += 1) slow = watch.feed(i % 10 === 0 ? 0.05 : 1 / 60) || slow;
    expect(slow).toBe(false);
  });
});

it('steps itself down no further than lite, where the HDR sky still is', () => {
  expect(autoStepDown('high')).toBe('mid');
  expect(autoStepDown('mid')).toBe('lite');
  expect(autoStepDown('lite')).toBe('lite');
  expect(autoStepDown('low')).toBe('low');
});
