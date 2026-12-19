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

// 13. applyPatch 不改到原物件；第一步只收 update
{
  const s = base(); const before = JSON.stringify(s);
  C.applyPatch(s, [{ op: 'update', layerId: 'title', set: { x: 800 } }]);
  assert.equal(JSON.stringify(s), before, 'applyPatch 要回傳新物件');
  assert.throws(() => C.applyPatch(s, [{ op: 'remove', layerId: 'tag1' }]), /只支援 op "update"/);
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

console.log('thumbnail-check-regression: all checks passed');
