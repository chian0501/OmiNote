/* 縮圖手調台共用核心 V1.5.0：檔案格式、檢查、patch、ZIP。瀏覽器和 node 都能跑。
   CLI：node thumbnail-css-core-v1.js check 設定.json｜專案.zip
        node thumbnail-css-core-v1.js patch 設定.json 改稿.json 輸出.json
        node thumbnail-css-core-v1.js pack 設定.json 輸出.zip（圖片照 src 路徑從設定檔旁邊找）
        node thumbnail-css-core-v1.js guide（印出給 AI 看的用法） */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; if (require.main === module) api.cli(process.argv.slice(2)); }
  else root.OneThumbCss = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const VERSION = '1.5.0';
  const SCHEMA = 'o-ne.thumbnail-css.v1';
  const PATCH_SCHEMA = 'o-ne.thumbnail-css-patch.v1';
  const TOOL_URL = 'https://chian0501.github.io/OmiNote/O-Ne-Tools/thumbnail-css.html';
  const GUIDE_URL = 'https://chian0501.github.io/OmiNote/O-Ne-Tools/thumbnail-css-for-ai.md';
  const IMAGE_KEPT = '（圖片沿用工具裡現在的，不要改這一欄）';
  const FONTS = ['title', 'soft', 'round'];

  /* 每份匯出檔最前面都帶這段，AI 只拿到檔案、沒看過工具也能改 */
  const NOTES = {
    '這是什麼': 'O-Ne 頻道的 YouTube 縮圖設定檔。用縮圖手調台打開，改好後輸出 PNG。',
    '工具網址': TOOL_URL,
    '完整用法': GUIDE_URL,
    '座標': '畫布 1280×720，左上角是 0,0，單位 px。layers 由下往上疊，後面的蓋住前面的。',
    '共用欄位': 'id 圖層名（不能重複）；x、y 左上角；w、h 寬高；rotate 旋轉角度（正數順時針）；stretch 拉寬拉高 {"x":1.2,"y":1}（1＝原樣）；skew 拉斜角度 {"x":-8,"y":0}（x 負的往右倒）；opacity 0–1；visible false＝隱藏；lock true＝畫面上不能拖。',
    '圖片層': 'type:"image"；src 是 ZIP 裡的圖片路徑，例如 圖片/人物.png。寫著「圖片沿用」的不要動。outline 沿著去背輪廓描一圈：{"color":"#FFF6E3","width":4}；shadow 沿輪廓加陰影。',
    '圖片調色': 'tone：{"bright":10,"contrast":0,"vivid":15,"warm":-5,"blur":0}。亮度、對比、鮮豔、冷暖都是 -100～100（0＝原圖，冷暖正的偏暖）；模糊 0～100。原圖不會動，整個 tone 設成 null 就是還原。',
    '橡皮擦': 'erase 是使用者用手指擦掉的地方，一筆一筆記著，不要自己編。整個設成 null 就是全部補回來。複製給 AI 的內容不會帶這一欄，沒寫就是沿用。',
    '文字層': 'type:"text"；text 文字（\\n 換行）；font title 思源黑體／soft 昭源圓體／round 圓體；weight 粗細（soft 只有 400、500、700、900 四種）；fat 再加胖幾 px（0–30）；size 字級；lineHeight；letterSpacing；align left／center／right；fill 字色；fit true＝字太長自動縮小塞進 w、h。',
    'strokes': '字邊，由內到外最多三圈：[{"color":"#2A1F17","width":10}]。第一圈跟 fill 同色＝字變胖。',
    'hot': '重點字：{"text":"6","color":"#E0453A","scale":1.4,"edge":1}。scale 大小倍率，edge 字邊粗細倍率。text 是數字時，換成別的數字也會跟著變色。',
    'bend': '字的彎曲和大小：{"arc":40,"grow":30,"sizes":[100,130,100]}。arc 弧度 -100～100（正的往上拱、負的往下彎，字會跟著轉）；grow 遠近感 -100～100（正的右邊大、負的左邊大）；sizes 每個字各自的大小%（30～300），照順序一個字一格，換行不算，沒寫到的是 100。不用就把整個 bend 設成 null。圓圈字（dots）不能用。',
    'shadow': '字或圖片的陰影：{"color":"rgba(0,0,0,0.5)","x":3,"y":6,"blur":10}。blur 0＝邊緣俐落的厚影；x、y 都 0、blur 大＝發光。',
    'box': '字後面的框：{"color":"#E0453A","shape":"round","radius":4,"border":{"color":"#2A1F17","width":3},"shadow":{"color":"rgba(0,0,0,0.5)","x":0,"y":6,"blur":10}}。shape：round 圓角、pill 膠囊、dots 一個字一個圓（"dot":140 圓的大小、"gap":8 圓和圓的距離，都是字級的百分比，gap 負的會疊在一起；字建議不描邊）、bubble 對話框（尖角指向誰寫 "tail":{"x":12,"y":140}，是尖端的位置，用框的寬高百分比算：左上角 0,0、右下角 100,100，要超出框外才看得到；例如 y 140 朝下、y -40 朝上、x -20 朝左、x 120 朝右）。color 寫 transparent＝只留線。text 留空＝純裝飾框。',
    'line': '字下面的弧線，會跟著字的寬度和斜度走：{"style":"swoosh","color":"#1FA59A","width":18,"curve":12,"dy":0}。style：swoosh 俐落弧、brush 筆刷、double 雙弧、hook 回勾；width 粗細；curve 彎度（正的往上拱、負的往下兜）；dy 往下移幾 px；線條不描邊，要乾淨的一筆；真的要外框才加 "edge":{"color":"#2A1F17","width":4}。一張圖只放一條。',
    'ticks': '字兩旁的 \\ / 撇線：{"color":"#FFF6E3","width":6,"length":84,"angle":36,"gap":26,"edge":{"color":"#2A1F17","width":4}}。length 是字高的百分比，angle 斜度，gap 離字多遠；不要撇線就把整個 ticks 設成 null。',
    'css': '欄位做不到的效果才寫。用 [data-name="圖層名"] 選圖層，.tx 是整行字、.f 是文字本體、.s1～.s3 是字邊、b 是重點字、img 是圖片。不能用外部網址和 @import。',
    '怎麼交回': '只改幾個地方就回 patch：{"schema":"' + PATCH_SCHEMA + '","patches":[{"op":"update","layerId":"主標","set":{"text":"新標題"}}]}；要整份重做就回同格式的 JSON。貼進工具的「貼上 AI 改稿」，錯了可以按復原。',
    '不要做': '不要把字畫進圖片（之後會改不了）；不要改人物的臉；不要自己編價格、數字或標題。'
  };

  const COLOR = /^(#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|rgba?\([\d\s.,%]+\)|transparent)$/i;
  const TOP = ['schema', 'tool_version', '說明', 'name', 'canvas', 'note', 'ref', 'layers', 'css', 'home'];
  const COMMON = ['id', 'type', 'x', 'y', 'w', 'h', 'rotate', 'stretch', 'skew', 'opacity', 'visible', 'lock'];
  const FIELDS = {
    image: COMMON.concat(['src', 'file', 'shadow', 'outline', 'tone', 'erase']),
    text: COMMON.concat(['text', 'font', 'weight', 'size', 'lineHeight', 'letterSpacing', 'align', 'fill', 'strokes', 'shadow', 'box', 'fit', 'hot', 'fat', 'line', 'ticks', 'bend'])
  };
  const RANGE = { x: [-4000, 4000], y: [-4000, 4000], w: [1, 6000], h: [1, 6000], rotate: [-360, 360], opacity: [0, 1], weight: [100, 900], size: [8, 600], lineHeight: [0.5, 3], fat: [0, 30], letterSpacing: [-100, 200] };
  const SHAPES = ['round', 'pill', 'bubble', 'dots'], LINES = ['swoosh', 'brush', 'double', 'hook'],
    OLD_SHAPES = ['arc', 'wave', 'scallop', 'ribbon'] /* 1.1.0 試做過，舊檔讀得進來，頁面會收掉 */;
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const clone = v => JSON.parse(JSON.stringify(v));
  const kept = s => typeof s !== 'string' || !s || s.charAt(0) === '（';

  /* 圖片調色：直接算進像素，手機、輸出、別的瀏覽器才會一樣。d 是 RGBA，原地改 */
  const TONE = ['bright', 'contrast', 'vivid', 'warm', 'blur'];
  function tone(d, w, h, t) {
    t = t || {}; const g = Math.pow(2, -(t.bright || 0) / 100), c = t.contrast || 0, f = 1 + c / 100 * (c > 0 ? 0.9 : 0.7), k = (t.warm || 0) / 100, sat = 1 + (t.vivid || 0) / 100;
    if (t.blur) soften(d, w, h, w * t.blur / 100 * 0.02);
    if (!t.bright && !c && !k && sat === 1) return d;
    const lut = m => { const a = new Float32Array(256); for (let i = 0; i < 256; i++) a[i] = Math.max(0, Math.min(255, ((Math.pow(Math.min(1, i / 255 * m), g) - 0.5) * f + 0.5) * 255)); return a; };
    const R = lut(1 + 0.22 * k), G = lut(1 + 0.03 * k), B = lut(1 - 0.22 * k);
    for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; const r = R[d[i]], q = G[d[i + 1]], b = B[d[i + 2]], y = 0.299 * r + 0.587 * q + 0.114 * b; d[i] = y + (r - y) * sat; d[i + 1] = y + (q - y) * sat; d[i + 2] = y + (b - y) * sat; }
    return d;
  }
  /* 模糊：三次平均接近高斯；先乘透明度，去背邊緣才不會跑出黑邊 */
  function soften(d, w, h, s) {
    if (!(s > 0.2)) return; const n = w * h, p = new Float32Array(n * 4), q = new Float32Array(n * 4), lo = (v => v % 2 ? v : v - 1)(Math.floor(Math.sqrt(4 * s * s + 1))), m = Math.round((12 * s * s - 3 * lo * lo - 12 * lo - 9) / (-4 * lo - 4));
    for (let i = 0; i < n * 4; i += 4) { const a = d[i + 3]; p[i] = d[i] * a; p[i + 1] = d[i + 1] * a; p[i + 2] = d[i + 2] * a; p[i + 3] = a; }
    const pass = (from, to, len, step, rows, jump, rad) => { const z = 1 / (2 * rad + 1); for (let y = 0; y < rows; y++) for (let ch = 0; ch < 4; ch++) { const o = y * jump + ch, end = o + (len - 1) * step; let sum = from[o] * (rad + 1); for (let i = 1; i <= rad; i++) sum += from[Math.min(end, o + i * step)]; for (let x = 0, at = o; x < len; x++, at += step) { to[at] = sum * z; sum += from[Math.min(end, at + (rad + 1) * step)] - from[Math.max(o, at - rad * step)]; } } };
    for (let i = 0; i < 3; i++) { const rad = ((i < m ? lo : lo + 2) - 1) / 2; if (rad < 1) continue; pass(p, q, w, 4, h, w * 4, rad); pass(q, p, h, w * 4, w, 4, rad); }
    for (let i = 0; i < n * 4; i += 4) { const a = p[i + 3]; if (a > 0.01) { d[i] = p[i] / a; d[i + 1] = p[i + 1] / a; d[i + 2] = p[i + 2] / a; } d[i + 3] = a; }
  }

  /* 回傳 {errors, warnings}；errors 有東西就不能套用 */
  /* 註解和 \\75 這種跳脫字先還原，才擋得到換寫法的外部網址 */
  const plainCss = s => s.replace(/\/\*[\s\S]*?(\*\/|$)/g, '').replace(/\\([0-9a-f]{1,6})\s?/gi, (m, h) => { const n = parseInt(h, 16); return n && n < 0x110000 ? String.fromCodePoint(n) : ''; }).replace(/\\(.)/g, '$1');
  const badSrc = s => !/^data:image\//i.test(s) && (/^[a-z][a-z0-9+.-]*:|^\/|^\\/i.test(s) || s.split(/[\\/]/).includes('..'));
  function check(cfg) {
    const errors = [], warnings = [];
    if (!isObj(cfg)) return { errors: ['內容不是一份設定（要是 { } 開頭的 JSON）。'], warnings };
    if (cfg.schema && cfg.schema !== SCHEMA) errors.push('schema 是「' + cfg.schema + '」，這個工具只收「' + SCHEMA + '」。縮圖品牌框的檔案請用縮圖品牌框開。');
    Object.keys(cfg).forEach(k => { if (!TOP.includes(k)) errors.push('不認得最外層的欄位「' + k + '」。'); });
    if (!isObj(cfg.canvas) || !(cfg.canvas.w > 0 && cfg.canvas.w <= 4000) || !(cfg.canvas.h > 0 && cfg.canvas.h <= 4000)) errors.push('canvas 要寫成 {"w":1280,"h":720}。');
    if (cfg.ref != null && (typeof cfg.ref !== 'string' || badSrc(cfg.ref))) errors.push('ref 要寫 ZIP 裡的路徑，不能用網址或絕對路徑。');
    if (cfg.css != null && typeof cfg.css !== 'string') errors.push('css 要是文字。');
    else if (/@import|<\/?style|<script|image-set\(|(url|src|image)\(\s*["']?\s*(https?:|\/\/)/i.test((cfg.css || '') + '\n' + plainCss(cfg.css || ''))) errors.push('css 不能用 @import、HTML 標籤或外部網址。');
    if (!Array.isArray(cfg.layers) || !cfg.layers.length) { errors.push('layers 要是陣列，而且至少一層。'); return { errors, warnings }; }
    const seen = new Set();
    cfg.layers.forEach((l, i) => {
      if (!isObj(l)) { errors.push('第 ' + (i + 1) + ' 層不是物件。'); return; }
      const at = '圖層「' + (l.id || '第 ' + (i + 1) + ' 層') + '」';
      const bad = (f, want) => errors.push(at + '的 ' + f + ' 是 ' + JSON.stringify(l[f] === undefined ? null : l[f]) + '，要' + want + '。');
      if (typeof l.id !== 'string' || !l.id.trim()) bad('id', '寫圖層名');
      else if (seen.has(l.id)) errors.push(at + '重複了，每層名字要不一樣。');
      seen.add(l.id);
      if (!FIELDS[l.type]) { bad('type', '寫 image 或 text'); return; }
      Object.keys(l).forEach(k => { if (!FIELDS[l.type].includes(k)) errors.push(at + '有不認得的欄位「' + k + '」。'); });
      Object.keys(RANGE).forEach(k => {
        if (l[k] == null) { if ('xywh'.includes(k) || (k === 'size' && l.type === 'text')) bad(k, '寫數字'); return; }
        if (typeof l[k] !== 'number' || !isFinite(l[k]) || l[k] < RANGE[k][0] || l[k] > RANGE[k][1]) bad(k, '在 ' + RANGE[k][0] + '～' + RANGE[k][1] + ' 之間的數字');
      });
      ['visible', 'lock', 'fit'].forEach(k => { if (l[k] != null && typeof l[k] !== 'boolean') bad(k, '寫 true 或 false'); });
      const color = (v, f) => { if (typeof v !== 'string' || !COLOR.test(v)) errors.push(at + '的 ' + f + ' 顏色是 ' + JSON.stringify(v === undefined ? null : v) + '，要寫 #RRGGBB 或 rgba()。'); };
      const num = (v, f, lo, hi) => { if (typeof v !== 'number' || !isFinite(v) || v < lo || v > hi) errors.push(at + '的 ' + f + ' 是 ' + JSON.stringify(v === undefined ? null : v) + '，要 ' + lo + '～' + hi + ' 的數字。'); };
      const shade = (v, f) => { if (v == null) return; if (!isObj(v)) { errors.push(at + '的 ' + f + ' 要寫 {"color":"rgba(0,0,0,0.5)","x":0,"y":6,"blur":10}。'); return; } color(v.color, f + '.color'); num(v.x, f + '.x', -200, 200); num(v.y, f + '.y', -200, 200); num(v.blur, f + '.blur', 0, 200); };
      shade(l.shadow, 'shadow');
      if (l.type === 'image') {
        if (l.outline != null) { if (!isObj(l.outline)) bad('outline', '寫 color 和 width'); else { color(l.outline.color, 'outline.color'); num(l.outline.width, 'outline.width', 0, 40); } }
        if (l.tone != null) { if (!isObj(l.tone)) bad('tone', '寫成 {"bright":0,"contrast":0,"vivid":0,"warm":0,"blur":0}'); else Object.keys(l.tone).forEach(k => { if (!TONE.includes(k)) errors.push(at + '的 tone 有不認得的欄位「' + k + '」。'); else num(l.tone[k], 'tone.' + k, k === 'blur' ? 0 : -100, 100); }); }
        if (l.erase != null) { const n = v => typeof v === 'number' && isFinite(v) && Math.abs(v) <= 40000; if (!Array.isArray(l.erase) || l.erase.length > 5000 || !l.erase.every(q => isObj(q) && n(q.r) && q.r > 0 && Array.isArray(q.d) && q.d.length > 1 && q.d.length % 2 === 0 && q.d.every(n))) errors.push(at + '的 erase（橡皮擦）格式不對，不確定就寫 null。'); }
        if (kept(l.src)) warnings.push(at + '沒有附圖。');
        else if (badSrc(l.src)) bad('src', '寫 ZIP 裡的路徑（例如 圖片/人物.png），不能用網址或絕對路徑');
        return;
      }
      if (typeof l.text !== 'string') bad('text', '寫文字');
      if (l.font != null && !FONTS.includes(l.font)) bad('font', '寫 title、soft 或 round');
      if (l.align != null && !['left', 'center', 'right'].includes(l.align)) bad('align', '寫 left、center 或 right');
      if (l.fill != null) color(l.fill, 'fill');
      if (l.strokes != null) {
        if (!Array.isArray(l.strokes) || l.strokes.length > 3) errors.push(at + '的 strokes 要是陣列，最多三圈。');
        else l.strokes.forEach((s, n) => { if (!isObj(s)) { errors.push(at + '的 strokes 第 ' + (n + 1) + ' 圈要寫 color 和 width。'); return; } color(s.color, 'strokes 第 ' + (n + 1) + ' 圈'); num(s.width, 'strokes 第 ' + (n + 1) + ' 圈 width', 0, 80); });
      }
      if (l.box != null) { if (!isObj(l.box)) bad('box', '寫成物件'); else { color(l.box.color, 'box.color'); if (l.box.radius != null) num(l.box.radius, 'box.radius', 0, 500); if (l.box.shape != null && !SHAPES.includes(l.box.shape) && !OLD_SHAPES.includes(l.box.shape)) errors.push(at + '的 box.shape 是「' + l.box.shape + '」，可用 ' + SHAPES.join('、') + '。'); if (l.box.dot != null) num(l.box.dot, 'box.dot', 80, 300); if (l.box.gap != null) num(l.box.gap, 'box.gap', -60, 200); if (l.box.tail != null) { if (!isObj(l.box.tail)) errors.push(at + '的 box.tail 要寫 x 和 y。'); else { num(l.box.tail.x, 'box.tail.x', -400, 500); num(l.box.tail.y, 'box.tail.y', -400, 500); } } shade(l.box.shadow, 'box.shadow'); if (l.box.border != null) { if (!isObj(l.box.border)) errors.push(at + '的 box.border 要寫 color 和 width。'); else { color(l.box.border.color, 'box.border.color'); num(l.box.border.width, 'box.border.width', 0, 80); } } } }
      for (const [key, lo, hi] of [['stretch', 0.1, 8], ['skew', -60, 60]]) if (l[key] != null) { if (!isObj(l[key])) errors.push(at + '的 ' + key + ' 要寫 x 和 y。'); else for (const a of ['x', 'y']) if (l[key][a] != null) num(l[key][a], key + '.' + a, lo, hi); }
      if (l.bend != null) {
        if (!isObj(l.bend)) bad('bend', '寫成 {"arc":0,"grow":0,"sizes":[]}');
        else { Object.keys(l.bend).forEach(k => { if (!['arc', 'grow', 'sizes'].includes(k)) errors.push(at + '的 bend 有不認得的欄位「' + k + '」。'); }); for (const k of ['arc', 'grow']) if (l.bend[k] != null) num(l.bend[k], 'bend.' + k, -100, 100); const z = l.bend.sizes; if (z != null && (!Array.isArray(z) || z.length > 300 || !z.every(v => typeof v === 'number' && v >= 30 && v <= 300))) errors.push(at + '的 bend.sizes 要是一串 30～300 的數字，一個字一格。'); }
      }
      if (l.ticks != null) {
        if (!isObj(l.ticks)) errors.push(at + '的 ticks 要寫成物件。');
        else { const t = l.ticks; color(t.color, 'ticks.color'); num(t.width, 'ticks.width', 1, 60); num(t.length, 'ticks.length', 5, 300); num(t.angle, 'ticks.angle', -90, 90); if (t.angle2 != null) num(t.angle2, 'ticks.angle2', -90, 90); num(t.gap, 'ticks.gap', -200, 400); if (t.edge != null) { if (!isObj(t.edge)) errors.push(at + '的 ticks.edge 要寫 color 和 width。'); else { color(t.edge.color, 'ticks.edge.color'); num(t.edge.width, 'ticks.edge.width', 0, 30); } } }
      }
      if (l.line != null) {
        if (!isObj(l.line) || !LINES.includes(l.line.style)) errors.push(at + '的 line.style 可用 ' + LINES.join('、') + '。');
        else { color(l.line.color, 'line.color'); num(l.line.width, 'line.width', 2, 80); num(l.line.curve, 'line.curve', -120, 120); if (l.line.dy != null) num(l.line.dy, 'line.dy', -200, 200); if (l.line.edge != null) { if (!isObj(l.line.edge)) errors.push(at + '的 line.edge 要寫 color 和 width。'); else { color(l.line.edge.color, 'line.edge.color'); num(l.line.edge.width, 'line.edge.width', 0, 30); } } }
      }
      if (l.hot != null) {
        if (!isObj(l.hot) || typeof l.hot.text !== 'string') errors.push(at + '的 hot 要寫 {"text":"重點字","color":"#F44D29","scale":1.4}。');
        else {
          color(l.hot.color, 'hot.color');
          if (l.hot.scale != null) num(l.hot.scale, 'hot.scale', 0.3, 2.5);
          if (l.hot.edge != null) num(l.hot.edge, 'hot.edge', 0.2, 2);
          if (l.hot.text && typeof l.text === 'string' && !l.text.includes(l.hot.text) && !(/^\d+$/.test(l.hot.text) && /\d/.test(l.text))) warnings.push(at + '的重點字「' + l.hot.text + '」不在文字裡，不會變色。');
        }
      }
      if (typeof l.size === 'number' && l.size < 30 && l.visible !== false) warnings.push(at + '字級 ' + l.size + '，手機上會看不清楚。');
      if (isObj(cfg.canvas) && (l.x + l.w < 0 || l.y + l.h < 0 || l.x > cfg.canvas.w || l.y > cfg.canvas.h)) warnings.push(at + '整個跑到畫面外了。');
    });
    return { errors, warnings };
  }

  /* 全部成功才回傳新的一份，任何一個出錯就整份不套 */
  function applyPatch(cfg, doc) {
    const list = Array.isArray(doc) ? doc : doc && doc.patches;
    if (!Array.isArray(list) || !list.length) throw new Error('patch 要有 patches 陣列。');
    if (!Array.isArray(doc) && doc.schema && doc.schema !== PATCH_SCHEMA) throw new Error('patch 的 schema 是「' + doc.schema + '」，要「' + PATCH_SCHEMA + '」。');
    const out = clone(cfg);
    list.forEach((p, i) => {
      const fail = m => { throw new Error('第 ' + (i + 1) + ' 個 patch：' + m); };
      if (!isObj(p)) fail('要是物件。');
      if (p.op === 'css') { if (typeof p.set !== 'string') fail('op css 的 set 要是整份 CSS 文字。'); out.css = p.set; return; }
      if (p.op === 'add') {
        if (!isObj(p.layer)) fail('op add 要有 layer（一個完整圖層）。');
        if (out.layers.some(l => l.id === p.layer.id)) fail('已經有圖層「' + p.layer.id + '」，改它請用 update。');
        const at = p.above == null ? -1 : out.layers.findIndex(l => l.id === p.above);
        if (p.above != null && at < 0) fail('找不到圖層「' + p.above + '」。');
        /* 沒指定就放最上面，但品牌框永遠在最上層 */
        let to = at >= 0 ? at + 1 : out.layers.length;
        if (at < 0 && out.layers.length && out.layers[out.layers.length - 1].id === '品牌框') to--;
        out.layers.splice(to, 0, clone(p.layer)); return;
      }
      const n = out.layers.findIndex(l => l.id === p.layerId), l = out.layers[n];
      if (!l) fail('找不到圖層「' + p.layerId + '」。現有：' + out.layers.map(x => x.id).join('、') + '。');
      if (p.op === 'update') {
        if (!isObj(p.set)) fail('op update 要有 set。');
        Object.keys(p.set).forEach(k => {
          if (k === 'type') fail('圖層種類不能改，請 remove 再 add。');
          if (p.set[k] === null) delete l[k];
          else if (isObj(p.set[k]) && isObj(l[k])) l[k] = Object.assign({}, l[k], clone(p.set[k]));
          else l[k] = clone(p.set[k]);
        });
      } else if (p.op === 'move') {
        ['x', 'y'].forEach(k => { if (p[k] != null) l[k] = p[k]; if (p['d' + k] != null) l[k] += p['d' + k]; });
      } else if (p.op === 'remove') out.layers.splice(n, 1);
      else fail('op「' + p.op + '」不認得，可用 update、move、add、remove、css。');
    });
    const bad = check(out).errors;
    if (bad.length) throw new Error(bad.join('\n'));
    return out;
  }

  /* 字下弧線：回傳一條可直接填色的 SVG path。座標以字的左下角為原點，w 是字寬 */
  function linePath(line, w) {
    const T = line.width == null ? 16 : line.width, C = line.curve == null ? 14 : line.curve, n1 = v => +v.toFixed(2);
    let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    /* 一筆：x0→x1，中線往上拱 bow，粗細照 fat(t) 變化，兩端收尖 */
    const stroke = (x0, x1, y0, y1, bow, thick, fat) => {
      const N = 36, up = [], dn = [], y = t => y0 + (y1 - y0) * t - bow * 4 * t * (1 - t);
      for (let i = 0; i <= N; i++) { const t = i / N, h = Math.max(0.3, thick * fat(t) / 2), x = x0 + (x1 - x0) * t; up.push(n1(x) + ' ' + n1(y(t) - h)); dn.unshift(n1(x) + ' ' + n1(y(t) + h)); }
      return 'M' + up.concat(dn).join('L') + 'Z';
    };
    const leaf = (peak, a, b) => t => t < peak ? Math.pow(Math.sin(Math.PI / 2 * t / peak), a) : Math.pow(Math.max(0, Math.cos(Math.PI / 2 * (t - peak) / (1 - peak))), b);
    const L = -w * 0.02, R = w * 1.04;
    if (line.style === 'double') return stroke(L, R, 0, -T * 0.4, C, T * 0.8, leaf(0.3, 0.7, 1.1)) + stroke(w * 0.3, w * 0.94, T * 1.25, T * 0.75, C * 0.65, T * 0.42, leaf(0.4, 0.8, 1));
    if (line.style === 'hook') return stroke(L, R, 0, -T * 0.6, C, T * 0.8, leaf(0.55, 0.8, 0.45)) + stroke(w * 0.36, R - T * 0.1, T * 1.5, -T * 0.55, C * 0.25, T * 0.5, leaf(0.75, 1, 0.5));
    if (line.style === 'brush') {
      let d = stroke(L + w * 0.015, w * 0.9, 0, -T * 0.3, C, T * 0.72, leaf(0.16, 0.45, 0.55)); const K = 9;
      for (let k = 0; k < K; k++) { const v = (k / (K - 1) - 0.5) * T * 0.92, r = rnd(), q = rnd(); d += stroke(L + w * 0.05 * r, w * (0.86 + 0.2 * q), v, v * 0.7 - T * 0.35, C * (0.96 + 0.08 * r), T * (0.13 + 0.1 * q), leaf(0.1 + 0.2 * r, 0.5, 0.7)); }
      return d;
    }
    return stroke(L, R, 0, -T * 0.5, C, T, leaf(0.34, 0.8, 1.15));
  }

  /* 字的彎曲：畫面和備用畫布共用。座標以整塊字的正中央為原點，y 往下；W 是字寬 */
  const letters = t => typeof Intl !== 'undefined' && Intl.Segmenter ? [...new Intl.Segmenter('zh', { granularity: 'grapheme' }).segment(t)].map(x => x.segment) : Array.from(t);
  const bent = l => l.type === 'text' && !(l.box && l.box.shape === 'dots') && !!l.bend && !!(l.bend.arc || l.bend.grow || (l.bend.sizes || []).some(v => v !== 100));
  /* 每個字的大小倍率，一行一個陣列 */
  function glyphScale(l) {
    let n = 0; const b = l.bend || {}, g = b.grow || 0, z = b.sizes || [];
    return String(l.text || '').split('\n').map(t => { const L = letters(t); return L.map((ch, i) => (z[n++] || 100) / 100 * Math.pow(2, L.length > 1 ? (i / (L.length - 1) - 0.5) * g / 50 : 0)); });
  }
  function arcAt(arc, W, x, y) {
    if (!arc || !(W > 0)) return { x, y, turn: 0 };
    const th = arc / 100 * 2.6, R = W / th, a = x / R; return { x: (R - y) * Math.sin(a), y: R - (R - y) * Math.cos(a) - R * (1 - Math.cos(th / 2)) / 2, turn: a * 180 / Math.PI };
  }
  /* 把字下弧線的每個點也搬到弧上：左上原點、縮放 k、字塊寬 W 高 H、線的起點 top */
  const arcPath = (d, arc, W, H, top, k) => d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (m, x, y) => { const p = arcAt(arc, W, x * k - W / 2, top + y * k - H / 2); return +((p.x + W / 2) / k).toFixed(2) + ' ' + +((p.y + H / 2 - top) / k).toFixed(2); });

  /* 對話框：尖端在 tail（框寬高的百分比），離哪一邊最遠就從那一邊長出來；尖端在框內＝沒有尖角 */
  const tailOf = (box, w, h) => box.tail || { x: 14, y: Math.round(100 + Math.max(16, Math.min(40, h * 0.32)) / h * 100) };
  function bubblePath(box, w, h) {
    const b = box.border && box.border.width || 0, i = b / 2, W = w - b, H = h - b, n1 = v => +v.toFixed(2), at = (x, y) => n1(x + i) + ' ' + n1(y + i);
    const q = Math.max(0, Math.min(box.radius == null ? 18 : box.radius, W / 2, H / 2)), t = tailOf(box, w, h), X = t.x / 100 * w - i, Y = t.y / 100 * h - i;
    const out = { top: -Y, right: X - W, bottom: Y - H, left: -X }, side = Object.keys(out).reduce((a, k) => out[k] > out[a] ? k : a, 'bottom');
    /* 沿著 side 這邊，由 a 走到 b（順時針），中間插一個尖角 */
    const edge = (name, x0, y0, x1, y1) => {
      if (name !== side || out[side] < 2) return `L${at(x1, y1)}`;
      const len = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / len, uy = (y1 - y0) / len, half = Math.min(len / 2, Math.max(9, Math.min(W, H) * 0.17));
      const p = (X - x0) * ux + (Y - y0) * uy, c = Math.max(half, Math.min(len - half, p + (len / 2 - p) * 0.22)), P = s => [x0 + ux * s, y0 + uy * s], A = P(c - half), B = P(c + half), M = P(c);
      const bend = E => [(E[0] * 0.45 + X * 0.4 + M[0] * 0.15), (E[1] * 0.45 + Y * 0.4 + M[1] * 0.15)], a = bend(A), z = bend(B);
      return `L${at(A[0], A[1])}Q${at(a[0], a[1])} ${at(X, Y)}Q${at(z[0], z[1])} ${at(B[0], B[1])}L${at(x1, y1)}`;
    };
    return `M${at(q, 0)}` + edge('top', q, 0, W - q, 0) + `Q${at(W, 0)} ${at(W, q)}` + edge('right', W, q, W, H - q) + `Q${at(W, H)} ${at(W - q, H)}` + edge('bottom', W - q, H, q, H) + `Q${at(0, H)} ${at(0, H - q)}` + edge('left', 0, H - q, 0, q) + `Q${at(0, 0)} ${at(q, 0)}Z`;
  }

  /* 早期的撇線寫死在 css 裡，改成 ticks 欄位；layers 可以是陣列（圖層）或物件（模板） */
  function liftTicks(css, layers) {
    const get = id => Array.isArray(layers) ? layers.find(l => l.id === id && l.type === 'text') : layers[id];
    const names = new Set([...String(css || '').matchAll(/^\[data-name="([^"]+)"\] \.tx::before.*rotate\(-/gm)].map(m => m[1]));
    names.forEach(id => {
      const l = get(id), mine = s => s.startsWith('[data-name="' + id + '"] .tx::'), rows = css.split('\n').filter(mine), all = rows.join('\n');
      const n = (re, d) => { const m = re.exec(all); return m ? +m[1] : d; }, edge = /box-shadow:0 0 0 (\d+)px (#\w+)/.exec(all), bg = /background:(#\w+)/.exec(all);
      if (!l || !bg || !/content:""/.test(all) || !/height:\d+%/.test(all)) return;
      if (!l.ticks) {
        const a = n(/rotate\(-([\d.]+)deg/, 36), b = n(/rotate\(([\d.]+)deg/, a);
        l.ticks = { color: bg[1], width: n(/;width:([\d.]+)px/, 6), length: n(/height:([\d.]+)%/, 84), angle: a, gap: n(/left:-([\d.]+)px/, 26) };
        if (b !== a) l.ticks.angle2 = b;
        if (edge) l.ticks.edge = { color: edge[2], width: +edge[1] };
      }
      css = css.split('\n').filter(s => !mine(s)).join('\n');
    });
    return css;
  }

  const isPatch = d => Array.isArray(d) || !!(d && (d.patches || d.schema === PATCH_SCHEMA));
  /* 匯出：最前面放 schema 和說明。keepSrc=false 時不帶圖片內容 */
  function wrap(cfg, keepSrc) {
    const c = clone(cfg); ['schema', 'tool_version', '說明'].forEach(k => delete c[k]);
    if (!keepSrc) { c.layers.forEach(l => { if (l.type === 'image') { l.src = IMAGE_KEPT; delete l.erase; } }); delete c.ref; }
    return Object.assign({ schema: SCHEMA, tool_version: VERSION, '說明': NOTES }, c);
  }
  /* 匯入：拿掉說明；沒附圖的圖層沿用目前畫面同名圖層的圖 */
  function unwrap(doc, current) {
    const c = clone(doc); ['schema', 'tool_version', '說明'].forEach(k => delete c[k]);
    if (current) {
      (c.layers || []).forEach(l => { if (l && l.type === 'image' && (kept(l.src) || /^(\.\/)?圖片\//.test(l.src))) { const o = current.layers.find(x => x.id === l.id && x.type === 'image'); if (o) { if (kept(l.src) && l.erase === undefined && o.erase) l.erase = clone(o.erase); l.src = o.src; } } });
      if (c.ref == null && current.ref) c.ref = current.ref;
    }
    return c;
  }

  /* ---------- ZIP ---------- */
  let table = null;
  function crc32(b) { if (!table) table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }); let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  const enc = s => new TextEncoder().encode(s);
  function makeZip(files) {
    const parts = [], dir = []; let off = 0;
    const d = new Date(), time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, day = (d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate();
    files.forEach(f => {
      const name = enc(f.name), data = typeof f.data === 'string' ? enc(f.data) : f.data, crc = crc32(data);
      const head = (sig, central) => { const v = new DataView(new ArrayBuffer(central ? 46 : 30)); let p = 0; const u2 = n => { v.setUint16(p, n, true); p += 2; }, u4 = n => { v.setUint32(p, n, true); p += 4; };
        u4(sig); if (central) u2(20); u2(20); u2(0x800); u2(0); u2(time); u2(day); u4(crc); u4(data.length); u4(data.length); u2(name.length); u2(0); if (central) { u2(0); u2(0); u2(0); u4(0); u4(off); } return new Uint8Array(v.buffer); };
      dir.push(head(0x02014b50, true), name);
      const h = head(0x04034b50, false); parts.push(h, name, data); off += h.length + name.length + data.length;
    });
    const size = dir.reduce((a, b) => a + b.length, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
    const all = parts.concat(dir, [new Uint8Array(e.buffer)]), out = new Uint8Array(off + size + 22); let p = 0; all.forEach(b => { out.set(b, p); p += b.length; }); return out;
  }
  async function inflate(b, limit) {
    const r = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), got = []; let n = 0;
    for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > limit) { r.cancel(); throw new Error('ZIP 解開後太大。'); } got.push(value); }
    const out = new Uint8Array(n); let p = 0; got.forEach(x => { out.set(x, p); p += x.length; }); return out;
  }
  async function readZip(bytes) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), LIMIT = 200 * 1024 * 1024; let e = bytes.length - 22, left = LIMIT;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('這不是 ZIP，或檔案壞了。');
    const n = v.getUint16(e + 10, true), out = {}; let p = v.getUint32(e + 16, true);
    for (let i = 0; i < n; i++) {
      if (v.getUint32(p, true) !== 0x02014b50) throw new Error('ZIP 目錄壞了。');
      const flags = v.getUint16(p + 8, true), method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), at = v.getUint32(p + 42, true);
      const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nl)).replace(/\\/g, '/'); p += 46 + nl + xl + cl;
      if (/\/$/.test(name) || /(^|\/)(__MACOSX|\.)/.test(name)) continue;
      if (flags & 1) throw new Error('ZIP 有密碼，打不開。');
      const s = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = bytes.subarray(s, s + size);
      if (method !== 0 && method !== 8) throw new Error('「' + name + '」的壓縮方式不支援，請用一般 ZIP。');
      const data = method === 8 ? await inflate(raw, left) : raw; left -= data.length; if (left < 0) throw new Error('ZIP 解開後太大。');
      out[name] = data;
    }
    return out;
  }
  const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml' };
  const ext = n => String(n).split('.').pop().toLowerCase();
  const base = n => String(n || '').split(/[\\/]/).pop();
  const toB64 = b => { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(s); };
  const fromData = u => { const m = /^data:([^;,]+)[^,]*?(;base64)?,(.*)$/s.exec(u); if (!m) throw new Error('圖片內容讀不懂。'); const s = m[2] ? atob(m[3]) : decodeURIComponent(m[3]), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return { mime: m[1], bytes: b }; };

  /* load(src) 要回傳 data: 網址 */
  async function pack(cfg, load, preview) {
    const c = clone(cfg), files = [], used = new Map(), names = new Set();
    const put = async (src, want) => {
      if (used.has(src)) return used.get(src);
      const { mime, bytes } = fromData(await load(src)), e = Object.keys(MIME).find(k => MIME[k] === mime) || 'png', stem = want.replace(/[\\/:*?"<>|\s]+/g, '_');
      let n = stem, i = 2; while (names.has(n)) n = stem + '_' + i++; names.add(n);
      const path = '圖片/' + n + '.' + e; files.push({ name: path, data: bytes }); used.set(src, path); return path;
    };
    for (const l of c.layers) if (l.type === 'image' && !kept(l.src)) { l.src = await put(l.src, l.id); delete l.file; }
    if (c.ref) c.ref = await put(c.ref, '原圖對照');
    const out = [{ name: '給AI看的說明.md', data: guide() }, { name: '設定.json', data: JSON.stringify(wrap(c, true), null, 2) }];
    if (preview) out.push({ name: '預覽.png', data: preview });
    return makeZip(out.concat(files));
  }
  /* 回傳 {cfg, missing}；圖片換成 data: 網址，missing 是 ZIP 裡找不到的圖 */
  async function unpack(bytes) {
    const z = await readZip(bytes), names = Object.keys(z);
    const jsons = names.filter(n => ext(n) === 'json'), main = jsons.find(n => base(n) === '設定.json') || (jsons.length === 1 ? jsons[0] : null);
    if (!main) throw new Error('ZIP 裡找不到「設定.json」。');
    let doc; try { doc = JSON.parse(new TextDecoder().decode(z[main]).replace(/^\uFEFF/, '')); } catch (e) { throw new Error('設定.json 不是正確的 JSON：' + e.message); }
    const root = main.slice(0, main.length - base(main).length), missing = [];
    const find = s => { const exact = root + String(s).replace(/^\.\//, ''); if (z[exact]) return exact; const same = names.filter(n => base(n) === base(s)); return same.length === 1 ? same[0] : null; };
    const pic = s => { if (/^data:/i.test(s)) return s; const n = find(s); if (!n || !MIME[ext(n)]) { missing.push(s); return null; } return 'data:' + MIME[ext(n)] + ';base64,' + toB64(z[n]); };
    if (isPatch(doc)) return { patch: doc, missing };
    (doc.layers || []).forEach(l => { if (l && l.type === 'image' && !kept(l.src)) { const u = pic(l.src); if (u) l.src = u; else l.src = ''; } });
    if (doc.ref) { const u = pic(doc.ref); if (u) doc.ref = u; else { delete doc.ref; missing.pop(); } }
    return { cfg: doc, missing };
  }

  function guide() {
    const rows = Object.keys(NOTES).filter(k => !['工具網址', '完整用法', '怎麼交回', '不要做', '這是什麼'].includes(k)).map(k => '| ' + k + ' | ' + NOTES[k].replace(/\|/g, '\\|') + ' |').join('\n');
    return `# 縮圖手調台：給 AI 看的用法
工具：${TOOL_URL}
格式：\`${SCHEMA}\`（改稿 \`${PATCH_SCHEMA}\`），工具版本 ${VERSION}

縮圖＝一份設定（文字、位置、顏色）＋幾張圖片。字都是真的字，改設定就會重畫，不用重新生圖。

## 專案 ZIP 裡有什麼
- \`設定.json\`：整張縮圖的設定，要改的是這份。
- \`圖片/\`：底圖、人物、品牌框等圖層，設定裡的 \`src\` 指到這裡。
- \`預覽.png\`：匯出當下的樣子，只給你看，匯入時不會讀。
- \`給AI看的說明.md\`：這份說明。

## 怎麼改、怎麼交回
1. **只改幾個地方**（換字、換色、移位置）：回一份 patch，圖片不會動。
2. **要換圖或整份重做**：改 \`設定.json\`、把新圖放進 \`圖片/\`，重新壓成 ZIP。
3. 使用者在工具按「匯入檔案」選 ZIP／JSON，或按「貼上 AI 改稿」貼文字。格式錯會整份不套用，並寫出哪一層哪一欄錯。

\`\`\`json
{"schema":"${PATCH_SCHEMA}","patches":[
  {"op":"update","layerId":"主標","set":{"text":"$320","fill":"#FDB21C"}},
  {"op":"move","layerId":"小標","dx":-40,"dy":10},
  {"op":"add","above":"主標","layer":{"id":"貼紙","type":"text","text":"必看","x":900,"y":60,"w":180,"h":70,"size":48,"font":"soft","weight":900,"align":"center","fill":"#FFFFFF","box":{"color":"#E0453A","radius":12},"fit":true}},
  {"op":"remove","layerId":"標籤"}
]}
\`\`\`

| op | 做什麼 |
|---|---|
| update | 改 \`set\` 裡寫到的欄位，其他不動；寫 \`null\` 是拿掉那個欄位；\`strokes\` 要整組重寫 |
| move | \`x\`、\`y\` 是新位置，\`dx\`、\`dy\` 是移多少 |
| add | 加一層；\`above\` 寫要放在哪一層上面，不寫就放在品牌框下面 |
| remove | 刪掉一層 |
| css | \`set\` 是整份自訂 CSS，會換掉原本的 |

## 欄位
| 欄位 | 說明 |
|---|---|
${rows}

顏色可用 \`#RRGGBB\` 或 \`rgba()\`。頻道 CI 色（優先用這幾個）：深咖啡 #2A1F17、奶油白 #FFF6E3、金黃 #F2B632、亮金 #FFCC33（大標重點字）、紅橘 #E0453A、青綠 #1FA59A、藍 #3F8FB7。

## 規矩
- 字一律做成文字層，不要畫進圖片。
- 不要改人物的臉。
- 價格、數字、標題只用使用者給的，不要自己編。
- 品牌框放在最上面一層，不要動它。
- 一張縮圖一個大重點：大標字級建議 90 以上，任何字不要小於 30。
- 先用欄位做，欄位做不到的效果才寫 \`css\`。

## 交回前自己檢查
有 node 的環境可以跑（檔案在 OmiNote 的 O-Ne-Tools）：
\`\`\`
node thumbnail-css-core-v1.js check 設定.json
node thumbnail-css-core-v1.js patch 設定.json 改稿.json 新設定.json
node thumbnail-css-core-v1.js patch 專案.zip 改稿.json 新專案.zip
node thumbnail-css-core-v1.js pack 新設定.json 新縮圖.zip
\`\`\`
沒有 node 就照上面的欄位表核對。檢查只看格式，好不好看、字有沒有壓到臉要自己看預覽。
`;
  }

  async function cli(argv) {
    const fs = require('fs'), path = require('path'), [cmd, a, b, c] = argv;
    const json = f => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
    try {
      if (cmd === 'guide') return void process.stdout.write(guide());
      if (cmd === 'check' && a) {
        let doc, missing = [];
        if (/\.zip$/i.test(a)) { const u = await unpack(new Uint8Array(fs.readFileSync(a))); doc = u.cfg || u.patch; missing = u.missing; } else doc = json(a);
        if (isPatch(doc)) { console.log('這是 patch，請用 patch 指令連同設定檔一起檢查。'); process.exitCode = 1; return; }
        const r = check(doc); r.errors.forEach(x => console.log('⛔ ' + x)); missing.forEach(x => console.log('⛔ ZIP 裡找不到圖片：' + x)); r.warnings.forEach(x => console.log('⚠ ' + x));
        const n = r.errors.length + missing.length; console.log(n ? '有 ' + n + ' 個錯誤' : '✓ 格式正確'); process.exitCode = n ? 1 : 0; return;
      }
      if (cmd === 'patch' && c) {
        const zip = f => /\.zip$/i.test(f); let doc;
        if (zip(a)) { const u = await unpack(new Uint8Array(fs.readFileSync(a))); if (!u.cfg || u.missing.length) throw new Error('ZIP 不完整：' + (u.missing.join('、') || '裡面是 patch，不是設定')); doc = u.cfg; } else doc = json(a);
        if (zip(c) && !zip(a)) throw new Error('輸出要 ZIP 的話，來源也要給專案 ZIP（圖片在裡面）。');
        const out = applyPatch(unwrap(doc), json(b));
        fs.writeFileSync(c, zip(c) ? await pack(out, x => x) : JSON.stringify(wrap(out, true), null, 2)); console.log('✓ 已套用，存成 ' + c); return;
      }
      if (cmd === 'pack' && b) {
        const doc = json(a), bad = check(doc).errors; if (bad.length) throw new Error(bad.join('\n'));
        const dir = path.dirname(path.resolve(a));
        const load = s => { if (/^data:/.test(s)) return s; if (!MIME[ext(s)]) throw new Error('不支援的圖片：' + s); return 'data:' + MIME[ext(s)] + ';base64,' + fs.readFileSync(path.join(dir, s)).toString('base64'); };
        fs.writeFileSync(b, await pack(unwrap(doc), load)); console.log('✓ 已存成 ' + b); return;
      }
      console.log('用法：check 設定.json｜專案.zip、patch 設定.json｜專案.zip 改稿.json 輸出.json｜輸出.zip、pack 設定.json 輸出.zip、guide'); process.exitCode = 1;
    } catch (e) { console.log('⛔ ' + e.message); process.exitCode = 1; }
  }

  return { VERSION, SCHEMA, PATCH_SCHEMA, NOTES, SHAPES, LINES, linePath, letters, bent, glyphScale, arcAt, arcPath, liftTicks, tailOf, bubblePath, IMAGE_KEPT, TONE, tone, check, applyPatch, isPatch, wrap, unwrap, makeZip, readZip, pack, unpack, guide, cli };
});
