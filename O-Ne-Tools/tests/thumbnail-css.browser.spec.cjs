'use strict';
/* 縮圖手調台：真的瀏覽器走一輪「給 AI 改 → 貼回來 → 存 ZIP → 重開」。 */
const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const C = require('../thumbnail-css-core-v1.js');
const URL_ = '/O-Ne-Tools/thumbnail-css.html';
const texts = p => p.$$eval('#thumb .txt', els => Object.fromEntries(els.map(d => [d.dataset.name, d.querySelector('.f').textContent])));
const paste = async (p, text) => { await p.click('#paste'); await p.fill('#dtx', text); await p.click('#dapply'); };

test.beforeEach(async ({ page }) => {
  await page.route(/googleapis|gstatic/, r => r.abort());
  await page.goto(URL_);
  await expect(page.locator('#thumb .txt')).toHaveCount(3);
});

test('AI 改稿：patch、整份 JSON、寫錯不套用、復原', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await paste(page, '好的，改好了：\n```json\n{"schema":"' + C.PATCH_SCHEMA + '","patches":[{"op":"update","layerId":"主標","set":{"text":"$320"}}]}\n```\n還需要調整再說。');
  await expect.poll(async () => (await texts(page))['主標']).toBe('$320');
  await expect(page.locator('#dlg')).toBeHidden();

  await paste(page, '[{"op":"update","layerId":"主標","set":{"text":"$999","fill":"金色"}}]');
  await expect(page.locator('#derr')).toContainText('fill');
  expect((await texts(page))['主標']).toBe('$320');
  await page.click('#dclose');

  const src = () => page.$eval('#thumb [data-name="底圖"] img', i => i.getAttribute('src'));
  const was = await src();
  const doc = C.wrap(JSON.parse(fs.readFileSync(require.resolve('../thumbnail-css-start-v1.json'), 'utf8')));
  doc.layers.find(l => l.id === '主標').text = '整份重貼';
  await paste(page, JSON.stringify(doc));
  await expect.poll(async () => (await texts(page))['主標']).toBe('整份重貼');
  expect(await src()).toBe(was);
  await page.click('#undo');
  await expect.poll(async () => (await texts(page))['主標']).toBe('$320');
  expect(errors).toEqual([]);
});

test('專案 ZIP 存出再打開，字和圖都在，輸出 PNG 一樣', async ({ page }) => {
  await paste(page, '[{"op":"update","layerId":"問句","set":{"text":"吃大阪8間老店"}}]');
  const save = async sel => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(sel)]); return { name: d.suggestedFilename(), data: fs.readFileSync(await d.path()) }; };
  // 輸出先開成品預覽，看過再按下載
  const savePng = async () => { await page.click('#png'); await expect(page.locator('#out')).toBeVisible(); return save('#outget'); };
  const png = await savePng();
  expect(png.name).toMatch(/1280x720\.png$/);
  const zip = await save('#savej');
  const files = await C.readZip(new Uint8Array(zip.data));
  expect(Object.keys(files)).toEqual(expect.arrayContaining(['設定.json', '給AI看的說明.md', '預覽.png', '圖片/底圖.jpg', '圖片/品牌框.png']));
  await page.click('#reset'); await page.click('#reset'); // 回到預設版要按兩次
  await expect.poll(async () => (await texts(page))['問句']).toBe('第2行寫這裡');
  await page.setInputFiles('#file', { name: 'a.zip', mimeType: 'application/zip', buffer: zip.data });
  await expect.poll(async () => (await texts(page))['問句']).toBe('吃大阪8間老店');
  await expect(page.locator('#msg')).toContainText('已匯入');
  expect(Buffer.compare((await savePng()).data, png.data)).toBe(0);
});

