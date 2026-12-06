// PDF ve düz metin (.txt, .md) dosyalarından harici bağımlılık olmadan metin çıkarma.
import zlib from 'node:zlib';
import { badRequest } from './http.js';

function decodePdfLiteral(s) {
  return s
    .replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(').replace(/\\\)/g, ')').replace(/\\\\/g, '\\')
    .replace(/\\([0-7]{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)));
}

function extractFromStream(str) {
  const parts = [];
  const btRe = /BT([\s\S]*?)ET/g;
  for (const m of str.matchAll(btRe)) {
    const block = m[1];
    for (const tm of block.matchAll(/\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g)) {
      parts.push(decodePdfLiteral(tm[1]));
    }
    for (const tjm of block.matchAll(/\[([\s\S]*?)\]\s*TJ/g)) {
      const inner = [];
      for (const s of tjm[1].matchAll(/\(([^()\\]*(?:\\.[^()\\]*)*)\)/g)) {
        inner.push(decodePdfLiteral(s[1]));
      }
      if (inner.length) parts.push(inner.join(''));
    }
    parts.push('\n');
  }
  return parts.join(' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

export function extractDocumentText(buffer, fileName = '') {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw badRequest('Dosya boş.');
  if (buffer.length > 10 * 1024 * 1024) throw badRequest('Dosya en fazla 10 MB olabilir.');
  const ext = String(fileName || '').toLowerCase();
  const head = buffer.subarray(0, 8).toString('latin1');
  if (ext.endsWith('.txt') || ext.endsWith('.md') || (!head.startsWith('%PDF') && !ext.endsWith('.pdf'))) {
    const txt = buffer.toString('utf8').replace(/\0/g, '').trim();
    if (txt.length < 20) throw badRequest('Dosyadan okunabilir metin çıkarılamadı.');
    return txt.slice(0, 45000);
  }
  const raw = buffer.toString('latin1');
  const out = [];
  const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  for (const m of raw.matchAll(streamRe)) {
    const chunk = Buffer.from(m[1], 'latin1');
    let decoded = '';
    try { decoded = zlib.inflateSync(chunk).toString('latin1'); } catch { decoded = m[1]; }
    const txt = extractFromStream(decoded);
    if (txt) out.push(txt);
  }
  if (!out.length) {
    const direct = extractFromStream(raw);
    if (direct) out.push(direct);
  }
  const result = out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  if (result.length < 30) {
    throw badRequest('Bu PDF tarama/görsel tabanlı veya şifreli görünüyor; metni kopyalayıp doğrudan "Metin" olarak yapıştırabilirsin.');
  }
  return result.slice(0, 45000);
}
