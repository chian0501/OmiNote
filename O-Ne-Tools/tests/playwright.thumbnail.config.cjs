'use strict';
// 縮圖品牌框專用的瀏覽器實測（thumbnail-optimize.browser.spec.cjs），跟主 QA 分開跑，比較快
const base = require('./playwright.workspace.config.cjs');

module.exports = Object.assign({}, base, {
  testMatch: ['thumbnail-optimize.browser.spec.cjs', 'thumbnail-candidate.browser.spec.cjs', 'thumbnail-quest-preview.browser.spec.cjs'],
  fullyParallel: false,
  workers: 1
});
