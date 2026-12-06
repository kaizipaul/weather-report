import { fadeTargets, rankOf } from './usePageTransition';

describe('rankOf', () => {
  it('follows the sidebar order', () => {
    expect(rankOf('/')).toBe(0);
    expect(rankOf('/details/12')).toBe(1);
    expect(rankOf('/search')).toBe(2);
    expect(rankOf('/settings')).toBeGreaterThan(rankOf('/about'));
  });
});

describe('fadeTargets', () => {
  it('fades the glass and the pieces without any, never a box around glass', () => {
    document.body.innerHTML = `
      <main id="m">
        <h1 id="title">Title</h1>
        <div id="grid"><div id="a" class="glass"><p>x</p></div><div id="b" class="glass"></div></div>
        <p id="note">note</p>
      </main>`;
    const ids = fadeTargets(document.getElementById('m'), (el) => el.classList.contains('glass'))
      .map((el) => el.id);
    expect(ids).toEqual(['title', 'a', 'b', 'note']);
  });
});
