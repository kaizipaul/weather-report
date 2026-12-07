import {
  afterEach, describe, expect, it,
} from 'vitest';
import { applyEdges, clearEdges } from './skyEdges';

describe('skyEdges', () => {
  afterEach(() => {
    clearEdges();
    document.head.innerHTML = '';
  });

  it('paints the sky edges and theme-color, and puts them back', () => {
    document.head.innerHTML = '<meta name="theme-color" content="#000000">';
    const root = document.documentElement;
    applyEdges({ top: [10, 32, 255], bottom: [200, 210, 220] });
    expect(root.style.getPropertyValue('--sky-edge-top')).toBe('rgb(10 32 255)');
    expect(root.style.getPropertyValue('--sky-edge-bottom')).toBe('rgb(200 210 220)');
    expect(document.querySelector('meta[name="theme-color"]').getAttribute('content')).toBe('#0a20ff');

    applyEdges({ top: [0, 0, 0], bottom: [1, 1, 1] });
    clearEdges();
    expect(root.style.getPropertyValue('--sky-edge-top')).toBe('');
    expect(document.querySelector('meta[name="theme-color"]').getAttribute('content')).toBe('#000000');
  });
});
