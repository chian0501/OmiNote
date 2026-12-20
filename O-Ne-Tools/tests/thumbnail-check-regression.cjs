'use strict';
/**
 * 縮圖品牌框檢查器 V1：每條規則「該過的過、該擋的擋」，patch 套上去要真的修好。
 * 只跑 node，不開瀏覽器。
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../thumbnail-check-v1.js');

const schema = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'thumbnail-check.schema.json'), 'utf8'));
assert.equal(schema.$id, C.RULES_VERSION, 'schema 版本要跟檢查器一致');

function base() {
  return {
    mode: 'cover', cornerContent: 'logo', cornerPosition: 'top-right', fields: {},
    textLayers: {
      title: { style: 'A', text: '人少又便宜？', align: 'center', size: 140, x: 700, y: 200, tilt: -3, skew: 6, font: 'round', hotColor: 'gold' },
      tag1: { style: 'B', text: '出發必看', align: 'center', size: 66, x: 700, y: 700, tilt: -3 }
    },
    subjects: [{ scale: 80, x: 1350, y: 600 }]
  };
}
const META = { imageAspect: { subject1: 0.6 }, faces: [{ x: 1250, y: 260, w: 200, h: 220 }], videoTitle: '大阪環球影城 USJ 一日攻略｜出發前必看 Q&A', approvedText: { title: '人少又便宜？', tag1: '出發必看' } };
function rules(rep) { return rep.errors.concat(rep.warnings).map(e => e.rule + ':' + e.layerId); }
function fixed(snap, meta, rule) {
  const rep = C.check(snap, meta);
  const hits = rep.errors.concat(rep.warnings).filter(e => e.rule === rule);
  assert(hits.length, rule + ' 應該要擋');
  hits.forEach(e => {
    for (const k of ['rule', 'level', 'layerId', 'field', 'got', 'expected', 'message', 'patch']) assert(k in e, rule + ' 錯誤少了 ' + k);
  });
  const patched = C.applyPatch(snap, hits.flatMap(e => e.patch || []));
  const again = C.check(patched, meta).errors.concat(C.check(patched, meta).warnings).filter(e => e.rule === rule);
  return { hits, again, patched };
}

// 0. 乾淨的版面全過
{
  const rep = C.check(base(), META);
  assert.deepEqual(rules(rep), [], '乾淨版面不該有錯：' + JSON.stringify(rep, null, 1));
  assert.equal(rep.ok, true);
}

// 1. 160×90 可讀（只提醒不擋）
{
  const s = base(); s.textLayers.title.size = 60;
  const rep = C.check(s, META);
  assert.equal(rep.ok, true, '字小只提醒，不擋');
  const r = fixed(s, META, 'readable160');
  assert.equal(r.hits[0].level, 'warn');
  assert.equal(r.again.length, 0, '套 patch 後要可讀');
}

// 2. 溢字（超出畫面）＋patch 一次推回安全區
{
  const s = base(); s.textLayers.tag1.x = 1880; s.textLayers.tag1.y = 1040;
  const r = fixed(s, META, 'overflow');
  assert.equal(r.again.length, 0);
  assert.equal(C.check(r.patched, META).errors.filter(e => e.rule === 'safeArea').length, 0, '溢字 patch 要一次推進安全區');
}
{
  const s = base(); s.textLayers.title.text = '這是一個超級無敵長到不行的縮圖主標題文字'; s.textLayers.title.size = 200;
  const r = fixed(s, Object.assign({}, META, { approvedText: undefined }), 'overflow');
  assert.equal(r.hits[0].field, 'size', '整框比畫面大要縮字');
  assert.equal(r.again.length, 0);
}

// 3. 安全區：太靠邊、壓右上角標、壓右下片長
for (const [x, y, why] of [[205, 500, '太靠邊'], [1700, 80, '角標'], [1700, 950, '右下片長區']]) {
  const s = base(); Object.assign(s.textLayers.tag1, { x, y });
  const r = fixed(s, META, 'safeArea');
  assert(r.hits[0].message.includes(why), why + ' 要寫在訊息裡：' + r.hits[0].message);
  assert.equal(r.again.length, 0, why + ' 套 patch 後要過');
}
{ // 角標關掉或搬到左上，右上就不算禁區
  const s = base(); Object.assign(s.textLayers.tag1, { x: 1600, y: 80 }); s.cornerPosition = 'top-left'; s.textLayers.title.y = 300;
  assert.equal(C.check(s, META).errors.filter(e => e.rule === 'safeArea').length, 0);
}

// 4. 人物合計 ≤ 1/3（可調）；貼圖不算；patch 等比縮、位置不動
{
  const s = base(); s.subjects = [{ scale: 100, x: 1400, y: 540 }, { scale: 100, x: 600, y: 540 }];
  const meta = Object.assign({}, META, { imageAspect: { subject1: 0.7, subject2: 0.7 }, faces: [] });
  const r = fixed(s, meta, 'subjectArea');
  assert.equal(r.again.length, 0);
  assert.equal(r.patched.subjects[0].x, 1400, '鎖品質不鎖位置：位置不動');
  assert(!r.hits[0].patch.some(p => 'x' in p.set || 'y' in p.set));
  assert.equal(C.check(s, meta, { subjectArea: { maxRatio: 0.8 } }).errors.filter(e => e.rule === 'subjectArea').length, 0, '門檻可調');
  const st = base(); st.subjects = [{ scale: 200, x: 960, y: 540, sticker: 'emo-sweat' }];
  assert.equal(C.check(st, Object.assign({}, META, { imageAspect: { subject1: 1 } })).errors.filter(e => e.rule === 'subjectArea').length, 0, '內建圖案不算人物');
  const s3 = JSON.parse(JSON.stringify(s)); s3.subjects[0].scale = 80;
  assert.equal(C.check(s3, Object.assign({}, meta, { notPerson: ['subject2'] })).errors.filter(e => e.rule === 'subjectArea').length, 0, '標成非人物的格不算');
}
{ // 聯集：兩個人疊在一起不重複算
  assert.equal(C.unionArea([{ left: 0, top: 0, right: 100, bottom: 100 }, { left: 50, top: 0, right: 150, bottom: 100 }]), 15000);
}

// 5. 主標不重複影片標題
{
  const s = base(); s.textLayers.title.text = 'USJ一日攻略';
  const r = fixed(s, META, 'titleNotVideoTitle');
  assert.equal(r.hits[0].patch, null, '主標要人或 AI 重寫，不給自動 patch');
  assert.equal(r.hits[0].level, 'warn', '規格：主標與片名相似是警告級');
  assert.equal(C.check(base(), META).errors.filter(e => e.rule === 'titleNotVideoTitle').length, 0, '「人少又便宜？」跟片名不同要過');
}

// 6. 標籤不蓋臉
{
  const s = base(); Object.assign(s.textLayers.tag1, { x: 1350, y: 330 });
  const r = fixed(s, META, 'labelOverFace');
  assert.equal(r.again.length, 0, '移開後不蓋臉');
  const noFace = C.check(s, Object.assign({}, META, { faces: undefined }));
  assert(noFace.skipped.some(k => k.rule === 'labelOverFace'), '沒給臉要寫在 skipped');
}

// 7. 爆炸框、對話框各最多 1（警告條、純字不算）
{
  const s = base();
  s.textLayers.bubble1 = { style: 'B', text: '好多人！', align: 'center', size: 54, x: 500, y: 500, tilt: 0, shape: 'shout', tail: 'none' };
  s.textLayers.bubble2 = { style: 'B', text: '衝啊！', align: 'center', size: 50, x: 900, y: 450, tilt: 0, shape: 'shout', tail: 'none' };
  const r = fixed(s, Object.assign({}, META, { approvedText: undefined }), 'frameCount');
  assert.equal(r.hits.length, 1);
  assert.equal(r.hits[0].layerId, 'bubble2');
  assert.equal(r.again.length, 0, '多的那個改純字就過');
  s.textLayers.bubble2.shape = 'talk';
  assert.equal(C.check(s, META).errors.filter(e => e.rule === 'frameCount').length, 0, '一爆炸一對話可以');
  s.textLayers.bubble2.shape = 'ribbon'; s.textLayers.bubble1.shape = 'talk';
  assert.equal(C.check(s, META).errors.filter(e => e.rule === 'frameCount').length, 0, '警告條不算對話框');
}

// 8. CI 六色：藍要放行，錯色擋並給最近的頻道色
{
  const s = base(); s.textLayers.tag1.boxColor = 'blue'; s.textLayers.title.hotColor = 'blue';
  s.textLayers.title.spans = [{ start: 0, end: 2, color: '#3F8FB7', scale: 120 }, { start: 2, end: 3, color: 'blue' }];
  assert.equal(C.check(s, META).errors.filter(e => e.rule === 'ciColors').length, 0, '藍字藍底都要放行');
  s.textLayers.tag1.boxColor = 'purple'; s.textLayers.title.spans[1].color = '#000000';
  const r = fixed(s, META, 'ciColors');
  assert.equal(r.hits.length, 2);
  assert.equal(r.patched.textLayers.title.spans[1].color, 'brown', '純黑換成最近的深咖啡');
  assert.equal(r.again.length, 0);
}

// 9. 逐字比對
{
  const s = base(); s.textLayers.title.text = '人少又便宜!';
  const r = fixed(s, META, 'exactText');
  assert.equal(r.hits[0].expected, '人少又便宜？');
  assert.equal(r.again.length, 0);
  const s2 = base(); s2.textLayers.title.text = '人少又便宜？ \r\n';
  assert.equal(C.check(s2, META).errors.filter(e => e.rule === 'exactText').length, 0, '前後空白、換行符號不算錯');
}

// 10. 交付 1280×720 且 < 2MB
{
  const ok = C.check(base(), Object.assign({}, META, { export: { width: 1280, height: 720, bytes: 1500000 } }));
  assert.equal(ok.errors.filter(e => e.rule === 'exportSpec').length, 0);
  const bad = C.check(base(), Object.assign({}, META, { export: { width: 1920, height: 1080, bytes: 2 * 1024 * 1024 } }));
  assert.deepEqual(bad.errors.filter(e => e.rule === 'exportSpec').map(e => e.field), ['size', 'bytes']);
}

// 11. 未知欄位要報錯（AI 寫錯字段不能被默默吃掉）
{
  const s = base(); s.textLayers.title.colour = 'red'; s.textLayers.headline = { style: 'A', text: 'x' };
  const errs = C.check(s, META).errors.filter(e => e.rule === 'unknownField');
  assert.deepEqual(errs.map(e => e.layerId + '.' + e.field).sort(), ['headline.(layer)', 'title.colour']);
}

// 12. 吃得下三種輸入：snapshot、專案包、THUMBNAIL-FRAME 設定 JSON；level 可調成 off
{
  const pkg = { schema: 'o-ne.project-package.v1', tool_id: 'thumbnail-frame', data: base() };
  assert.equal(C.check(pkg, META).ok, true);
  const ai = { component_id: 'THUMBNAIL-FRAME', schema: 'o-ne.thumbnail-frame.ready.v1', corner: { content: 'logo', position: 'top-right' }, text_layers: base().textLayers };
  assert.equal(C.check(ai, META).ok, true);
  const s = base(); s.textLayers.title.text = 'USJ一日攻略';
  assert.equal(C.check(s, META, { titleNotVideoTitle: { level: 'off' }, exactText: { level: 'off' } }).ok, true);
  assert.throws(() => C.check({ schema: 'o-ne.project-package.v1', tool_id: 'move-card', data: {} }), /不是縮圖品牌框/);
}

// 13. applyPatch 不改到原物件；op 寫錯、layerId 寫錯要擋
{
  const s = base(); const before = JSON.stringify(s);
  C.applyPatch(s, [{ op: 'update', layerId: 'title', set: { x: 800 } }]);
  assert.equal(JSON.stringify(s), before, 'applyPatch 要回傳新物件');
  assert.throws(() => C.applyPatch(s, [{ op: 'delete', layerId: 'tag1' }]), /op 只能是/);
  assert.throws(() => C.applyPatch(s, [{ op: 'update', layerId: 'nope', set: {} }]), /不認得 layerId/);
}

// 14. 自修迴路：同錯連 2 輪就轉給人；能修的修到好
{
  const s = base(); s.layers = [{ id: 'frame', kind: 'frame' }, { id: 'bg', kind: 'background' }];
  const out = C.autoFix(s, META);
  assert.equal(out.ok, false);
  assert.deepEqual(out.needsHuman.map(e => e.rule), ['stackOrder'], '改不了的轉給人');
  const s2 = base(); s2.textLayers.tag1.x = 1880; s2.textLayers.tag1.y = 1040; s2.textLayers.tag1.boxColor = '#123456';
  const out2 = C.autoFix(s2, META);
  assert.equal(out2.ok, true, JSON.stringify(out2.report.errors));
  assert(out2.rounds.length <= 3, '能修的兩輪內修好');
  // 每次 patch 都修不好同一個錯（模擬卡住）：第 2 輪就停
  const stuck = C.autoFix(s2, META, { safeArea: { marginX: 1000 } });
  assert.equal(stuck.ok, false);
  assert(stuck.rounds.length <= 3, '同錯連錯 2 輪就停，不無限重試');
  assert(stuck.needsHuman.length > 0);
}

// 15. 隨機 20 組亂排版，自修成功率（第一步的自檢數字；正式「20 組 AI patch」在第三步接工具實測）
{
  let seed = 1219;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const pick = a => a[Math.floor(rnd() * a.length)];
  let ok = 0; const fails = [];
  for (let i = 0; i < 20; i++) {
    const s = base();
    s.textLayers.title = Object.assign(s.textLayers.title, { x: Math.round(rnd() * 1920), y: Math.round(rnd() * 1000), size: 80 + Math.round(rnd() * 120), hotColor: pick(['gold', 'blue', 'pink']) });
    s.textLayers.tag1 = Object.assign(s.textLayers.tag1, { x: Math.round(rnd() * 1920), y: Math.round(rnd() * 1080), boxColor: pick(['red', 'blue', '#00FF00', 'gold']) });
    s.textLayers.bubble1 = { style: 'B', text: '好多人', align: 'center', size: 54, x: Math.round(rnd() * 1920), y: Math.round(rnd() * 1000), tilt: 0, shape: 'shout', tail: 'none' };
    s.textLayers.bubble2 = { style: 'C', text: '衝', align: 'center', size: 50, x: Math.round(rnd() * 1920), y: Math.round(rnd() * 1000), tilt: 0, shape: pick(['shout', 'talk']), tail: 'none' };
    s.subjects = [{ scale: 60 + Math.round(rnd() * 80), x: 1300, y: 600 }];
    const meta = { imageAspect: { subject1: 0.7 }, faces: [{ x: 1200, y: 250, w: 200, h: 200 }] };
    const out = C.autoFix(s, meta);
    if (out.ok) ok++; else fails.push(out.needsHuman.map(e => e.rule + ':' + e.layerId).join(' '));
  }
  console.log('隨機 20 組自修成功率：' + ok + '/20 = ' + (ok * 5) + '%' + (fails.length ? '（轉給人：' + fails.join('；') + '）' : ''));
  assert(ok >= 16, '自修成功率太低：' + ok + '/20');
}

// 16. 局部改字 spans：mode 只有 fill／whiteOutline／whiteBacking，省略＝填色；範圍、大小檢查
{
  const s = base(); s.textLayers.title.spans = [{ start: 0, end: 2, color: 'gold', scale: 150 }, { start: 2, end: 4, mode: 'whiteOutline' }, { start: 4, end: 5, mode: 'whiteBacking', color: 'cream' }];
  assert.equal(C.check(s, META).errors.filter(e => e.rule === 'spans').length, 0, '合法 spans 要放行');
  s.textLayers.title.spans = [{ start: 0, end: 2, mode: 'whiteframe' }, { start: 3, end: 99 }, { start: 0, end: 1, scale: 300 }, { start: 0, end: 1, colour: 'red' }];
  const r = fixed(s, META, 'spans');
  assert.deepEqual(r.hits.map(e => e.field), ['spans[0].mode', 'spans[1].start', 'spans[2].scale', 'spans[3].colour']);
  assert.equal(r.again.length, 0, '套 patch 後 spans 要合法');
}

// 17. 疊放順序：主體／圖案放到字前面要擋；圖層清單順序錯要擋
{
  const s = base(); s.subjects[0].front = true;
  const r = fixed(s, META, 'stackOrder');
  assert.equal(r.again.length, 0);
  const s2 = base(); s2.layers = [{ id: 'bg', kind: 'background' }, { id: 'p1', kind: 'subject' }, { id: 't', kind: 'text' }, { id: 'act', kind: 'activity' }, { id: 'f', kind: 'frame' }];
  assert.equal(C.check(s2, META).errors.filter(e => e.rule === 'stackOrder').length, 0, '正確順序要過');
  s2.layers = [{ id: 'bg', kind: 'background' }, { id: 'act', kind: 'activity' }, { id: 't', kind: 'text' }];
  assert.equal(C.check(s2, META).errors.filter(e => e.rule === 'stackOrder').length, 1);
}

// 18. 人物接近上限（>30%）提醒、不擋
{
  const s = base(); s.subjects = [{ scale: 100, x: 1300, y: 540 }];
  const rep = C.check(s, Object.assign({}, META, { imageAspect: { subject1: 0.57 }, faces: [] }));
  const hit = rep.warnings.filter(e => e.rule === 'subjectArea');
  assert.equal(hit.length, 1, JSON.stringify(rep));
  assert.equal(rep.errors.filter(e => e.rule === 'subjectArea').length, 0);
}

// ---------- 第三步：圖層 JSON＋patch ----------
function full() {
  const s = base();
  s.fields = { zoom: '100', positionX: '0', positionY: '0', backgroundColor: '#151a23', cornerText: '', cornerTextColor: '#fdf3e7' };
  s.textLayers = Object.assign(JSON.parse(JSON.stringify(C.TEXT_DEFAULTS)), s.textLayers);
  s.subjects = [{ scale: 80, x: 1350, y: 600, front: false, rot: 0, flip: false, outline: 0 }, null, null, { scale: 20, x: 640, y: 420, front: false, rot: 15, flip: false, outline: 0, sticker: 'emo-sweat' }];
  s.subject = JSON.parse(JSON.stringify(s.subjects[0]));
  s.activity = { on: false, scale: 40, x: 1500, y: 700, badge: '抽獎', rot: 0, flip: false, outline: 0, bdx: 0, bdy: 0, bscale: 100, brot: -8, circle: false };
  return s;
}

// 19. 圖層 JSON：順序固定 背景→主體→字→活動→框；轉過去再轉回來不掉東西；未知欄位、kind、id 要擋
{
  const s = full();
  const doc = C.toLayers(s);
  assert.equal(doc.schema, C.LAYERS_SCHEMA);
  assert.deepEqual([...new Set(doc.layers.map(l => l.kind))], ['background', 'subject', 'text', 'activity', 'frame']);
  assert.deepEqual(doc.layers.filter(l => l.kind === 'subject').map(l => l.id), ['subject1', 'subject4'], '空格（null）不列');
  const back = C.fromLayers(JSON.parse(JSON.stringify(doc)));
  delete back.layers;
  assert.deepEqual(back, s, '圖層 JSON 轉回存檔要一模一樣');
  assert.deepEqual(C.toLayers(back), doc, '再轉一次也一樣');
  assert.equal(C.check(doc, META).errors.filter(e => e.rule === 'stackOrder').length, 0, '圖層 JSON 直接丟檢查器要能過');
  const bad = JSON.parse(JSON.stringify(doc)); bad.layers[1].colour = 'red';
  assert.throws(() => C.fromLayers(bad), e => e.detail && e.detail.layerId === 'subject1' && e.detail.field === 'colour');
  const bad2 = JSON.parse(JSON.stringify(doc)); bad2.layers.push({ id: 'arrow', kind: 'shape' });
  assert.throws(() => C.fromLayers(bad2), /kind 不認得/);
  const bad3 = JSON.parse(JSON.stringify(doc)); bad3.layers.push({ id: 'title', kind: 'text', text: 'x' });
  assert.throws(() => C.fromLayers(bad3), /重複/);
  const bad4 = JSON.parse(JSON.stringify(doc)); bad4.extra = 1;
  assert.throws(() => C.fromLayers(bad4), /不認得欄位「extra」/);
  // 順序被改亂，檢查器要抓到
  const swapped = JSON.parse(JSON.stringify(doc)); swapped.layers.push(swapped.layers.splice(1, 1)[0]);
  assert.equal(C.check(swapped, META).errors.filter(e => e.rule === 'stackOrder').length, 1);
}

// 20. 四種 op：update／add／move／remove，丟什麼格式回什麼格式
{
  const s = full();
  let out = C.applyPatch(s, { schema: C.PATCH_SCHEMA, patches: [
    { op: 'add', kind: 'tag', set: { text: '免排隊', boxColor: 'teal' } },
    { op: 'add', kind: 'bubble', set: { text: '真的假的', shape: 'shout' } },
    { op: 'add', kind: 'sticker', set: { sticker: 'emo-exclaim', x: 1180, y: 300 } },
    { op: 'move', layerId: 'title', dx: 40, dy: -10 },
    { op: 'move', layerId: 'subject1', x: 1400 },
    { op: 'update', layerId: 'background', set: { positionX: '10' } },
    { op: 'remove', layerId: 'tag1' },
    { op: 'add', layerId: 'activity', set: { badge: '抽好禮' } }
  ] });
  assert.equal(out.textLayers.tag2.text, '免排隊', 'tag1 有字，add tag 要找下一個空的 tag2');
  assert.equal(out.textLayers.tag2.style, 'A', '有字沒寫樣式用 A');
  assert.equal(out.textLayers.tag2.size, 66, '沒寫的欄位用工具預設');
  assert.equal(out.textLayers.bubble1.shape, 'shout');
  assert.equal(out.subjects[4].sticker, 'emo-exclaim', '圖案從第 4 格以後找空格（第 4 格有人用 → 第 5 格）');
  assert.equal(out.subjects[1], null, '第 2、3 格留給人物，圖案不佔');
  assert.equal(out.textLayers.title.x, 740); assert.equal(out.textLayers.title.y, 190);
  assert.equal(out.subjects[0].x, 1400); assert.equal(out.subjects[0].y, 600, '只給 x 就只動 x');
  assert.equal(out.fields.positionX, '10');
  assert.equal(out.textLayers.tag1.style, 'none'); assert.equal(out.textLayers.tag1.text, '');
  assert.equal(out.activity.on, true); assert.equal(out.activity.badge, '抽好禮');
  out = C.applyPatch(out, [{ op: 'remove', layerId: 'subject4' }, { op: 'remove', layerId: 'activity' }]);
  assert.equal(out.subjects[3], null); assert.equal(out.activity.on, false);
  // 圖層 JSON、專案包進去，原格式出來
  const doc = C.applyPatch(C.toLayers(s), [{ op: 'update', layerId: 'title', set: { text: '新標題' } }]);
  assert.equal(doc.schema, C.LAYERS_SCHEMA); assert.equal(doc.layers.find(l => l.id === 'title').text, '新標題');
  const pkg = { schema: 'o-ne.project-package.v1', tool_id: 'thumbnail-frame', assets: [{ input_key: 'id:fileInput', zip_path: 'assets/bg.png' }], data: s };
  const pkg2 = C.applyPatch(pkg, [{ op: 'update', layerId: 'tag1', set: { text: '改了' } }]);
  assert.equal(pkg2.schema, 'o-ne.project-package.v1'); assert.deepEqual(pkg2.assets, pkg.assets, '專案包的圖片清單不動');
  assert.equal(pkg2.data.textLayers.tag1.text, '改了'); assert.equal(pkg.data.textLayers.tag1.text, '出發必看', '原專案包不被改');
}

// 21. 寫錯要擋，錯誤帶 第幾個／layerId／欄位／收到／應該
{
  const s = full();
  const cases = [
    [[{ op: 'update', layerId: 'title', set: { colour: 'red' } }], 'title', 'colour'],
    [[{ op: 'update', layerId: 'subject1', set: { size: 30 } }], 'subject1', 'size'],
    [[{ op: 'update', layerId: 'title', set: { x: 1 }, why: 'x' }], 'title', 'why'],
    [[{ op: 'remove', layerId: 'title' }], 'title', 'op'],
    [[{ op: 'update', layerId: 'frame', set: { cornerPosition: 'top-left' } }], 'frame', 'layerId'],
    [[{ op: 'add', layerId: 'title', set: { text: 'x' } }], 'title', 'layerId'],
    [[{ op: 'add', layerId: 'subject2', set: { x: 100 } }], 'subject2', 'set.sticker'],
    [[{ op: 'update', layerId: 'subject2', set: { x: 100 } }], 'subject2', 'layerId'],
    [[{ op: 'move', layerId: 'tag1' }], 'tag1', 'x'],
    [[{ op: 'move', layerId: 'tag1', x: 10, dx: 5 }], 'tag1', 'dx'],
    [[{ op: 'add', kind: 'arrow', set: {} }], null, 'kind'],
    [[{ op: 'update', layerId: 'subject11', set: { x: 1 } }], 'subject11', 'layerId'],
    [{ schema: 'o-ne.thumbnail-patch.v0', patches: [] }, null, 'schema'],
    [[{ op: 'update', layerId: 'bubble1', set: { shape: 'burst' } }], 'bubble1', 'shape'],
    [[{ op: 'add', kind: 'sticker', set: { sticker: 'emo-star' } }], 'subject5', 'sticker'],
    [[{ op: 'update', layerId: 'title', set: { style: 'D' } }], 'title', 'style'],
    [[{ op: 'update', layerId: 'title', set: { text: ['a', 'b'] } }], 'title', 'text']
  ];
  cases.forEach(([p, id, field], i) => {
    assert.throws(() => C.applyPatch(s, p), e => {
      assert(e.detail, '第 ' + i + ' 組要帶 detail');
      assert.equal(e.detail.layerId, id, '第 ' + i + ' 組 layerId'); assert.equal(e.detail.field, field, '第 ' + i + ' 組 field：' + e.message);
      return true;
    });
  });
  // 標籤三個都滿了再 add tag 要擋
  const s2 = C.applyPatch(s, [{ op: 'add', kind: 'tag', set: { text: 'a' } }, { op: 'add', kind: 'tag', set: { text: 'b' } }]);
  assert.throws(() => C.applyPatch(s2, [{ op: 'add', kind: 'tag', set: { text: 'c' } }]), /都在用了/);
}

// 22. 連改 5 次標題，人物、底圖、圖案一個數字都不動
{
  let s = full(); const keep = JSON.stringify({ subjects: s.subjects, fields: s.fields, mode: s.mode, activity: s.activity });
  ['大阪 USJ 攻略', '人少又便宜？', '免排隊秘技', '一日玩到飽', '出發前必看'].forEach(t => {
    s = C.applyPatch(s, [{ op: 'update', layerId: 'title', set: { text: t } }]);
    assert.equal(JSON.stringify({ subjects: s.subjects, fields: s.fields, mode: s.mode, activity: s.activity }), keep, '改標題「' + t + '」動到人物或底圖');
  });
  assert.equal(s.textLayers.title.text, '出發前必看');
}

// ---------- 第四步：局部改字 spans ----------
// 23. 切段：spans 用原字串位置（含換行），行首空白照算；重點字和 spans 可以並存；spans 蓋過重點字
{
  const l = { style: 'A', text: ' 人少又便宜\n冬天去', highlight: '便宜', spans: [{ start: 1, end: 3, mode: 'whiteOutline' }, { start: 7, end: 9, color: 'teal', scale: 150 }] };
  const rows = C.segmentLines(l);
  assert.deepEqual(rows.map(r => r.text), ['人少又便宜', '冬天去']);
  assert.deepEqual(rows[0].segs.map(g => [g.text, g.hot, g.span && (g.span.mode || 'fill')]), [['人少', false, 'whiteOutline'], ['又', false, null], ['便宜', true, null]]);
  assert.deepEqual(rows[1].segs.map(g => [g.text, g.span ? g.span.scale : null]), [['冬天', 150], ['去', null]]);
  assert.equal(C.segScale(rows[1].segs[0], 1), 1.5);
  assert.equal(C.segScale(rows[0].segs[2], 1.3), 1.3, '重點字照 hotSize');
  // 放大的字估框要變寬變高
  const plain = { style: 'A', text: '人少又便宜', size: 100, x: 960, y: 300, align: 'center' };
  const big = Object.assign({}, plain, { spans: [{ start: 0, end: 2, scale: 200 }] });
  const a = C.estimateBox('title', plain), b = C.estimateBox('title', big);
  assert(b.right - b.left > a.right - a.left + 150, '放大兩字框要變寬');
  assert(b.bottom - b.top > a.bottom - a.top, '放大框要變高');
  // 超出範圍的 span 不畫（檢查器另外報錯）
  assert.equal(C.segmentLines({ style: 'A', text: '人少', spans: [{ start: 5, end: 9 }] })[0].segs.length, 1);
}

// 24. patch 改 spans：三種 mode 都收，錯 mode 檢查擋並附修正
{
  const s = full();
  const out = C.applyPatch(s, [{ op: 'update', layerId: 'title', set: { spans: [{ start: 0, end: 1, mode: 'whiteOutline' }, { start: 2, end: 3, mode: 'whiteBacking' }, { start: 3, end: 5, color: 'blue', scale: 120 }] } }]);
  assert.equal(C.check(out, META).errors.filter(e => e.rule === 'spans').length, 0);
  const bad = C.applyPatch(s, [{ op: 'update', layerId: 'title', set: { spans: [{ start: 0, end: 1, mode: 'white' }] } }]);
  const r = fixed(bad, META, 'spans'); assert.equal(r.again.length, 0);
  assert.equal(r.patched.textLayers.title.spans[0].mode, 'fill');
}

// ---------- 第五步：頭像、實際像素面積、疊放 ----------
// 25. avatar 走 patch、圖層 JSON 來回不掉；布林欄位亂填要擋
{
  const s = full();
  const out = C.applyPatch(s, [{ op: 'update', layerId: 'subject1', set: { avatar: true } }]);
  assert.equal(out.subjects[0].avatar, true);
  const back = C.fromLayers(C.toLayers(out));
  assert.equal(back.subjects[0].avatar, true, '圖層 JSON 來回 avatar 要留著');
  assert.throws(() => C.applyPatch(s, [{ op: 'update', layerId: 'subject1', set: { avatar: 'yes' } }]), /只能是 true 或 false/);
  assert.throws(() => C.applyPatch(s, [{ op: 'update', layerId: 'subject1', set: { front: 1 } }]), /只能是 true 或 false/);
  // 頭像的人物面積照圓外框（短邊）算：寬圖變頭像後要變小
  const wide = { mode: 'cover', cornerContent: 'none', cornerPosition: 'top-right', fields: s.fields, textLayers: {}, subjects: [{ scale: 60, x: 960, y: 540, front: false }] };
  const m = { imageAspect: { subject1: 2 } };
  const g = r => (r.errors.concat(r.warnings).find(e => e.rule === 'subjectArea') || {}).got;
  const before = parseFloat(g(C.check(wide, m)));
  const av = JSON.parse(JSON.stringify(wide)); av.subjects[0].avatar = true;
  const after = parseFloat(g(C.check(av, m)) || '0');
  assert(before > after, '頭像面積要比原寬圖小：' + before + ' vs ' + after);
}
// 26. personRatio（工具量的實際像素）優先；修正倍率照面積開根號
{
  const s = full();
  const r1 = C.check(s, Object.assign({}, META, { personRatio: 0.1 }));
  assert(!r1.errors.concat(r1.warnings).some(e => e.rule === 'subjectArea'), '實際只占 10% 不該報');
  const r2 = C.check(s, Object.assign({}, META, { personRatio: 0.6 }));
  const e = r2.errors.find(x => x.rule === 'subjectArea'); assert(e, '占 60% 要擋');
  assert.equal(e.got, '60%');
  const k = e.patch[0].set.scale / (s.subjects[0].scale || 100);
  assert(k > 0.6 && k < 0.72, '倍率約 √(0.3/0.6)≈0.70，拿到 ' + k);
}
// 27. 疊放：主體放字前面就擋（第五步升成擋），一鍵修正改回字後面
{
  const s = full(); s.subjects[0].front = true;
  const r = C.check(s, META);
  const e = r.errors.find(x => x.rule === 'stackOrder'); assert(e, '主體放字前面要擋');
  const fx = C.applyPatch(s, C.patchesOf(r).filter(p => p.layerId === 'subject1'));
  assert.equal(fx.subjects[0].front, false);
}

// 28. 鎖定：照樣報問題，但不附修正，一鍵修正（patchesOf）不會動它
{
  const s = full(); s.subjects[0].front = true; s.subjects[0].locked = true;
  const r = C.check(s, META);
  const e = r.errors.find(x => x.rule === 'stackOrder' && x.layerId === 'subject1'); assert(e, '鎖定的也要報');
  assert.equal(e.patch, null); assert.equal(e.locked, true);
  assert(!C.patchesOf(r).some(p => p.layerId === 'subject1'), '一鍵修正不能改鎖定層');
  const t = base(); t.textLayers.title.text = '人少又便宜人少又便宜人少又便宜人少又便宜'; t.textLayers.title.size = 200; t.textLayers.title.locked = true;
  const r2 = C.check(t, Object.assign({}, META, { approvedText: undefined }));
  assert(r2.errors.some(x => x.rule === 'overflow' && x.layerId === 'title' && x.patch === null), '鎖定的大標超寬：報但不改');
}
// 29. 隱藏：不檢查，列在 skipped
{
  const s = base(); s.textLayers.tag1.hidden = true; s.textLayers.tag1.x = 1900;
  const r = C.check(s, META);
  // exactText 例外：核准文字有 tag1、但它藏起來了，輸出會少字，這條照樣報
  assert(!rules(r).some(x => x.endsWith(':tag1') && !x.startsWith('exactText')), '隱藏的字層不檢查');
  assert(r.skipped.some(x => x.rule === 'hidden' && x.layerId === 'tag1'));
  assert(!r.errors.some(x => x.rule === 'unknownField'), 'locked/hidden/tracking 是認得的欄位');
}
// 30. 一鍵修正只收錯誤級（提醒級不動）
{
  const s = base(); s.textLayers.tag1.size = 30;
  const r = C.check(s, META);
  assert(r.warnings.some(x => x.rule === 'readable160' && x.patch), '小字有提醒');
  assert(!C.patchesOf(r, { errorsOnly: true }).some(p => p.layerId === 'tag1'), 'errorsOnly 不收提醒的修正');
}
// 31. 超寬修正：只縮字級、錨點不動（不再搬到畫面正中央、不改對齊）
{
  const s = base(); Object.assign(s.textLayers.title, { text: '人少又便宜人少又便宜人少又便宜人少又便宜', size: 200, align: 'left', x: 150, y: 150 });
  const r = C.check(s, Object.assign({}, META, { approvedText: undefined }));
  const e = r.errors.find(x => x.rule === 'overflow' && x.layerId === 'title'); assert(e, '超寬要擋');
  const set = e.patch[0].set;
  assert(set.size < 200, '要縮字'); assert(!('align' in set), '不改對齊');
  assert(set.x === undefined || Math.abs(set.x - 150) < 200, '不搬到畫面中央，x=' + set.x);
  assert.deepEqual(e.options, ['shrinkLayer', 'shrinkSpan', 'tracking', 'manual']);
}
// 32. 特調色：核准後不報、一鍵修正不洗；沒核准的才報，並標 approvable
{
  const s = base(); s.textLayers.title.spans = [{ start: 0, end: 2, color: '#FDB21C' }];
  const r1 = C.check(s, META);
  const e = r1.errors.find(x => x.rule === 'ciColors'); assert(e && e.approvable, '沒核准的特調色要報、可核准');
  s.approvedColors = ['#fdb21c'];
  const r2 = C.check(s, META);
  assert(!r2.errors.some(x => x.rule === 'ciColors'), '核准後不報');
  assert.equal(C.applyPatch(s, C.patchesOf(r2)).textLayers.title.spans[0].color, '#FDB21C', '一鍵修正不洗特調色');
  const rt = C.fromLayers(C.toLayers(s));
  assert.deepEqual(rt.approvedColors, ['#fdb21c'], '圖層 JSON 來回不掉核准色');
}
// 33. 主體角色（role）跟 v09 同名；寫錯要報
{
  const s = full();
  const ok = C.applyPatch(s, [{ op: 'update', layerId: 'subject1', set: { role: 'artText', locked: true } }]);
  assert.equal(ok.subjects[0].role, 'artText');
  assert.throws(() => C.applyPatch(s, [{ op: 'update', layerId: 'subject1', set: { role: 'logo' } }]), /role/);
}

console.log('thumbnail-check-regression: all checks passed');
