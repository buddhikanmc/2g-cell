/* Page protection: disables the right-click / long-press context menu.
 * It shows no popup or message. Normal selecting and Ctrl+C copying still work.
 * Note: this only deters casual use; it is not a strong security control. */
(function () {
  "use strict";
  document.addEventListener("contextmenu", function (e) { e.preventDefault(); }, true);
  window.addEventListener("contextmenu", function (e) { e.preventDefault(); return false; }, true);
  document.addEventListener("dragstart", function (e) { if (e.target && e.target.tagName === "IMG") e.preventDefault(); }, true);
})();
