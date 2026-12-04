import { cameraBearing, windOnScreen } from './windOnScreen';

describe('windOnScreen', () => {
  it('faces 20° left of the sun', () => {
    expect(cameraBearing(12, 51)).toBeCloseTo(160);
    expect(cameraBearing(12, -34)).toBeCloseTo(340);
    expect(cameraBearing(6, 51)).toBeCloseTo(70);
  });

  it('a west wind at noon (looking south) blows to the left', () => {
    const w = windOnScreen({
      kph: 36, gustKph: 54, fromDeg: 270, hour: 12, lat: 51,
    });
    expect(w.mean).toBeCloseTo(10);
    expect(w.gust).toBeCloseTo(15);
    expect(w.side).toBeLessThan(-0.9);
  });

  it('an east wind at noon blows to the right', () => {
    expect(windOnScreen({ kph: 20, fromDeg: 90, lat: 51 }).side).toBeGreaterThan(0.9);
  });

  it('a wind at your back blows away from you', () => {
    // looking toward 160°: a wind from 340° blows straight away
    expect(windOnScreen({ kph: 20, fromDeg: 340, lat: 51 }).along).toBeCloseTo(1);
  });

  it('gusts are never below the mean, and missing data gives nothing', () => {
    expect(windOnScreen({ kph: 30, gustKph: 10, fromDeg: 0 }).gust).toBeCloseTo(30 / 3.6);
    expect(windOnScreen({ kph: undefined })).toBeNull();
  });
});
