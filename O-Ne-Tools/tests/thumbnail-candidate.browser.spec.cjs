'use strict';
// 縮圖品牌框候選版（PR #140）：鎖定、隱藏、核准特調色、重點字跟字、字層 PNG 帶貼圖、超寬三選項、原稿對照、候選 ZIP 的實測。
// 素材一樣是內建貼圖＋patch 寫的字，不碰真圖。結果印成 ::notice，截圖進 test-results。
const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const crypto = require('node:crypto');

const PAGE = '/O-Ne-Tools/thumbnail-frame.html';
const results = {};
const STICKER = { x: 1300, y: 600, scale: 30 };
const STICKER_BOX = [1220, 520, 1380, 680];

test.describe.configure({ mode: 'serial' });
const shots = {};
test.afterAll(() => {
  console.log('::notice title=thumbnail-candidate results::' + JSON.stringify(results));
  Object.keys(shots).forEach(name => {
    const b64 = shots[name], size = 60000, total = Math.ceil(b64.length / size);
    for (let i = 0; i < total; i++) console.log('PREVIEW_B64 ui_' + name + ' ' + i + ' ' + total + ' ' + b64.slice(i * size, (i + 1) * size));
  });
});
// 介面截圖（給 Omi 看按鈕長怎樣）：看不到的元件就跳過，不讓測試失敗
async function uiShot(page, name, locator) {
  try { const buf = await locator.screenshot({ timeout: 4000 }); shots[name] = buf.toString('base64'); } catch (e) { results['shotSkipped_' + name] = String(e.message || e).slice(0, 80); }
}
async function viewShot(page, name) {
  const b = await page.locator('#canvas').boundingBox();
  if (!b) return;
  const buf = await page.screenshot({ clip: { x: b.x, y: b.y, width: b.width, height: b.height } });
  shots[name] = buf.toString('base64');
}

async function open(page) {
  await page.goto(PAGE);
  await expect(page.locator('#canvas')).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-one-workspace-ready', '1');
  await page.evaluate(() => document.fonts.ready);
  await settle(page);
}
async function artwork(page) {
  const url = await page.locator('#canvas').evaluate(c => c.toDataURL('image/png'));
  return crypto.createHash('sha256').update(url).digest('hex');
}
async function settle(page) {
  let previous;
  await expect.poll(async () => {
    const current = await artwork(page);
    const stable = current === previous;
    previous = current;
    return stable;
  }, { intervals: [300, 400, 600, 800], timeout: 20000 }).toBe(true);
}
async function files(page) {
  await page.locator('.one-workspace-header-actions').getByRole('button', { name: /^(專案)?檔案$/ }).click();
  await expect(page.locator('#one-workspace-files')).toBeVisible();
}
async function closeFiles(page) {
  await page.locator('.one-workspace-dialog-head').getByRole('button', { name: '關閉' }).click();
}
async function download(page, locator, info, name) {
  const pending = page.waitForEvent('download');
  await locator.click();
  const result = await pending;
  const target = info.outputPath(name + '-' + result.suggestedFilename().replace(/[^\w.-]+/g, '_'));
  await result.saveAs(target);
  return { target, bytes: await fs.readFile(target), name: result.suggestedFilename() };
}
async function upload(page, button, target) {
  const pending = page.waitForEvent('filechooser');
  await button.click();
  await (await pending).setFiles(target);
}
async function loadJSON(page, info, name, payload) {
  const target = info.outputPath(name + '.json');
  await fs.writeFile(target, JSON.stringify(payload, null, 2));
  await files(page);
  await upload(page, page.locator('.one-workspace-native-files [data-action="load"],.one-workspace-native-files #loadJson').first(), target);
  await closeFiles(page).catch(() => {});
  await settle(page);
}
async function state(page, info, name) {
  await files(page);
  const json = await download(page, page.locator('.one-workspace-native-files #jsonBtn').first(), info, name);
  await closeFiles(page);
  return JSON.parse(json.bytes.toString());
}
async function shot(page, info, name) {
  const target = info.outputPath(name + '.png');
  await page.locator('#canvas').screenshot({ path: target });
  await info.attach(name, { path: target, contentType: 'image/png' });
}
// 解 PNG 數某個範圍有多少個不透明像素（alpha > 16）
async function opaqueIn(page, bytes, box) {
  return page.evaluate(async ({ b64, box }) => {
    const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const bmp = await createImageBitmap(new Blob([bin], { type: 'image/png' }));
    const c = new OffscreenCanvas(bmp.width, bmp.height), x = c.getContext('2d');
    x.drawImage(bmp, 0, 0);
    const d = x.getImageData(box[0], box[1], box[2] - box[0], box[3] - box[1]).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 16) n++;
    return { width: bmp.width, height: bmp.height, opaque: n };
  }, { b64: bytes.toString('base64'), box });
}
function base(text, spans, highlight) {
  const title = { style: 'A', text, highlight: highlight || '', align: 'left', size: 120, x: 150, y: 150, tilt: -3, skew: 6, font: 'round' };
  if (spans) title.spans = spans;
  return [
    { op: 'update', layerId: 'title', set: title },
    { op: 'add', layerId: 'subject4', set: { sticker: 'cp-check', x: STICKER.x, y: STICKER.y, scale: STICKER.scale } }
  ];
}
async function editTitle(page, text) {
  await page.locator('[data-text-layer="title"]').first().click();
  await page.locator('#layerText').fill(text);
  await settle(page);
}
const titleOf = s => (s.text_layers || s.textLayers || {}).title || {};
const subjectsOf = s => s.subjects || [];

