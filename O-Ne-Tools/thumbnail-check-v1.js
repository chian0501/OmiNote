/*
 * O-Ne 縮圖品牌框：檢查器 V1（第一步，純函式，不動畫面）
 *
 * 用法
 *   瀏覽器：<script src="thumbnail-check-v1.js"></script> → window.OneThumbCheck.check(snapshot, meta, options)
 *   Node：  const OneThumbCheck = require('./thumbnail-check-v1.js')
 *   CLI：   node O-Ne-Tools/thumbnail-check-v1.js 專案.json [meta.json]
 *           （專案.json 可以是工具的 snapshot、o-ne.project-package.v1 的 JSON，或 THUMBNAIL-FRAME 設定 JSON 的 text_layers）
 *
 * 輸入
 *   snapshot：縮圖品牌框存檔的 data（mode、cornerContent、cornerPosition、fields、textLayers、subjects、activity）。
 *   meta（都可省，省了那條規則就跳過並寫在 skipped）：
 *     videoTitle     影片標題（主標不重複影片標題用）
 *     approvedText   { layerId: "核准文字" }（逐字比對用）
 *     faces          [{x,y,w,h}] 臉的位置，座標以 1920×1080 計（標籤不蓋臉用）
 *     subjectBoxes   { subject1: {x,y,w,h} } 主體不透明部分外框（工具量到就給，沒給就用 imageAspect 估）
 *     imageAspect    { subject1: 寬/高 }（沒有 subjectBoxes 時估主體大小用）
 *     notPerson      ["subject2"] 不是人的主體格（商品、景物），不算進人物面積；內建貼圖本來就不算
 *     personRatio    人物實際不透明像素 ÷ 畫面（0～1）；工具用畫布 alpha 量到就給，優先於外框估算（第五步）
 *     textBoxes      { layerId: {left,top,right,bottom} } 工具實際量到的字框（沒給就用字數估）
 *     export         { width, height, bytes } 交付檔（交付規格用）
 *   options：覆寫 DEFAULT_RULES 的門檻或 level（"error" 擋、"warn" 只提醒、"off" 關掉）。
 *
 * 輸出
 *   { ok, errors:[...], warnings:[...], skipped:[...], rulesVersion }
 *   每一則：{ rule, level, layerId, field, got, expected, message, patch }
 *   patch 是陣列，每個元素 { op:"update", layerId, set:{欄位:值} }，可直接丟給 applyPatch。
 *
 * 圖層 JSON 與 patch（第三步）
 *   toLayers(snapshot) → { schema:"o-ne.thumbnail-layers.v1", layers:[背景, 主體…, 字…, 活動, 框] }；fromLayers 轉回來不掉東西。
 *   applyPatch(工具存檔／圖層 JSON／專案包, patches) → 同格式回傳。patches 可以是陣列或 { schema:"o-ne.thumbnail-patch.v1", patches:[…] }。
 *     update { layerId, set }            改欄位（字層、subjectN、activity、background）
 *     add    { layerId 或 kind, set }    kind＝title／subtitle／tag／bubble（找空的字層）或 sticker（找空格放內建圖案）
 *     move   { layerId, x,y 或 dx,dy }   換位置
 *     remove { layerId }                 字層清空（大標是標準層不能刪）、主體格清空、活動層關掉
 *   frame（品牌框、角標）是標準層，patch 一律拒絕。寫錯欄位、op、layerId 會丟 Error，err.detail＝{ index, layerId, field, got, expected }。
 *   沒辦法自動修的（例如主標要重寫）patch 是 null，message 會說要誰改。
 *
 * 暫定（規格沒寫死、待 Omi 確認，都做成 options 可調；改了要回寫這裡）2026-12-19：
 *   - readable160：只提醒不擋（Omi 11/30「不要管建議大小，字大整張醜」）；主標縮到 160 寬後字高 ≥ 8px。
 *   - titleNotVideoTitle：去空白標點後，主標有 ≥ 80% 的字依序出現在影片標題裡就提醒（規格第 72 行：相似屬警告級）。
 *   - labelOverFace：臉的位置由 meta.faces 提供，沒提供就跳過。
 *   - subjectArea：人物（不含內建貼圖）不透明外框聯集 ≤ 畫面 1/3 擋，超過 9 成上限（30%）提醒；鎖品質不鎖位置；比例可調。
 *     規格要「去背實際像素優先」：工具給 meta.personRatio（畫布 alpha 實算）就用它；沒給才用外框（偏大、偏保守）。
 *   - 安全區沿用原工具 checkTextBoxes：離邊左右 60、上下 50；角標區 420×220（跟著角標位置走）；右下片長區 360×160。
 *   - stackOrder：主體或圖案勾「放在字前面」就擋（規格第 70、72 行）。工具貼圖預設已改成字後面（第五步）。
 *   - avatar:true＝圓形頭像（照片裁成圓）；大小＝圖短邊，人物面積照圓外框算。
 *   - ribbon（警告條）不算對話框；對話框只算 talk／think。
 *   - CI 色只檢查字層顏色與 spans；底圖填色、角標字色不檢查（工具預設值本來就不是 CI 色）。
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OneThumbCheck = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var RULES_VERSION = 'o-ne.thumbnail-check.v1';
  var W = 1920, H = 1080;

  // 頻道 CI 六色（Omi 2026-12-07：藍字、藍底、藍圖案都能用，不加限制）＋大標重點字亮金
  var CI = {
    brown: '#2A1F17', cream: '#FFF6E3', gold: '#F2B632', red: '#E0453A', teal: '#1FA59A', blue: '#3F8FB7'
  };
  var CI_EXTRA = { titleHot: '#FFCC33' };
  var CI_NAMES = { brown: '深咖啡', cream: '奶油白', gold: '金黃', red: '紅橘', teal: '青綠', blue: '藍' };

  var LAYER_ORDER = ['title', 'subtitle', 'tag1', 'tag2', 'tag3', 'bubble1', 'bubble2'];
  var LAYER_NAMES = { title: '大標題', subtitle: '小標題', tag1: '小標籤 1', tag2: '小標籤 2', tag3: '小標籤 3', bubble1: '對話框 1', bubble2: '對話框 2' };
  // 工具 thumbnail-frame.html 目前認得的字層欄位（未知欄位要報錯，AI 寫錯字段才不會被默默吃掉）
  var LAYER_FIELDS = ['style', 'text', 'highlight', 'align', 'size', 'x', 'y', 'tilt', 'skew', 'hotColor', 'font', 'weight',
    'boxColor', 'edge', 'hotSize', 'frame', 'shape', 'tail', 'spans', 'locked', 'hidden', 'tracking'];

  var DEFAULT_RULES = {
    readable160: { level: 'warn', previewWidth: 160, titleMinPx: 8, otherMinPx: 5 },
    overflow: { level: 'error' },
    safeArea: { level: 'error', marginX: 60, marginY: 50, logoW: 420, logoH: 220, durationW: 360, durationH: 160 },
    subjectArea: { level: 'error', maxRatio: 1 / 3, nearLevel: 'warn', nearRatio: 0.9 },
    titleNotVideoTitle: { level: 'warn', maxOverlap: 0.8 },
    labelOverFace: { level: 'error' },
    frameCount: { level: 'error', maxShout: 1, maxTalk: 1 },
    ciColors: { level: 'error' },
    exactText: { level: 'error' },
    exportSpec: { level: 'error', width: 1280, height: 720, maxBytes: 2 * 1024 * 1024 },
    unknownField: { level: 'error' },
    spans: { level: 'error' },
    stackOrder: { level: 'error' }
  };

  // ---------- 小工具 ----------
  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }
  function merge(base, over) {
    var out = clone(base);
    Object.keys(over || {}).forEach(function (k) {
      if (out[k] && typeof out[k] === 'object' && over[k] && typeof over[k] === 'object') Object.assign(out[k], over[k]);
      else out[k] = over[k];
    });
    return out;
  }
  function round(n) { return Math.round(n); }
  function layerLines(layer) {
    return String(layer && layer.text || '').split(/\r?\n/).map(function (t) { return t.trim(); }).filter(Boolean).slice(0, 2);
  }
  function isActive(layer) { return Boolean(layer && layer.style && layer.style !== 'none' && layerLines(layer).length); }
  function kindOf(key) { return key === 'title' ? 'title' : key === 'subtitle' ? 'subtitle' : key.indexOf('tag') === 0 ? 'tag' : 'bubble'; }
  function hotScale(layer) { var v = Number(layer && layer.hotSize); return (isFinite(v) && v > 0) ? Math.max(50, Math.min(200, v)) / 100 : 1; }
  function charWidth(ch) {
    if (/\s/.test(ch)) return 0.3;
    if (/[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F]/.test(ch)) return 1;
    if (/[A-Z0-9]/.test(ch)) return 0.62;
    return 0.55;
  }
  // 局部改字（第四步）：把字層切成「行 → 段」，每段標出是不是重點字、套到哪一段 spans。
  // spans 的 start／end 是 layer.text 原字串的位置（含換行字元），行首行尾空白不畫但照算位置。工具畫字和這裡估框共用這一支。
  function validSpans(layer) {
    var len = String(layer && layer.text || '').length;
    return (Array.isArray(layer && layer.spans) ? layer.spans : []).filter(function (sp) {
      return sp && Number.isInteger(Number(sp.start)) && Number.isInteger(Number(sp.end)) && Number(sp.start) >= 0 && Number(sp.end) > Number(sp.start) && Number(sp.start) < len;
    });
  }
  function segmentLines(layer, hl) {
    var raw = String(layer && layer.text || ''), out = [], pos = 0, spans = validSpans(layer);
    hl = hl == null ? String(layer && layer.highlight || '').trim() : String(hl || '');
    raw.split(/\r?\n/).forEach(function (piece, n, all) {
      var start = pos; pos += piece.length + (raw.charAt(pos + piece.length) === '\r' ? 2 : 1);
      var text = piece.trim(); if (!text) return;
      var off = start + piece.indexOf(text), hot = [];
      for (var i = 0; i < text.length; i++) hot[i] = false;
      if (hl) { var k = 0, idx; while ((idx = text.indexOf(hl, k)) >= 0) { for (var j = 0; j < hl.length; j++) hot[idx + j] = true; k = idx + hl.length; } }
      var segs = [];
      for (var c = 0; c < text.length; c++) {
        var at = off + c, sp = null;
        spans.forEach(function (x) { if (at >= Number(x.start) && at < Number(x.end)) sp = x; });
        var last = segs[segs.length - 1];
        if (last && last.hot === hot[c] && last.span === sp) last.text += text[c];
        else segs.push({ text: text[c], start: at, hot: hot[c], span: sp });
      }
      out.push({ text: text, offset: off, segs: segs });
    });
    return out.slice(0, 2);
  }
  function segScale(seg, hs) {
    if (seg.span && seg.span.scale !== undefined) { var v = Number(seg.span.scale); if (isFinite(v)) return Math.max(50, Math.min(200, v)) / 100; }
    return seg.hot ? hs : 1;
  }
  function lineWidth(line, size, layer) {
    var hs = hotScale(layer), row = null;
    segmentLines(layer).forEach(function (r) { if (r.text === line && !row) row = r; });
    if (!row) row = { segs: [{ text: line, hot: false, span: null }] };
    return row.segs.reduce(function (w, seg) { var sc = segScale(seg, hs); for (var j = 0; j < seg.text.length; j++) w += charWidth(seg.text[j]) * size * sc; return w; }, 0);
  }
  function lineScaleOf(row, hs) { return row.segs.reduce(function (m, seg) { return Math.max(m, segScale(seg, hs)); }, 1); }
  // 跟 thumbnail-frame.html baseLayerSpec 的留白一致（只估外框，不畫）
  function specPad(key, layer) {
    var s = num(layer.size, 60), k = kindOf(key), boxOff = layer.frame && layer.frame.box === false;
    if (k === 'title') return { padX: 0, padY: 0, lead: 0, lh: s * 1.14, ring: s * 0.32 / 2 };
    if (boxOff) return { padX: 0, padY: 0, lead: 0, lh: s * (k === 'bubble' ? 1.18 : k === 'tag' ? 1.16 : 1.2), ring: 0 };
    if (k === 'subtitle') {
      if (layer.style === 'A') return { padX: s * 0.30, padY: s * 0.13, lead: 0, lh: s * 1.2, ring: 0 };
      if (layer.style === 'B') return { padX: s * 0.44, padY: s * 0.13, lead: 0, lh: s * 1.2, ring: 0 };
      return { padX: s * 0.26, padY: s * 0.13, lead: s * 0.95, lh: s * 1.2, ring: 0 };
    }
    if (k === 'bubble') {
      var sh = layer.shape || 'talk';
      return { padX: sh === 'shout' ? s * 0.66 : sh === 'ribbon' ? s * 0.50 : sh === 'think' ? s * 0.48 : s * 0.28,
        padY: sh === 'shout' ? s * 0.52 : sh === 'think' ? s * 0.26 : s * 0.13, lead: 0, lh: s * 1.18, ring: 0 };
    }
    return { padX: s * 0.22, padY: s * 0.12, lead: 0, lh: s * 1.16, ring: 0 };
  }
  // 估字框（沒有工具實測值時）。傾斜用外接矩形，大標加外圈寬度。
  function estimateBox(key, layer) {
    var lines = layerLines(layer); if (!lines.length) return null;
    var s = num(layer.size, 60), p = specPad(key, layer), hl = String(layer.highlight || '').trim(), hs = hotScale(layer);
    var widths = lines.map(function (l) { return lineWidth(l, s, layer); });
    var textW = Math.max.apply(null, widths);
    var textH = segmentLines(layer).reduce(function (sum, r) { return sum + p.lh * lineScaleOf(r, hs); }, 0);
    var bw = textW + p.padX * 2 + p.lead, bh = textH + p.padY * 2;
    var x = num(layer.x, 0), y = num(layer.y, 0), align = layer.align || 'center';
    var left = align === 'left' ? x : align === 'center' ? x - bw / 2 : x - bw;
    var cx = left + bw / 2, cy = y + bh / 2;
    var a = Math.abs(num(layer.tilt, 0)) * Math.PI / 180, sk = Math.abs(num(layer.skew, 0)) * Math.PI / 180;
    var w2 = bw + bh * Math.tan(sk);
    var rw = w2 * Math.cos(a) + bh * Math.sin(a), rh = w2 * Math.sin(a) + bh * Math.cos(a);
    rw += p.ring * 2; rh += p.ring * 2;
    return { left: cx - rw / 2, top: cy - rh / 2, right: cx + rw / 2, bottom: cy + rh / 2, estimated: true };
  }
  function boxOf(key, layer, meta) {
    var tb = meta && meta.textBoxes && meta.textBoxes[key];
    if (tb && ['left', 'top', 'right', 'bottom'].every(function (f) { return isFinite(Number(tb[f])); }))
      return { left: +tb.left, top: +tb.top, right: +tb.right, bottom: +tb.bottom, estimated: false };
    return estimateBox(key, layer);
  }
  function hit(a, b) { return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; }
  function rectOf(r) { return { left: +r.x, top: +r.y, right: +r.x + +r.w, bottom: +r.y + +r.h }; }
  function fmtBox(b) { return [round(b.left), round(b.top), round(b.right), round(b.bottom)].join(','); }

  function normalizeSnapshot(input) {
    if (!input || typeof input !== 'object') throw new Error('檢查器收到的不是物件。');
    if (input.schema === LAYERS_SCHEMA) return fromLayers(input);
    if (input.schema === 'o-ne.project-package.v1') { if (input.tool_id && input.tool_id !== 'thumbnail-frame') throw new Error('這個專案包不是縮圖品牌框。'); input = input.data; }
    if (input && input.component_id === 'THUMBNAIL-FRAME') {
      return { cornerContent: input.corner && input.corner.content || 'logo', cornerPosition: input.corner && input.corner.position || 'top-right',
        textLayers: input.text_layers || {}, subjects: input.subjects || [], activity: input.activity, quest: input.quest };
    }
    return input;
  }
  function subjectList(snap) {
    if (Array.isArray(snap.subjects)) return snap.subjects;
    return snap.subject ? [snap.subject] : [];
  }

  // ---------- 規則 ----------
  function push(report, cfg, item) {
    if (cfg.level === 'off') return;
    item.level = cfg.level;
    (cfg.level === 'error' ? report.errors : report.warnings).push(item);
  }
  function shiftPatch(key, layer, dx, dy) {
    var set = {};
    if (dx) set.x = round(num(layer.x, 0) + dx);
    if (dy) set.y = round(num(layer.y, 0) + dy);
    return Object.keys(set).length ? [{ op: 'update', layerId: key, set: set }] : null;
  }

  function ruleUnknownField(snap, cfg, report) {
    var layers = snap.textLayers || {};
    Object.keys(layers).forEach(function (key) {
      if (LAYER_ORDER.indexOf(key) < 0) {
        push(report, cfg, { rule: 'unknownField', layerId: key, field: '(layer)', got: key, expected: LAYER_ORDER.join('|'),
          message: '沒有「' + key + '」這個字層，工具只有 ' + LAYER_ORDER.join('、') + '。', patch: null });
        return;
      }
      Object.keys(layers[key] || {}).forEach(function (f) {
        if (LAYER_FIELDS.indexOf(f) < 0) push(report, cfg, { rule: 'unknownField', layerId: key, field: f, got: f, expected: LAYER_FIELDS.join('|'),
          message: LAYER_NAMES[key] + '有工具不認得的欄位「' + f + '」，會被忽略。', patch: null });
      });
    });
  }

  function ruleReadable(key, layer, cfg, report) {
    var ratio = cfg.previewWidth / W, px = num(layer.size, 0) * ratio, min = key === 'title' ? cfg.titleMinPx : cfg.otherMinPx;
    if (px + 1e-9 >= min) return;
    var need = Math.ceil(min / ratio);
    push(report, cfg, { rule: 'readable160', layerId: key, field: 'size', got: num(layer.size, 0), expected: '>=' + need,
      message: LAYER_NAMES[key] + '縮成 ' + cfg.previewWidth + '×90 時字高約 ' + px.toFixed(1) + 'px，可能看不清楚（建議 ≥ ' + min + 'px）。',
      patch: [{ op: 'update', layerId: key, set: { size: need } }] });
  }

  function logoZone(snap, cfg) {
    if (snap.cornerContent === 'none') return null;
    var pos = snap.cornerPosition || 'top-right';
    var x = pos.indexOf('left') >= 0 ? 0 : W - cfg.logoW, y = pos.indexOf('top') === 0 ? 0 : H - cfg.logoH;
    return { left: x, top: y, right: x + cfg.logoW, bottom: y + cfg.logoH, name: '角標' };
  }
  // 算出把字框推進安全區、避開角標與右下片長區要移多少（一次到位，AI 套一次 patch 就好）
  function fitShift(snap, box, cfg) {
    var inner = { left: cfg.marginX, top: cfg.marginY, right: W - cfg.marginX, bottom: H - cfg.marginY };
    var dx = 0, dy = 0, hits = [];
    if (box.left < inner.left) dx = inner.left - box.left; else if (box.right > inner.right) dx = inner.right - box.right;
    if (box.top < inner.top) dy = inner.top - box.top; else if (box.bottom > inner.bottom) dy = inner.bottom - box.bottom;
    var edge = Boolean(dx || dy);
    var zones = [logoZone(snap, cfg), { left: W - cfg.durationW, top: H - cfg.durationH, right: W, bottom: H, name: '右下片長區' }].filter(Boolean);
    zones.forEach(function (z) {
      var b = { left: box.left + dx, top: box.top + dy, right: box.right + dx, bottom: box.bottom + dy };
      if (!hit(b, z)) return;
      hits.push(z);
      var moveX = z.left === 0 ? z.right - b.left : z.left - b.right;
      var moveY = z.top === 0 ? z.bottom - b.top : z.top - b.bottom;
      if (Math.abs(moveX) <= Math.abs(moveY)) dx += moveX; else dy += moveY;
    });
    return { dx: Math.round(dx), dy: Math.round(dy), edge: edge, zones: hits };
  }
  // 字框比安全區大：只縮這層的字級，錨點（x、y、對齊）不動，縮完還壓邊才整層平移進安全區。不再把字搬到畫面正中央。
  function overflowFit(snap, layer, box, k, safeCfg) {
    var size0 = num(layer.size, 60), size = Math.max(30, Math.floor(size0 * k * 0.95)), r = size / size0;
    var ax = num(layer.x, 0), ay = num(layer.y, 0);
    var nb = { left: ax + (box.left - ax) * r, top: ay + (box.top - ay) * r, right: ax + (box.right - ax) * r, bottom: ay + (box.bottom - ay) * r };
    var f = fitShift(snap, nb, safeCfg), set = { size: size };
    if (f.dx) set.x = round(ax + f.dx);
    if (f.dy) set.y = round(ay + f.dy);
    return set;
  }
  function ruleOverflow(snap, key, layer, box, cfg, safeCfg, report) {
    if (box.right - box.left > W - safeCfg.marginX * 2 || box.bottom - box.top > H - safeCfg.marginY * 2) {
      var k = Math.min((W - safeCfg.marginX * 2) / (box.right - box.left), (H - safeCfg.marginY * 2) / (box.bottom - box.top));
      push(report, cfg, { rule: 'overflow', layerId: key, field: 'size', got: num(layer.size, 0), expected: '字框塞得進安全區',
        message: LAYER_NAMES[key] + '字太多或太大，框比安全區還大，要縮字或分兩行。',
        patch: [{ op: 'update', layerId: key, set: overflowFit(snap, layer, box, k, safeCfg) }], options: ['shrinkLayer', 'shrinkSpan', 'tracking', 'manual'] });
      return true;
    }
    if (box.left >= 0 && box.top >= 0 && box.right <= W && box.bottom <= H) return false;
    var f = fitShift(snap, box, safeCfg);
    push(report, cfg, { rule: 'overflow', layerId: key, field: f.dx ? 'x' : 'y', got: fmtBox(box), expected: '0,0,1920,1080 以內（並進安全區）',
      message: LAYER_NAMES[key] + '超出畫面，字會被切掉。', patch: shiftPatch(key, layer, f.dx, f.dy) });
    return true;
  }
  function ruleSafeArea(snap, key, layer, box, cfg, report) {
    var f = fitShift(snap, box, cfg);
    if (!f.dx && !f.dy) return;
    var what = (f.edge ? ['太靠邊'] : []).concat(f.zones.map(function (z) { return '壓到' + z.name; })).join('、');
    push(report, cfg, { rule: 'safeArea', layerId: key, field: f.dx ? 'x' : 'y', got: fmtBox(box),
      expected: '離邊 ' + cfg.marginX + '/' + cfg.marginY + 'px 以上、避開角標與右下片長區',
      message: LAYER_NAMES[key] + what + '。', patch: shiftPatch(key, layer, f.dx, f.dy) });
  }

  function moved(b, dx, dy) { return { left: b.left + dx, top: b.top + dy, right: b.right + dx, bottom: b.bottom + dy }; }
  function ruleLabelOverFace(snap, key, layer, box, faces, cfg, safeCfg, report) {
    var rects = faces.map(rectOf);
    var touched = rects.map(function (r, i) { return hit(box, r) ? i : -1; }).filter(function (i) { return i >= 0; });
    if (!touched.length) return;
    // 往四個方向讓開，讓開後再推進安全區；挑「不碰任何臉、移最少」的那個
    var best = null;
    touched.forEach(function (i) {
      var r = rects[i];
      [[r.left - box.right - 12, 0], [r.right - box.left + 12, 0], [0, r.top - box.bottom - 12], [0, r.bottom - box.top + 12]].forEach(function (d) {
        var f = fitShift(snap, moved(box, d[0], d[1]), safeCfg), dx = d[0] + f.dx, dy = d[1] + f.dy, nb = moved(box, dx, dy);
        if (rects.some(function (q) { return hit(nb, q); })) return;
        if (fitShift(snap, nb, safeCfg).dx || fitShift(snap, nb, safeCfg).dy) return;
        var cost = Math.abs(dx) + Math.abs(dy);
        if (!best || cost < best.cost) best = { dx: dx, dy: dy, cost: cost };
      });
    });
    var patch = best ? shiftPatch(key, layer, best.dx, best.dy)
      : [{ op: 'update', layerId: key, set: { size: Math.max(30, Math.floor(num(layer.size, 60) * 0.8)) } }];
    push(report, cfg, { rule: 'labelOverFace', layerId: key, field: best ? (best.dx ? 'x' : 'y') : 'size', got: fmtBox(box),
      expected: '不碰臉 ' + touched.map(function (i) { return fmtBox(rects[i]); }).join(' '),
      message: LAYER_NAMES[key] + '蓋到第 ' + touched.map(function (i) { return i + 1; }).join('、') + ' 張臉，字和標籤不能壓臉' + (best ? '。' : '；四周都放不下，先縮小 20%。'),
      patch: patch });
  }

  function ruleFrameCount(snap, cfg, report) {
    var layers = snap.textLayers || {}, shout = [], talk = [];
    ['bubble1', 'bubble2'].forEach(function (k) {
      var l = layers[k]; if (!isActive(l) || (l.frame && l.frame.box === false)) return;
      var sh = l.shape || 'talk';
      if (sh === 'shout') shout.push(k); else if (sh === 'talk' || sh === 'think') talk.push(k);
    });
    [[shout, cfg.maxShout, '爆炸框'], [talk, cfg.maxTalk, '對話框']].forEach(function (g) {
      g[0].slice(g[1]).forEach(function (k) {
        push(report, cfg, { rule: 'frameCount', layerId: k, field: 'frame.box', got: g[0].length, expected: '<=' + g[1],
          message: g[2] + '最多 ' + g[1] + ' 個，' + LAYER_NAMES[k] + '改純字（框太多像傳單）。',
          patch: [{ op: 'update', layerId: k, set: { frame: Object.assign({}, layers[k].frame || {}, { box: false }) } }] });
      });
    });
  }

  function hexOk(v, approved) {
    var u = String(v || '').toUpperCase();
    return Object.keys(CI).some(function (k) { return CI[k] === u; }) || CI_EXTRA.titleHot === u ||
      (Array.isArray(approved) && approved.some(function (a) { return String(a).toUpperCase() === u; }));
  }
  function nearestCi(v) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(v || '')); if (!m) return 'cream';
    var n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255, best = 'cream', bd = Infinity;
    Object.keys(CI).forEach(function (k) {
      var c = parseInt(CI[k].slice(1), 16), d = Math.pow(r - (c >> 16), 2) + Math.pow(g - ((c >> 8) & 255), 2) + Math.pow(b - (c & 255), 2);
      if (d < bd) { bd = d; best = k; }
    });
    return best;
  }
  function ruleCiColors(key, layer, cfg, report, approved) {
    [['hotColor', ['auto', '', 'gold', 'red', 'teal', 'blue', 'cream']], ['boxColor', ['auto', '', 'red', 'gold', 'teal', 'blue', 'brown', 'cream']],
      ['edge', ['auto', '', 'none', 'brown', 'gold', 'red', 'teal', 'blue', 'cream']]].forEach(function (pair) {
      var f = pair[0], v = layer[f]; if (v === undefined || v === null) return;
      if (pair[1].indexOf(v) >= 0) return;
      var fix = /^#/.test(String(v)) ? nearestCi(v) : 'auto';
      if (pair[1].indexOf(fix) < 0) fix = 'auto';
      var set = {}; set[f] = fix;
      push(report, cfg, { rule: 'ciColors', layerId: key, field: f, got: v, expected: pair[1].filter(Boolean).join('|'),
        message: LAYER_NAMES[key] + '的' + f + '不是頻道色，只能用 ' + Object.keys(CI).map(function (k) { return CI_NAMES[k]; }).join('、') + '。', patch: [{ op: 'update', layerId: key, set: set }] });
    });
    var spansFixed = Array.isArray(layer.spans) ? clone(layer.spans) : [], colorHits = [];
    (Array.isArray(layer.spans) ? layer.spans : []).forEach(function (sp, i) {
      if (!sp || sp.color === undefined) return;
      var c = String(sp.color);
      if (CI[c] || hexOk(c, approved)) return;
      spansFixed[i].color = nearestCi(c);
      // approvable：這是一個 6 碼色票，設計師可以把它設成核准例外（存在專案 approvedColors），一鍵修正就不洗掉
      colorHits.push({ rule: 'ciColors', layerId: key, field: 'spans[' + i + '].color', got: c, approvable: /^#[0-9A-F]{6}$/i.test(c), expected: Object.keys(CI).join('|') + ' 或 ' + Object.keys(CI).map(function (k) { return CI[k]; }).join('|'),
        message: LAYER_NAMES[key] + '第 ' + (i + 1) + ' 段局部改色不是頻道色。' });
    });
    colorHits.forEach(function (e) { e.patch = [{ op: 'update', layerId: key, set: { spans: spansFixed } }]; push(report, cfg, e); });
  }

  function normText(t) { return String(t == null ? '' : t).replace(/\r\n?/g, '\n').split('\n').map(function (s) { return s.trim(); }).join('\n').trim(); }
  function ruleExactText(snap, approved, cfg, report) {
    var layers = snap.textLayers || {};
    Object.keys(approved).forEach(function (key) {
      var want = normText(approved[key]), l = layers[key] || {}, got = normText(isActive(l) || l.text ? l.text : '');
      if (want === got) return;
      var diffAt = 0; while (diffAt < want.length && want[diffAt] === got[diffAt]) diffAt++;
      push(report, cfg, { rule: 'exactText', layerId: key, field: 'text', got: got, expected: want,
        message: (LAYER_NAMES[key] || key) + '跟核准文字不一樣（第 ' + (diffAt + 1) + ' 個字開始不同）。',
        patch: [{ op: 'update', layerId: key, set: Object.assign({ text: String(approved[key]) }, (!l.style || l.style === 'none') && want ? { style: 'A' } : {}) }] });
    });
  }

  function compact(s) { return String(s || '').replace(/[\s\p{P}\p{S}]/gu, '').toLowerCase(); }
  function lcsLen(a, b) {
    var prev = new Array(b.length + 1).fill(0);
    for (var i = 1; i <= a.length; i++) {
      var cur = [0];
      for (var j = 1; j <= b.length; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
      prev = cur;
    }
    return prev[b.length];
  }
  function ruleTitleNotVideoTitle(snap, videoTitle, cfg, report) {
    var l = (snap.textLayers || {}).title; if (!isActive(l)) return;
    var t = compact(l.text), v = compact(videoTitle); if (!t || !v) return;
    var overlap = lcsLen(t, v) / t.length;
    if (overlap < cfg.maxOverlap) return;
    push(report, cfg, { rule: 'titleNotVideoTitle', layerId: 'title', field: 'text', got: l.text, expected: '跟影片標題重疊 < ' + Math.round(cfg.maxOverlap * 100) + '%',
      message: '主標跟影片標題重疊 ' + Math.round(overlap * 100) + '%，縮圖會跟標題講同一句。主標要換一個點擊理由（AI 重寫或 Omi 定）。', patch: null });
  }

  function subjectBox(sj, idx, meta) {
    var id = 'subject' + (idx + 1), b = meta && meta.subjectBoxes && meta.subjectBoxes[id];
    if (b) return { left: +b.x, top: +b.y, right: +b.x + +b.w, bottom: +b.y + +b.h, estimated: false };
    var asp = meta && meta.imageAspect && Number(meta.imageAspect[id]);
    if (!(asp > 0)) return null;
    var h = H * num(sj.scale, 100) / 100, w = h * asp, cx = num(sj.x, 960), cy = num(sj.y, 540);
    if (sj.avatar) { var d = Math.min(w, h) * 1.12 + 8; w = d; h = d; }
    return { left: cx - w / 2, top: cy - h / 2, right: cx + w / 2, bottom: cy + h / 2, estimated: true };
  }
  function unionArea(rects) {
    rects = rects.map(function (r) { return { left: Math.max(0, r.left), top: Math.max(0, r.top), right: Math.min(W, r.right), bottom: Math.min(H, r.bottom) }; })
      .filter(function (r) { return r.right > r.left && r.bottom > r.top; });
    var xs = []; rects.forEach(function (r) { xs.push(r.left, r.right); });
    xs = xs.filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
    var area = 0;
    for (var i = 0; i + 1 < xs.length; i++) {
      var x0 = xs[i], x1 = xs[i + 1], spans = rects.filter(function (r) { return r.left <= x0 && r.right >= x1; })
        .map(function (r) { return [r.top, r.bottom]; }).sort(function (a, b) { return a[0] - b[0]; });
      var cov = 0, cs = -1, ce = -1;
      spans.forEach(function (s) { if (s[0] > ce) { if (ce > cs) cov += ce - cs; cs = s[0]; ce = s[1]; } else ce = Math.max(ce, s[1]); });
      if (ce > cs) cov += ce - cs;
      area += cov * (x1 - x0);
    }
    return area;
  }
  function ruleSubjectArea(snap, meta, cfg, report) {
    var people = [], missing = [];
    var notPerson = Array.isArray(meta.notPerson) ? meta.notPerson : [];
    subjectList(snap).forEach(function (sj, i) {
      var id = 'subject' + (i + 1);
      if (!sj || sj.sticker || notPerson.indexOf(id) >= 0) return;
      var known = (meta.subjectBoxes && meta.subjectBoxes[id]) || (meta.imageAspect && meta.imageAspect[id]);
      if (!sj.image && !known) return; // 工具存檔不帶圖，沒給尺寸的空格不算
      var b = subjectBox(sj, i, meta);
      if (b) people.push({ i: i, sj: sj, box: b }); else missing.push(id);
    });
    if (missing.length) report.skipped.push({ rule: 'subjectArea', reason: missing.join('、') + ' 沒給 subjectBoxes 或 imageAspect，量不到大小' });
    else if (!people.length) report.skipped.push({ rule: 'subjectArea', reason: '沒有可量的人物（沒給 subjectBoxes／imageAspect）' });
    if (!people.length) return;
    var px = typeof meta.personRatio === 'number' && isFinite(meta.personRatio) && meta.personRatio >= 0;
    var ratio = px ? meta.personRatio : unionArea(people.map(function (p) { return p.box; })) / (W * H);
    if (ratio <= cfg.maxRatio + 1e-9) {
      if (ratio > cfg.maxRatio * cfg.nearRatio) push(report, { level: cfg.nearLevel }, { rule: 'subjectArea', layerId: people.map(function (p) { return 'subject' + (p.i + 1); }).join(','), field: 'scale',
        got: Math.round(ratio * 1000) / 10 + '%', expected: '<=' + Math.round(cfg.maxRatio * 1000) / 10 + '%',
        message: '人物合計占畫面 ' + Math.round(ratio * 100) + '%，接近上限，可以再小一點。', patch: null });
      return;
    }
    // 找等比縮小倍率（中心不動，出畫面的部分不算），二分法求壓到「接近上限」提醒線以下，一次修乾淨
    var lo = 0.1, hi = 1;
    if (px) { lo = Math.sqrt(cfg.maxRatio * Math.min(1, cfg.nearRatio || 1) / ratio); hi = lo; } // 面積跟邊長平方走
    else for (var it = 0; it < 30; it++) {
      var mid = (lo + hi) / 2;
      var area = unionArea(people.map(function (p) {
        var b = p.box, cx = (b.left + b.right) / 2, cy = (b.top + b.bottom) / 2, hw = (b.right - b.left) * mid / 2, hh = (b.bottom - b.top) * mid / 2;
        return { left: cx - hw, top: cy - hh, right: cx + hw, bottom: cy + hh };
      })) / (W * H);
      if (area <= cfg.maxRatio * Math.min(1, cfg.nearRatio || 1)) lo = mid; else hi = mid;
    }
    var k = lo * 0.99;
    var patch = people.map(function (p) {
      return { op: 'update', layerId: 'subject' + (p.i + 1), set: { scale: Math.max(10, Math.floor(num(p.sj.scale, 100) * k)) } };
    });
    push(report, cfg, { rule: 'subjectArea', layerId: people.map(function (p) { return 'subject' + (p.i + 1); }).join(','), field: 'scale',
      got: Math.round(ratio * 1000) / 10 + '%', expected: '<=' + Math.round(cfg.maxRatio * 1000) / 10 + '%',
      message: '人物合計占畫面 ' + Math.round(ratio * 100) + '%，超過 ' + Math.round(cfg.maxRatio * 100) + '%；等比縮小，位置不動。', patch: patch });
  }

  function ruleExport(exp, cfg, report) {
    var w = num(exp.width, 0), h = num(exp.height, 0), bytes = num(exp.bytes, 0);
    if (w !== cfg.width || h !== cfg.height) push(report, cfg, { rule: 'exportSpec', layerId: '(export)', field: 'size', got: w + '×' + h, expected: cfg.width + '×' + cfg.height,
      message: '交付檔要 ' + cfg.width + '×' + cfg.height + '。', patch: null });
    if (!(bytes > 0) || bytes >= cfg.maxBytes) push(report, cfg, { rule: 'exportSpec', layerId: '(export)', field: 'bytes', got: bytes, expected: '<' + cfg.maxBytes,
      message: '交付檔要小於 2MB（YouTube 縮圖上限），現在 ' + (bytes / 1048576).toFixed(2) + 'MB。', patch: null });
  }

  // 局部改字 spans：{start,end,color,scale,mode}；mode 省略＝填色（規格 12/19）
  var SPAN_MODES = ['fill', 'whiteOutline', 'whiteBacking'];
  var SPAN_FIELDS = ['start', 'end', 'color', 'scale', 'mode'];
  function ruleSpans(key, layer, cfg, report) {
    if (layer.spans === undefined) return;
    if (!Array.isArray(layer.spans)) {
      push(report, cfg, { rule: 'spans', layerId: key, field: 'spans', got: typeof layer.spans, expected: 'array', message: LAYER_NAMES[key] + '的 spans 要是陣列。', patch: [{ op: 'update', layerId: key, set: { spans: [] } }] });
      return;
    }
    var len = String(layer.text || '').length, fixed = clone(layer.spans), drop = {}, found = [];
    layer.spans.forEach(function (sp, i) {
      var f = 'spans[' + i + ']';
      function bad(field, got, expected, msg, fix) {
        if (fix === null) drop[i] = true; else Object.keys(fix).forEach(function (k) { if (fix[k] === undefined) delete fixed[i][k]; else fixed[i][k] = fix[k]; });
        found.push({ rule: 'spans', layerId: key, field: f + (field ? '.' + field : ''), got: got, expected: expected, message: LAYER_NAMES[key] + '第 ' + (i + 1) + ' 段局部改字' + msg });
      }
      if (!sp || typeof sp !== 'object') return bad('', sp, 'object', '格式不對，會被拿掉。', null);
      Object.keys(sp).forEach(function (k) { if (SPAN_FIELDS.indexOf(k) < 0) { var fx = {}; fx[k] = undefined; bad(k, k, SPAN_FIELDS.join('|'), '有不認得的欄位「' + k + '」。', fx); } });
      var st = Number(sp.start), en = Number(sp.end);
      if (!Number.isInteger(st) || !Number.isInteger(en) || st < 0 || en <= st || en > len)
        bad('start', sp.start + '-' + sp.end, '0 ≤ start < end ≤ ' + len, '的範圍超出文字（共 ' + len + ' 個字）。', Number.isInteger(st) && st >= 0 && st < len ? { end: Math.min(len, Math.max(st + 1, Number.isInteger(en) ? en : st + 1)) } : null);
      if (sp.scale !== undefined && !(Number(sp.scale) >= 50 && Number(sp.scale) <= 200))
        bad('scale', sp.scale, '50–200', '大小只能 50%～200%。', { scale: Math.max(50, Math.min(200, Number(sp.scale) || 100)) });
      if (sp.mode !== undefined && SPAN_MODES.indexOf(sp.mode) < 0)
        bad('mode', sp.mode, SPAN_MODES.join('|'), '的樣式只能是填色 fill／白框字 whiteOutline／白底色塊 whiteBacking。', { mode: 'fill' });
    });
    // 顏色錯由 ciColors 報，這裡順手一起修，避免兩個 patch 互相蓋掉
    fixed.forEach(function (x) { if (x && x.color !== undefined && !CI[String(x.color)] && !hexOk(x.color)) x.color = nearestCi(x.color); });
    // 同一層的 spans 錯誤共用一份修好的整串 spans，patch 重複套也不會互相蓋掉
    var whole = [{ op: 'update', layerId: key, set: { spans: fixed.filter(function (x, i) { return !drop[i]; }) } }];
    found.forEach(function (e) { e.patch = whole; push(report, cfg, e); });
  }

  // 疊放順序：背景 → 主體 → 字 → 活動 → 框。主體（含頭像、貼圖）放到字前面（front:true）就違反。
  var STACK = ['background', 'subject', 'text', 'activity', 'frame'];
  function ruleStackOrder(snap, cfg, report) {
    subjectList(snap).forEach(function (sj, i) {
      if (!sj || !sj.front) return;
      push(report, cfg, { rule: 'stackOrder', layerId: 'subject' + (i + 1), field: 'front', got: true, expected: false,
        message: '第 ' + (i + 1) + ' 格' + (sj.sticker ? '圖案' : '主體') + '放在字前面，疊放順序要 背景→主體→字→活動→框。', patch: [{ op: 'update', layerId: 'subject' + (i + 1), set: { front: false } }] });
    });
    if (Array.isArray(snap.layers)) {
      var last = -1;
      snap.layers.forEach(function (l, i) {
        var k = STACK.indexOf(l && l.kind);
        if (k < 0) return;
        if (k < last) push(report, cfg, { rule: 'stackOrder', layerId: String(l.id || l.layerId || i), field: 'order', got: i, expected: STACK.join('→'),
          message: '圖層 ' + (l.id || i) + '（' + l.kind + '）排在比它上層的東西後面，順序要 ' + STACK.join('→') + '。', patch: null });
        last = Math.max(last, k);
      });
    }
  }

  // ---------- 主程式 ----------
  function check(input, meta, options) {
    meta = meta || {};
    var cfg = merge(DEFAULT_RULES, options || {});
    var snap = normalizeSnapshot(input);
    var report = { rulesVersion: RULES_VERSION, ok: true, errors: [], warnings: [], skipped: [] };
    ruleUnknownField(snap, cfg.unknownField, report);
    snap = visibleView(snap, report);
    var layers = snap.textLayers || {};
    var faces = Array.isArray(meta.faces) ? meta.faces : null;
    if (!faces) report.skipped.push({ rule: 'labelOverFace', reason: '沒給 faces（臉的位置），這條沒檢查' });
    LAYER_ORDER.forEach(function (key) {
      var l = layers[key]; if (!isActive(l)) return;
      ruleReadable(key, l, cfg.readable160, report);
      ruleCiColors(key, l, cfg.ciColors, report, snap.approvedColors);
      ruleSpans(key, l, cfg.spans, report);
      var box = boxOf(key, l, meta); if (!box) return;
      var over = ruleOverflow(snap, key, l, box, cfg.overflow, cfg.safeArea, report);
      if (!over) ruleSafeArea(snap, key, l, box, cfg.safeArea, report);
      if (faces) ruleLabelOverFace(snap, key, l, box, faces, cfg.labelOverFace, cfg.safeArea, report);
    });
    ruleFrameCount(snap, cfg.frameCount, report);
    ruleStackOrder(snap, cfg.stackOrder, report);
    if (meta.approvedText && typeof meta.approvedText === 'object') ruleExactText(snap, meta.approvedText, cfg.exactText, report);
    else report.skipped.push({ rule: 'exactText', reason: '沒給 approvedText（核准文字），這條沒檢查' });
    if (meta.videoTitle) ruleTitleNotVideoTitle(snap, meta.videoTitle, cfg.titleNotVideoTitle, report);
    else report.skipped.push({ rule: 'titleNotVideoTitle', reason: '沒給 videoTitle（影片標題），這條沒檢查' });
    ruleSubjectArea(snap, meta, cfg.subjectArea, report);
    if (meta.export) ruleExport(meta.export, cfg.exportSpec, report);
    else report.skipped.push({ rule: 'exportSpec', reason: '還沒輸出交付檔，這條沒檢查' });
    lockGuard(snap, report);
    report.ok = report.errors.length === 0;
    return report;
  }
  // 隱藏的字層／主體不畫、不輸出，也不檢查（列在 skipped，面板會提醒「有幾層藏著」）
  function visibleView(snap, report) {
    var out = Object.assign({}, snap), tl = {}, any = false;
    Object.keys(snap.textLayers || {}).forEach(function (k) {
      var l = snap.textLayers[k];
      if (l && l.hidden) { any = true; report.skipped.push({ rule: 'hidden', layerId: k, reason: (LAYER_NAMES[k] || k) + '隱藏中，沒檢查' }); }
      else tl[k] = l;
    });
    out.textLayers = tl;
    if (Array.isArray(snap.subjects)) out.subjects = snap.subjects.map(function (sj, i) {
      if (sj && sj.hidden) { any = true; report.skipped.push({ rule: 'hidden', layerId: 'subject' + (i + 1), reason: '第 ' + (i + 1) + ' 格隱藏中，沒檢查' }); return null; }
      return sj;
    });
    if (out.subject && out.subject.hidden) out.subject = null;
    return any ? out : snap;
  }
  // 鎖定的圖層：照樣報問題，但不附修正，一鍵修正和 AI 自修都不會動它
  function lockedIds(snap) {
    var ids = {};
    Object.keys(snap.textLayers || {}).forEach(function (k) { if (snap.textLayers[k] && snap.textLayers[k].locked) ids[k] = true; });
    subjectList(snap).forEach(function (sj, i) { if (sj && sj.locked) ids['subject' + (i + 1)] = true; });
    return ids;
  }
  function lockGuard(snap, report) {
    var ids = lockedIds(snap);
    if (!Object.keys(ids).length) return;
    report.errors.concat(report.warnings).forEach(function (e) {
      if (!ids[e.layerId]) return;
      e.locked = true;
      if (e.patch) { e.patch = null; e.message += '（這層已鎖定，不會自動改）'; }
    });
  }

  // ---------- 圖層 JSON（第三步） ----------
  // o-ne.thumbnail-layers.v1：把工具存檔攤成一張由下往上的圖層表，順序固定 背景→主體→字→活動→框。
  // 跟工具存檔（snapshot）可以互轉，轉過去再轉回來不掉東西；專案包（o-ne.project-package.v1）的 data 照舊存 snapshot。
  var LAYERS_SCHEMA = 'o-ne.thumbnail-layers.v1', PATCH_SCHEMA = 'o-ne.thumbnail-patch.v1';
  var SUBJECT_FIELDS = ['scale', 'x', 'y', 'front', 'rot', 'flip', 'outline', 'sticker', 'avatar', 'locked', 'hidden', 'role'];
  // 主體角色（跟筆電 v09 分支同名）：person 人物、artText 美術字圖、decor 裝飾
  var SUBJECT_ROLES = ['person', 'artText', 'decor'];
  var ACTIVITY_FIELDS = ['on', 'scale', 'x', 'y', 'badge', 'rot', 'flip', 'outline', 'bdx', 'bdy', 'bscale', 'brot', 'circle'];
  var BACKGROUND_FIELDS = ['mode', 'zoom', 'positionX', 'positionY', 'backgroundColor'];
  var FRAME_FIELDS = ['cornerContent', 'cornerPosition', 'cornerText', 'cornerTextColor', 'approvedColors', 'reference', 'quest'];
  var SUBJECT_MAX = 10;
  // 新增字層時的預設（跟工具 thumbnail-frame.html 的 textLayers 初始值一致）
  var TEXT_DEFAULTS = {
    title: { weight: 900, style: 'none', text: '', highlight: '', align: 'center', size: 140, x: 448, y: 195, tilt: -3, skew: 6, font: 'round', hotColor: 'gold' },
    subtitle: { weight: 500, style: 'none', text: '', highlight: '', align: 'center', size: 46, x: 418, y: 91, tilt: -2, font: 'round', boxColor: 'red' },
    tag1: { weight: 500, style: 'none', text: '', highlight: '', align: 'center', size: 66, x: 1500, y: 660, tilt: -3, font: 'round' },
    tag2: { weight: 500, style: 'none', text: '', highlight: '', align: 'center', size: 66, x: 1500, y: 240, tilt: 3, font: 'round' },
    tag3: { weight: 500, style: 'none', text: '', highlight: '', align: 'center', size: 66, x: 960, y: 860, tilt: -2, font: 'round' },
    bubble1: { weight: 500, style: 'none', text: '', highlight: '', align: 'center', size: 54, x: 1006, y: 209, tilt: 0, shape: 'talk', tail: 'bl', font: 'round', boxColor: 'cream', hotColor: 'gold' },
    bubble2: { weight: 500, style: 'none', text: '', highlight: '', align: 'center', size: 50, x: 905, y: 392, tilt: 10.5, shape: 'talk', tail: 'bl', font: 'round', boxColor: 'cream', hotColor: 'red' }
  };
  var STICKER_X = [780, 1140, 960, 640, 1280, 860, 1060, 720, 1200, 960], STICKER_Y = [300, 300, 240, 420, 420, 360, 360, 520, 520, 300];

  // patch 或圖層 JSON 寫錯時丟的錯：帶第幾個、哪個圖層、哪個欄位、收到什麼、應該是什麼，AI 照著改。
  function PatchError(index, layerId, field, got, expected, message) {
    var e = new Error((index >= 0 ? '第 ' + (index + 1) + ' 個 patch：' : '') + message);
    e.detail = { index: index, layerId: layerId || null, field: field || null, got: got === undefined ? null : got, expected: expected || null };
    return e;
  }
  function onlyKeys(obj, allowed, index, layerId, where) {
    Object.keys(obj || {}).forEach(function (k) {
      if (allowed.indexOf(k) < 0) throw PatchError(index, layerId, k, k, allowed.join('／'), where + '不認得欄位「' + k + '」（可用：' + allowed.join('、') + '）。');
    });
  }
  function slotOf(id) { var m = /^subject(\d+)$/.exec(String(id || '')); return m ? Number(m[1]) : 0; }

  function toLayers(input) {
    var snap = normalizeSnapshot(input), f = snap.fields || {}, out = [];
    out.push({ id: 'background', kind: 'background', mode: snap.mode, zoom: f.zoom, positionX: f.positionX, positionY: f.positionY, backgroundColor: f.backgroundColor });
    var list = subjectList(snap);
    list.forEach(function (sj, i) { if (sj) out.push(Object.assign({ id: 'subject' + (i + 1), kind: 'subject' }, clone(sj))); });
    LAYER_ORDER.forEach(function (k) { var l = (snap.textLayers || {})[k]; if (l) out.push(Object.assign({ id: k, kind: 'text' }, clone(l))); });
    if (snap.activity) out.push(Object.assign({ id: 'activity', kind: 'activity' }, clone(snap.activity)));
    out.push({ id: 'frame', kind: 'frame', cornerContent: snap.cornerContent, cornerPosition: snap.cornerPosition, cornerText: f.cornerText, cornerTextColor: f.cornerTextColor,
      approvedColors: Array.isArray(snap.approvedColors) && snap.approvedColors.length ? clone(snap.approvedColors) : undefined, reference: snap.reference ? clone(snap.reference) : undefined, quest: snap.quest ? clone(snap.quest) : undefined });
    out.forEach(function (l) { Object.keys(l).forEach(function (k) { if (l[k] === undefined) delete l[k]; }); });
    return { schema: LAYERS_SCHEMA, tool_id: 'thumbnail-frame', canvas: { width: W, height: H }, subjectSlots: list.length, layers: out };
  }
  function fromLayers(doc) {
    if (!doc || doc.schema !== LAYERS_SCHEMA) throw PatchError(-1, null, 'schema', doc && doc.schema, LAYERS_SCHEMA, '圖層 JSON 的 schema 要是 ' + LAYERS_SCHEMA + '。');
    onlyKeys(doc, ['schema', 'tool_id', 'canvas', 'subjectSlots', 'layers'], -1, null, '圖層 JSON 最外層');
    if (doc.tool_id && doc.tool_id !== 'thumbnail-frame') throw PatchError(-1, null, 'tool_id', doc.tool_id, 'thumbnail-frame', '這份圖層 JSON 屬於其他工具。');
    if (!Array.isArray(doc.layers)) throw PatchError(-1, null, 'layers', typeof doc.layers, 'array', '圖層 JSON 缺 layers 陣列。');
    var slots = Math.max(0, Math.min(SUBJECT_MAX, num(doc.subjectSlots, 0)));
    var snap = { mode: 'cover', cornerContent: 'logo', cornerPosition: 'top-right', fields: {}, textLayers: {}, subjects: [] }, seen = {};
    var allowed = { background: BACKGROUND_FIELDS, subject: SUBJECT_FIELDS, text: LAYER_FIELDS, activity: ACTIVITY_FIELDS, frame: FRAME_FIELDS };
    doc.layers.forEach(function (l, i) {
      if (!l || typeof l !== 'object') throw PatchError(-1, String(i), null, l, 'object', '第 ' + (i + 1) + ' 層不是物件。');
      var id = String(l.id || ''), kind = l.kind;
      if (!allowed[kind]) throw PatchError(-1, id, 'kind', kind, Object.keys(allowed).join('／'), '圖層「' + id + '」的 kind 不認得。');
      if (seen[id]) throw PatchError(-1, id, 'id', id, '不重複', '圖層 id「' + id + '」重複了。');
      seen[id] = true;
      var body = {}; Object.keys(l).forEach(function (k) { if (k !== 'id' && k !== 'kind') body[k] = clone(l[k]); });
      onlyKeys(body, allowed[kind], -1, id, '圖層「' + id + '」');
      if (kind === 'background') { if (id !== 'background') throw PatchError(-1, id, 'id', id, 'background', '底圖層的 id 要是 background。'); if (body.mode) snap.mode = body.mode; ['zoom', 'positionX', 'positionY', 'backgroundColor'].forEach(function (k) { if (body[k] !== undefined) snap.fields[k] = body[k]; }); }
      else if (kind === 'frame') { if (id !== 'frame') throw PatchError(-1, id, 'id', id, 'frame', '框層的 id 要是 frame。'); if (body.cornerContent) snap.cornerContent = body.cornerContent; if (body.cornerPosition) snap.cornerPosition = body.cornerPosition; if (body.cornerText !== undefined) snap.fields.cornerText = body.cornerText; if (body.cornerTextColor !== undefined) snap.fields.cornerTextColor = body.cornerTextColor; if (Array.isArray(body.approvedColors)) snap.approvedColors = body.approvedColors; if (body.reference) snap.reference = body.reference; if (body.quest) snap.quest = body.quest; }
      else if (kind === 'activity') { if (id !== 'activity') throw PatchError(-1, id, 'id', id, 'activity', '活動層的 id 要是 activity。'); snap.activity = body; }
      else if (kind === 'text') { if (LAYER_ORDER.indexOf(id) < 0) throw PatchError(-1, id, 'id', id, LAYER_ORDER.join('／'), '字層 id 只能是 ' + LAYER_ORDER.join('、') + '。'); snap.textLayers[id] = body; }
      else { var n = slotOf(id); if (!n || n > SUBJECT_MAX) throw PatchError(-1, id, 'id', id, 'subject1～subject' + SUBJECT_MAX, '主體層 id 要是 subject1～subject' + SUBJECT_MAX + '。'); snap.subjects[n - 1] = body; slots = Math.max(slots, n); }
    });
    for (var i = 0; i < slots; i++) if (snap.subjects[i] === undefined) snap.subjects[i] = null;
    snap.subject = snap.subjects[0] ? clone(snap.subjects[0]) : undefined;
    if (snap.subject === undefined) delete snap.subject;
    snap.layers = doc.layers.map(function (l) { return { id: l.id, kind: l.kind }; });
    return snap;
  }

  // ---------- patch（第三步：update／add／move／remove，依 layerId） ----------
  // 工具存檔、圖層 JSON、專案包都能丟進來；丟什麼格式進來就回什麼格式（專案包只換 data）。
  // 主體格 null＝空格。patch 只動寫到的圖層，其他圖層（人物、底圖）一個數字都不碰。
  var PATCH_KEYS = { update: ['op', 'layerId', 'set'], add: ['op', 'layerId', 'kind', 'set'], move: ['op', 'layerId', 'x', 'y', 'dx', 'dy'], remove: ['op', 'layerId'] };
  function patchList(patches) {
    if (Array.isArray(patches)) return patches;
    if (patches && typeof patches === 'object') {
      if (patches.schema !== PATCH_SCHEMA) throw PatchError(-1, null, 'schema', patches.schema, PATCH_SCHEMA, 'patch 檔的 schema 要是 ' + PATCH_SCHEMA + '。');
      onlyKeys(patches, ['schema', 'tool_id', 'note', 'patches'], -1, null, 'patch 檔最外層');
      if (!Array.isArray(patches.patches)) throw PatchError(-1, null, 'patches', typeof patches.patches, 'array', 'patch 檔缺 patches 陣列。');
      return patches.patches;
    }
    if (patches == null) return [];
    throw PatchError(-1, null, 'patches', typeof patches, 'array', 'patch 要是陣列。');
  }
  function targetOf(snap, id, n, forWrite) {
    if (LAYER_ORDER.indexOf(id) >= 0) return { type: 'text', obj: snap.textLayers[id] };
    var s = slotOf(id);
    if (s) { if (s > SUBJECT_MAX) throw PatchError(n, id, 'layerId', id, 'subject1～subject' + SUBJECT_MAX, '主體只有 ' + SUBJECT_MAX + ' 格。'); return { type: 'subject', slot: s, obj: snap.subjects[s - 1] }; }
    if (id === 'activity') return { type: 'activity', obj: snap.activity };
    if (id === 'background') return { type: 'background', obj: snap };
    if (id === 'frame') throw PatchError(n, id, 'layerId', id, '不能改', '品牌框和角標是標準層，patch 不改；要換請在工具裡手動改。');
    throw PatchError(n, id, 'layerId', id, LAYER_ORDER.concat(['subject1～subject' + SUBJECT_MAX, 'activity', 'background']).join('／'), '不認得 layerId「' + id + '」。');
  }
  // 只有固定幾個選項的欄位：寫錯直接報錯（跟工具載入時擋的一樣），AI 才知道要改哪裡。
  // 顏色不在這裡擋：交給檢查的 ciColors，它會附「換成最近的頻道色」的 patch。
  var STICKER_IDS = ['emo-sweat', 'emo-sweat-fly', 'emo-gloom', 'emo-worry', 'emo-anger', 'emo-shock', 'emo-exclaim', 'emo-question', 'emo-sparkle', 'emo-heart', 'emo-cloud', 'emo-idea', 'emo-music', 'cp-check', 'quest-bar', 'hp-bar', 'gift-lottery'];
  var ENUMS = {
    text: { style: ['none', 'A', 'B', 'C'], align: ['left', 'center', 'right'], font: ['round', 'black', 'soft'], shape: ['talk', 'think', 'shout', 'ribbon'], tail: ['bl', 'br', 'l', 'r', 'tl', 'tr', 'none'] },
    subject: { sticker: STICKER_IDS, role: SUBJECT_ROLES },
    background: { mode: ['cover', 'contain'] }
  };
  function checkSet(set, type, n, id) {
    if (!set || typeof set !== 'object' || Array.isArray(set)) throw PatchError(n, id, 'set', set, 'object', 'set 要是物件。');
    onlyKeys(set, { text: LAYER_FIELDS, subject: SUBJECT_FIELDS, activity: ACTIVITY_FIELDS, background: BACKGROUND_FIELDS }[type], n, id, '圖層「' + id + '」');
    var en = ENUMS[type] || {};
    Object.keys(set).forEach(function (k) {
      if (en[k] && en[k].indexOf(set[k]) < 0) throw PatchError(n, id, k, set[k], en[k].filter(Boolean).join('／'), '圖層「' + id + '」的 ' + k + ' 不能是「' + set[k] + '」，只能選：' + en[k].filter(Boolean).join('、') + '。');
    });
    ['front', 'flip', 'avatar', 'on', 'circle', 'locked', 'hidden'].forEach(function (k) { if (set[k] !== undefined && typeof set[k] !== 'boolean') throw PatchError(n, id, k, set[k], 'true／false', '圖層「' + id + '」的 ' + k + ' 只能是 true 或 false。'); });
    if (type === 'text' && set.text !== undefined && typeof set.text !== 'string') throw PatchError(n, id, 'text', set.text, '字串', 'text 要是字串，換行寫 \\n。');
  }
  function writeSet(t, set) {
    if (t.type === 'background') {
      Object.keys(set).forEach(function (k) { if (k === 'mode') t.obj.mode = set[k]; else { t.obj.fields = t.obj.fields || {}; t.obj.fields[k] = clone(set[k]); } });
    } else Object.keys(set).forEach(function (k) { t.obj[k] = clone(set[k]); });
  }
  function firstFree(snap, kind) {
    if (kind === 'title' || kind === 'subtitle') return isActive(snap.textLayers[kind]) ? null : kind;
    var keys = kind === 'tag' ? ['tag1', 'tag2', 'tag3'] : kind === 'bubble' ? ['bubble1', 'bubble2'] : [];
    for (var i = 0; i < keys.length; i++) if (!isActive(snap.textLayers[keys[i]])) return keys[i];
    return null;
  }
  function applyPatchSnap(snap, patches) {
    snap.textLayers = snap.textLayers || {};
    if (!Array.isArray(snap.subjects)) snap.subjects = snap.subject ? [snap.subject] : [];
    var report = [];
    patchList(patches).forEach(function (p, n) {
      if (!p || typeof p !== 'object') throw PatchError(n, null, null, p, 'object', 'patch 要是物件。');
      var op = p.op;
      if (!PATCH_KEYS[op]) throw PatchError(n, p.layerId, 'op', op, 'update／add／move／remove', 'op 只能是 update、add、move、remove。');
      onlyKeys(p, PATCH_KEYS[op], n, p.layerId, op + ' ');
      var id = p.layerId == null ? '' : String(p.layerId), t;
      if (op === 'add') {
        var set = p.set || {};
        if (!id) {
          var kind = p.kind;
          if (['title', 'subtitle', 'tag', 'bubble', 'sticker'].indexOf(kind) < 0) throw PatchError(n, null, 'kind', kind, 'title／subtitle／tag／bubble／sticker', 'add 沒給 layerId 時，kind 要是 title、subtitle、tag、bubble 或 sticker。');
          if (kind === 'sticker') {
            for (var s = 3; s < SUBJECT_MAX && !id; s++) if (!snap.subjects[s]) id = 'subject' + (s + 1);
            for (var s2 = 0; s2 < 3 && !id; s2++) if (!snap.subjects[s2]) id = 'subject' + (s2 + 1);
            if (!id) throw PatchError(n, null, 'kind', kind, '有空格', '主體／圖案 ' + SUBJECT_MAX + ' 格都滿了，先 remove 一格。');
          } else {
            id = firstFree(snap, kind);
            if (!id) throw PatchError(n, null, 'kind', kind, '有空的' + kind, kind + ' 都在用了：要改字用 update，或先 remove 一個。');
          }
        }
        t = targetOf(snap, id, n, true);
        if (t.type === 'text') {
          if (isActive(t.obj)) throw PatchError(n, id, 'layerId', id, '空的字層', id + ' 已經有字了，要改用 update。');
          checkSet(set, 'text', n, id);
          var base = clone(TEXT_DEFAULTS[id]);
          Object.keys(set).forEach(function (k) { base[k] = clone(set[k]); });
          if (!set.style) base.style = String(base.text || '').trim() ? 'A' : 'none';
          snap.textLayers[id] = base;
        } else if (t.type === 'subject') {
          if (t.obj) throw PatchError(n, id, 'layerId', id, '空格', id + ' 已經有東西了，要改用 update。');
          checkSet(set, 'subject', n, id);
          if (!set.sticker) throw PatchError(n, id, 'set.sticker', set.sticker, '內建圖案代號', 'patch 只能加內建圖案（set.sticker）；人物照片請在工具裡放圖或用專案 ZIP。');
          var i0 = t.slot - 1;
          snap.subjects[i0] = Object.assign({ scale: 22, x: STICKER_X[i0], y: STICKER_Y[i0], front: false, rot: 0, flip: false, outline: 0 }, clone(set));
          for (var k0 = 0; k0 < i0; k0++) if (snap.subjects[k0] === undefined) snap.subjects[k0] = null;
        } else if (t.type === 'activity') {
          checkSet(set, 'activity', n, id);
          snap.activity = Object.assign({ on: true, scale: 40, x: 1500, y: 700, badge: '抽獎' }, snap.activity || {}, clone(set), { on: set.on === undefined ? true : set.on });
        } else throw PatchError(n, id, 'op', 'add', 'update', '底圖不能 add，要改用 update。');
      } else {
        t = targetOf(snap, id, n, op !== 'remove');
        if (op === 'remove') {
          if (t.type === 'text') {
            if (id === 'title') throw PatchError(n, id, 'op', 'remove', 'update', '大標是標準層，不能刪，只能換字或換樣式。');
            if (t.obj) { t.obj.style = 'none'; t.obj.text = ''; t.obj.highlight = ''; delete t.obj.spans; }
          } else if (t.type === 'subject') { snap.subjects[t.slot - 1] = null; report.push({ removed: id }); }
          else if (t.type === 'activity') { if (snap.activity) snap.activity.on = false; }
          else throw PatchError(n, id, 'op', 'remove', 'update', '底圖不能用 patch 刪。');
        } else {
          if (!t.obj) throw PatchError(n, id, 'layerId', id, '已存在的圖層', id + ' 現在是空的，要先 add。');
          if (op === 'update') { checkSet(p.set, t.type, n, id); writeSet(t, p.set); }
          else {
            if (t.type === 'background') throw PatchError(n, id, 'op', 'move', 'update positionX／positionY', '底圖用 update 改 positionX／positionY。');
            var has = ['x', 'y', 'dx', 'dy'].filter(function (k) { return p[k] !== undefined; });
            if (!has.length) throw PatchError(n, id, 'x', null, 'x／y 或 dx／dy', 'move 要給 x、y（新位置）或 dx、dy（移多少）。');
            has.forEach(function (k) { if (!isFinite(Number(p[k]))) throw PatchError(n, id, k, p[k], '數字', k + ' 要是數字。'); });
            if (p.x !== undefined && p.dx !== undefined || p.y !== undefined && p.dy !== undefined) throw PatchError(n, id, 'dx', p.dx, 'x 或 dx 擇一', '同一個方向 x／dx（y／dy）只能給一個。');
            if (p.x !== undefined) t.obj.x = Number(p.x); else if (p.dx !== undefined) t.obj.x = round(num(t.obj.x, 0) + Number(p.dx));
            if (p.y !== undefined) t.obj.y = Number(p.y); else if (p.dy !== undefined) t.obj.y = round(num(t.obj.y, 0) + Number(p.dy));
          }
        }
      }
    });
    snap.subject = snap.subjects[0] ? clone(snap.subjects[0]) : snap.subject;
    return report;
  }
  function applyPatch(input, patches) {
    if (input && input.schema === LAYERS_SCHEMA) { var s1 = fromLayers(input); delete s1.layers; applyPatchSnap(s1, patches); return toLayers(s1); }
    if (input && input.schema === 'o-ne.project-package.v1') {
      var pkg = clone(input), s2 = clone(normalizeSnapshot(input)); applyPatchSnap(s2, patches); pkg.data = s2; return pkg;
    }
    var snap = clone(normalizeSnapshot(input));
    applyPatchSnap(snap, patches);
    return snap;
  }
  // options.errorsOnly：只收錯誤級的修正（工具的一鍵修正用這個，提醒級不動）
  function patchesOf(report, options) {
    var out = [], list = options && options.errorsOnly ? report.errors : report.errors.concat(report.warnings);
    list.forEach(function (e) { if (e.patch && !e.locked) out = out.concat(e.patch); });
    return out;
  }
  function signature(e) { return e.rule + '|' + e.layerId + '|' + e.field; }

  // AI 自修迴路：最多跑 maxRounds 輪；同一個錯（規則＋圖層＋欄位）連續 2 輪都還在，就停下來轉給人。
  function autoFix(input, meta, options, maxRounds) {
    maxRounds = maxRounds || 4;
    var snap = clone(normalizeSnapshot(input)), seen = {}, rounds = [];
    for (var r = 0; r < maxRounds; r++) {
      var rep = check(snap, meta, options);
      rounds.push({ round: r + 1, errors: rep.errors.length, warnings: rep.warnings.length });
      if (rep.ok) return { ok: true, snapshot: snap, report: rep, rounds: rounds, needsHuman: [] };
      var repeat = rep.errors.filter(function (e) { var s = signature(e); seen[s] = (seen[s] || 0) + 1; return seen[s] >= 2; });
      var unfixable = rep.errors.filter(function (e) { return !e.patch; });
      if (repeat.length || unfixable.length === rep.errors.length) {
        return { ok: false, snapshot: snap, report: rep, rounds: rounds, needsHuman: repeat.concat(unfixable).filter(function (e, i, a) { return a.indexOf(e) === i; }) };
      }
      snap = applyPatch(snap, patchesOf({ errors: rep.errors, warnings: [] }));
    }
    var last = check(snap, meta, options);
    return { ok: last.ok, snapshot: snap, report: last, rounds: rounds, needsHuman: last.errors };
  }

  return {
    RULES_VERSION: RULES_VERSION, LAYERS_SCHEMA: LAYERS_SCHEMA, PATCH_SCHEMA: PATCH_SCHEMA, CI: CI, DEFAULT_RULES: DEFAULT_RULES,
    LAYER_ORDER: LAYER_ORDER, LAYER_FIELDS: LAYER_FIELDS, SUBJECT_FIELDS: SUBJECT_FIELDS, SUBJECT_ROLES: SUBJECT_ROLES, hexOk: hexOk, nearestCi: nearestCi, ACTIVITY_FIELDS: ACTIVITY_FIELDS, TEXT_DEFAULTS: TEXT_DEFAULTS, STICKER_IDS: STICKER_IDS,
    check: check, applyPatch: applyPatch, toLayers: toLayers, fromLayers: fromLayers, patchesOf: patchesOf, autoFix: autoFix,
    estimateBox: estimateBox, unionArea: unionArea, segmentLines: segmentLines, segScale: segScale, normalizeSnapshot: normalizeSnapshot
  };
}));

// CLI：node O-Ne-Tools/thumbnail-check-v1.js 專案.json [meta.json]
if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  (function () {
    var fs = require('fs'), api = module.exports, args = process.argv.slice(2);
    if (!args[0]) { console.error('用法：node thumbnail-check-v1.js 專案.json [meta.json]'); process.exit(2); }
    var project = JSON.parse(fs.readFileSync(args[0], 'utf8')), meta = args[1] ? JSON.parse(fs.readFileSync(args[1], 'utf8')) : {};
    var rep = api.check(project, meta.meta || meta, meta.options);
    console.log(JSON.stringify(rep, null, 2));
    process.exit(rep.ok ? 0 : 1);
  }());
}
