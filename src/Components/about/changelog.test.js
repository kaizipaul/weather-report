import { describe, expect, it } from 'vitest';
import changelog, { parseChangelog } from './changelog';
import { version } from '../../../package.json';

describe('changelog', () => {
  it('reads releases, sections and items', () => {
    const [release, old] = parseChangelog(`# Changelog

Intro.

## 2.0.0 — 9 December 2026

The summary.

### The sky

- **A living sky.** Drawn in 3D.
- Plain item.

## 1.0.0 — March 2024

- **Search** for any place.
`);
    expect(release).toEqual({
      version: '2.0.0',
      date: '9 December 2026',
      summary: 'The summary.',
      sections: [{
        title: 'The sky',
        items: [
          { lead: 'A living sky.', text: 'Drawn in 3D.' },
          { lead: '', text: 'Plain item.' },
        ],
      }],
    });
    expect(old.sections[0]).toEqual({
      title: "What's in 1.0.0",
      items: [{ lead: 'Search', text: 'for any place.' }],
    });
  });

  it('starts with the version in package.json', () => {
    expect(changelog[0].version).toBe(version);
    changelog.forEach((r) => expect(r.sections.length).toBeGreaterThan(0));
  });
});
