'use strict';
// 闖關感強度：三題材預覽（給 G貓稽核用）＋切換不改正文、不動鎖定層、重開保留的實測。
// 底圖、人物、一日券都是這支測試自己畫的示意素材（右下角或圖上有標「示意」），不碰任何私人照片。
// 圖是工具真的畫出來的畫布（跟「輸出 PNG」同一張），用 base64 分段印進 CI log，方便直接取回檢視。
const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const crypto = require('node:crypto');

const PAGE = '/O-Ne-Tools/thumbnail-frame.html';
const results = { scenes: {} };
const shots = {};

test.describe.configure({ mode: 'serial' });
test.afterAll(() => {
  console.log('::notice title=thumbnail-quest results::' + JSON.stringify(results));
  Object.keys(shots).forEach(name => {
    const b64 = shots[name], size = 60000, total = Math.ceil(b64.length / size);
    for (let i = 0; i < total; i++) console.log('PREVIEW_B64 ' + name + ' ' + i + ' ' + total + ' ' + b64.slice(i * size, (i + 1) * size));
  });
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
  const pending = page.waitForEvent('download');
  await page.locator('.one-workspace-native-files #jsonBtn').first().click();
  const d = await pending, target = info.outputPath(name + '.json');
  await d.saveAs(target);
  await closeFiles(page);
  return JSON.parse(await fs.readFile(target, 'utf8'));
}
async function setQuest(page, level, label, text) {
  await page.evaluate(({ level, label, text }) => {
    const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
    set('questLevel', level); set('questLabel', label); set('questText', text);
  }, { level, label, text });
  await settle(page);
}

// ---------- 示意素材（全部在瀏覽器裡用畫的） ----------
async function makePng(page, kind) {
  const b64 = await page.evaluate(async kind => {
    const mk = (w, h) => { const c = new OffscreenCanvas(w, h); return [c, c.getContext('2d')]; };
    let c, x;
    const tag = (t, px, py, col) => { x.font = '700 30px "Noto Sans CJK TC",sans-serif'; x.fillStyle = col || 'rgba(255,246,227,.75)'; x.fillText(t, px, py); };
    if (kind === 'kyoto' || kind === 'usj' || kind === 'cruise') {
      [c, x] = mk(1920, 1080);
      const g = x.createLinearGradient(0, 0, 0, 1080);
      if (kind === 'kyoto') { g.addColorStop(0, '#F6B26B'); g.addColorStop(0.55, '#E07A4A'); g.addColorStop(1, '#7A3B2E'); }
      if (kind === 'usj') { g.addColorStop(0, '#8FD3F4'); g.addColorStop(0.6, '#4A9BE0'); g.addColorStop(1, '#2C5E9E'); }
      if (kind === 'cruise') { g.addColorStop(0, '#5C6B7A'); g.addColorStop(0.5, '#34495E'); g.addColorStop(1, '#14202C'); }
      x.fillStyle = g; x.fillRect(0, 0, 1920, 1080);
      if (kind === 'kyoto') { // 遠山＋屋頂剪影
        x.fillStyle = '#9C4A36'; x.beginPath(); x.moveTo(0, 760); x.quadraticCurveTo(480, 600, 960, 720); x.quadraticCurveTo(1440, 820, 1920, 660); x.lineTo(1920, 1080); x.lineTo(0, 1080); x.fill();
        x.fillStyle = '#4A2A24'; for (let i = 0; i < 9; i++) { const bx = i * 230 - 40; x.beginPath(); x.moveTo(bx, 900); x.lineTo(bx + 120, 830); x.lineTo(bx + 240, 900); x.lineTo(bx + 240, 1080); x.lineTo(bx, 1080); x.fill(); }
      }
      if (kind === 'usj') { // 地球儀造型＋人潮色塊
        x.fillStyle = '#FFD23F'; x.beginPath(); x.arc(1500, 470, 250, 0, Math.PI * 2); x.fill();
        x.strokeStyle = '#E8A600'; x.lineWidth = 10; for (let i = -2; i <= 2; i++) { x.beginPath(); x.ellipse(1500, 470, 250, 70 + Math.abs(i) * 40, 0, 0, Math.PI * 2); x.stroke(); }
        const cols = ['#F26B5B', '#FFFFFF', '#3DDC97', '#FFC0CB', '#1F3A5F'];
        for (let i = 0; i < 160; i++) { x.fillStyle = cols[i % cols.length]; x.beginPath(); x.arc((i * 97) % 1920, 900 + ((i * 53) % 160), 22, 0, Math.PI * 2); x.fill(); }
      }
      if (kind === 'cruise') { // 海平線＋船身剪影
        x.fillStyle = '#22313F'; x.fillRect(0, 720, 1920, 360);
        x.fillStyle = '#D9DEE3'; x.beginPath(); x.moveTo(980, 760); x.lineTo(1860, 760); x.lineTo(1800, 860); x.lineTo(1040, 860); x.fill();
        x.fillStyle = '#AEB6BF'; x.fillRect(1120, 660, 560, 100); x.fillRect(1220, 590, 360, 70);
      }
      tag('示意底圖（測試用，非實拍）', 70, 1030);
    } else if (kind === 'person') {
      [c, x] = mk(600, 1000);
      x.fillStyle = '#6B7B8C'; x.beginPath(); x.arc(300, 230, 150, 0, Math.PI * 2); x.fill();
      x.beginPath(); x.moveTo(60, 1000); x.quadraticCurveTo(60, 430, 300, 420); x.quadraticCurveTo(540, 430, 540, 1000); x.fill();
      x.font = '700 64px "Noto Sans CJK TC",sans-serif'; x.fillStyle = '#FFF6E3'; x.textAlign = 'center'; x.fillText('示意人物', 300, 720);
    } else if (kind === 'ticket') {
      [c, x] = mk(640, 320);
      x.fillStyle = '#2A1F17'; x.beginPath(); x.roundRect(10, 14, 620, 296, 26); x.fill();
      x.fillStyle = '#FFF6E3'; x.beginPath(); x.roundRect(0, 0, 620, 296, 26); x.fill();
      x.strokeStyle = '#F2B632'; x.lineWidth = 12; x.beginPath(); x.roundRect(14, 14, 592, 268, 18); x.stroke();
      x.fillStyle = '#E0453A'; x.fillRect(14, 210, 592, 40);
      x.fillStyle = '#2A1F17'; x.font = '900 120px "Noto Sans CJK TC",sans-serif'; x.fillText('一日券', 70, 170);
      x.fillStyle = '#FFF6E3'; x.font = '700 28px "Noto Sans CJK TC",sans-serif'; x.fillText('示意道具', 70, 240);
      x.fillStyle = '#2A1F17'; for (let i = 0; i < 9; i++) { x.beginPath(); x.arc(470, 40 + i * 28, 6, 0, Math.PI * 2); x.fill(); }
    }
    const blob = await c.convertToBlob({ type: 'image/png' });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }, kind);
  return { name: kind + '.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') };
}

