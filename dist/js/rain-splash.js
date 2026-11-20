"use strict";
// Mưa và gió trên canvas phủ màn hình (sau các khung kính, trên nền trời), không bắt chuột, theo devicePixelRatio.
// MƯA (khi mưa/mưa phùn/dông) — 3 lớp chiều sâu như ứng dụng Thời tiết iPhone:
//   xa: bụi mưa li ti rơi chậm, mờ như sương ẩm · giữa: vệt mảnh 15–25 px, nghiêng theo gió · gần: vệt sắc, nhanh,
//   đầu sáng đuôi mờ (#cde4ff); hạt gần chạm nóc khung thì văng tia nước siêu nhỏ, tan trong ~150 ms.
// GIÓ (khi không mưa) — học cách Windy/earth.nullschool thể hiện gió: các hạt nhỏ trôi theo luồng gió thật để lại vệt mờ.
// Dừng hẳn requestAnimationFrame khi tắt hiệu ứng, ẩn trang hoặc không còn gì để vẽ.
(() => {
  // Khung hứng mưa: các thẻ kính, ô chỉ số (cả ô của màn xem ngày khác) và khung Gợi ý theo thời tiết
  const SURFACES = ".glass-card, .metric, .daily-metric, .extra-metric, .sun-card";
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const motionOn = () => { const m = document.documentElement.dataset.motion; return m ? m === "on" : !still.matches; };
  // Mật độ mưa (nhân số hạt mỗi lớp) và hệ số tốc độ/độ dài theo cường độ
  const rainKind = () => {
    const b = document.body.dataset;
    if (b.weather === "storm") return { dens: 1.8, pace: 1.1 };
    if (b.weather !== "rain") return null;
    return b.rain === "drizzle" ? { dens: 0.55, pace: 0.5, drizzle: true } : b.rain === "heavy" ? { dens: 1.5, pace: 1.05 } : { dens: 1, pace: 1 };
  };
  // [hạt/giây trên 1000 px ngang, tốc độ px/s, độ dài vệt px, độ dày, độ đậm]
  const LAYERS = { far: [260, 160, 0, 1, 0.15], mid: [170, 820, 20, 1, 0.35], near: [70, 1450, 34, 1.6, 0.6] };

  const canvas = document.createElement("canvas");
  canvas.className = "rain-splash";
  canvas.setAttribute("aria-hidden", "true");
  document.body.append(canvas);
  const ctx = canvas.getContext("2d");
  let drops = [], splashes = [], gusts = [], rects = [], scanned = 0, last = 0, frame = 0, dirty = true, clock = 0;

  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); dirty = true;
  };
  const cssNum = name => parseFloat(getComputedStyle(document.body).getPropertyValue(name)) || 0;
  function scan(now) {
    rects = [...document.querySelectorAll(SURFACES)].filter(el => el.offsetParent).map(el => el.getBoundingClientRect())
      .filter(r => r.width > 30 && r.bottom > 0 && r.top < innerHeight);
    scanned = now; dirty = false;
    for (const d of drops) if (d.layer === "near") target(d);
  }
  // Hạt gần vỡ trên một nóc khung dọc đường rơi (chọn ngẫu nhiên, cố định theo hạt) hoặc rơi tới đáy màn hình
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
  function spawnDrop(layer, kind, tilt) {
    const [, speed, len, width, alpha] = LAYERS[layer], f = 0.85 + Math.random() * 0.3;
    const vy = speed * kind.pace * f * (layer === "far" ? 1 : kind.drizzle ? 0.55 : 1);
    const t = layer === "far" ? tilt * 0.6 : layer === "near" ? tilt * 1.15 : tilt;
    const d = { layer, x: Math.random() * (innerWidth + 160) - 80, vy, vx: -Math.tan(t * Math.PI / 180) * vy,
      len: len * f * (kind.drizzle ? 0.5 : 1), width, alpha, r: 0.5 + Math.random() * 0.7, pick: Math.random() };
    d.y = -d.len - 4; d.hitY = innerHeight + d.len;
    if (layer === "near") target(d);
    drops.push(d);
  }
  // Tia nước siêu nhỏ + vòng loang mờ, tan trong ~150 ms
  function burst(x, y) {
    const east = cssNum("--wind-east");
    splashes.push({ x, y, t: 0, life: 0.15 + Math.random() * 0.05, parts: Array.from({ length: 2 + Math.floor(Math.random() * 3) }, () => ({
      vx: (Math.random() - 0.5) * 140 + east * 40, vy: -(60 + Math.random() * 110), r: 0.5 + Math.random() * 0.6 })) });
  }

  function drawRain(kind, dt) {
    const tilt = cssNum("--rain-tilt");
    for (const layer of ["far", "mid", "near"]) {
      let n = LAYERS[layer][0] * kind.dens * innerWidth / 1000 * dt;
      while (n > 0 && drops.length < 1100) { if (n >= 1 || Math.random() < n) spawnDrop(layer, kind, tilt); n -= 1; }
    }
    ctx.lineCap = "round";
    drops = drops.filter(d => {
      d.x += d.vx * dt; d.y += d.vy * dt;
      if (d.y >= d.hitY) { if (d.hit && splashes.length < 200) burst(d.x - d.vx * (d.y - d.hitY) / d.vy, d.hitY); return false; }
      if (d.y > innerHeight + d.len) return false;
      if (d.layer === "far") { // bụi mưa li ti: chấm mờ có quầng, như sương ẩm
        ctx.fillStyle = `rgba(205,222,240,${d.alpha})`;
        ctx.beginPath(); ctx.arc(d.x, d.y, d.r * 1.6, 0, Math.PI * 2); ctx.fill();
        return true;
      }
      const k = d.len / d.vy, tx = d.x - d.vx * k, ty = d.y - d.vy * k;
      if (d.layer === "mid") { ctx.strokeStyle = `rgba(205,225,248,${d.alpha})`; }
      else { // lớp gần: đầu sáng, đuôi mờ dần (motion blur)
        const g = ctx.createLinearGradient(tx, ty, d.x, d.y);
        g.addColorStop(0, "rgba(205,228,255,0)"); g.addColorStop(0.65, `rgba(205,228,255,${d.alpha * 0.55})`); g.addColorStop(1, `rgba(225,238,255,${d.alpha})`);
        ctx.strokeStyle = g;
      }
      ctx.lineWidth = d.width;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(d.x, d.y); ctx.stroke();
      return true;
    });
    splashes = splashes.filter(p => (p.t += dt) < p.life);
    for (const p of splashes) {
      const a = 1 - p.t / p.life;
      ctx.strokeStyle = `rgba(205,228,255,${0.45 * a})`; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.ellipse(p.x, p.y + 0.5, 1.5 + p.t * 60, 0.6 + p.t * 8, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = `rgba(225,238,255,${0.8 * a})`;
      for (const q of p.parts) {
        const y = p.y + q.vy * p.t + 450 * p.t * p.t;
        if (y > p.y + 0.5) continue;
        ctx.beginPath(); ctx.arc(p.x + q.vx * p.t, y, q.r, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  // Gió: hạt trôi theo luồng gió (hơi uốn lượn như dòng khí), để lại vệt mờ; số hạt, tốc độ theo tốc độ gió thật
  function drawWind(dt) {
    const wind = cssNum("--wind"); // 0,6 + km/h ÷ 25 (đặt trong weather-theme.js)
    if (!wind) { gusts = []; return false; }
    const kmh = Math.max(0, (wind - 0.6) * 25), dir = cssNum("--breeze-flip") || 1, night = document.body.dataset.phase === "night";
    const want = Math.min(90, 18 + kmh * 3), base = 110 + kmh * 9; // gió nhẹ vẫn thấy làn khí lướt qua
    while (gusts.length < want) gusts.push({ x: Math.random() * innerWidth, y: Math.random() * innerHeight * 0.7, age: -Math.random() * 3, life: 3 + Math.random() * 3, z: 0.5 + Math.random() * 0.5, ph: Math.random() * 6.28, trail: [] });
    if (gusts.length > want) gusts.length = Math.floor(want);
    clock += dt;
    ctx.lineCap = "round"; ctx.lineWidth = 1.3;
    for (const p of gusts) {
      p.age += dt;
      if (p.age < 0) continue;
      p.x += dir * base * p.z * dt;
      p.y += Math.sin(clock * 0.9 + p.ph + p.x * 0.004) * 14 * dt; // uốn lượn nhẹ như dòng khí
      p.trail.push(p.x, p.y);
      if (p.trail.length > 60) p.trail.splice(0, 2); // vệt dài ~30 khung hình
      const fade = Math.min(1, p.age / 0.8, (p.life - p.age) / 0.8);
      if (p.age > p.life || p.x < -40 || p.x > innerWidth + 40) { Object.assign(p, { x: dir > 0 ? -20 : innerWidth + 20, y: Math.random() * innerHeight * 0.7, age: 0, trail: [] }); continue; }
      const tr = p.trail, peak = (night ? 0.22 : 0.38) * fade * p.z;
      for (let i = 2; i < tr.length; i += 2) { // vệt mờ dần về phía đuôi
        ctx.strokeStyle = `rgba(255,255,255,${peak * i / tr.length})`;
        ctx.beginPath(); ctx.moveTo(tr[i - 2], tr[i - 1]); ctx.lineTo(tr[i], tr[i + 1]); ctx.stroke();
      }
    }
    return true;
  }

  function tick(now) {
    frame = 0;
    const kind = rainKind();
    if (!motionOn() || document.hidden) { ctx.clearRect(0, 0, innerWidth, innerHeight); drops = []; splashes = []; gusts = []; last = 0; return; }
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    if (dirty || now - scanned > 400) scan(now);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    let busy = false;
    if (kind) { gusts = []; drawRain(kind, dt); busy = true; }
    else { drops = []; splashes = []; busy = drawWind(dt); }
    if (!busy) { last = 0; return; } // không có gì để vẽ: dừng hẳn vòng lặp
    frame = requestAnimationFrame(tick);
  }
  const wake = () => { if (!frame && motionOn()) frame = requestAnimationFrame(tick); };
  resize();
  addEventListener("resize", resize);
  addEventListener("scroll", () => { dirty = true; }, { passive: true });
  new MutationObserver(wake).observe(document.body, { attributes: true, attributeFilter: ["data-weather", "data-rain", "style"] });
  new MutationObserver(wake).observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
  still.addEventListener?.("change", wake);
  document.addEventListener("visibilitychange", wake);
  wake();
})();
