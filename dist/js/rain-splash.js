"use strict";
// Mưa và gió trên canvas phủ màn hình (sau các khung kính, trên nền trời), không bắt chuột, theo devicePixelRatio.
// MƯA (mưa/mưa phùn/dông) — 3 lớp chiều sâu kiểu ứng dụng Thời tiết iPhone:
//   xa: bụi mưa li ti như sương ẩm · giữa: giọt nước thon nhỏ · gần: giọt nước to (đầu tròn, đuôi thon, điểm sáng phản chiếu).
//   Giọt gần chạm nóc khung thì tóe nước: vương miện nhỏ, giọt bắn theo vòng cung rơi lại, hai vòng nước loang (~0,4 s).
// GIÓ (khi không mưa) — dải gió mảnh uốn lượn theo dòng khí, dày giữa thon hai đầu, hiện rồi tan; ban ngày có bụi li ti bay theo gió.
//   Hướng, tốc độ, số dải theo gió thật (--wind, --breeze-flip do weather-theme.js đặt).
// Dừng hẳn requestAnimationFrame khi tắt hiệu ứng, ẩn trang hoặc không còn gì để vẽ.
(() => {
  // Khung hứng mưa: các thẻ kính, ô chỉ số (cả ô của màn xem ngày khác) và khung Gợi ý theo thời tiết
  const SURFACES = ".glass-card, .metric, .daily-metric, .extra-metric, .sun-card";
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const motionOn = () => { const m = document.documentElement.dataset.motion; return m ? m === "on" : !still.matches; };
  const rainKind = () => {
    const b = document.body.dataset;
    if (b.weather === "storm") return { dens: 1.8, pace: 1.1 };
    if (b.weather !== "rain") return null;
    return b.rain === "drizzle" ? { dens: 0.55, pace: 0.5, drizzle: true } : b.rain === "heavy" ? { dens: 1.5, pace: 1.05 } : { dens: 1, pace: 1 };
  };
  // [hạt/giây trên 1000 px ngang, tốc độ px/s, chiều dài giọt px, bề ngang giọt px, độ đậm]
  const LAYERS = { far: [260, 160, 0, 0, 0.15], mid: [190, 820, 15, 2.6, 0.6], near: [130, 1350, 24, 5, 1] };

  const canvas = document.createElement("canvas");
  canvas.className = "rain-splash";
  canvas.setAttribute("aria-hidden", "true");
  document.body.append(canvas);
  const ctx = canvas.getContext("2d");
  let dpr = 1, drops = [], splashes = [], gusts = [], motes = [], rects = [], scanned = 0, last = 0, frame = 0, dirty = true, clock = 0;

  // Hình giọt nước vẽ sẵn một lần (đầu tròn ở dưới, đuôi thon phía trên), dùng lại cho mọi giọt
  function dropSprite(w, h) {
    const S = 4, c = document.createElement("canvas"); c.width = Math.ceil(w * S) + 4; c.height = Math.ceil(h * S) + 4;
    const g = c.getContext("2d"); g.translate(2, 2); g.scale(S, S);
    const r = w / 2, cx = w / 2, cy = h - r;
    g.beginPath(); g.moveTo(cx, 0);
    g.bezierCurveTo(cx + r * 0.3, h * 0.45, w, cy - r * 1.3, w, cy);
    g.arc(cx, cy, r, 0, Math.PI, false);
    g.bezierCurveTo(0, cy - r * 1.3, cx - r * 0.3, h * 0.45, cx, 0);
    const body = g.createLinearGradient(0, 0, 0, h);
    body.addColorStop(0, "rgba(205,225,250,0)"); body.addColorStop(0.45, "rgba(210,228,252,.3)");
    body.addColorStop(0.8, "rgba(220,236,255,.75)"); body.addColorStop(1, "rgba(240,248,255,.95)");
    g.fillStyle = body; g.fill();
    g.lineWidth = 0.35; g.strokeStyle = "rgba(240,248,255,.45)"; g.stroke(); // viền sáng mảnh như mặt nước
    g.fillStyle = "rgba(120,150,190,.28)"; // phía tối bên phải đầu giọt (khúc xạ)
    g.beginPath(); g.ellipse(cx + r * 0.35, cy + r * 0.15, r * 0.4, r * 0.6, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = "rgba(255,255,255,.95)"; // điểm sáng phản chiếu
    g.beginPath(); g.ellipse(cx - r * 0.35, cy - r * 0.2, r * 0.22, r * 0.38, -0.3, 0, Math.PI * 2); g.fill();
    return { img: c, w, h };
  }
  const SPRITES = { near: [dropSprite(6, 30), dropSprite(5, 24)], mid: [dropSprite(3, 17), dropSprite(2.5, 14)] };

  const resize = () => {
    dpr = Math.min(devicePixelRatio || 1, 2);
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
  // Giọt gần vỡ trên một nóc khung dọc đường rơi (chọn ngẫu nhiên, cố định theo giọt) hoặc rơi tới đáy màn hình
  function target(d) {
    const tops = [];
    for (const r of rects) {
      if (r.top < d.y) continue;
      const x = d.x + d.vx * (r.top - d.y) / d.vy;
      if (x >= r.left && x <= r.right) tops.push(r.top);
    }
    tops.sort((a, b) => a - b);
    const i = Math.floor(d.pick * (tops.length + 1));
    d.hit = i < tops.length; d.hitY = d.hit ? tops[i] : innerHeight + 40;
  }
  function spawnDrop(layer, kind, tilt) {
    const [, speed] = LAYERS[layer], f = 0.85 + Math.random() * 0.3;
    const vy = speed * kind.pace * f * (layer === "far" ? 1 : kind.drizzle ? 0.55 : 1);
    const t = layer === "far" ? tilt * 0.6 : layer === "near" ? tilt * 1.15 : tilt;
    const sp = layer === "far" ? null : SPRITES[layer][Math.random() < 0.5 ? 0 : 1];
    const k = (0.8 + Math.random() * 0.4) * (kind.drizzle ? 0.6 : 1);
    const d = { layer, sp, k, x: Math.random() * (innerWidth + 160) - 80, y: -30, vy, vx: -Math.tan(t * Math.PI / 180) * vy,
      alpha: LAYERS[layer][4] * (0.75 + Math.random() * 0.25), r: 0.5 + Math.random() * 0.7, pick: Math.random(), hitY: innerHeight + 40 };
    if (layer === "near") target(d);
    drops.push(d);
  }
  // Tóe nước khi giọt chạm nóc khung: giọt bắn theo vòng cung (hơi lệch theo gió), vương miện nhỏ, hai vòng loang
  function burst(x, y, small) {
    const east = cssNum("--wind-east"), n = small ? 4 : 7 + Math.floor(Math.random() * 5), s = small ? 0.7 : 1.25;
    splashes.push({ x, y, t: 0, life: small ? 0.35 : 0.5, s, parts: Array.from({ length: n }, () => {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.5 + east * 0.25, v = (120 + Math.random() * 170) * s;
      return { vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: (0.9 + Math.random() * 1) * s };
    }) });
  }

  function drawRain(kind, dt) {
    const tilt = cssNum("--rain-tilt");
    for (const layer of ["far", "mid", "near"]) {
      let n = LAYERS[layer][0] * kind.dens * innerWidth / 1000 * dt;
      while (n > 0 && drops.length < 1000) { if (n >= 1 || Math.random() < n) spawnDrop(layer, kind, tilt); n -= 1; }
    }
    drops = drops.filter(d => {
      d.x += d.vx * dt; d.y += d.vy * dt;
      if (d.y >= d.hitY) { if (d.hit && splashes.length < 160) burst(d.x - d.vx * (d.y - d.hitY) / d.vy, d.hitY, kind.drizzle); return false; }
      if (d.y > innerHeight + 40) return false;
      if (d.layer === "far") { // bụi mưa li ti: chấm mờ như sương ẩm
        ctx.globalAlpha = d.alpha; ctx.fillStyle = "rgb(205,222,240)";
        ctx.beginPath(); ctx.arc(d.x, d.y, d.r * 1.6, 0, Math.PI * 2); ctx.fill();
        return true;
      }
      // Xoay hình giọt theo hướng rơi: (0,1) của hình → (vx,vy); đầu tròn nằm tại (x,y)
      const v = Math.hypot(d.vx, d.vy), sin = -d.vx / v, cos = d.vy / v, w = d.sp.w * d.k, h = d.sp.h * d.k;
      ctx.setTransform(dpr * cos, dpr * sin, -dpr * sin, dpr * cos, dpr * d.x, dpr * d.y);
      ctx.globalAlpha = d.alpha;
      ctx.drawImage(d.sp.img, -w / 2 - 0.5, -h - 0.5, w + 1, h + 1);
      return true;
    });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = 1;
    splashes = splashes.filter(p => (p.t += dt) < p.life);
    ctx.lineCap = "round";
    for (const p of splashes) {
      const q = p.t / p.life, a = 1 - q;
      // hai vòng nước loang trên mặt khung, vòng sau trễ hơn
      for (const [delay, k] of [[0, 1], [0.08, 0.6]]) {
        const t = p.t - delay; if (t <= 0) continue;
        ctx.strokeStyle = `rgba(220,238,255,${0.85 * a * k})`; ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.ellipse(p.x, p.y + 0.5, (2.5 + t * 95) * p.s, (0.9 + t * 11) * p.s, 0, 0, Math.PI * 2); ctx.stroke();
      }
      // vương miện nước: vài tia ngắn dựng lên rồi sụp xuống trong ~0,12 s đầu
      if (p.t < 0.14) {
        const h = Math.sin(p.t / 0.14 * Math.PI) * 10 * p.s;
        ctx.strokeStyle = `rgba(235,245,255,${0.95 * a})`; ctx.lineWidth = 1.3 * p.s;
        ctx.beginPath();
        for (const dx of [-3, -1.5, 0, 1.5, 3]) { ctx.moveTo(p.x + dx * p.s, p.y); ctx.lineTo(p.x + dx * p.s * 1.8, p.y - h * (1 - Math.abs(dx) / 5)); }
        ctx.stroke();
      }
      // giọt bắn theo vòng cung, vẽ thành vệt ngắn theo hướng bay
      for (const b of p.parts) {
        const x = p.x + b.vx * p.t, y = p.y + b.vy * p.t + 450 * p.t * p.t;
        if (y > p.y + 1) continue;
        const vx = b.vx, vy = b.vy + 900 * p.t, sp = Math.hypot(vx, vy) || 1;
        ctx.strokeStyle = `rgba(240,248,255,${a})`; ctx.lineWidth = b.r * 2;
        ctx.beginPath(); ctx.moveTo(x - vx / sp * 4 * p.s, y - vy / sp * 4 * p.s); ctx.lineTo(x, y); ctx.stroke();
      }
    }
  }

  // Gió: dải mảnh uốn lượn theo sóng của dòng khí, dày giữa thon hai đầu; bụi li ti bay theo gió (ban ngày)
  function drawWind(dt) {
    const wind = cssNum("--wind"); // 0,6 + km/h ÷ 25 (đặt trong weather-theme.js)
    if (!wind) { gusts = []; motes = []; return false; }
    const kmh = Math.max(0, (wind - 0.6) * 25), dir = cssNum("--breeze-flip") || 1, night = document.body.dataset.phase === "night";
    const want = Math.min(24, 11 + kmh * 0.8), speed = 120 + kmh * 9, H = innerHeight * 0.72;
    clock += dt;
    while (gusts.length < want) gusts.push({ x0: dir > 0 ? -60 - Math.random() * innerWidth * 0.5 : innerWidth + 60 + Math.random() * innerWidth * 0.5,
      y0: 30 + Math.random() * H, amp: 10 + Math.random() * 26, freq: 0.004 + Math.random() * 0.004, ph: Math.random() * 6.28,
      v: speed * (0.75 + Math.random() * 0.5), w: 1.2 + Math.random() * 1.4, len: 180 + Math.random() * 180, age: 0, life: 3 + Math.random() * 3 });
    if (gusts.length > want) gusts.length = Math.floor(want);
    const peak = night ? 0.3 : 0.6;
    ctx.lineCap = "round";
    gusts = gusts.map(g => {
      g.age += dt;
      const head = g.x0 + dir * g.v * g.age;
      if (g.age > g.life || (dir > 0 ? head - g.len > innerWidth : head + g.len < 0)) return { ...g, x0: dir > 0 ? -60 : innerWidth + 60, y0: 30 + Math.random() * H, age: 0, ph: Math.random() * 6.28 };
      const fade = Math.min(1, g.age / 0.9, (g.life - g.age) / 0.9), N = 26;
      const yAt = x => g.y0 + g.amp * Math.sin(x * g.freq + g.ph + clock * 0.6);
      let px = head, py = yAt(head);
      for (let i = 1; i <= N; i++) {
        const u = i / N, x = head - dir * g.len * u, y = yAt(x), shape = Math.sin(Math.PI * u); // thon hai đầu, dày giữa
        ctx.strokeStyle = `rgba(255,255,255,${peak * fade * shape * (1 - u * 0.35)})`; ctx.lineWidth = g.w * (0.35 + shape);
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x, y); ctx.stroke();
        px = x; py = y;
      }
      return g;
    });
    // Bụi li ti lơ lửng trôi theo gió, nhấp nhô nhẹ (ban ngày rõ hơn)
    const wantMotes = night ? 10 : 26;
    while (motes.length < wantMotes) motes.push({ x: Math.random() * innerWidth, y: Math.random() * H, r: 0.6 + Math.random() * 1.1, v: 0.35 + Math.random() * 0.4, ph: Math.random() * 6.28 });
    ctx.fillStyle = "rgb(255,250,235)";
    for (const m of motes) {
      m.x += dir * speed * m.v * dt; m.y += Math.sin(clock * 1.3 + m.ph) * 8 * dt;
      if (m.x > innerWidth + 10) m.x = -10; else if (m.x < -10) m.x = innerWidth + 10;
      ctx.globalAlpha = (night ? 0.18 : 0.38) * (0.6 + 0.4 * Math.sin(clock * 2 + m.ph));
      ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    return true;
  }

  function tick(now) {
    frame = 0;
    const kind = rainKind();
    if (!motionOn() || document.hidden) { ctx.clearRect(0, 0, innerWidth, innerHeight); drops = []; splashes = []; gusts = []; motes = []; last = 0; return; }
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    if (dirty || now - scanned > 400) scan(now);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    let busy;
    if (kind) { gusts = []; motes = []; drawRain(kind, dt); busy = true; }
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
