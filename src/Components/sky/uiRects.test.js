import { rectsKey, textRects } from './uiRects';

const box = (cls, rect) => {
  const el = document.createElement('div');
  el.className = cls;
  el.getBoundingClientRect = () => ({
    ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height,
  });
  document.body.appendChild(el);
  return el;
};

afterEach(() => { document.body.innerHTML = ''; });

test('cards and headings on screen, rounded', () => {
  box('card', {
    left: 10.4, top: 20.6, width: 300, height: 120,
  });
  box('page-heading', {
    left: 0, top: 0, width: 400, height: 40,
  });
  expect(textRects(document, 1280, 800)).toEqual([
    {
      x: 10, y: 21, w: 300, h: 120,
    },
    // (bare text on the sky gets a margin)
    {
      x: -12, y: -12, w: 424, h: 64,
    },
  ]);
});

test('off screen, hidden or other elements are left out', () => {
  box('card', {
    left: 0, top: 900, width: 300, height: 120,
  });
  box('card', {
    left: 0, top: 0, width: 0, height: 0,
  });
  box('something-else', {
    left: 0, top: 0, width: 300, height: 120,
  });
  expect(textRects(document, 1280, 800)).toEqual([]);
});

test('the same page gives the same key', () => {
  const r = [{
    x: 1, y: 2, w: 3, h: 4,
  }];
  expect(rectsKey(r, 100, 50)).toBe(rectsKey([...r], 100, 50));
  expect(rectsKey(r, 100, 50)).not.toBe(rectsKey(r, 100, 60));
});