async function canvasPixels(page, box) {
  return page.locator('#canvas').evaluate((c, box) => {
    const d = c.getContext('2d').getImageData(box[0], box[1], box[2] - box[0], box[3] - box[1]).data;
    let h = 0; for (let i = 0; i < d.length; i += 4) h = (h * 31 + d[i] + d[i + 1] * 7 + d[i + 2] * 13) % 1000000007;
    return h;
  }, box);
}
async function dragCanvas(page, from, to) {
  const c = page.locator('#canvas'), b = await c.boundingBox(), k = b.width / 1920;
  await page.mouse.move(b.x + from[0] * k, b.y + from[1] * k);
  await page.mouse.down();
  await page.mouse.move(b.x + to[0] * k, b.y + to[1] * k, { steps: 6 });
  await page.mouse.up();
  await settle(page);
}

test('鎖定：拖不動、一鍵修正不改；隱藏：不畫、存檔保留', async ({ page }, info) => {
  await open(page);
  await loadJSON(page, info, 'lock', base('$310\n玩京都6大景點', null, '6').concat([
    { op: 'update', layerId: 'title', set: { locked: true, x: 20 } }
  ]));
  const r = {};
  const s0 = titleOf(await state(page, info, 'lock-0'));
  await dragCanvas(page, [s0.x + 120, s0.y + 60], [s0.x + 520, s0.y + 360]);
  const s1 = titleOf(await state(page, info, 'lock-1'));
  r.dragMoved = s1.x !== s0.x || s1.y !== s0.y;
  const fix = page.locator('#titleWarn .chk-fix');
  r.fixShown = await fix.count() > 0;
  if (r.fixShown) { await fix.click(); await settle(page); }
  const s2 = titleOf(await state(page, info, 'lock-2'));
  r.fixMovedLocked = s2.x !== s0.x;
  r.warnText = ((await page.locator('#titleWarn').textContent()) || '').replace(/\s+/g, ' ').slice(0, 200);
  // 隱藏貼圖
  const before = await canvasPixels(page, STICKER_BOX);
  await loadJSON(page, info, 'hide', [{ op: 'update', layerId: 'subject4', set: { hidden: true } }]);
  const after = await canvasPixels(page, STICKER_BOX);
  r.hiddenChangedCanvas = before !== after;
  const st = await state(page, info, 'hide-state');
  r.hiddenSaved = Boolean((subjectsOf(st)[3] || {}).hidden);
  r.unhideButton = await page.locator('#titleWarn [data-unhide]').count();
  results.lockHide = r;
  expect(r.dragMoved).toBe(false);
  expect(r.fixMovedLocked).toBe(false);
  expect(r.hiddenSaved).toBe(true);
});

