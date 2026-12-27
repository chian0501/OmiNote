'use strict';
/* 縮圖手調台：格式檢查、patch、ZIP 往返、說明檔同步、公開檔不含人物。 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync, spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const C = require(path.join(root, 'thumbnail-css-core-v1.js'));
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const start = JSON.parse(read('thumbnail-css-start-v1.json'));
const clone = v => JSON.parse(JSON.stringify(v));
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

(async () => {
  assert.deepEqual(C.check(start).errors, []);
  assert.equal(read('thumbnail-css-for-ai.md'), C.guide(), '說明檔要重新用 guide 指令產生');

  const errorsOf = f => { const c = clone(start); f(c, c.layers.find(l => l.id === '主標')); return C.check(c).errors.join('\n'); };
  assert.match(errorsOf((c, l) => { l.colour = 'red'; }), /主標.*不認得的欄位「colour」/);
  assert.match(errorsOf((c, l) => { l.fill = 'gold'; }), /主標.*fill 顏色/);
  assert.match(errorsOf((c, l) => { l.size = '184'; }), /主標.*size/);
  assert.match(errorsOf((c, l) => { l.strokes = [1, 2, 3, 4]; }), /最多三圈/);
  assert.match(errorsOf((c, l) => { l.strokes = [null]; }), /第 1 圈/);
  assert.match(errorsOf((c, l) => { l.box = { color: '#fff', border: null }; }) + 'ok', /^ok$/);
  assert.match(errorsOf((c, l) => { l.id = '問句'; }), /重複/);
  assert.match(errorsOf(c => { c.layers[0].src = 'https://example.com/a.png'; }), /不能用網址/);
  assert.match(errorsOf(c => { c.layers[0].src = '../a.png'; }), /src/);
  assert.match(errorsOf(c => { c.css = '@import "x"'; }), /@import/);
  assert.match(errorsOf(c => { c.schema = 'o-ne.thumbnail-layers.v1'; }), /縮圖品牌框/);
  for (const junk of [null, [], 'x', {}, { layers: [null] }, { layers: [{}] }]) assert(C.check(junk).errors.length);

  assert.match(errorsOf((c, l) => { l.box = { color: '#fff', shape: 'star' }; }), /box\.shape.*pill/);
  assert.match(errorsOf((c, l) => { l.box = { color: '#fff', shadow: { color: '#000' } }; }), /box\.shadow\.x/);
  assert.doesNotMatch(errorsOf((c, l) => { l.box = { color: '#fff', shape: 'wave', curve: 20 }; }) + 'ok', /shape/); // 舊檔讀得進來
  assert.match(errorsOf((c, l) => { l.box = { color: '#fff', shape: 'bubble', tail: { x: '左', y: 1 } }; }), /box\.tail\.x/);
  const seen = new Set();
  for (const tail of [undefined, { x: 14, y: 140 }, { x: 86, y: 140 }, { x: 50, y: -40 }, { x: -14, y: 50 }, { x: 114, y: 50 }, { x: 50, y: 50 }]) for (const [w, h] of [[400, 90], [60, 24]]) {
    const d = C.bubblePath({ shape: 'bubble', border: { width: 5 }, tail }, w, h); assert(!/NaN|Infinity/.test(d)); seen.add(d);
  }
  assert.equal(seen.size, 14);
  assert.match(errorsOf((c, l) => { l.stretch = { x: 0 }; }), /stretch\.x/);
  assert.match(errorsOf((c, l) => { l.skew = 12; }), /skew/);
  assert.match(errorsOf((c, l) => { l.box = { color: '#fff', shape: 'dots', dot: 10 }; }), /box\.dot/);
  assert.match(errorsOf((c, l) => { l.box = { color: '#fff', shape: 'dots', dot: 150, gap: -10 }; }) + 'ok', /^ok$/);
  assert.match(errorsOf((c, l) => { l.ticks = { color: '#fff', width: 6, length: 84, angle: 200, gap: 26 }; }), /ticks\.angle/);
  {
    const L = [{ id: '小標', type: 'text' }], css = 'a{}\n[data-name="小標"] .tx::before,[data-name="小標"] .tx::after{content:"";position:absolute;top:8%;width:6px;height:84%;border-radius:4px;background:#FBECD2;box-shadow:0 0 0 4px #2C1001}\n[data-name="小標"] .tx::before{left:-26px;transform:rotate(-36deg)}\n[data-name="小標"] .tx::after{right:-26px;transform:rotate(42deg)}';
    assert.equal(C.liftTicks(css, L), 'a{}');
    assert.deepEqual(L[0].ticks, { color: '#FBECD2', width: 6, length: 84, angle: 36, gap: 26, angle2: 42, edge: { color: '#2C1001', width: 4 } });
  }
  assert.match(errorsOf((c, l) => { l.stretch = { x: 1.4 }; l.skew = { x: -8, y: 0 }; }) + 'ok', /^ok$/);
  assert.match(errorsOf((c, l) => { l.line = { style: 'zigzag', color: '#fff', width: 9, curve: 0 }; }), /line\.style.*swoosh/);
  assert.match(errorsOf((c, l) => { l.line = { style: 'swoosh', color: '青綠', width: 9, curve: 0 }; }), /line\.color/);
  assert.match(errorsOf((c, l) => { l.line = { style: 'swoosh', color: '#fff', width: 900, curve: 0 }; }), /line\.width/);
  for (const style of C.LINES) for (const w of [40, 300, 1200]) for (const curve of [-60, 0, 60]) {
    const d = C.linePath({ style, width: 20, curve }, w);
    assert(/^M.*Z$/.test(d) && !/NaN|Infinity/.test(d), style);
    assert.equal(d, C.linePath({ style, width: 20, curve }, w)); // 每次畫都一樣
  }

  const before = JSON.stringify(start);
  const out = C.applyPatch(start, { schema: C.PATCH_SCHEMA, patches: [
    { op: 'update', layerId: '主標', set: { text: '$320', hot: { scale: 0.5 } } },
    { op: 'move', layerId: '小標', dx: -40 },
    { op: 'add', layer: { id: '貼紙', type: 'text', text: '必看', x: 1, y: 1, w: 90, h: 60, size: 40 } },
    { op: 'remove', layerId: '筆刷' }] });
  assert.equal(JSON.stringify(start), before, '原稿不能被改到');
  const by = id => out.layers.find(l => l.id === id);
  assert.equal(by('主標').text, '$320');
  assert.equal(by('主標').hot.scale, 0.5);
  assert.equal(by('主標').hot.color, start.layers.find(l => l.id === '主標').hot.color, '沒寫到的重點字欄位要留著');
  assert.equal(by('小標').x, start.layers.find(l => l.id === '小標').x - 40);
  assert.equal(out.layers.at(-1).id, '品牌框');
  assert(!by('筆刷'));
  assert.throws(() => C.applyPatch(start, [{ op: 'update', layerId: '大標', set: {} }]), /找不到圖層「大標」.*主標/s);
  assert.throws(() => C.applyPatch(start, [{ op: 'update', layerId: '主標', set: { size: -1 } }]), /size/);
  assert.throws(() => C.applyPatch(start, { schema: 'o-ne.thumbnail-patch.v1', patches: [{}] }), /schema/);

  const wrapped = C.wrap(start);
  assert.equal(Object.keys(wrapped)[0], 'schema');
  assert(wrapped['說明']['怎麼交回'].includes(C.PATCH_SCHEMA));
  assert.deepEqual(C.unwrap(wrapped, start), start, '不帶圖片的 JSON 貼回來要沿用現在的圖');
  const fromZipJson = clone(wrapped); fromZipJson.layers[0].src = '圖片/底圖.jpg';
  assert.equal(C.unwrap(fromZipJson, start).layers[0].src, start.layers[0].src, '只交回 ZIP 裡的設定.json 也要找得到圖');

  const zip = await C.pack(start, () => PNG);
  assert.deepEqual(Object.keys(await C.readZip(zip)).slice(0, 2), ['給AI看的說明.md', '設定.json']);
  const back = await C.unpack(zip);
  assert.deepEqual(back.missing, []);
  assert(back.cfg.layers.filter(l => l.type === 'image').every(l => l.src === PNG));
  assert.deepEqual(C.check(back.cfg).errors, []);
  await assert.rejects(C.unpack(new Uint8Array([1, 2, 3])), /不是 ZIP/);

  // 調色、橡皮擦、彎曲存進 ZIP 再打開要原樣回來；給 AI 的 JSON 不帶橡皮擦，交回時沿用
  const fancy = clone(start), pic = fancy.layers.find(l => l.type === 'image' && !l.lock), word = fancy.layers.find(l => l.type === 'text');
  pic.tone = { bright: 10, contrast: 5, vivid: 15, warm: -5, blur: 2 }; pic.erase = [{ r: 12, d: [10, 10, 40, 40] }]; word.bend = { arc: 40, grow: 20, sizes: [100, 130] };
  assert.deepEqual(C.check(fancy).errors, []);
  const fancyBack = (await C.unpack(await C.pack(fancy, () => PNG))).cfg, picBack = fancyBack.layers.find(l => l.id === pic.id);
  assert.deepEqual([picBack.tone, picBack.erase, fancyBack.layers.find(l => l.id === word.id).bend], [pic.tone, pic.erase, word.bend]);
  const forAi = C.wrap(fancy); assert.equal(forAi.layers.find(l => l.id === pic.id).erase, undefined, '給 AI 的不帶橡皮擦');
  assert.deepEqual(C.unwrap(forAi, fancy).layers.find(l => l.id === pic.id).erase, pic.erase, '貼回來要沿用橡皮擦');
  assert(C.check(Object.assign(clone(fancy), { layers: fancy.layers.map(l => l.id === pic.id ? { ...l, tone: { foo: 1 } } : l) })).errors.join().includes('tone'));

  // 別的程式壓的 ZIP（有壓縮、多包一層資料夾）也要能開；缺圖要說出來
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'thumb-css-'));
  try {
    const py = `import zipfile,sys,json
z=zipfile.ZipFile(sys.argv[1]);o=zipfile.ZipFile(sys.argv[2],'w',zipfile.ZIP_DEFLATED)
for n in z.namelist():
    if '筆刷' not in n: o.writestr('改好/'+n,z.read(n))
o.close()`;
    fs.writeFileSync(path.join(tmp, 'a.zip'), zip);
    const run = spawnSync('python3', ['-I', '-c', py, path.join(tmp, 'a.zip'), path.join(tmp, 'b.zip')]);
    assert.equal(run.status, 0, String(run.stderr));
    const other = await C.unpack(new Uint8Array(fs.readFileSync(path.join(tmp, 'b.zip'))));
    assert.deepEqual(other.missing, ['圖片/筆刷.png']);
    assert(other.cfg.layers.some(l => l.id === '底圖' && l.src === PNG));

    const cli = (...a) => execFileSync(process.execPath, [path.join(root, 'thumbnail-css-core-v1.js'), ...a], { encoding: 'utf8' });
    fs.writeFileSync(path.join(tmp, 'p.json'), JSON.stringify([{ op: 'update', layerId: '主標', set: { text: '$999' } }]));
    cli('patch', path.join(root, 'thumbnail-css-start-v1.json'), path.join(tmp, 'p.json'), path.join(tmp, 'n.json'));
    assert.match(cli('check', path.join(tmp, 'n.json')), /格式正確/);
    assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'n.json'))).layers.find(l => l.id === '主標').text, '$999');
    cli('pack', path.join(root, 'thumbnail-css-start-v1.json'), path.join(tmp, 'c.zip'));
    assert.match(cli('check', path.join(tmp, 'c.zip')), /格式正確/);
    cli('patch', path.join(tmp, 'c.zip'), path.join(tmp, 'p.json'), path.join(tmp, 'd.zip'));
    const d = await C.unpack(new Uint8Array(fs.readFileSync(path.join(tmp, 'd.zip'))));
    assert.deepEqual(d.missing, []);
    assert.equal(d.cfg.layers.find(l => l.id === '主標').text, '$999');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }

  const setup = JSON.parse(read('thumbnail-css-setup-v1.json'));
  for (const v of setup.versions) {
    const cfg = JSON.parse(read(v.file));
    assert.deepEqual(C.check(cfg).errors, []);
    for (const l of cfg.layers) if (l.type === 'image') { assert(fs.existsSync(path.join(root, l.src)), l.src); if (l.id === '人物') assert.match(l.src, /person-here\.png$/, '公開頁不放人物照片'); }
  }
  const tpl = JSON.parse(read('thumbnail-css-templates-v1.json'));
  for (const t of tpl.layouts) for (const [id, st] of Object.entries(t.layers)) {
    const s = clone(st); if (s.hot) { delete s.hot.pick; s.hot.text = s.hot.text || ''; }
    assert.deepEqual(C.check({ canvas: { w: 1280, h: 720 }, layers: [{ id, type: 'text', text: '字', ...s }] }).errors, [], t.name);
  }
  for (const t of tpl.layouts) {
    assert(fs.existsSync(path.join(root, t.preview)), t.preview);
    const layers = t.images.map(({ above, ...q }) => ({ type: 'image', ...q }));
    assert.deepEqual(C.check({ canvas: { w: 1280, h: 720 }, layers }).errors, [], t.name);
    for (const l of layers) { assert(fs.existsSync(path.join(root, l.src)), l.src); if (l.id === '人物') assert.match(l.src, /person-here\.png$/, '公開頁不放人物照片'); }
  }
  const registry = JSON.parse(read('one-tools-registry-v1.json'));
  const companion = registry.tools.find(t => t.id === 'thumbnail-frame').guide.companions[0];
  assert.equal(companion.schema, C.SCHEMA);
  // 12-27 起首頁的手調台指到 Claude 上的現行版；公開檔保留不刪
  assert.equal(companion.href, 'https://claude.ai/artifact/ApcrPt7S8HPpw4nhBnqTHS');
  for (const f of ['thumbnail-css.html', companion.ai_guide]) assert(fs.existsSync(path.join(root, f)));
{ // 外部網址換寫法也要擋；一般 CSS 和內嵌圖不能誤擋
  const C = require('../thumbnail-css-core-v1.js'), base = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '../thumbnail-css-start-v1.json'), 'utf8'));
  const bad = x => C.check({ ...base, ...x }).errors.length;
  for (const css of ['a{background:image-set("https://x.y/a" 1x)}', 'a{background:u\\72l(https://x.y)}', 'a{background:url(/**/"//x.y")}', 'a{content:"/*"} b{background:url(https://x.y/p)}']) assert(bad({ css }), css);
  assert.equal(bad({ css: '.f::before{content:"\\2605"} a{background:url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\'/%3E")}' }), bad({}));
  assert(bad({ ref: 'https://x.y/a.png' })); assert.equal(bad({ ref: 'data:image/png;base64,AA' }), bad({}));
}
{ // 素材清單和資料庫名稱要跟縮圖品牌框一致，兩邊才是同一個素材庫
  const read = f => require('node:fs').readFileSync(require('node:path').join(__dirname, '..', f), 'utf8'), a = read('thumbnail-frame.html'), b = read('thumbnail-css.html');
  for (const k of ['LIB_BUILTIN', 'LIB_EMOTION']) { const q = new RegExp(k + '=(\\[\\[.*?\\]\\]);'); assert.equal(q.exec(b)[1], q.exec(a)[1], k); }
  for (const t of [a, b]) assert(t.includes('one-thumbnail-cutouts'));
  assert(!/objectStore\('items'\)\.(delete|clear|put)/.test(b), '手調台不能刪改素材庫');
}
  console.log('PASS: 縮圖手調台 格式、patch、ZIP 往返、CLI、公開範本');
})().catch(e => { console.error(e); process.exit(1); });
