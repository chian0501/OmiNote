'use strict';
// 自帶子集字型（O-Ne Title、O-Ne Soft）實際收了哪些字：從字型檔的 cmap 讀出來，存成 font-coverage-v1.json，
// 縮圖品牌框用它判斷「這層選的字型沒有這個字」（標紅框）。換字型檔後跑：node O-Ne-Tools/tests/font-coverage-build.cjs
// 加 --check 只比對、不寫檔（CI 用：字型換了忘記重產就會失敗）。
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..');
const FONTS = {
  'O-Ne Title': ['assets/NotoSansTC-O-Ne.woff'],
  'O-Ne Soft': ['assets/GenJyuu-Regular-O-Ne.woff2', 'assets/GenJyuu-Medium-O-Ne.woff2', 'assets/GenJyuu-Bold-O-Ne.woff2', 'assets/GenJyuu-Heavy-O-Ne.woff2']
};

function tablesWoff(d) {
  const n = d.readUInt16BE(12), out = {};
  for (let i = 0; i < n; i++) {
    const o = 44 + i * 20, tag = d.toString('latin1', o, o + 4), off = d.readUInt32BE(o + 4), clen = d.readUInt32BE(o + 8), olen = d.readUInt32BE(o + 12);
    const raw = d.subarray(off, off + clen);
    out[tag] = clen < olen ? zlib.inflateSync(raw) : raw;
  }
  return out;
}
const KNOWN = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar', 'bdat', 'bloc', 'bsln', 'cvar', 'fdsc', 'feat', 'fmtx', 'fvar', 'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop', 'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill'];
function tablesWoff2(d) {
  const n = d.readUInt16BE(12), totalCompressed = d.readUInt32BE(20);
  let p = 48;
  const base128 = () => { let v = 0; for (let i = 0; i < 5; i++) { const b = d[p++]; v = (v * 128) + (b & 0x7f); if (!(b & 0x80)) return v; } throw new Error('bad base128'); };
  const dir = [];
  for (let i = 0; i < n; i++) {
    const flags = d[p++], ti = flags & 0x3f, tag = ti === 63 ? d.toString('latin1', p, p += 4) : KNOWN[ti];
    const version = (flags >> 6) & 3, orig = base128();
    let len = orig;
    const transformed = (tag === 'glyf' || tag === 'loca') ? version !== 3 : version !== 0;
    if (transformed) len = base128();
    dir.push({ tag, len });
  }
  const stream = zlib.brotliDecompressSync(d.subarray(p, p + totalCompressed)), out = {};
  let off = 0;
  for (const t of dir) { out[t.tag] = stream.subarray(off, off + t.len); off += t.len; }
  return out;
}
function cmapRanges(c) {
  const set = new Set(), n = c.readUInt16BE(2);
  for (let i = 0; i < n; i++) {
    const off = c.readUInt32BE(4 + i * 8 + 4), fmt = c.readUInt16BE(off);
    if (fmt === 12) {
      const ng = c.readUInt32BE(off + 12);
      for (let g = 0; g < ng; g++) { const s = c.readUInt32BE(off + 16 + g * 12), e = c.readUInt32BE(off + 20 + g * 12); for (let v = s; v <= e; v++) set.add(v); }
    } else if (fmt === 4) {
      const seg = c.readUInt16BE(off + 6) / 2;
      for (let k = 0; k < seg; k++) { const e = c.readUInt16BE(off + 14 + k * 2), s = c.readUInt16BE(off + 16 + seg * 2 + k * 2); if (s !== 0xffff) for (let v = s; v <= e; v++) set.add(v); }
    }
  }
  return set;
}
function toRanges(set) {
  const a = [...set].sort((x, y) => x - y), out = [];
  for (const v of a) { const last = out[out.length - 1]; if (last && v === last[1] + 1) last[1] = v; else out.push([v, v]); }
  return out;
}
const result = { schema: 'o-ne.font-coverage.v1', note: '自帶子集字型收了哪些字（Unicode 範圍）；由 tests/font-coverage-build.cjs 從字型檔產生，不要手改', families: {} };
for (const [fam, files] of Object.entries(FONTS)) {
  let common = null;
  for (const f of files) {
    const d = fs.readFileSync(path.join(root, f)), sig = d.toString('latin1', 0, 4);
    const t = sig === 'wOF2' ? tablesWoff2(d) : tablesWoff(d);
    const s = cmapRanges(t.cmap);
    common = common ? new Set([...common].filter(v => s.has(v))) : s;
  }
  result.families[fam] = toRanges(common);
}
const target = path.join(root, 'font-coverage-v1.json');
const text = JSON.stringify(result) + '\n';
if (process.argv.includes('--check')) {
  assert.equal(fs.readFileSync(target, 'utf8'), text, 'font-coverage-v1.json 跟字型檔對不上：換了字型就要重跑 node O-Ne-Tools/tests/font-coverage-build.cjs');
  console.log('font-coverage: up to date');
} else {
  fs.writeFileSync(target, text);
  for (const [f, r] of Object.entries(result.families)) console.log(f, r.reduce((n, x) => n + x[1] - x[0] + 1, 0), 'chars');
}
