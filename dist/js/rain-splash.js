"use strict";
// Mưa và gió vẽ trên canvas, không bắt chuột, theo devicePixelRatio.
// • Lớp nền (.rain-splash, sau các khung kính): giọt mưa nhỏ, trong, mờ, rải đều (dãy tỉ lệ vàng, không chỗ dày chỗ thưa),
//   3 lớp chiều sâu; giọt rơi trúng nóc khung (như vật cản, giống Thời tiết iPhone) bắn vài hạt li ti thấp sang hai bên
//   kèm vòng loang nhỏ. Gió (khi không mưa): làn khí mềm, mờ, cùng biên độ và bước sóng nên nhấp nhô đều, trôi chậm.
// • Lớp mặt kính (.rain-glass, trên các khung): nước đọng trên mặt khung trượt xuống kiểu dừng–trượt như mưa trên kính,
//   để lại vệt ướt mờ dần; tới đáy khung thì treo một lúc rồi nhỏ giọt xuống. Rất mờ để chữ vẫn rõ; tạm ẩn khi đang tìm kiếm.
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
  const LAYERS = { far: [300, 420, 0.5, 0], mid: [230, 780, 0.75, 1], near: [170, 1150, 0.95, 2] };

  const make = cls => { const c = document.createElement("canvas"); c.className = cls; c.setAttribute("aria-hidden", "true"); document.body.append(c); return c; };
  const canvas = make("rain-splash"), glass = make("rain-glass");
  const ctx = canvas.getContext("2d"), gctx = glass.getContext("2d");
  let dpr = 1, drops = [], splashes = [], runs = [], gusts = [], motes = [], els = [], rects = [], roof = 0;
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
    body.addColorStop(0, "rgba(200,220,245,.06)"); body.addColorStop(0.55, "rgba(205,225,250,.18)"); body.addColorStop(1, "rgba(232,243,255,.6)");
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
    for (const c of [canvas, glass]) { c.width = innerWidth * dpr; c.height = innerHeight * dpr; }
    dirty = true;
  };
  const cssNum = name => parseFloat(getComputedStyle(document.body).getPropertyValue(name)) || 0;
  function scan(now) {
    els = [...document.querySelectorAll(SURFACES)].filter(el => el.offsetParent);
    rects = els.map(el => el.getBoundingClientRect());
    const bar = document.querySelector(".sidebar");
    roof = bar && getComputedStyle(bar).position === "sticky" ? Math.max(0, bar.getBoundingClientRect().bottom) : 0; // nước trên kính không vẽ đè thanh trên cùng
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
  // Tóe nước nhỏ như mưa rơi xuống mặt phẳng: 2–5 hạt li ti bắn thấp sang hai bên, vòng loang nhỏ tan nhanh
  function burst(x, y, size) {
    const east = cssNum("--wind-east"), n = 2 + Math.round(size * 3 * Math.random());
    splashes.push({ x, y, t: 0, life: 0.22 + size * 0.12, s: size, beads: Array.from({ length: n }, () => {
      const side = Math.random() < 0.5 ? -1 : 1, elev = (0.2 + Math.random() * 0.6) * Math.PI / 3, v = (50 + Math.random() * 80) * (0.6 + size * 0.5);
      return { vx: side * Math.cos(elev) * v + east * 25, vy: -Math.sin(elev) * v, r: (1 + Math.random() * 0.8) * (0.7 + size * 0.4) };
    }) });
  }
  // Nước đọng trên mặt khung (theo vị trí tương đối với khung để cuộn trang vẫn đúng chỗ)
  function startRun(card, x) {
    const r = rects[card]; if (!r || runs.length > 28) return;
    runs.push({ el: els[card], ox: x - r.left, oy: 3 + Math.random() * 6, r: 1.1 + Math.random() * 0.9, v: 0, rest: 0.3 + Math.random() * 1.2, hang: 0, trail: [], age: 0 });
  }

  function drawRain(kind, dt) {
    const tilt = cssNum("--rain-tilt"), W = innerWidth + 160;
    for (const layer of ["far", "mid", "near"]) {
      let n = LAYERS[layer][0] * kind.dens * innerWidth / 1000 * dt;
      while (n > 0 && drops.length < 900) {
        if (n >= 1 || Math.random() < n) { seq = (seq + 0.6180339887) % 1; spawnDrop(layer, kind, tilt, seq * W - 80 + (Math.random() - 0.5) * 18); } // rải đều theo dãy tỉ lệ vàng
        n -= 1;
      }
    }
    drops = drops.filter(d => {
      d.x += d.vx * dt; d.y += d.vy * dt;
      if (d.y >= d.hitY) {
        const hx = d.x - d.vx * (d.y - d.hitY) / d.vy;
        if (d.hit && splashes.length < 120) burst(hx, d.hitY, (d.layer === "near" ? 1 : 0.6) * (kind.drizzle ? 0.6 : 1));
        if (d.hit && d.layer === "near" && Math.random() < (kind.drizzle ? 0.12 : 0.22)) startRun(d.card, hx); // một phần nước đọng lại trên mặt khung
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
    splashes = splashes.filter(p => (p.t += dt) < p.life);
    for (const p of splashes) {
      const a = 1 - p.t / p.life;
      ctx.globalAlpha = 0.5 * a; ctx.strokeStyle = "rgb(225,240,255)"; ctx.lineWidth = 0.7;
      ctx.beginPath(); ctx.ellipse(p.x, p.y + 0.5, (1.5 + p.t * 55) * (0.6 + p.s * 0.5), (0.4 + p.t * 4) * (0.6 + p.s * 0.5), 0, 0, Math.PI * 2); ctx.stroke();
      for (const b of p.beads) {
        const x = p.x + b.vx * p.t, y = p.y + b.vy * p.t + 520 * p.t * p.t;
        if (y > p.y + 0.5) continue;
        ctx.globalAlpha = 0.85 * Math.min(1, a * 1.5);
        ctx.drawImage(bead.img, x - b.r / 2, y - b.r / 2, b.r, b.r);
      }
    }
    ctx.globalAlpha = 1;
    drawGlass(dt, kind);
  }

  // Nước trên mặt kính khung: dừng (bám) rồi trượt nhanh dần, lắc nhẹ ngang; vệt ướt mờ dần; tới đáy treo rồi nhỏ giọt
  function drawGlass(dt) {
    gctx.setTransform(dpr, 0, 0, dpr, 0, 0); gctx.clearRect(0, 0, innerWidth, innerHeight);
    const drawer = document.getElementById("location-drawer"), sum = drawer?.querySelector("summary");
    // máy tính: ô địa điểm luôn mở (không có nút gập) nên chỉ tính khi đang gõ; điện thoại: ngăn kéo đang mở
    const busy = document.activeElement?.id === "location-input" || (drawer?.open && sum && getComputedStyle(sum).display !== "none");
    if (busy) return; // đang tìm kiếm: không vẽ đè danh sách kết quả
    runs = runs.filter(w => {
      const i = els.indexOf(w.el), r = rects[i];
      if (!r || i < 0) return false;
      w.age += dt;
      if (w.hang > 0) { // treo ở đáy khung, phồng dần rồi rời ra thành giọt rơi
        w.hang -= dt; w.r = Math.min(w.r + dt * 1.2, 2.6);
        if (w.hang <= 0) { drops.push({ layer: "mid", sp: DROPS[1][0], k: 1, x: r.left + w.ox, y: r.bottom + 2, vy: 260, vx: 0, alpha: 0.6, pick: 0, hitY: innerHeight + 30, hit: false }); return false; }
      } else if (w.rest > 0) { w.rest -= dt; w.v = 0; }
      else {
        w.v = Math.min(w.v + 260 * dt, 170 * (0.6 + w.r / 3)); // trượt nhanh dần
        w.oy += w.v * dt; w.ox += Math.sin(w.age * 6 + w.r) * 6 * dt;
        if (Math.random() < dt * 1.4) w.rest = 0.15 + Math.random() * 0.7; // bám lại một chút như nước trên kính
        w.trail.push([w.ox, w.oy, w.age]);
      }
      if (w.oy >= r.height - 3 && w.hang <= 0 && !w.done) { w.oy = r.height - 3; w.hang = 0.4 + Math.random() * 0.8; w.done = true; }
      w.trail = w.trail.filter(p => w.age - p[2] < 1.6);
      // vẽ trong khung, không đè thanh trên cùng
      const top = Math.max(r.top, roof);
      if (r.bottom <= top) return true;
      gctx.save(); gctx.beginPath(); gctx.rect(r.left, top, r.width, r.bottom - top + 6); gctx.clip();
      gctx.lineCap = "round";
      for (let k = 1; k < w.trail.length; k++) {
        const [x0, y0] = w.trail[k - 1], [x1, y1, t] = w.trail[k];
        gctx.globalAlpha = 0.16 * (1 - (w.age - t) / 1.6); gctx.strokeStyle = "rgb(225,240,255)"; gctx.lineWidth = w.r * 0.9;
        gctx.beginPath(); gctx.moveTo(r.left + x0, r.top + y0); gctx.lineTo(r.left + x1, r.top + y1); gctx.stroke();
      }
      gctx.globalAlpha = 0.7;
      const s = w.r * 2, sy = w.hang > 0 ? s * 1.25 : w.v > 20 ? s * 1.3 : s; // trượt nhanh hoặc treo thì thuôn dài
      gctx.drawImage(bead.img, r.left + w.ox - s / 2, r.top + w.oy - sy / 2, s, sy);
      gctx.restore();
      return true;
    });
    gctx.globalAlpha = 1;
  }

  // Gió: làn khí mềm, mờ; mọi làn cùng biên độ và bước sóng nên nhấp nhô đều nhau, trôi chậm theo hướng gió thật
  function drawWind(dt) {
    gctx.setTransform(dpr, 0, 0, dpr, 0, 0); gctx.clearRect(0, 0, innerWidth, innerHeight); runs = [];
    const wind = cssNum("--wind");
    if (!wind) { gusts = []; motes = []; return false; }
    const kmh = Math.max(0, (wind - 0.6) * 25), dir = cssNum("--breeze-flip") || 1, night = document.body.dataset.phase === "night";
    const want = Math.min(8, 4 + kmh * 0.25), speed = 28 + kmh * 2.2, H = innerHeight * 0.7, AMP = 14, K = 2 * Math.PI / 340;
    clock += dt;
    const first = !gusts.length;
    while (gusts.length < want) {
      const len = 300 + Math.random() * 200;
      gusts.push({ x: first ? Math.random() * (innerWidth + len) : dir > 0 ? -50 : innerWidth + 50, y: 40 + (gusts.length + Math.random() * 0.6) * H / want, len, age: first ? Math.random() * 4 : 0, life: 9 + Math.random() * 5 });
    }
    if (gusts.length > want) gusts.length = Math.floor(want);
    const peak = night ? 0.1 : 0.17;
    ctx.filter = "blur(3px)"; ctx.lineCap = "round"; ctx.lineWidth = 7;
    gusts = gusts.map(g => {
      g.age += dt; g.x += dir * speed * dt;
      const tail = g.x - dir * g.len;
      if (g.age > g.life || (dir > 0 ? tail > innerWidth : tail < 0)) return { ...g, x: dir > 0 ? -50 : innerWidth + 50, age: 0 };
      const fade = Math.min(1, g.age / 2, (g.life - g.age) / 2), a0 = Math.min(g.x, tail), a1 = Math.max(g.x, tail);
      const grad = ctx.createLinearGradient(a0, 0, a1, 0); // tan dần ở hai đầu
      grad.addColorStop(0, "rgba(255,255,255,0)"); grad.addColorStop(0.5, `rgba(255,255,255,${peak * fade})`); grad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.strokeStyle = grad; ctx.beginPath();
      for (let x = a0; x <= a1; x += 12) { const y = g.y + AMP * Math.sin(x * K - clock * 0.6); x === a0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
      ctx.stroke();
      return g;
    });
    ctx.filter = "none";
    const wantMotes = night ? 8 : 20;
    while (motes.length < wantMotes) motes.push({ x: Math.random() * innerWidth, y: Math.random() * H, r: 0.6 + Math.random() * 1, v: 0.6 + Math.random() * 0.5, ph: Math.random() * 6.28 });
    ctx.fillStyle = "rgb(255,250,235)";
    for (const m of motes) {
      m.x += dir * speed * m.v * dt; m.y += AMP * K * speed * Math.cos(m.x * K - clock * 0.6) * dt * 0.6; // bụi theo cùng dòng sóng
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
    const clearAll = () => { for (const [c, g] of [[canvas, ctx], [glass, gctx]]) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); } };
    if (!motionOn() || document.hidden) { clearAll(); drops = []; splashes = []; runs = []; gusts = []; motes = []; last = 0; return; }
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