test('特調色：設為核准例外後不報錯、一鍵修正不洗', async ({ page }, info) => {
  await open(page);
  await loadJSON(page, info, 'color', base('$310\n玩京都6大景點', [{ start: 1, end: 4, mode: 'fill', color: '#FDB21C' }]));
  const r = {};
  const approve = page.locator('#titleWarn [data-approve-color]');
  r.approveButton = await approve.count();
  await uiShot(page, 'check_special_color', page.locator('#titleWarn'));
  if (r.approveButton) { await approve.first().click(); await settle(page); }
  r.errorsAfter = await page.locator('#titleWarn .chk-err').count();
  const st = await state(page, info, 'color-state');
  r.spanColor = (titleOf(st).spans || [])[0] && titleOf(st).spans[0].color;
  r.approvedSaved = st.approved_colors || null;
  results.specialColor = r;
  expect(r.approveButton).toBeGreaterThan(0);
  expect(r.spanColor).toBe('#FDB21C');
});

test('改字：重點字跟著換、出現兩次改成只上一個位置', async ({ page }, info) => {
  await open(page);
  await loadJSON(page, info, 'hl', base('$310\n玩京都6大景點', null, '6'));
  const r = {};
  await editTitle(page, '$310\n玩京都7大景點');
  const st1 = await page.locator('#status').first().textContent();
  r.oneSeven = { highlight: titleOf(await state(page, info, 'hl-1')).highlight, status: st1 };
  await editTitle(page, '$710\n玩京都8大景點');
  // 重點字現在是「7」；把景點數改成跟價格同一個數字，就會出現兩次
  await editTitle(page, '$710\n玩京都7大景點');
  const st2 = await page.locator('#status').first().textContent();
  const st = titleOf(await state(page, info, 'hl-2'));
  r.twice = { highlight: st.highlight, spans: st.spans || [], status: st2 };
  await shot(page, info, 'hl-twice');
  // 刪掉被上色的整段
  await open(page);
  await loadJSON(page, info, 'hl-del', base('$310\n玩京都6大景點', [{ start: 1, end: 2, mode: 'fill', color: 'red' }]));
  await editTitle(page, '$10\n玩京都6大景點');
  const st3 = await page.locator('#status').first().textContent();
  r.deleted = { spans: titleOf(await state(page, info, 'hl-3')).spans || [], status: st3 };
  // 單字上色落在大改寫中間（$310→$1,280 只有「1」上色）：現版會整段消失，候選版跟到新字並提示
  await open(page);
  await loadJSON(page, info, 'hl-mid', base('$310\n玩京都6大景點', [{ start: 2, end: 3, mode: 'fill', color: 'red' }]));
  await editTitle(page, '$1,280\n玩京都6大景點');
  const st4 = await page.locator('#status').first().textContent();
  r.midRewrite = { spans: titleOf(await state(page, info, 'hl-4')).spans || [], status: st4 };
  results.highlightFollow = r;
  expect(r.oneSeven.highlight).toBe('7');
  expect(r.deleted.spans.some(sp => sp.color === 'red')).toBe(false);
});

test('只輸出字層 PNG：勾「帶貼圖」才帶，人物不帶', async ({ page }, info) => {
  await open(page);
  await loadJSON(page, info, 'png', base('$310\n玩京都6大景點'));
  const r = {};
  r.hasExtras = await page.locator('#textPngExtras').count();
  await files(page);
  r.extrasVisibleInFiles = await page.locator('#textPngDecor').isVisible();
  await uiShot(page, 'files_text_png_options', page.locator('#textPngBtn').locator('xpath=..'));
  await page.locator('#textPngDecor').check();
  const out = await download(page, page.locator('#textPngBtn'), info, 'text-with-decor');
  r.withDecor = await opaqueIn(page, out.bytes, STICKER_BOX);
  r.fileName = out.name;
  await closeFiles(page).catch(() => {});
  await files(page);
  await page.locator('#textPngDecor').uncheck();
  const plain = await download(page, page.locator('#textPngBtn'), info, 'text-only');
  await closeFiles(page).catch(() => {});
  r.textOnly = await opaqueIn(page, plain.bytes, STICKER_BOX);
  results.textPng = r;
  expect(r.withDecor.opaque).toBeGreaterThan(0);
  expect(r.textOnly.opaque).toBe(0);
});

