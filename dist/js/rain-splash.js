"use strict";
// Mưa và gió vẽ trên canvas, không bắt chuột, theo devicePixelRatio.
// • Canvas (.rain-splash, sau các khung kính): giọt mưa nhỏ, trong, mờ, rải đều (dãy tỉ lệ vàng, không chỗ dày chỗ thưa),
//   3 lớp chiều sâu; giọt rơi trúng nóc khung (như vật cản, giống Thời tiết iPhone) văng 2–4 hạt nước tròn nảy vồng lên.
//   Gió (khi không mưa): dải mây mỏng như khói trôi theo gió thật, có cơn gió giật; bụi li ti bay theo.
// Dừng hẳn requestAnimationFrame khi tắt hiệu ứng, ẩn trang hoặc không còn gì để vẽ.
(() => {
  const SURFACES = ".glass-card, .metric, .daily-metric, .extra-metric, .sun-card";
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const motionOn = () => { const m = document.documentElement.dataset.motion; return m ? m === "on" : !still.matches; };
  const rainKind = () => {
    const b = document.body.dataset;
    if (b.weather === "storm") return { dens: 1.7, pace: 1.1 };
    if (b.weather !== "rain") return null;
    return b.rain === "drizzle" ? { dens: 0.65, pace: 0.5, drizzle: true } : b.rain === "heavy" ? { dens: 1.4, pace: 1.05 } : { dens: 1, pace: 1 };
  };
  // [giọt/giây trên 1000 px ngang, tốc độ px/s, độ đậm, chỉ số hình giọt]
  const LAYERS = { far: [420, 420, 0.6, 0], mid: [330, 780, 0.85, 1], near: [240, 1150, 1, 2] };

  const make = cls => { const c = document.createElement("canvas"); c.className = cls; c.setAttribute("aria-hidden", "true"); document.body.append(c); return c; };
  const canvas = make("rain-splash");
  const ctx = canvas.getContext("2d");
  let dpr = 1, drops = [], splashes = [], gusts = [], motes = [], els = [], rects = [];
  let scanned = 0, last = 0, frame = 0, dirty = true, clock = 0, seq = Math.random();

  function sprite(w, h, blur, paint) {
    const S = 4, pad = Math.ceil(blur * 3) + 2, c = document.createElement("canvas");
    c.width = Math.ceil(w * S) + pad * 2; c.height = Math.ceil(h * S) + pad * 2;
    const g = c.getContext("2d"); if (blur) g.filter = `blur(${blur * S}px)`;
    g.translate(pad, pad); g.scale(S, S); paint(g);
    return { img: c, w, h, pad: pad / S };
  }
  // Giọt nước rơi: thân gần trong suốt, đáy sáng do khúc xạ bầu trời lật ngược, viền mảnh, chấm phản chiếu
  const drop = (w, blur) => sprite(w, w * 1.6, blur, g => {
    const h = w * 1.6, r = w / 2, cx = r, cy = h - r;
    g.beginPath(); g.moveTo(cx, 0);
    g.bezierCurveTo(cx + r * 0.55, h * 0.3, w, cy - r * 0.6, w, cy);
    g.arc(cx, cy, r, 0, Math.PI, false);
    g.bezierCurveTo(0, cy - r * 0.6, cx - r * 0.55, h * 0.3, cx, 0);
    const body = g.createLinearGradient(0, 0, 0, h);
    body.addColorStop(0, "rgba(200,220,245,.12)"); body.addColorStop(0.55, "rgba(210,228,252,.32)"); body.addColorStop(1, "rgba(236,245,255,.82)");
    g.fillStyle = body; g.fill();
    g.lineWidth = Math.max(0.2, w * 0.06); g.strokeStyle = "rgba(235,245,255,.5)"; g.stroke();
    g.fillStyle = "rgba(255,255,255,.9)";
    g.beginPath(); g.ellipse(cx - r * 0.38, cy - r * 0.35, r * 0.18, r * 0.28, -0.35, 0, Math.PI * 2); g.fill();
  });
  // Hạt nước tròn (giọt bắn, giọt đọng trên kính): sáng ở đỉnh trái, tối nhẹ ở đáy phải như thấu kính nhỏ
  const bead = sprite(3, 3, 0.12, g => {
    const rg = g.createRadialGradient(1.05, 1.05, 0.1, 1.5, 1.5, 1.5);
    rg.addColorStop(0, "rgba(255,255,255,.95)"); rg.addColorStop(0.4, "rgba(222,238,255,.42)"); rg.addColorStop(0.85, "rgba(150,180,215,.28)"); rg.addColorStop(1, "rgba(220,236,255,.05)");
    g.fillStyle = rg; g.beginPath(); g.arc(1.5, 1.5, 1.5, 0, Math.PI * 2); g.fill();
  });
  const DROPS = [[drop(1.9, 0.6), drop(1.6, 0.6)], [drop(2.7, 0.3), drop(2.3, 0.3)], [drop(3.6, 0.12), drop(3.1, 0.12)]];

  const resize = () => {
    dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
    dirty = true;
  };
  const cssNum = name => parseFloat(getComputedStyle(document.body).getPropertyValue(name)) || 0;
  function scan(now) {
    els = [...document.querySelectorAll(SURFACES)].filter(el => el.offsetParent);
    rects = els.map(el => el.getBoundingClientRect());
    scanned = now; dirty = false;
    for (const d of drops) if (d.layer !== "far") target(d);
  }
  // Giọt gần/giữa vỡ trên một nóc khung dọc đường rơi (chọn ngẫu nhiên, cố định theo giọt) hoặc rơi tới đáy màn hình
  function target(d) {
    const tops = [];
    rects.forEach((r, i) => {
      if (r.width < 30 || r.top < d.y || r.top > innerHeight) return;
      const x = d.x + d.vx * (r.top - d.y) / d.vy;
      if (x >= r.left + 6 && x <= r.right - 6) tops.push([r.top, i]);
    });
    tops.sort((a, b) => a[0] - b[0]);
    const i = Math.floor(d.pick * (tops.length + 1));
    d.hit = i < tops.length; d.hitY = d.hit ? tops[i][0] : innerHeight + 30; d.card = d.hit ? tops[i][1] : -1;
  }
  function spawnDrop(layer, kind, tilt, x) {
    const [, speed, alpha, si] = LAYERS[layer], f = 0.88 + Math.random() * 0.24;
    const vy = speed * kind.pace * f * (layer === "far" ? 1 : kind.drizzle ? 0.6 : 1);
    const t = layer === "far" ? tilt * 0.6 : layer === "near" ? tilt * 1.15 : tilt;
    const d = { layer, sp: DROPS[si][Math.random() < 0.5 ? 0 : 1], k: (0.85 + Math.random() * 0.3) * (kind.drizzle ? 0.75 : 1),
      x, y: -10 - Math.random() * 30, vy, vx: -Math.tan(t * Math.PI / 180) * vy, alpha: alpha * (0.8 + Math.random() * 0.2), pick: Math.random(), hitY: innerHeight + 30 };
    if (layer !== "far") target(d);
    drops.push(d);
  }
  // Nước văng: 2–4 hạt nước tròn li ti, sắc nét, nảy vồng lên rồi rơi lại (không lóe, không bụi nước, không nhòe)
  const drip = sprite(4, 4, 0, g => { // hạt nước tròn: thân trong, viền sáng mảnh, chấm phản chiếu
    g.fillStyle = "rgba(215,232,252,.5)"; g.beginPath(); g.arc(2, 2, 1.85, 0, Math.PI * 2); g.fill();
    g.lineWidth = 0.3; g.strokeStyle = "rgba(245,250,255,.85)"; g.stroke();
    g.fillStyle = "#fff"; g.beginPath(); g.arc(1.4, 1.35, 0.55, 0, Math.PI * 2); g.fill();
  });
  function burst(x, y, size) {
    const east = cssNum("--wind-east"), n = 2 + Math.round(Math.random() * 2 * Math.min(1, size + 0.2));
    splashes.push({ x, y, t: 0, life: 0.6, beads: Array.from({ length: n }, () => {
      const elev = (50 + Math.random() * 32) * Math.PI / 180, side = Math.random() < 0.5 ? -1 : 1, v = (75 + Math.random() * 75) * (0.65 + size * 0.45);
      return { vx: side * Math.cos(elev) * v + east * 20, vy: -Math.sin(elev) * v, r: (1.1 + Math.random() * 0.8) * (0.75 + size * 0.3) };
    }) });
  }
  function drawSplashes(dt) {
    splashes = splashes.filter(p => (p.t += dt) < p.life);
    for (const p of splashes) {
      for (const b of p.beads) {
        const x = p.x + b.vx * p.t, y = p.y + b.vy * p.t + 450 * p.t * p.t;
        if (y > p.y + 0.5) continue; // rơi lại xuống mặt nóc thì tan
        const sz = b.r * 2;
        ctx.globalAlpha = 0.95;
        ctx.drawImage(drip.img, x - sz / 2, y - sz / 2, sz, sz);
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawRain(kind, dt) {
    const tilt = cssNum("--rain-tilt"), W = innerWidth + 160;
    for (const layer of ["far", "mid", "near"]) {
      let n = LAYERS[layer][0] * kind.dens * innerWidth / 1000 * dt;
      while (n > 0 && drops.length < 1200) {
        if (n >= 1 || Math.random() < n) { seq = (seq + 0.6180339887) % 1; spawnDrop(layer, kind, tilt, seq * W - 80 + (Math.random() - 0.5) * 8); } // rải đều theo dãy tỉ lệ vàng
        n -= 1;
      }
    }
    drops = drops.filter(d => {
      d.x += d.vx * dt; d.y += d.vy * dt;
      if (d.y >= d.hitY) {
        const hx = d.x - d.vx * (d.y - d.hitY) / d.vy;
        if (d.hit && splashes.length < 120) burst(hx, d.hitY, (d.layer === "near" ? 1 : 0.6) * (kind.drizzle ? 0.6 : 1));
        return false;
      }
      if (d.y > innerHeight + 30) return false;
      const v = Math.hypot(d.vx, d.vy), sin = -d.vx / v, cos = d.vy / v, sp = d.sp, w = sp.w * d.k, h = sp.h * d.k, p = sp.pad * d.k;
      ctx.setTransform(dpr * cos, dpr * sin, -dpr * sin, dpr * cos, dpr * d.x, dpr * d.y);
      ctx.globalAlpha = d.alpha;
      ctx.drawImage(sp.img, -w / 2 - p, -h - p, w + p * 2, h + p * 2);
      return true;
    });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawSplashes(dt);
  }

  // Gió: không vẽ đường; thấy gió qua những dải mây mỏng như khói trôi ngang (mỗi dải nhiều cụm khói mềm tự uốn nhẹ)
  // và bụi li ti. Cơn gió giật định kỳ (mạnh theo tỉ lệ gió giật/gió trung bình thật) làm khói, bụi lướt nhanh, kéo dài rồi chậm lại.
  const smoke = sprite(60, 60, 4, g => {
    const rg = g.createRadialGradient(30, 30, 0, 30, 30, 30);
    rg.addColorStop(0, "rgba(255,255,255,.55)"); rg.addColorStop(0.5, "rgba(255,255,255,.22)"); rg.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = rg; g.fillRect(0, 0, 60, 60);
  });
  function newWisp(dir, H, spread) {
    const len = 260 + Math.random() * 260, n = 7 + Math.floor(Math.random() * 4);
    return { x: spread ? Math.random() * (innerWidth + len) : dir > 0 ? -len - 40 : innerWidth + 40, y: 30 + Math.random() * H, len, age: spread ? Math.random() * 6 : 0,
      life: 14 + Math.random() * 8, k: 0.75 + Math.random() * 0.5,
      puffs: Array.from({ length: n }, (_, i) => ({ u: i / (n - 1) + (Math.random() - 0.5) * 0.08, dy: (Math.random() - 0.5) * 22, s: 0.7 + Math.random() * 0.8, ph: Math.random() * 6.28 })) };
  }
  function drawWind(dt) {
    const wind = cssNum("--wind");
    if (!wind) { gusts = []; motes = []; return false; }
    const kmh = Math.max(0, (wind - 0.6) * 25), dir = cssNum("--breeze-flip") || 1, night = document.body.dataset.phase === "night";
    const ratio = Math.min(3, Math.max(1.2, cssNum("--gust") || 1.6)), H = innerHeight * 0.62;
    clock += dt;
    // cơn gió giật mỗi ~9 giây, dâng lên rồi lặng dần trong ~2,5 giây
    const ph = (clock % 9) / 2.5, gust = ph < 1 ? 1 + (ratio - 1) * Math.sin(ph * Math.PI) : 1;
    const speed = (22 + kmh * 2) * gust, want = Math.min(7, 3 + kmh * 0.2);
    if (!gusts.length) for (let i = 0; i < want; i++) gusts.push(newWisp(dir, H, true));
    while (gusts.length < want) gusts.push(newWisp(dir, H, false));
    const peak = night ? 0.1 : 0.2;
    gusts = gusts.map(w => {
      w.age += dt; w.x += dir * speed * w.k * dt;
      const tail = w.x - dir * w.len;
      if (w.age > w.life || (dir > 0 ? tail > innerWidth + 40 : tail < -40)) return newWisp(dir, H, false);
      const fade = Math.min(1, w.age / 3, (w.life - w.age) / 3), stretch = 1 + (gust - 1) * 0.35; // gió giật: dải khói kéo dài ra
      for (const p of w.puffs) {
        const x = w.x - dir * w.len * p.u * stretch, y = w.y + p.dy + Math.sin(clock * 0.4 + p.ph) * 6, sz = 70 * p.s;
        ctx.globalAlpha = peak * fade * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, Math.max(0, p.u))));
        ctx.drawImage(smoke.img, x - sz * 1.1, y - sz * 0.38, sz * 2.2, sz * 0.76); // cụm khói dẹt theo chiều gió
      }
      return w;
    });
    const wantMotes = night ? 8 : 18;
    while (motes.length < wantMotes) motes.push({ x: Math.random() * innerWidth, y: Math.random() * H, r: 0.6 + Math.random() * 1, v: 1.2 + Math.random() * 0.8, ph: Math.random() * 6.28 });
    ctx.fillStyle = "rgb(255,250,235)";
    for (const m of motes) {
      m.x += dir * speed * m.v * dt; m.y += Math.sin(clock * 1.1 + m.ph) * 7 * dt;
      if (m.x > innerWidth + 10) m.x = -10; else if (m.x < -10) m.x = innerWidth + 10;
      ctx.globalAlpha = (night ? 0.15 : 0.3) * (0.6 + 0.4 * Math.sin(clock * 1.5 + m.ph));
      ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    return true;
  }

  function tick(now) {
    frame = 0;
    const kind = rainKind();
    const clearAll = () => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); };
    if (!motionOn() || document.hidden) { clearAll(); drops = []; splashes = []; gusts = []; motes = []; last = 0; return; }
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    if (dirty || now - scanned > 400) scan(now);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    let busy;
    if (kind) { gusts = []; motes = []; drawRain(kind, dt); busy = true; }
    else { drops = []; splashes = []; busy = drawWind(dt); }
    if (!busy) { clearAll(); last = 0; return; } // không có gì để vẽ: dừng hẳn vòng lặp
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
