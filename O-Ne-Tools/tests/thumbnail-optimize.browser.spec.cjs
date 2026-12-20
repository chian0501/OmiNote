'use strict';
// 縮圖品牌框：改字、貼圖、ZIP、特調色的實測（2026-12-21）。
// 用自製測試素材（內建貼圖＋patch 寫進去的字），不碰任何真圖。
// 每個情境把「實際看到的結果」記進 results，最後印成 ::notice 給 CI 摘要看，
// 並把畫布截圖存進 test-results（CI artifact）。
const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const crypto = require('node:crypto');

const PAGE = '/O-Ne-Tools/thumbnail-frame.html';
const results = {};
const STICKER = { x: 1300, y: 600, scale: 30 };
const STICKER_BOX = [1220, 520, 1380, 680];

test.describe.configure({ mode: 'serial' });
test.afterAll(() => {
  console.log('::notice title=thumbnail-optimize results::' + JSON.stringify(results));
});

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

test('1 只輸出字層 PNG 會不會帶貼圖', async ({ page }, info) => {
  await open(page);
  await loadJSON(page, info, 'setup-1', base('$310\n玩京都6大景點'));
  await shot(page, info, '1-setup');
  const full = await download(page, page.locator('#download'), info, '1-full');
  await files(page);
  const textOnly = await download(page, page.locator('#textPngBtn'), info, '1-text-only');
  await closeFiles(page);
  const r = { fullPng: await opaqueIn(page, full.bytes, STICKER_BOX), textPng: await opaqueIn(page, textOnly.bytes, STICKER_BOX) };
  const withExtras = page.locator('#textPngDecor');
  if (await withExtras.count()) {
    await files(page);
    await withExtras.check();
    const extra = await download(page, page.locator('#textPngBtn'), info, '1-text-with-extras');
    await closeFiles(page);
    r.textPngWithExtras = await opaqueIn(page, extra.bytes, STICKER_BOX);
    await files(page); await withExtras.uncheck(); await closeFiles(page);
  }
  results.textPng = r;
  expect(r.fullPng.opaque, '完整 PNG 的貼圖範圍要有東西').toBeGreaterThan(500);
});

test('2 存專案 ZIP 再開，貼圖還在不在', async ({ page }, info) => {
  await open(page);
  await loadJSON(page, info, 'setup-2', base('$310\n玩京都6大景點'));
  const before = await artwork(page);
  await files(page);
  const zip = await download(page, page.locator('[data-action="export-package"]'), info, '2-project');
  await closeFiles(page);
  await page.reload();
  await open(page);
  await files(page);
  await upload(page, page.locator('[data-action="import-package"]'), zip.target);
  await expect(page.locator('.one-project-package__status')).toContainText('成功', { timeout: 20000 });
  await closeFiles(page).catch(() => {});
  await settle(page);
  await shot(page, info, '2-reopened');
  const after = await artwork(page);
  const s = await state(page, info, '2-state');
  results.zipReopen = { sameArtwork: before === after, sticker: (subjectsOf(s)[3] || {}).sticker || null, titleText: titleOf(s).text };
  expect(results.zipReopen.sticker).toBe('cp-check');
});

test('3 改價：整段上色、單字上色、重點字', async ({ page }, info) => {
  const r = {};
  // 3a 整段數字上色（310 → 1,280）
  await open(page);
  await loadJSON(page, info, 'setup-3a', base('$310\n玩京都6大景點', [{ start: 1, end: 4, mode: 'fill', color: 'red' }], '6'));
  await shot(page, info, '3a-before');
  await editTitle(page, '$1,280\n玩京都6大景點');
  await shot(page, info, '3a-after');
  r.wholeNumber = { spans: titleOf(await state(page, info, '3a-state')).spans || [] };
  // 3b 只有「3」上色，3 被改成 5
  await open(page);
  await loadJSON(page, info, 'setup-3b', base('$310\n玩京都6大景點', [{ start: 1, end: 2, mode: 'fill', color: 'red' }], '6'));
  await editTitle(page, '$510\n玩京都6大景點');
  await shot(page, info, '3b-after');
  r.singleDigit = { spans: titleOf(await state(page, info, '3b-state')).spans || [], status: await page.locator('#status,.status').first().textContent().catch(() => '') };
  // 3c 重點字「6」，6 被改成 7
  await editTitle(page, '$510\n玩京都7大景點');
  await shot(page, info, '3c-after');
  r.highlight = { highlight: titleOf(await state(page, info, '3c-state')).highlight };
  results.priceEdit = r;
  expect(r.wholeNumber.spans.length).toBeGreaterThan(0);
});

test('4 特調色遇到檢查與一鍵修正', async ({ page }, info) => {
  await open(page);
  await loadJSON(page, info, 'setup-4', base('$310\n玩京都6大景點', [{ start: 1, end: 4, mode: 'fill', color: '#FDB21C' }]));
  await shot(page, info, '4-before');
  const warn = (await page.locator('#titleWarn').textContent()) || '';
  const r = { checkText: warn.replace(/\s+/g, ' ').slice(0, 400) };
  const approve = page.locator('[data-approve-color]');
  r.hasApproveButton = (await approve.count()) > 0;
  const fix = page.locator('#titleWarn .chk-fix');
  r.hasFixButton = (await fix.count()) > 0;
  if (r.hasFixButton) { await fix.click(); await settle(page); }
  await shot(page, info, '4-after-fix');
  r.afterFix = titleOf(await state(page, info, '4-state')).spans || [];
  results.specialColor = r;
});