test('超寬：縮這層不搬位置、調字距按鈕', async ({ page }, info) => {
  await open(page);
  await loadJSON(page, info, 'wide', [{ op: 'update', layerId: 'title', set: { style: 'A', text: '玩京都六大景點一天跑完全攻略', align: 'left', size: 200, x: 150, y: 300, tilt: -3, skew: 6, font: 'round' } }]);
  const r = {};
  r.buttons = await page.locator('#titleWarn [data-check-action]').evaluateAll(bs => bs.map(b => b.dataset.checkAction));
  await uiShot(page, 'check_overflow', page.locator('#titleWarn'));
  const shrink = page.locator('#titleWarn [data-check-action="shrinkLayer"]');
  if (await shrink.count()) { await shrink.first().click(); await settle(page); }
  const s1 = titleOf(await state(page, info, 'wide-1'));
  r.afterShrink = { size: s1.size, x: s1.x, align: s1.align };
  results.overflow = r;
  expect(r.buttons).toContain('tracking');
  expect(r.afterShrink.align).toBe('left');
});

test('原稿對照：記成原稿、改字標金框、按住看原稿、另存候選 ZIP', async ({ page }, info) => {
  await open(page);
  await loadJSON(page, info, 'ref', base('$310\n玩京都6大景點', null, '6'));
  const r = {};
  r.refSectionVisible = await page.locator('#refCapture').isVisible();
  await page.locator('#refCapture').evaluate(b => b.click());
  await expect.poll(async () => page.locator('#refHold').isEnabled(), { timeout: 10000 }).toBe(true);
  await editTitle(page, '$320\n玩京都6大景點');
  await page.waitForTimeout(800);
  r.info = await page.locator('#refInfo').textContent();
  const ovSum = () => page.evaluate(() => { const o = document.getElementById('refOverlay'); if (!o) return -1; const d = o.getContext('2d').getImageData(0, 0, o.width, o.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n; });
  r.marksPixels = await ovSum();
  await viewShot(page, 'reference_marks');
  const hold = page.locator('#refHold');
  await hold.dispatchEvent('pointerdown', { pointerId: 1, isPrimary: true, button: 0 });
  r.holdPixels = await ovSum();
  await viewShot(page, 'reference_hold');
  await hold.dispatchEvent('pointerup', { pointerId: 1, isPrimary: true, button: 0 });
  r.releasePixels = await ovSum();
  const st = await state(page, info, 'ref-state');
  r.referenceSaved = st.reference && st.reference.texts && st.reference.texts.title;
  const pending = page.waitForEvent('download');
  await page.locator('#refCandidate').evaluate(b => b.click());
  const dl = await pending; const zip = { name: dl.suggestedFilename() };
  r.candidateName = zip.name;
  results.reference = r;
  expect(r.holdPixels).toBeGreaterThan(r.releasePixels);
  expect(r.candidateName).toContain('候選');
});

test('缺字：選的字型沒有的字畫紅框（只在畫面上）', async ({ page }, info) => {
  await open(page);
  // 大標用圓體寫「鬮」和一個大部分字型都沒有的「𰻞」；小標用黑體（O-Ne Title 子集）、標籤用柔黑（子集）寫同樣的「鬮」
  await loadJSON(page, info, 'missing', [
    { op: 'update', layerId: 'title', set: { style: 'A', text: '抽籤鬮\n𰻞𰻞麵', align: 'left', size: 150, x: 150, y: 300, tilt: -3, font: 'round' } },
    { op: 'update', layerId: 'subtitle', set: { style: 'A', text: '黑體鬮', align: 'left', size: 70, x: 150, y: 120, font: 'black' } },
    { op: 'update', layerId: 'tag1', set: { style: 'A', text: '柔黑鬮', align: 'left', size: 70, x: 1100, y: 700, font: 'soft' } }
  ]);
  await page.waitForTimeout(1500);
  await page.evaluate(() => { const c = document.getElementById('canvas'); c.dispatchEvent(new Event('resize')); });
  await settle(page);
  const r = { info: await page.locator('#refInfo').textContent() };
  await viewShot(page, 'missing_glyph');
  results.missingGlyph = r;
  expect(r.info).toContain('鬮');
  expect(r.info).toContain('𰻞');
});
