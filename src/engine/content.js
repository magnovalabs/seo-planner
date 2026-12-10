import { competitorModel, coverageScore } from './competitor.js';
import { walkOutline } from './outline.js';
import { escHtml, escRe, filledRows, nameOf, rawName, safeHref } from './utils.js';

export function mdInline(s) {
  // s is already HTML-escaped
  return s
    .replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, (m, alt, src) =>
      safeHref(src) ? `<img src="${src}" alt="${alt}" loading="lazy">` : m
    )
    .replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, (m, t, u) =>
      safeHref(u) ? `<a href="${u}" target="_blank" rel="noopener noreferrer">${t}</a>` : m
    )
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\w)/g, '$1<em>$2</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

export function mdToHtml(md) {
  const lines = String(md || '')
      .replace(/\r/g, '')
      .split('\n'),
    out = [];
  let para = [],
    list = null,
    table = null;
  const flushP = () => {
    if (para.length) {
      out.push(`<p>${mdInline(escHtml(para.join(' ')))}</p>`);
      para = [];
    }
  };
  const flushL = () => {
    if (list) {
      out.push(`<${list.tag}>${list.items.map(i => `<li>${mdInline(escHtml(i))}</li>`).join('')}</${list.tag}>`);
      list = null;
    }
  };
  const flushT = () => {
    if (table) {
      const [hd, ...body] = table.filter(r => !r.every(c => /^:?-{2,}:?$/.test(c)));
      out.push(
        `<table><thead><tr>${hd.map(c => `<th>${mdInline(escHtml(c))}</th>`).join('')}</tr></thead><tbody>${body.map(r => `<tr>${r.map(c => `<td>${mdInline(escHtml(c))}</td>`).join('')}</tr>`).join('')}</tbody></table>`
      );
      table = null;
    }
  };
  const flush = () => {
    flushP();
    flushL();
    flushT();
  };
  for (const raw of lines) {
    const l = raw.trimEnd();
    let m;
    if (!l.trim()) {
      flush();
      continue;
    }
    if ((m = l.match(/^(#{1,6})\s+(.*)$/))) {
      flush();
      out.push(`<h${m[1].length}>${mdInline(escHtml(m[2].replace(/\s+#+\s*$/, '')))}</h${m[1].length}>`);
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(l)) {
      flushP();
      flushL();
      (table ??= []).push(
        l
          .trim()
          .slice(1, -1)
          .split('|')
          .map(c => c.trim())
      );
      continue;
    }
    flushT();
    if ((m = l.match(/^\s*([-*+]|\d+[.)])\s+(.*)$/))) {
      flushP();
      const tag = /\d/.test(m[1]) ? 'ol' : 'ul';
      if (!list || list.tag !== tag) {
        flushL();
        list = { tag, items: [] };
      }
      list.items.push(m[2]);
      continue;
    }
    if ((m = l.match(/^>\s?(.*)$/))) {
      flush();
      out.push(`<blockquote>${mdInline(escHtml(m[1]))}</blockquote>`);
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(l.trim())) {
      flush();
      out.push('<hr>');
      continue;
    }
    flushL();
    para.push(l.trim());
  }
  flush();
  return out.join('\n');
}

export const contentPlain = md =>
  String(md || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*([-*+]|\d+[.)])\s+/gm, '')
    .replace(/[*`>|]/g, ' ');

export function htmlToMd(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const inline = node =>
    [...node.childNodes]
      .map(n => {
        if (n.nodeType === 3) return n.nodeValue.replace(/\s+/g, ' ');
        if (n.nodeType !== 1) return '';
        const tag = n.tagName.toLowerCase(),
          inner = inline(n),
          st = n.getAttribute('style') || '';
        if (tag === 'br') return '\n';
        if (tag === 'a') {
          const href = n.getAttribute('href') || '';
          return href && !/^javascript:/i.test(href) ? `[${inner.trim()}](${href})` : inner;
        }
        if (tag === 'img') return `![${n.getAttribute('alt') || ''}](${n.getAttribute('src') || ''})`;
        const bold =
          (/^(b|strong)$/.test(tag) && !/font-weight:\s*(normal|400)/.test(st)) ||
          /font-weight:\s*(bold|[6-9]00)/.test(st);
        const ital = /^(i|em)$/.test(tag) || /font-style:\s*italic/.test(st);
        if (!inner.trim()) return inner;
        return bold ? `**${inner.trim()}** ` : ital ? `*${inner.trim()}* ` : inner;
      })
      .join('');
  const out = [];
  const block = node => {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) {
        if (n.nodeValue.trim()) out.push(n.nodeValue.trim());
        continue;
      }
      if (n.nodeType !== 1) continue;
      const tag = n.tagName.toLowerCase();
      if (/^h[1-6]$/.test(tag)) out.push('#'.repeat(+tag[1]) + ' ' + inline(n).replace(/\*\*/g, '').trim());
      else if (tag === 'p' || tag === 'blockquote') {
        const t = inline(n).trim();
        if (t) out.push((tag === 'blockquote' ? '> ' : '') + t);
      } else if (tag === 'ul' || tag === 'ol')
        out.push(
          [...n.children]
            .map((li, i) => (tag === 'ol' ? `${i + 1}. ` : '- ') + inline(li).trim())
            .join(String.fromCharCode(10))
        );
      else if (tag === 'table') {
        const rows = [...n.querySelectorAll('tr')].map(
          tr => '| ' + [...tr.children].map(c => inline(c).trim().replace(/\|/g, '/')).join(' | ') + ' |'
        );
        if (rows.length) {
          rows.splice(
            1,
            0,
            '| ' +
              rows[0]
                .split('|')
                .slice(1, -1)
                .map(() => '---')
                .join(' | ') +
              ' |'
          );
          out.push(rows.join('\n'));
        }
      } else if (tag === 'img') out.push(inline({ childNodes: [n] }));
      else if (tag === 'hr') out.push('---');
      else if (/^(div|section|article|main|span|b|body|font|center)$/.test(tag)) block(n);
      else {
        const t = inline(n).trim();
        if (t) out.push(t);
      }
    }
  };
  block(doc.body);
  return out
    .join('\n\n')
    .replace(/\*\*\s+\*\*/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const KW_COLORS = [
  '#a7f3d0',
  '#bfdbfe',
  '#fbcfe8',
  '#ddd6fe',
  '#fed7aa',
  '#a5f3fc',
  '#d9f99d',
  '#fecaca',
  '#e9d5ff',
  '#c7d2fe',
  '#99f6e4',
  '#fde68a'
];

export function targetKeywords(p) {
  const out = [],
    seen = new Set();
  const add = (kw, source) => {
    const k = String(kw || '').trim();
    const n = k.toLowerCase();
    if (!k || seen.has(n) || k.length < 2) return;
    seen.add(n);
    out.push({ kw: k, source });
  };
  add(p.brief['Primary keyword'], 'Primary');
  for (const r of filledRows(p, 'keywords')) add(r[0], 'Keyword list');
  walkOutline(p.brief.outline, n => {
    for (const r of n.plan?.keywords ?? []) add(r[0], 'Section: ' + (n.heading || 'Untitled'));
  });
  return out
    .slice(0, 40)
    .map((k, i) => ({
      ...k,
      primary: i === 0 && k.source === 'Primary',
      color: i === 0 && k.source === 'Primary' ? '#fcd34d' : KW_COLORS[(i - 1 + KW_COLORS.length) % KW_COLORS.length]
    }));
}

export const kwRegex = kw => new RegExp(`(?<![\\p{L}\\p{N}])${escRe(kw)}(?![\\p{L}\\p{N}])`, 'giu');

export function contentChecks(p, a) {
  const C = [],
    add = (group, label, state, tip) => C.push({ group, label, state, tip });
  const target = Number(p.meta.wordTarget) || 0,
    prim = a.kws.find(k => k.primary);
  add(
    'Length',
    `Word count: ${a.words.toLocaleString()}${target ? ' / ' + target.toLocaleString() : ''}`,
    target
      ? a.words >= target
        ? 'pass'
        : a.words >= target * 0.6
          ? 'warn'
          : 'fail'
      : a.words >= 800
        ? 'pass'
        : a.words >= 300
          ? 'warn'
          : 'fail',
    target
      ? 'Reach the target length set in the brief.'
      : 'Set a target word count in the brief (based on top-ranking pages).'
  );
  const h1s = a.headings.filter(x => x.level === 1).length;
  add(
    'Structure',
    `H1 headings: ${h1s}`,
    h1s === 1 ? 'pass' : h1s === 0 ? 'warn' : 'fail',
    h1s ? 'Use exactly one H1 per page.' : 'Add one “# H1” at the top, unless your CMS adds the title as H1.'
  );
  const h2s = a.headings.filter(x => x.level === 2).length;
  add(
    'Structure',
    `H2 sections: ${h2s}`,
    h2s >= 3 ? 'pass' : h2s ? 'warn' : 'fail',
    'Break the article into at least 3 H2 sections.'
  );
  const skip = a.headings.some((x, i) => i && x.level > a.headings[i - 1].level + 1);
  add('Structure', 'Heading levels in order', skip ? 'warn' : 'pass', 'Don’t skip levels (e.g. H2 straight to H4).');
  if (a.plan.length) {
    const n = a.plan.filter(x => x.ok).length;
    add(
      'Structure',
      `Brief outline covered: ${n}/${a.plan.length}`,
      n === a.plan.length ? 'pass' : n >= a.plan.length * 0.6 ? 'warn' : 'fail',
      'Cover each planned section from the SEO content structure.'
    );
  }
  if (prim) {
    add(
      'Keywords',
      'Primary keyword in H1',
      a.headings.some(x => x.level === 1 && kwRegex(prim.kw).test(x.text)) ||
        (!h1s && kwRegex(prim.kw).test(rawName(p)))
        ? 'pass'
        : 'warn',
      'Use the primary keyword (or a close variant) in the H1.'
    );
    add(
      'Keywords',
      'Primary keyword in first 100 words',
      prim.inFirst100 ? 'pass' : 'fail',
      'Answer the query and mention the keyword early.'
    );
    add(
      'Keywords',
      'Primary keyword in a subheading',
      a.headings.some(x => x.level > 1 && kwRegex(prim.kw).test(x.text)) ? 'pass' : 'warn',
      'Use it naturally in at least one H2 or H3.'
    );
    add(
      'Keywords',
      `Primary keyword density: ${prim.density.toFixed(2)}% (${prim.count}×)`,
      prim.density > 3 ? 'fail' : prim.density >= 0.3 ? 'pass' : 'warn',
      prim.density > 3
        ? 'Too frequent: this reads as keyword stuffing. Use synonyms.'
        : 'Aim for roughly 0.5–2.5%. Write naturally; this is a guide, not a rule.'
    );
  } else add('Keywords', 'Primary keyword set in the brief', 'fail', 'Choose a primary keyword in the brief first.');
  const others = a.kws.filter(k => !k.primary);
  if (others.length) {
    const used = others.filter(k => k.count).length;
    add(
      'Keywords',
      `Keyword coverage: ${used}/${others.length}`,
      used >= others.length * 0.7 ? 'pass' : used >= others.length * 0.4 ? 'warn' : 'fail',
      'Work in your secondary and section keywords where they fit.'
    );
  }
  const stuffed = a.kws.filter(k => k.density > 3);
  add(
    'Keywords',
    stuffed.length ? `Over-used: ${stuffed.map(k => k.kw).join(', ')}` : 'No keyword stuffing',
    stuffed.length ? 'fail' : 'pass',
    'Keep every keyword under ~3%.'
  );
  if (a.entities.length) {
    const n = a.entities.filter(x => x.ok).length;
    add(
      'Coverage',
      `Entities mentioned: ${n}/${a.entities.length}`,
      n >= a.entities.length * 0.7 ? 'pass' : n ? 'warn' : 'fail',
      'Mention the people, products and concepts search engines expect for this topic.'
    );
  }
  if (a.questions.length) {
    const n = a.questions.filter(x => x.ok).length;
    add(
      'Coverage',
      `Questions answered: ${n}/${a.questions.length}`,
      n === a.questions.length ? 'pass' : n ? 'warn' : 'fail',
      'Answer People Also Ask questions, ideally as H3s with a short answer below.'
    );
  }
  add(
    'Links',
    `Internal links: ${a.internal.length}`,
    a.internal.length >= 3 ? 'pass' : a.internal.length ? 'warn' : 'fail',
    'Link to related pages in the cluster with descriptive anchors.'
  );
  if (a.parent)
    add('Links', 'Links up to the parent page', a.linksParent ? 'pass' : 'warn', `Link to “${nameOf(a.parent)}”.`);
  if (a.linkTargets.length) {
    const n = a.linkTargets.filter(x => x.ok).length;
    add(
      'Links',
      `Planned internal links used: ${n}/${a.linkTargets.length}`,
      n === a.linkTargets.length ? 'pass' : n ? 'warn' : 'fail',
      'Add the internal links planned in the brief.'
    );
  }
  add(
    'Links',
    `External sources: ${a.external.length}`,
    a.external.length ? 'pass' : 'warn',
    'Cite at least one authoritative source (E-E-A-T).'
  );
  const generic = a.links.filter(l => /^(click here|here|read more|this|link|more)$/i.test(l.text)).length;
  if (a.links.length)
    add(
      'Links',
      generic ? `Generic anchors: ${generic}` : 'Descriptive link anchors',
      generic ? 'warn' : 'pass',
      'Avoid “click here”; describe the target page.'
    );
  add(
    'Media',
    `Images: ${a.images.length}`,
    a.images.length ? 'pass' : 'warn',
    'Add at least one relevant image, chart or screenshot.'
  );
  if (a.images.length) {
    const n = a.images.filter(i => !i.alt).length;
    add(
      'Media',
      n ? `Images without alt text: ${n}` : 'All images have alt text',
      n ? 'fail' : 'pass',
      'Describe each image in its alt text.'
    );
  }
  if (a.flesch != null)
    add(
      'Readability',
      `Flesch reading ease: ${a.flesch}`,
      a.flesch >= 60 ? 'pass' : a.flesch >= 40 ? 'warn' : 'fail',
      '60+ is easy to read for most people.'
    );
  if (a.sentences.length) {
    add(
      'Readability',
      `Average sentence: ${a.avgSentence.toFixed(1)} words`,
      a.avgSentence <= 20 ? 'pass' : a.avgSentence <= 25 ? 'warn' : 'fail',
      'Keep sentences around 15–20 words.'
    );
    const pct = (a.longSentences / a.sentences.length) * 100;
    add(
      'Readability',
      `Long sentences (25+ words): ${pct.toFixed(0)}%`,
      pct <= 20 ? 'pass' : pct <= 30 ? 'warn' : 'fail',
      'Split long sentences.'
    );
    const pv = (a.passive / a.sentences.length) * 100;
    add(
      'Readability',
      `Passive voice: ${pv.toFixed(0)}%`,
      pv <= 10 ? 'pass' : pv <= 20 ? 'warn' : 'fail',
      'Prefer active voice.'
    );
  }
  const cm = competitorModel(p);
  if (cm) {
    const cov = coverageScore({ text: a.text }, cm).score;
    add(
      'Competitors',
      `Topic term coverage vs top pages: ${cov}%`,
      cov >= 70 ? 'pass' : cov >= 45 ? 'warn' : 'fail',
      'Cover the terms most top-ranking pages use (see the Competitors tab).'
    );
    add(
      'Competitors',
      `Length vs competitor median (${Math.round(cm.medWords).toLocaleString()} words)`,
      a.words >= cm.medWords * 0.85 ? 'pass' : a.words >= cm.medWords * 0.6 ? 'warn' : 'fail',
      'Match the depth of the pages that rank.'
    );
  }
  add(
    'Readability',
    a.longParas ? `Long paragraphs (150+ words): ${a.longParas}` : 'Paragraph length OK',
    a.longParas ? 'warn' : 'pass',
    'Keep paragraphs short for mobile readers.'
  );
  const score = C.length
    ? Math.round((C.reduce((n, c) => n + (c.state === 'pass' ? 1 : c.state === 'warn' ? 0.5 : 0), 0) / C.length) * 100)
    : 0;
  return { checks: C, score };
}
