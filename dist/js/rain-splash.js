"use strict";
// Mưa rơi thật (kiểu Thời tiết iPhone): từng hạt mưa rơi từ trên xuống, nghiêng theo gió thật, nằm SAU các khung kính mờ
// (nhìn xuyên khung thấy mưa nhòe). Mỗi hạt vỡ ra trên nóc một khung bất kỳ dọc đường rơi (vòng nước loang + giọt bắn lên)
// hoặc rơi tới đáy màn hình, nên khung nào cũng hứng mưa. Canvas phủ màn hình, không bắt chuột; chỉ chạy khi mưa/dông và hiệu ứng bật.
(() => {
  // Khung hứng mưa: các thẻ kính, ô chỉ số (cả ô của màn xem ngày khác) và khung Gợi ý theo thời tiết
  const SURFACES = ".glass-card, .metric, .daily-metric, .extra-metric, .sun-card";
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const motionOn = () => { const m = document.documentElement.dataset.motion; return m ? m === "on" : !still.matches; };
  // [hạt mới mỗi giây trên 1000 px chiều ngang, tốc độ rơi px/s, độ dài vệt, độ dày, độ đậm]
  const style = () => {
    const b = document.body.dataset;
    if (b.weather === "storm") return [560, 1500, 26, 1.3, .5];
    if (b.weather !== "rain") return null;
    return b.rain === "drizzle" ? [150, 420, 7, .9, .45] : b.rain === "heavy" ? [480, 1350, 24, 1.25, .45] : [300, 1150, 18, 1.1, .4];
  };
  const canvas = document.createElement("canvas");
  canvas.className = "rain-splash";
  canvas.setAttribute("aria-hidden", "true");
  document.body.append(canvas);
  const ctx = canvas.getContext("2d");
  let drops = [], splashes = [], rects = [], scanned = 0, last = 0, frame = 0, dirty = true;

  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); dirty = true;
  };
  const cssNum = name => parseFloat(getComputedStyle(document.body).getPropertyValue(name)) || 0;
  // Nóc các khung đang hiện trên màn hình (đo lại khi cuộn, đổi kích thước hoặc mỗi 0,4 giây)
  function scan(now) {
    rects = [...document.querySelectorAll(SURFACES)].filter(el => el.offsetParent).map(el => el.getBoundingClientRect())
      .filter(r => r.width > 30 && r.bottom > 0 && r.top < innerHeight);
    scanned = now; dirty = false;
    for (const d of drops) target(d);
  }
  // Điểm hạt mưa vỡ: chọn ngẫu nhiên (cố định theo từng hạt) một trong các nóc khung dọc đường rơi, hoặc đáy màn hình
  function target(d) {
    const tops = [];
    for (const r of rects) {
      if (r.top < d.y) continue;
      const x = d.x + d.vx * (r.top - d.y) / d.vy;
      if (x >= r.left && x <= r.right) tops.push(r.top);
    }
    tops.sort((a, b) => a - b);
    const i = Math.floor(d.pick * (tops.length + 1));
    d.hit = i < tops.length; d.hitY = d.hit ? tops[i] : innerHeight + d.len;
  }

  // Độ xa z (0,35 xa – 1 gần): hạt gần to, dài, rơi nhanh, rõ và văng nước khi chạm khung; hạt xa nhỏ, mờ, chậm, rơi qua
  function spawn(s, tilt) {
    const [, speed, len, width, alpha] = s, z = 0.35 + Math.random() * 0.65;
    const vy = speed * (0.55 + 0.45 * z) * (0.92 + Math.random() * 0.16), vx = -Math.tan(tilt * Math.PI / 180) * vy;
    const x = Math.random() * (innerWidth + 200) - 100;
    const d = { x, y: -len * 2, vx, vy, z, len: len * (0.45 + 0.75 * z), width: width * (0.5 + 0.7 * z), alpha: alpha * (0.3 + 0.75 * z), pick: z > 0.6 ? Math.random() : 1 };
    target(d); drops.push(d);
  }
  function burst(x, y, small) {
    const east = cssNum("--wind-east"), sz = small ? 0.5 : 0.75 + Math.random() * 0.5;
    splashes.push({ x, y, t: 0, life: small ? 0.3 : 0.45, s: sz, parts: Array.from({ length: small ? 2 : 2 + Math.floor(Math.random() * 4) }, () => ({
      vx: (Math.random() - 0.5) * 110 * sz + east * 50, vy: -(50 + Math.random() * 120) * sz, r: (0.7 + Math.random() * 0.8) * sz })) });
  }
  function tick(now) {
    frame = 0;
    const s = style();
    if (!s || !motionOn() || document.hidden) { ctx.clearRect(0, 0, innerWidth, innerHeight); drops = []; splashes = []; last = 0; return; }
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    if (dirty || now - scanned > 400) scan(now);
    const tilt = cssNum("--rain-tilt");
    let n = s[0] * innerWidth / 1000 * dt;
    while (n > 0 && drops.length < 700) { if (n >= 1 || Math.random() < n) spawn(s, tilt); n -= 1; }

    ctx.clearRect(0, 0, innerWidth, innerHeight);
    ctx.lineCap = "round";
    drops = drops.filter(d => {
      d.x += d.vx * dt; d.y += d.vy * dt;
      if (d.y >= d.hitY) { if (d.hit && splashes.length < 220) burst(d.x - d.vx * (d.y - d.hitY) / d.vy, d.hitY, s[2] < 10 || d.z < 0.75); return false; }
      // Vệt hạt mưa như mắt nhìn thấy khi rơi nhanh: đầu sáng, đuôi mờ dần theo hướng rơi
      const k = d.len / d.vy, tx = d.x - d.vx * k, ty = d.y - d.vy * k;
      const grad = ctx.createLinearGradient(tx, ty, d.x, d.y);
      grad.addColorStop(0, "rgba(215,232,250,0)"); grad.addColorStop(0.7, `rgba(220,236,252,${d.alpha * 0.6})`); grad.addColorStop(1, `rgba(235,244,255,${d.alpha})`);
      ctx.strokeStyle = grad; ctx.lineWidth = d.width;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(d.x, d.y); ctx.stroke();
      return true;
    });
    const g = 900;
    splashes = splashes.filter(p => (p.t += dt) < p.life);
    for (const p of splashes) {
      const a = 1 - p.t / p.life;
      ctx.strokeStyle = `rgba(210,230,250,${0.5 * a})`; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(p.x, p.y + 1, (2 + p.t * 30) * p.s, (0.8 + p.t * 4) * p.s, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = `rgba(225,238,252,${0.85 * a})`;
      for (const q of p.parts) {
        const y = p.y + q.vy * p.t + 0.5 * g * p.t * p.t;
        if (y > p.y + 1) continue;
        ctx.beginPath(); ctx.arc(p.x + q.vx * p.t, y, q.r, 0, Math.PI * 2); ctx.fill();
      }
    }
    frame = requestAnimationFrame(tick);
  }
  const wake = () => { if (!frame && style() && motionOn()) frame = requestAnimationFrame(tick); };
  resize();
  addEventListener("resize", resize);
  addEventListener("scroll", () => { dirty = true; }, { passive: true });
  new MutationObserver(wake).observe(document.body, { attributes: true, attributeFilter: ["data-weather", "data-rain"] });
  new MutationObserver(wake).observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
  still.addEventListener?.("change", wake);
  document.addEventListener("visibilitychange", wake);
  wake();
})();
