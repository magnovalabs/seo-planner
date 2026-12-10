import { normalize } from './utils.js';

export function decodeBytes(buf) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf.subarray(2));
  if (buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder('utf-16be').decode(buf.subarray(2));
  return new TextDecoder('utf-8').decode(buf).replace(/^﻿/, '');
}

export async function readFileText(file) {
  return decodeBytes(new Uint8Array(await file.arrayBuffer()));
}

export const isZip = f => /\.zip$/i.test(f.name) || /zip/.test(f.type || '');

export async function unzip(file) {
  const buf = new Uint8Array(await file.arrayBuffer()),
    dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--)
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  if (eocd < 0) throw new Error(`“${file.name}” is not a valid ZIP file.`);
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  if (p === 0xffffffff) throw new Error('This ZIP is too large (ZIP64). Unzip it and upload the files.');
  const entries = [];
  for (let n = 0; n < count && dv.getUint32(p, true) === 0x02014b50; n++) {
    const flags = dv.getUint16(p + 8, true),
      method = dv.getUint16(p + 10, true),
      csize = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true),
      extraLen = dv.getUint16(p + 30, true),
      commentLen = dv.getUint16(p + 32, true),
      local = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/')) continue;
    if (flags & 1) throw new Error('Password-protected ZIP files are not supported.');
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    entries.push({ name, method, data: buf.subarray(start, start + csize) });
  }
  return entries;
}

export async function zipEntryBytes(e) {
  if (e.method === 0) return e.data;
  if (e.method !== 8) throw new Error(`Unsupported compression in ${e.name}.`);
  if (!window.DecompressionStream)
    throw new Error('This browser cannot open ZIP files. Unzip it and upload the files instead.');
  const stream = new Blob([e.data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function zipTextFiles(file, exts = /\.(csv|tsv|txt|json|md|markdown|html?)$/i) {
  const entries = (await unzip(file)).filter(
    e => exts.test(e.name) && !/(^|\/)__MACOSX\//.test(e.name) && !/(^|\/)\.[^/]*$/.test(e.name)
  );
  const out = [];
  for (const e of entries)
    out.push({ name: e.name.split('/').pop(), path: e.name, text: decodeBytes(await zipEntryBytes(e)) });
  return out;
}

export async function readPicked(files, exts) {
  const items = [];
  for (const f of files) {
    if (isZip(f)) for (const z of await zipTextFiles(f, exts)) items.push({ ...z, zip: f.name });
    else items.push({ name: f.name, text: await readFileText(f) });
  }
  return items;
}

export function parseDelimited(text) {
  const lines = text
    .split(/\r?\n/)
    .filter(l => l.trim() && !/^#/.test(l))
    .slice(0, 20);
  const counts = d => lines.reduce((n, l) => n + l.split(d).length - 1, 0);
  const delim = [
    ['\t', counts('\t')],
    [',', counts(',')],
    [';', counts(';')]
  ].sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [],
    cell = '',
    q = false;
  const body = text.replace(/^(?:#[^\n]*\r?\n)+/, ''); // GA4 exports start with "#" comment lines
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (q) {
      if (ch === '"') {
        if (body[i + 1] === '"') {
          cell += '"';
          i++;
        } else q = false;
      } else cell += ch;
    } else if (ch === '"' && cell === '') q = true;
    else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && body[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.map(r => r.map(c => c.trim()));
}

export const looksJson = (text, name = '') => /\.json$/i.test(name) || /^\s*[\[{]/.test(text);

export const looksDelimited = (text, name = '') =>
  /\.(csv|tsv)$/i.test(name) ||
  (() => {
    const l = text.split(/\r?\n/).find(x => x.trim()) || '';
    return (l.split('\t').length > 1 || l.split(',').length > 2) && !/^\s*(#|[-*•]|\d+[.)])\s/.test(l);
  })();

export function rowsToObjects(rows, headerIndex = 0) {
  const head = rows[headerIndex].map(x => normalize(x));
  return rows
    .slice(headerIndex + 1)
    .filter(r => r.some(c => c))
    .map(r => Object.fromEntries(head.map((k, i) => [k, r[i] ?? ''])));
}

export const pick = (o, names) => {
  for (const n of names) {
    const v = o[n];
    if (v != null && String(v).trim()) return String(v).trim();
  }
  return '';
};

export const SOURCES = [
  'Google Search Console',
  'Google Analytics 4',
  'People Also Ask',
  'Semrush',
  'Ahrefs',
  'Google Keyword Planner',
  'AlsoAsked',
  'AnswerThePublic',
  'Claude',
  'ChatGPT',
  'Gemini',
  'Surfer',
  'Manual',
  'Other'
];

export function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    let c = (crc ^ buf[i]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function makeZip(files) {
  // stored (uncompressed) ZIP
  const enc = new TextEncoder(),
    parts = [],
    central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name),
      data = enc.encode(f.text),
      crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(4, 20, true);
    lh.setUint16(6, 0x800, true);
    lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true);
    lh.setUint32(22, data.length, true);
    lh.setUint16(26, name.length, true);
    parts.push(new Uint8Array(lh.buffer), name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true);
    ch.setUint16(4, 20, true);
    ch.setUint16(6, 20, true);
    ch.setUint16(8, 0x800, true);
    ch.setUint32(16, crc, true);
    ch.setUint32(20, data.length, true);
    ch.setUint32(24, data.length, true);
    ch.setUint16(28, name.length, true);
    ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const size = central.reduce((n, a) => n + a.length, 0),
    end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
}

export async function gunzipBytes(buf) {
  if (!window.DecompressionStream) throw new Error('This browser cannot open .gz files. Unzip it first.');
  return new Uint8Array(
    await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  );
}
