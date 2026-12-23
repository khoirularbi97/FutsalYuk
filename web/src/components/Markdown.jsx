/**
 * Pengubah Markdown sederhana untuk panduan pengguna (tanpa pustaka tambahan).
 * Mendukung: # ## ###, paragraf, daftar - dan 1. (satu tingkat sub-daftar), > catatan,
 * gambar ![keterangan](src), **tebal**, *miring*, `kode`.
 */
export const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function inline(text, key = 0) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let last = 0; let m; let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith('**')) out.push(<strong key={`${key}-${i++}`}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith('`')) out.push(<code key={`${key}-${i++}`}>{t.slice(1, -1)}</code>);
    else out.push(<em key={`${key}-${i++}`}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function parseGuide(md) {
  const lines = md.replace(/\r/g, '').split('\n');
  const blocks = [];
  let para = [];
  let list = null;
  const flushPara = () => { if (para.length) { blocks.push({ t: 'p', text: para.join(' ') }); para = []; } };
  const flushList = () => { if (list) { blocks.push(list); list = null; } };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const sub = /^\s{2,}(-|\d+\.)\s+(.*)$/.exec(line);
    const li = /^(-|\d+\.)\s+(.*)$/.exec(line);
    if (!line.trim()) { flushPara(); continue; }
    if (sub && list) { const last = list.items[list.items.length - 1]; (last.sub ||= []).push(sub[2]); continue; }
    if (li) {
      flushPara();
      const ordered = li[1] !== '-';
      if (!list || list.ordered !== ordered) { flushList(); list = { t: 'list', ordered, items: [] }; }
      list.items.push({ text: li[2] });
      continue;
    }
    flushList();
    let m;
    if ((m = /^(#{1,3})\s+(.*)$/.exec(line))) { flushPara(); blocks.push({ t: `h${m[1].length}`, text: m[2] }); continue; }
    if ((m = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(line.trim()))) { flushPara(); blocks.push({ t: 'img', alt: m[1], src: m[2] }); continue; }
    if (line.startsWith('> ')) { flushPara(); blocks.push({ t: 'note', text: line.slice(2) }); continue; }
    para.push(line.trim());
  }
  flushPara(); flushList();
  // Gambar berurutan digabung jadi satu baris (hemat tempat, terutama di PDF).
  const merged = [];
  for (const b of blocks) {
    const prev = merged[merged.length - 1];
    if (b.t === 'img' && prev && (prev.t === 'img' || prev.t === 'imgs')) {
      if (prev.t === 'img') merged[merged.length - 1] = { t: 'imgs', items: [prev, b] };
      else prev.items.push(b);
    } else merged.push(b);
  }
  return merged;
}

export const guideTitle = (md) => /^#\s+(.*)$/m.exec(md)?.[1] || 'Panduan';
export const guideToc = (md) => parseGuide(md).filter((b) => b.t === 'h2').map((b) => ({ id: slug(b.text), text: b.text.replace(/\*/g, '') }));

export function Markdown({ md, skipTitle = false, eager = false }) {
  return parseGuide(md).map((b, i) => {
    switch (b.t) {
      case 'h1': return skipTitle ? null : <h1 key={i}>{b.text}</h1>;
      case 'h2': return <h2 key={i} id={slug(b.text)}>{inline(b.text, i)}</h2>;
      case 'h3': return <h3 key={i}>{inline(b.text, i)}</h3>;
      case 'p': return <p key={i}>{inline(b.text, i)}</p>;
      case 'note': return <div key={i} className="gnote">{inline(b.text, i)}</div>;
      case 'img': return <figure key={i} className="gfig"><img src={b.src} alt={b.alt} loading={eager ? 'eager' : 'lazy'} /><figcaption>{b.alt}</figcaption></figure>;
      case 'imgs': return <div key={i} className="gfigs">{b.items.map((x, j) => <figure key={j} className="gfig"><img src={x.src} alt={x.alt} loading={eager ? 'eager' : 'lazy'} /><figcaption>{x.alt}</figcaption></figure>)}</div>;
      case 'list': {
        const L = b.ordered ? 'ol' : 'ul';
        return <L key={i}>{b.items.map((it, j) => <li key={j}>{inline(it.text, `${i}-${j}`)}{it.sub && <ul>{it.sub.map((s, k) => <li key={k}>{inline(s, `${i}-${j}-${k}`)}</li>)}</ul>}</li>)}</L>;
      }
      default: return null;
    }
  });
}
