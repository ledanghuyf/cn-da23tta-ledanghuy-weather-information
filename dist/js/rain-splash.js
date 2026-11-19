"use strict";
// Mưa bắn nước: hạt mưa rơi trúng mép trên các khung thông tin thì bắn tung giọt nước và loang vòng, như mưa rơi xuống mặt đường.
// Vẽ trên một canvas phủ màn hình, không bắt chuột. Chỉ chạy khi đang mưa/dông và hiệu ứng động đang bật.
(() => {
  const SURFACES = ".glass-card, .control-bar, .tiles-group .metric, .tiles-group .extra-metric, .tiles-group .sun-card";
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const motionOn = () => { const m = document.documentElement.dataset.motion; return m ? m === "on" : !still.matches; };
  // Số lần bắn nước mỗi giây trên mỗi 1000 px mép khung, theo cường độ mưa
  const rate = () => {
    const b = document.body.dataset;
    if (b.weather === "storm") return 34;
    if (b.weather !== "rain") return 0;
    return b.rain === "drizzle" ? 6 : b.rain === "heavy" ? 30 : 18;
  };
  const canvas = document.createElement("canvas");
  canvas.className = "rain-splash";
  canvas.setAttribute("aria-hidden", "true");
  document.body.append(canvas);
  const ctx = canvas.getContext("2d");
  let splashes = [], surfaces = [], scanned = 0, last = 0, frame = 0;

  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  // Mép trên đang nằm trong màn hình của các khung đang hiện
  const edges = () => surfaces.map(el => el.getBoundingClientRect())
    .filter(r => r.width > 40 && r.top > 0 && r.top < innerHeight - 4);

  function spawn(r, drizzle) {
    const s = drizzle ? 0.5 : 0.8 + Math.random() * 0.5, east = parseFloat(getComputedStyle(document.body).getPropertyValue("--wind-east")) || 0;
    splashes.push({
      x: r.left + 10 + Math.random() * (r.width - 20), y: r.top, t: 0, life: drizzle ? 0.35 : 0.5, s,
      drops: Array.from({ length: drizzle ? 2 : 3 + Math.floor(Math.random() * 3) }, () => ({
        vx: (Math.random() - 0.5) * 120 * s + east * 60, vy: -(60 + Math.random() * 110) * s, r: (0.8 + Math.random() * 0.9) * s,
      })),
    });
  }
  function draw(dt) {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    const g = 900, tilt = parseFloat(getComputedStyle(document.body).getPropertyValue("--rain-tilt")) || 10;
    splashes = splashes.filter(p => (p.t += dt) < p.life);
    for (const p of splashes) {
      const a = 1 - p.t / p.life;
      // vệt hạt mưa vừa chạm (rất ngắn, chỉ ở đầu)
      if (p.t < 0.05) {
        const dx = Math.tan(tilt * Math.PI / 180) * 16;
        ctx.strokeStyle = `rgba(220,235,250,${0.7 * a})`; ctx.lineWidth = 1.2 * p.s;
        ctx.beginPath(); ctx.moveTo(p.x + dx, p.y - 16); ctx.lineTo(p.x, p.y); ctx.stroke();
      }
      // vòng nước loang trên mặt khung
      ctx.strokeStyle = `rgba(210,230,250,${0.55 * a})`; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(p.x, p.y + 1, (3 + p.t * 34) * p.s, (1 + p.t * 5) * p.s, 0, 0, Math.PI * 2); ctx.stroke();
      // giọt nước bắn lên rồi rơi xuống
      ctx.fillStyle = `rgba(225,238,252,${0.85 * a})`;
      for (const d of p.drops) {
        const y = p.y + d.vy * p.t + 0.5 * g * p.t * p.t;
        if (y > p.y + 2) continue;
        ctx.beginPath(); ctx.arc(p.x + d.vx * p.t, y, d.r, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  function tick(now) {
    frame = 0;
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    const per = rate();
    if (!per || !motionOn() || document.hidden) { ctx.clearRect(0, 0, innerWidth, innerHeight); splashes = []; last = 0; return; }
    if (now - scanned > 1000) { surfaces = [...document.querySelectorAll(SURFACES)].filter(el => el.offsetParent); scanned = now; }
    const list = edges(), total = list.reduce((sum, r) => sum + r.width, 0);
    let n = per * total / 1000 * dt;
    while (n > 0 && list.length && splashes.length < 160) {
      if (n >= 1 || Math.random() < n) { // chọn khung theo độ dài mép: khung rộng hứng nhiều mưa hơn
        let pick = Math.random() * total, r = list[0];
        for (const e of list) { if ((pick -= e.width) <= 0) { r = e; break; } }
        spawn(r, document.body.dataset.rain === "drizzle");
      }
      n -= 1;
    }
    draw(dt);
    frame = requestAnimationFrame(tick);
  }
  const wake = () => { if (!frame && rate() && motionOn()) frame = requestAnimationFrame(tick); };
  resize();
  addEventListener("resize", resize);
  new MutationObserver(wake).observe(document.body, { attributes: true, attributeFilter: ["data-weather", "data-rain"] });
  new MutationObserver(wake).observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
  still.addEventListener?.("change", wake);
  document.addEventListener("visibilitychange", wake);
  wake();
})();
