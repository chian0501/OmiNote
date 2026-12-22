/* 縮圖品牌框／手調台切換：另一頁開在自己的分頁，已經開著就直接切過去、不重新載入，
   兩邊還沒存的內容都留在畫面上。 */
function ONEThumbSwap(selector, self, other) {
  window.name = self;
  document.addEventListener('click', function (e) {
    const a = e.target.closest && e.target.closest(selector);
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const w = window.open('', other);
    if (!w) return; // 擋彈出視窗時照連結的 target=_blank 開
    e.preventDefault();
    let here = '';
    try { here = w.location.pathname; } catch (x) { /* 那個分頁已經去別的網站 */ }
    if (here !== new URL(a.href).pathname) w.location.href = a.href;
    w.focus();
  });
}