const SCENES = {
  cruise: {
    label: '探索星號・輕度', quest: ['light', '探索星號', '事件情報'],
    title: { style: 'A', text: '郵輪事件\n發生什麼事？', highlight: '', align: 'left', size: 150, x: 150, y: 330, tilt: -2, skew: 4, font: 'round' },
    person: null, ticket: null
  },
  usj: {
    label: 'USJ・標準', quest: ['standard', '', '避開人潮'],
    title: { style: 'A', text: '哪天去？\n大阪 USJ', highlight: '哪天', align: 'left', size: 180, x: 150, y: 330, tilt: -3, skew: 6, font: 'round' },
    person: { x: 1480, y: 650, scale: 80 }, ticket: null
  },
  kyoto: {
    label: '京都・強烈', quest: ['strong', '', '一日券'],
    title: { style: 'A', text: '6 個景點\n一天能跑完？', highlight: '6', align: 'left', size: 170, x: 150, y: 330, tilt: -3, skew: 6, font: 'round' },
    person: { x: 1500, y: 650, scale: 80 }, ticket: { x: 700, y: 880, scale: 22, rot: -8 }
  }
};

async function scene(page, info, key) {
  const sc = SCENES[key];
  await open(page);
  await page.setInputFiles('#fileInput', await makePng(page, key));
  await settle(page);
  if (sc.person) { await page.setInputFiles('#subjectInput', await makePng(page, 'person')); await settle(page); }
  if (sc.ticket) { await page.setInputFiles('#subjectInput2', await makePng(page, 'ticket')); await settle(page); }
  const patch = [{ op: 'update', layerId: 'title', set: sc.title }];
  if (sc.person) patch.push({ op: 'update', layerId: 'subject1', set: Object.assign({ role: 'person', front: false }, sc.person) });
  if (sc.ticket) patch.push({ op: 'update', layerId: 'subject2', set: Object.assign({ role: 'decor', front: false }, sc.ticket) });
  await loadJSON(page, info, 'setup-' + key, patch);
  await setQuest(page, sc.quest[0], sc.quest[1], sc.quest[2]);
  const url = await page.locator('#canvas').evaluate(c => c.toDataURL('image/png'));
  const warn = ((await page.locator('#titleWarn').textContent()) || '').replace(/\s+/g, ' ').trim();
  const errs = await page.locator('#titleWarn .chk-err').count();
  const qf = { light: Math.max(64, sc.title.size * 0.42), standard: Math.max(76, sc.title.size * 0.46), strong: Math.max(84, sc.title.size * 0.52) }[sc.quest[0]];
  results.scenes[key] = {
    label: sc.label, title: sc.title.text, quest: sc.quest, checkErrors: errs, checkText: warn.slice(0, 300),
    at160: { titleGlyphPx: +(sc.title.size / 12).toFixed(1), questGlyphPx: +(qf / 12).toFixed(1) }
  };
  shots[key + '_1920x1080'] = url.split(',')[1];
  await fs.writeFile(info.outputPath(key + '_1920x1080.png'), Buffer.from(url.split(',')[1], 'base64'));
  return url;
}