test('舊版存在瀏覽器的改稿，更新後還在', async ({ page }) => {
  const key = 'one-css-thumb-v2-blank', old = JSON.parse(fs.readFileSync(require.resolve('../thumbnail-css-start-v1.json'), 'utf8'));
  old.layers.find(l => l.id === '主標').text = '舊版存的';
  // 舊版只存一份 JSON 字串（沒有版次、沒有備份）；存不進資料庫時放在 localStorage
  const seed = (where, t) => page.evaluate(async ([where, key, t]) => {
    const db = await new Promise(r => { const q = indexedDB.open('one-thumb', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => r(q.result); });
    await new Promise(r => { const x = db.transaction('kv', 'readwrite'), s = x.objectStore('kv'); for (const k of ['', '#rev', '#bak']) s.delete(key + k); if (where === 'idb') s.put(t, key); x.oncomplete = r; });
    db.close(); localStorage.removeItem(key + '#pend'); if (where === 'ls') localStorage.setItem(key, t); else localStorage.removeItem(key);
  }, [where, key, t]);
  for (const where of ['idb', 'ls']) {
    await seed(where, JSON.stringify(old)); await page.reload();
    await expect.poll(async () => (await texts(page))['主標']).toBe('舊版存的');
    await expect(page.locator('#msg')).toContainText('接著你上次調到的');
  }
});

test('第 1 批：重做、找回改稿、匯入另開作品、先看成品、兩個分頁提醒', async ({ page, context }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  // 重做
  await paste(page, '[{"op":"update","layerId":"主標","set":{"text":"$777"}}]');
  await expect.poll(async () => (await texts(page))['主標']).toBe('$777');
  await page.click('#undo'); await expect.poll(async () => (await texts(page))['主標']).not.toBe('$777');
  await page.click('#redo'); await expect.poll(async () => (await texts(page))['主標']).toBe('$777');
  // 回到預設版會先留一份，找得回來
  await page.click('#reset'); await page.click('#reset');
  await expect.poll(async () => (await texts(page))['主標']).not.toBe('$777');
  const back = page.locator('#bakl button', { hasText: '回到預設版之前' });
  await expect(back).toHaveCount(1); await back.click();
  await expect.poll(async () => (await texts(page))['主標']).toBe('$777');
  // 匯入的 ZIP 另開一個作品，原本那版不動
  const cfg = JSON.parse(fs.readFileSync(require.resolve('../thumbnail-css-start-v1.json'), 'utf8')); cfg.layers.find(l => l.id === '主標').text = '匯入的';
  const zip = Buffer.from(await C.pack(cfg, () => 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='));
  await page.setInputFiles('#file', { name: 'b.zip', mimeType: 'application/zip', buffer: zip });
  await expect.poll(async () => (await texts(page))['主標']).toBe('匯入的');
  await expect(page.locator('#msg')).toContainText('原本那版沒動');
  await page.selectOption('#ver', 'blank');
  await expect.poll(async () => (await texts(page))['主標']).toBe('$777');
  // 先看成品：可以放大
  await page.click('#png'); await expect(page.locator('#out')).toBeVisible();
  await expect(page.locator('#outimg')).toHaveAttribute('src', /^blob:/);
  await page.click('#outzoom'); await expect(page.locator('#outzoom')).toHaveText('再放大');
  await page.click('#outclose'); await expect(page.locator('#out')).toBeHidden();
  // 同一版開在第二個分頁，會提醒
  await page.mouse.click(5, 5);
  const two = await context.newPage(); await two.route(/googleapis|gstatic/, r => r.abort()); await two.goto(URL_);
  await expect(two.locator('#clash')).toBeVisible();
  await expect(two.locator('#clasht')).toContainText('另一個分頁');
  expect(errors).toEqual([]);
});

test('複製給 AI 的內容帶說明；手機寬不溢出；首頁進得來', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.click('#copy');
  await expect(page.locator('#msg')).toContainText('已複製');
  const t = await page.evaluate(() => navigator.clipboard.readText());
  expect(t).toContain('怎麼交回'); expect(t).not.toContain('data:image');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.goto('/O-Ne-Tools/index.html');
  await expect(page.locator('[data-tool-id="thumbnail-frame"] a', { hasText: '縮圖手調台' })).toHaveAttribute('href', 'https://claude.ai/artifact/ApcrPt7S8HPpw4nhBnqTHS');
});

test('模板帶著自己的圖；換過自己的圖就不蓋掉；我的模板連圖一起存', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const order = () => page.$$eval('#thumb .layer', els => els.map(d => d.dataset.name));
  const person = () => page.$eval('#thumb [data-name="人物"]', d => ({ x: d.offsetLeft, src: d.querySelector('img').getAttribute('src').slice(0, 40) }));
  const layout = n => page.click(`#tLayout [data-name="${n}"]`);
  await expect(page.locator('#tLayout button img')).toHaveCount(2);
  await expect(page.locator('#tpics')).toBeChecked();
  await expect.poll(async () => (await person()).x).toBe(20); // 等樣式套好再量
  const first = { ...(await person()), x: 20 }; // 重畫的瞬間會量到 0
  await layout('事件款');
  await expect.poll(async () => (await person()).x).not.toBe(first.x);
  expect(await order()).not.toContain('筆刷');
  expect((await order()).at(-1)).toBe('品牌框');
  await layout('京都款');
  await expect.poll(order).toEqual(['底圖', '人物', '筆刷', '問句', '主標', '小標', '品牌框']);
  await expect.poll(person).toEqual(first);

  // 事件款多帶紅標籤和對話框；沒改過字，回京都款就收走，改過就藏起來、再套又出現
  await layout('事件款');
  await expect.poll(order).toEqual(['底圖', '人物', '主標', '標籤', '小標', '問句', '對話', '品牌框']);
  await expect(page.locator('#thumb [data-name="主標"]')).toContainText('大標寫這裡'); // 沒打過字：字也換成模板的
  await layout('京都款');
  await expect(page.locator('#thumb [data-name="主標"]')).toContainText('$100');
  await layout('事件款');
  await expect(page.locator('#thumb [data-name="對話"]')).toHaveCount(1);
  await page.locator('#layers li span', { hasText: '對話' }).click();
  await page.locator('#insp textarea').fill('怎麼辦？');
  await layout('京都款');
  await expect(page.locator('#thumb [data-name="對話"]')).toBeHidden();
  await expect(page.locator('#thumb [data-name="標籤"]')).toHaveCount(0);
  await expect(page.locator('#thumb [data-name="主標"]')).toContainText('大標寫這裡'); // 打過字：全部留著
  await layout('事件款');
  await expect(page.locator('#thumb [data-name="對話"]')).toContainText('怎麼辦？');
  await expect(page.locator('#thumb [data-name="標籤"]')).toHaveCount(1);
  await page.locator('#layers li span', { hasText: '對話' }).click(); await page.locator('#insp textarea').fill('對話寫這裡');
  await layout('京都款');
  await expect.poll(order).toEqual(['底圖', '人物', '筆刷', '問句', '主標', '小標', '品牌框']);

  const doc = [{ op: 'update', layerId: '人物', set: { src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' } }];
  await paste(page, JSON.stringify(doc));
  await expect(page.locator('#tpics')).not.toBeChecked();
  await layout('事件款');
  expect((await person()).src).toMatch(/^data:/);
  await page.fill('#tplname', '我的版'); await page.click('#tplsave');
  await page.check('#tpics'); await layout('京都款');
  await expect.poll(async () => (await person()).src).not.toMatch(/^data:/);
  await page.reload();
  await expect(page.locator('#thumb .txt')).toHaveCount(3); // 等上次的畫面回來再套
  await expect(page.locator('#tpics')).toBeChecked();
  await page.locator('#tMine button', { hasText: '我的版' }).click();
  await expect.poll(async () => (await person()).src).toMatch(/^data:/);
  expect(errors).toEqual([]);
});

test('字的粗細每一段都看得出差別，加胖和字邊按鈕有作用', async ({ page }) => {
  const shot = async () => { await page.waitForTimeout(250); return (await page.locator('#thumb [data-name="問句"]').screenshot()).toString('base64'); };
  await page.locator('#layers li span', { hasText: '問句' }).click();
  await page.evaluate(() => { document.getElementById('sel').style.visibility = 'hidden'; });
  const row = page.locator('#insp .row', { hasText: '字的粗細' }), seen = new Set();
  for (const name of ['一般', '中等', '粗', '特粗']) { await row.locator('select').selectOption({ label: name }); seen.add(await shot()); }
  expect(seen.size).toBe(4);
  await row.locator('input').pressSequentially('6'); // 不用按 Enter 或點別處
  seen.add(await shot());
  expect(seen.size).toBe(5);
  for (const name of ['細', '粗']) { await page.locator('#tEdge button', { hasText: name }).click(); seen.add(await shot()); }
  expect(seen.size).toBe(7);
});

test('字下弧線：四種樣式、跟著字寬走、可調、輸出帶到；花式框已收掉', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const line = '#thumb [data-name="問句"] svg.ln', d = () => page.$eval(line + ' path', q => q.getAttribute('d'));
  await expect(page.locator('#tBox')).toHaveCount(0);
  const seen = new Set();
  for (const n of ['俐落弧', '筆刷', '雙弧', '回勾']) { await page.locator('#tLine button', { hasText: n }).click(); await expect(page.locator(line)).toHaveCount(1); seen.add(await d()); }
  expect(await page.$eval(line + ' path', q => q.getAttribute('stroke'))).toBeNull(); // 線條不描邊
  expect(seen.size).toBe(4);
  await expect(page.locator('#thumb [data-name="筆刷"]')).toBeHidden();
  const width = () => page.$eval(line, v => +v.getAttribute('width')), long = await width();
  await paste(page, '[{"op":"update","layerId":"問句","set":{"text":"短句"}}]');
  await expect.poll(width).toBeLessThan(long * 0.6);
  await page.locator('#layers li span', { hasText: '問句' }).click();
  const before = await d();
  await page.locator('#insp .row', { hasText: '字下弧線' }).locator('input[type="number"], input:not([type="color"])').nth(1).fill('-14');
  await expect.poll(d).not.toBe(before);
  expect(await page.evaluate(async () => (await window.__oneExport(1)).how)).toBe('html');
  await page.locator('#tLine button', { hasText: '拿掉弧線' }).click();
  await expect(page.locator(line)).toHaveCount(0);
  await page.click('#undo');
  await expect(page.locator(line)).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('陰影和圖片輪廓線加得上去', async ({ page }) => {
  await page.locator('#layers li span', { hasText: '人物' }).click();
  await page.locator('#tShade button', { hasText: '圖片輪廓線' }).click();
  await expect.poll(() => page.$eval('#thumb [data-name="人物"] img', v => v.style.filter)).toContain('drop-shadow');
  await page.locator('#layers li span', { hasText: '主標' }).click();
  await page.locator('#tShade button', { hasText: '柔和' }).click();
  await expect(page.locator('#msg')).not.toContainText('先點一個');
});

test('對話框的尖角：按方向、拖綠點、輸出和重開都帶到', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const d = () => page.$eval('#thumb [data-name="小標"] .bb path', q => q.getAttribute('d'));
  await page.click('#tTail button:has-text("左下")');
  await expect(page.locator('#msg')).toContainText('先點一個字');
  await page.locator('#layers li span', { hasText: '小標' }).click();
  const seen = new Set();
  for (const n of ['左下', '下', '右下', '左上', '上', '右上', '左', '右']) { await page.locator('#tTail').getByRole('button', { name: n, exact: true }).click(); await expect(page.locator('#thumb .bb')).toHaveCount(1); seen.add(await d()); }
  expect(seen.size).toBe(8);
  await page.locator('#stage').scrollIntoViewIfNeeded();
  const before = await d(), b = await page.locator('#tip').boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x - 60, y + 70, { steps: 4 }); await page.mouse.up();
  const after = await d(); expect(after).not.toBe(before);
  const c = await page.locator('#tip').boundingBox();
  expect(Math.abs(c.x + c.width / 2 - (x - 60))).toBeLessThan(5); expect(Math.abs(c.y + c.height / 2 - (y + 70))).toBeLessThan(5);
  expect(await page.evaluate(async () => (await window.__oneExport(1)).how)).toBe('html');
  await page.waitForTimeout(600); await page.reload();
  await expect(page.locator('#thumb .bb')).toHaveCount(1);
  expect(await d()).toBe(after);
  expect(errors).toEqual([]);
});

test('畫面上直接旋轉、拉寬拉高、拉斜、放大，把手跟著走，輸出和重開都帶到', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const css = n => page.$eval(`#thumb [data-name="${n}"]`, d => d.style.transform);
  const pull = async (id, dx, dy) => { const b = await page.locator(id).boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 5 }); await page.mouse.up(); const c = await page.locator(id).boundingBox(); return [c.x + c.width / 2 - x - dx, c.y + c.height / 2 - y - dy]; };
  await page.locator('#layers li span', { hasText: '問句' }).click();
  await page.locator('#insp button', { hasText: '還原形狀' }).click();
  await page.locator('#stage').scrollIntoViewIfNeeded();
  expect(await css('問句')).toBe('');
  const size = () => page.$eval('#thumb [data-name="問句"] .tx', t => parseFloat(t.style.fontSize)), was = await size();
  await pull('#grip', 60, 14);
  await expect.poll(size).toBeGreaterThan(was);
  const off = await pull('#sideX', 50, 0); expect(Math.abs(off[0])).toBeLessThan(4);
  expect(await css('問句')).toMatch(/^scale\(1\.\d+, 1\)$/);
  await pull('#sideY', 0, 20); await pull('#slant', 14, 0); await pull('#turn', 60, 0);
  expect(await css('問句')).toMatch(/^rotate\([\d.]+deg\) skew\(-[\d.]+deg, 0deg\) scale\(1\.\d+, 1\.\d+\)$/);
  await page.locator('#layers li span', { hasText: '人物' }).click();
  await pull('#turn', 40, 0);
  expect(await css('人物')).toMatch(/^rotate\(/);
  expect(await page.evaluate(async () => (await window.__oneExport(1)).how)).toBe('html');
  const done = [await css('問句'), await css('人物')];
  await page.waitForTimeout(600); await page.reload();
  await expect.poll(async () => [await css('問句').catch(() => ''), await css('人物').catch(() => '')]).toEqual(done);
  expect(errors).toEqual([]);
});

test('字兩旁的撇線可以拿掉、加回、調整，舊存檔寫死的也會變成可調', async ({ page }) => {
  const n = () => page.locator('#thumb [data-name="小標"] .tk rect');
  await expect(n()).toHaveCount(4); // 左右各一：外框＋本體
  expect(await page.inputValue('#css')).not.toContain('小標"] .tx::before');
  await page.locator('#layers li span', { hasText: '小標' }).click();
  const at = () => n().nth(1).getAttribute('transform'), was = await at();
  await page.locator('#insp .row', { hasText: '兩旁撇線' }).locator('input[type="number"]').nth(2).fill('10');
  await expect.poll(at).not.toBe(was);
  await page.locator('#tTicks button', { hasText: '拿掉' }).click();
  await expect(n()).toHaveCount(0);
  await page.locator('#layers li span', { hasText: '問句' }).click();
  await page.locator('#tTicks button', { hasText: '加上' }).click();
  await expect(page.locator('#thumb [data-name="問句"] .tk rect')).toHaveCount(4);
});

test('京都款的加粗只給數字，打中文會自動拿掉，不糊在一起', async ({ page }) => {
  const rings = () => page.locator('#thumb [data-name="主標"] .tx > span').count();
  await expect.poll(rings).toBe(4); // 加粗、深色邊、藍邊、字本體
  await page.locator('#layers li span', { hasText: '主標' }).click();
  await page.locator('#insp textarea').fill('房間滲水');
  await expect.poll(rings).toBe(3);
  await page.click('#tLayout [data-name="京都款"]');
  await expect(page.locator('#msg')).toContainText('已回到京都款'); // 套完才會重畫右邊欄位，先等它
  await expect.poll(rings).toBe(3);
  await page.locator('#insp textarea').fill('$310');
  await page.click('#tLayout [data-name="京都款"]');
  await expect.poll(rings).toBe(4);
});

test('一個字一個圈：圈數跟字數走，字在圈中間，大小間距可調，輸出帶到', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const rings = page.locator('#thumb [data-name="問句"] .dt circle');
  await page.locator('#layers li span', { hasText: '問句' }).click();
  await page.locator('#tDots button', { hasText: '紅底白字' }).click();
  await expect(rings).toHaveCount(6); // 第2行寫這裡
  await page.locator('#insp textarea').fill('房間 滲水?');
  await expect(rings).toHaveCount(5); // 空格不畫圈
  const off = await page.$$eval('#thumb [data-name="問句"]', ([d]) => { const c = [...d.querySelectorAll('.f .c')], q = [...d.querySelectorAll('.dt circle')]; return c.map((e, i) => { const a = e.getBoundingClientRect(), b = q[i].getBoundingClientRect(); return Math.max(Math.abs(a.x + a.width / 2 - b.x - b.width / 2), Math.abs(a.y + a.height / 2 - b.y - b.height / 2)); }); });
  expect(Math.max(...off)).toBeLessThan(1.5);
  const r = () => rings.first().getAttribute('r'), was = await r();
  await page.locator('#insp .row', { hasText: '圓圈' }).locator('input').first().fill('110');
  await expect.poll(r).not.toBe(was);
  expect(await page.evaluate(async () => (await window.__oneExport(1)).how)).toBe('html');
  await page.locator('#tDots button', { hasText: '拿掉' }).click();
  await expect(rings).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('跟縮圖品牌框互相切換，兩邊沒存的都留著，去背素材庫是同一份', async ({ page: css, context }) => {
  const errors = []; context.on('page', p => p.on('pageerror', e => errors.push(e.message))); css.on('pageerror', e => errors.push(e.message));
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await expect.poll(() => css.evaluate(() => window.name)).toBe('one-thumb-css');
  const [frame] = await Promise.all([context.waitForEvent('page'), css.click('#swap a')]);
  await expect(frame).toHaveURL(/thumbnail-frame\.html$/);
  await frame.waitForLoadState('load');
  await frame.setInputFiles('#libAdd', { name: '涅特測試.png', mimeType: 'image/png', buffer: png });
  await expect(frame.locator('#libGrid .lib-item')).toHaveCount(1);
  await frame.setInputFiles('#subjectInput', { name: '沒暫存.png', mimeType: 'image/png', buffer: png });
  await expect(frame.locator('#libGrid .lib-item')).toHaveCount(2); // 放進主體的照片也會自動收進素材庫
  await frame.evaluate(() => { window.stillHere = true; });
  await css.evaluate(() => { window.stillHere = true; });
  await expect(frame.locator('#thumbSwap a')).toHaveAttribute('href', 'https://claude.ai/artifact/ApcrPt7S8HPpw4nhBnqTHS');
  await frame.locator('#thumbSwap a').evaluate(a => { a.href = './thumbnail-css.html'; });
  await frame.locator('#thumbSwap a').click();
  await css.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // 無頭瀏覽器不會真的隱藏分頁
  await expect(css.locator('#mMine button')).toHaveCount(2);
  await css.locator('#mMine button').first().click(); // 沒選圖層：先換掉「人物」佔位
  await expect.poll(() => css.$eval('#thumb [data-name="人物"] img', i => i.getAttribute('src').slice(0, 10))).toBe('data:image');
  await css.locator('#mEmo button').first().click();
  await expect(css.locator('#thumb [data-name="汗滴"]')).toHaveCount(1);
  expect((await css.$$eval('#thumb .layer', q => q.map(d => d.dataset.name))).at(-1)).toBe('品牌框');
  await css.locator('#mMine button').first().click(); // 選著貼紙時不會把貼紙換掉
  await expect(css.locator('#thumb [data-name="照片"]')).toHaveCount(1);
  await css.setInputFiles('#mFile', { name: '新照片.png', mimeType: 'image/png', buffer: Buffer.concat([png, Buffer.from([0])]) });
  await expect(css.locator('#mMine button')).toHaveCount(3);
  await css.click('#swap a');
  await frame.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(frame.locator('#libGrid .lib-item')).toHaveCount(3);
  expect(context.pages().length).toBe(2); // 來回切不會越開越多
  for (const p of [frame, css]) expect(await p.evaluate(() => window.stillHere)).toBe(true); // 沒有重新載入
  expect(errors).toEqual([]);
});

test('從縮圖品牌框先開，切到手調台再切回來，放好的圖還在', async ({ page, context }) => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await page.goto(page.url().replace('thumbnail-css.html', 'thumbnail-frame.html'));
  await page.setInputFiles('#subjectInput', { name: '人.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('#libGrid .lib-item')).toHaveCount(1);
  await page.evaluate(() => { window.stillHere = true; });
  await page.locator('#thumbSwap a').evaluate(a => { a.href = './thumbnail-css.html'; });
  const [css] = await Promise.all([context.waitForEvent('page'), page.locator('#thumbSwap a').click()]);
  await expect(css.locator('#mMine button')).toHaveCount(1);
  await expect.poll(() => css.evaluate(() => window.name)).toBe('one-thumb-css');
  await css.click('#swap a');
  await css.waitForTimeout(300);
  expect(context.pages().length).toBe(2);
  expect(await page.evaluate(() => window.stillHere)).toBe(true);
});

test('那個分頁換去別張卡時，切換不會蓋掉它', async ({ page: css, context }) => {
  await expect.poll(() => css.evaluate(() => window.name)).toBe('one-thumb-css');
  const [other] = await Promise.all([context.waitForEvent('page'), css.click('#swap a')]);
  await expect(other).toHaveURL(/thumbnail-frame\.html$/);
  await other.goto(other.url().replace('thumbnail-frame.html', 'focus-card.html'));
  await other.evaluate(() => { window.stillHere = true; });
  const [frame] = await Promise.all([context.waitForEvent('page'), css.click('#swap a')]);
  await expect(frame).toHaveURL(/thumbnail-frame\.html$/);
  await expect(other).toHaveURL(/focus-card\.html$/);
  expect(await other.evaluate(() => window.stillHere)).toBe(true);
  await frame.waitForLoadState('load');
  await css.click('#swap a');
  await css.waitForTimeout(300);
  expect(context.pages().length).toBe(3);
});

test('圖層可以加字、加對話框、加圖、刪除；刪掉的復原或重套模板會回來', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const order = () => page.$$eval('#thumb .layer', els => els.map(d => d.dataset.name));
  const start = await order();
  await page.click('#addTxt'); await page.click('#addBub');
  await page.setInputFiles('#addFile', { name: '貼圖.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') });
  await expect.poll(order).toEqual([...start.slice(0, -1), '文字', '對話', '貼圖', '品牌框']);
  const row = n => page.locator('#layers li').filter({ has: page.locator('span', { hasText: new RegExp(n + '$') }) });
  for (const n of ['貼圖', '對話', '文字', '小標']) await row(n).getByRole('button', { name: '刪掉' }).click();
  await expect.poll(order).toEqual(start.filter(n => n !== '小標'));
  await page.click('#undo');
  await expect.poll(order).toEqual(start);
  await row('小標').getByRole('button', { name: '刪掉' }).click();
  await page.click('#tLayout [data-name="京都款"]');
  await expect.poll(async () => (await order()).includes('小標')).toBe(true);
  await expect(page.locator('#layers li').last().getByRole('button', { name: '刪掉' })).toHaveCount(0); // 鎖住的底圖不給刪
  expect(errors).toEqual([]);
});

test.describe('手機', () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
  test('縮圖固定在上面、設定分頁、把手不擋字、兩指縮放旋轉、拉桿', async ({ page, context }) => {
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.click('#tLayout [data-name="事件款"]');
    await page.locator('#chips button', { hasText: '對話' }).click();
    await expect(page.locator('#insp textarea')).toBeVisible(); // 點名字就到「調整」，字在最上面
    await expect(page.locator('#tip')).toBeVisible();
    for (const id of ['grip', 'turn', 'sideX', 'sideY', 'slant']) await expect(page.locator('#' + id)).toBeHidden();
    const layer = () => page.$eval('#thumb [data-name="對話"]', d => ({ w: d.offsetWidth, cx: d.offsetLeft + d.offsetWidth / 2, t: d.style.transform }));
    const a = await layer(), box = await page.locator('#stage').boundingBox(), cdp = await context.newCDPSession(page);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x: box.x + x, y: box.y + y, id })) });
    // 兩指放在別的地方，動的還是選著的對話框
    await touch('touchStart', [[80, 60]]); await touch('touchStart', [[80, 60], [140, 60]]);
    // 轉超過 14 度、手指真的繞了一段才算要轉（防一指拖移亂轉），所以這裡轉大一點：約 40 度
    for (let i = 1; i <= 5; i++) await touch('touchMove', [[80 - i * 6, 60], [140 + i * 6, 60 + i * 20]]);
    await touch('touchEnd', []);
    await expect(page.locator('#chips .on')).toHaveText('對話');
    await expect.poll(async () => (await layer()).w).toBeGreaterThan(a.w * 1.5);
    expect((await layer()).t).not.toBe(a.t);
    await page.click('#undo');
    await expect.poll(async () => (await layer()).w).toBe(a.w);
    // 拉桿從中心放大，一次復原就回來
    await page.locator('#chips button', { hasText: '對話' }).click();
    // 對話框前面多了左右、上下內距兩條，指名「大小」那條
    await page.locator('#insp label.sl', { has: page.locator('span', { hasText: /^大小$/ }) }).locator('input').fill('88');
    await expect.poll(async () => (await layer()).w).toBeGreaterThan(a.w * 1.9);
    expect(Math.abs((await layer()).cx - a.cx)).toBeLessThan(2);
    await page.click('#undo');
    await expect.poll(async () => (await layer()).w).toBe(a.w);
    // 在效果頁點字不會跳走；往下滑縮圖還在
    await page.locator('#tabs button', { hasText: '效果' }).click();
    await page.locator('#chips button', { hasText: '主標' }).click();
    await expect(page.locator('#tLine')).toBeVisible();
    await page.evaluate(() => scrollTo(0, 600));
    await expect(page.locator('#stage')).toBeInViewport({ ratio: 0.95 });
    await page.locator('#chips button', { hasText: '＋' }).click(); await page.click('#addBub');
    await expect(page.locator('#chips .on')).toHaveText('對話2');
    await expect(page.locator('#insp textarea')).toHaveValue('對話寫這裡');
    for (const n of ['模板', '素材', '圖層', '更多', '調整']) { await page.locator('#tabs button', { hasText: n }).click(); expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390); }
    expect(errors).toEqual([]);
  });
});
