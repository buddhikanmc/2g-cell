/* Christmas snow effect — lightweight canvas, no dependencies.
 * To remove: delete the <script src="js/snow.js"> line in index.html.
 * Tweak the numbers in CONFIG below. */
(function () {
  "use strict";
  var CONFIG = { maxFlakes: 90, minSize: 1.5, maxSize: 4.2, minSpeed: 0.4, maxSpeed: 1.4, wind: 0.35 };
  var KEY = "snowEnabled";

  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) {}
  var enabled = saved === null ? !reduce : saved === "1";

  var canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:50";
  document.body.appendChild(canvas);
  var ctx = canvas.getContext("2d");

  var btn = document.createElement("button");
  btn.type = "button";
  btn.className = "snow-toggle";
  document.body.appendChild(btn);

  var w = 0, h = 0, flakes = [], raf = 0, t = 0;

  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth; h = window.innerHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var n = Math.min(CONFIG.maxFlakes, Math.round(w / 14));
    while (flakes.length < n) flakes.push(make(true));
    flakes.length = n;
  }
  function make(randomY) {
    var s = CONFIG.minSize + Math.random() * (CONFIG.maxSize - CONFIG.minSize);
    return {
      x: Math.random() * w, y: randomY ? Math.random() * h : -10, r: s,
      v: CONFIG.minSpeed + (s / CONFIG.maxSize) * (CONFIG.maxSpeed - CONFIG.minSpeed),
      ph: Math.random() * Math.PI * 2, sw: 0.4 + Math.random() * 0.9, o: 0.65 + Math.random() * 0.35
    };
  }
  function draw() {
    ctx.clearRect(0, 0, w, h);
    t += 0.01;
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      f.y += f.v;
      f.x += Math.sin(t * f.sw + f.ph) * 0.5 + CONFIG.wind * (f.r / CONFIG.maxSize);
      if (f.y > h + 10 || f.x > w + 10) { flakes[i] = make(false); flakes[i].x = Math.random() * w; continue; }
      if (f.x < -10) f.x = w + 10;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255," + f.o + ")";
      ctx.shadowColor = "rgba(30,110,200,.85)";   // soft blue edge so flakes show on white panels
      ctx.shadowBlur = 5;
      ctx.fill();
    }
    raf = requestAnimationFrame(draw);
  }
  function apply() {
    btn.textContent = enabled ? "❄ Snow: On" : "❄ Snow: Off";
    btn.setAttribute("aria-pressed", enabled ? "true" : "false");
    cancelAnimationFrame(raf);
    if (enabled) { canvas.style.display = ""; resize(); raf = requestAnimationFrame(draw); }
    else { canvas.style.display = "none"; ctx.clearRect(0, 0, w, h); }
  }
  btn.addEventListener("click", function () {
    enabled = !enabled;
    try { localStorage.setItem(KEY, enabled ? "1" : "0"); } catch (e) {}
    apply();
  });
  window.addEventListener("resize", function () { if (enabled) resize(); });
  apply();
})();
