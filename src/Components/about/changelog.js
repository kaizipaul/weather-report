import text from '../../../CHANGELOG.md?raw';

// CHANGELOG.md, read into releases:
// [{ version, date, summary, sections: [{ title, items: [{ lead, text }] }] }].
// The file keeps to a few shapes: "## version — date", a summary paragraph,
// "### section" headings and "- **Lead.** text" items.
export const parseChangelog = (source) => {
  const releases = [];
  let release = null;
  let section = null;
  source.split('\n').forEach((raw) => {
    const line = raw.trim();
    const head = /^## (\S+)\s+[—-]\s+(.+)$/.exec(line);
    if (head) {
      release = {
        version: head[1], date: head[2], summary: '', sections: [],
      };
      section = null;
      releases.push(release);
      return;
    }
    if (!release || !line) return;
    if (line.startsWith('### ')) {
      section = { title: line.slice(4), items: [] };
      release.sections.push(section);
      return;
    }
    if (line.startsWith('- ')) {
      if (!section) {
        section = { title: `What's in ${release.version}`, items: [] };
        release.sections.push(section);
      }
      const lead = /^\*\*(.+?)\*\*\s*(.*)$/.exec(line.slice(2));
      section.items.push(lead
        ? { lead: lead[1], text: lead[2] }
        : { lead: '', text: line.slice(2) });
      return;
    }
    if (!section) release.summary = [release.summary, line].filter(Boolean).join(' ');
  });
  return releases;
};

const changelog = parseChangelog(text);

export default changelog;