test('闖關感：切換強度不改正文、不動鎖定層、存檔重開保留', async ({ page }, info) => {
  await open(page);
  await loadJSON(page, info, 'lock-setup', [
    { op: 'update', layerId: 'title', set: { style: 'A', text: '6 個景點\n一天能跑完？', highlight: '6', align: 'left', size: 170, x: 110, y: 330, tilt: -3, font: 'round', locked: true } },
    { op: 'update', layerId: 'subtitle', set: { style: 'A', text: '京都一日券', align: 'left', size: 60, x: 140, y: 760 } }
  ]);
  const before = await state(page, info, 'lock-before');
  const r = { levels: {} };
  for (const lv of ['light', 'standard', 'strong', 'off', 'strong']) {
    await setQuest(page, lv, '', '一日券');
    const s = await state(page, info, 'lock-' + lv);
    const t0 = (before.text_layers || before.textLayers), t1 = (s.text_layers || s.textLayers);
    r.levels[lv] = { textSame: JSON.stringify(t0) === JSON.stringify(t1), quest: s.quest || (s.data && s.data.quest) || null };
    expect(JSON.stringify(t1)).toBe(JSON.stringify(t0));
  }
  const saved = await state(page, info, 'quest-saved');
  await open(page);
  await loadJSON(page, info, 'quest-reopen', saved);
  r.reopen = await page.locator('#questLevel').inputValue();
  r.reopenText = await page.locator('#questText').inputValue();
  expect(r.reopen).toBe('strong');
  results.switching = r;
});

for (const key of ['cruise', 'usj', 'kyoto']) {
  test('預覽 ' + key, async ({ page }, info) => { await scene(page, info, key); });
}

test('160×90 並排', async ({ page }, info) => {
  await open(page);
  const urls = ['cruise', 'usj', 'kyoto'].map(k => 'data:image/png;base64,' + shots[k + '_1920x1080']);
  const out = await page.evaluate(async urls => {
    const imgs = await Promise.all(urls.map(u => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = u; })));
    const small = imgs.map(im => { const c = document.createElement('canvas'); c.width = 160; c.height = 90; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, 160, 90); return c; });
    const labels = ['輕度・探索星號', '標準・USJ', '強烈・京都'];
    const strip = (k) => {
      const g = 16 * k, w = 160 * k, h = 90 * k, c = document.createElement('canvas');
      c.width = g * 4 + w * 3; c.height = g * 2 + h + 22 * k + (k > 1 ? 18 * k : 0); const x = c.getContext('2d');
      x.fillStyle = '#0F0F0F'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingEnabled = false;
      small.forEach((s, i) => { x.drawImage(s, g + i * (w + g), g, w, h); x.fillStyle = '#AAAAAA'; x.font = (11 * k) + 'px "Noto Sans CJK TC",sans-serif'; x.fillText(labels[i], g + i * (w + g), g + h + 15 * k); });
      if (k > 1) { x.fillStyle = '#777'; x.font = (9 * k) + 'px "Noto Sans CJK TC",sans-serif'; x.fillText('每格是真的 160×90 縮圖，再用最近鄰放大 ' + k + ' 倍方便看（不補細節）', g, c.height - 6 * k); }
      return c.toDataURL('image/png').split(',')[1];
    };
    return { x1: strip(1), x3: strip(3) };
  }, urls);
  shots['strip_160x90_x1'] = out.x1; shots['strip_160x90_x3'] = out.x3;
  await fs.writeFile(info.outputPath('strip_160x90_x1.png'), Buffer.from(out.x1, 'base64'));
  await fs.writeFile(info.outputPath('strip_160x90_x3.png'), Buffer.from(out.x3, 'base64'));
});
