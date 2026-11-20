"use strict";
// Mưa và gió trên canvas phủ màn hình (sau các khung kính, trên nền trời), không bắt chuột, theo devicePixelRatio.
// MƯA (mưa/mưa phùn/dông): mọi hạt là giọt nước trong, mờ (không có vệt thẳng). Giọt nước thật chủ yếu cho thấy khúc xạ:
//   thân gần như trong suốt, đáy sáng (bầu trời phía sau bị lật ngược trong giọt), viền mảnh, một chấm phản chiếu.
//   3 lớp chiều sâu: xa (nhỏ, nhòe nhiều, chậm) · giữa · gần (to, rõ, nhanh). Như ứng dụng Thời tiết iPhone, giọt rơi trúng nóc
//   khung như chạm vật cản: vành nước hình vương miện dựng lên rồi sụp, hạt nước tròn văng sang hai bên rơi lại, vòng loang dẹt.
// GIÓ (khi không mưa): các làn khí rộng, mờ, khe khẽ uốn theo dòng gió rồi tan; ban ngày có bụi li ti bay theo gió.
//   Hướng, tốc độ, số làn theo gió thật (--wind, --breeze-flip do weather-theme.js đặt).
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
    return b.rain === "drizzle" ? { dens: 0.6, pace: 0.5, drizzle: true } : b.rain === "heavy" ? { dens: 1.5, pace: 1.05 } : { dens: 1, pace: 1 };
  };
  // [giọt/giây trên 1000 px ngang, tốc độ px/s, độ đậm, chỉ số hình giọt]
  const LAYERS = { far: [240, 380, 0.45, 0], mid: [170, 820, 0.7, 1], near: [120, 1250, 0.95, 2] };

  const canvas = document.createElement("canvas");
  canvas.className = "rain-splash";
  canvas.setAttribute("aria-hidden", "true");
  document.body.append(canvas);
  const ctx = canvas.getContext("2d");
  let dpr = 1, drops = [], splashes = [], gusts = [], motes = [], rects = [], scanned = 0, last = 0, frame = 0, dirty = true, clock = 0;

  // Vẽ sẵn một lần, dùng lại cho mọi giọt (nhanh hơn vẽ gradient từng giọt)
  function sprite(w, h, blur, paint) {
    const S = 4, pad = Math.ceil(blur * 3) + 2, c = document.createElement("canvas");
    c.width = Math.ceil(w * S) + pad * 2; c.height = Math.ceil(h * S) + pad * 2;
    const g = c.getContext("2d"); if (blur) g.filter = `blur(${blur * S}px)`;
    g.translate(pad, pad); g.scale(S, S); paint(g);
    return { img: c, w, h, pad: pad / S };
  }
  // Giọt nước rơi: hơi thuôn ở đỉnh, đáy tròn (dài ≈ 1,7 lần ngang)
  const drop = (w, blur) => sprite(w, w * 1.7, blur, g => {
    const h = w * 1.7, r = w / 2, cx = r, cy = h - r;
    g.beginPath(); g.moveTo(cx, 0);
    g.bezierCurveTo(cx + r * 0.55, h * 0.3, w, cy - r * 0.6, w, cy);
    g.arc(cx, cy, r, 0, Math.PI, false);
    g.bezierCurveTo(0, cy - r * 0.6, cx - r * 0.55, h * 0.3, cx, 0);
    const body = g.createLinearGradient(0, 0, 0, h); // trong suốt phía trên, đáy sáng do khúc xạ bầu trời lật ngược
    body.addColorStop(0, "rgba(200,220,245,.06)"); body.addColorStop(0.55, "rgba(205,225,250,.16)"); body.addColorStop(1, "rgba(230,242,255,.55)");
    g.fillStyle = body; g.fill();
    g.lineWidth = Math.max(0.25, w * 0.06); g.strokeStyle = "rgba(235,245,255,.5)"; g.stroke();
    g.fillStyle = "rgba(255,255,255,.9)"; // chấm phản chiếu
    g.beginPath(); g.ellipse(cx - r * 0.38, cy - r * 0.35, r * 0.18, r * 0.28, -0.35, 0, Math.PI * 2); g.fill();
  });
  // Hạt nước tròn văng ra khi tóe
  const bead = sprite(3, 3, 0.15, g => {
    const rg = g.createRadialGradient(1.1, 1.1, 0.1, 1.5, 1.5, 1.5);
    rg.addColorStop(0, "rgba(255,255,255,.95)"); rg.addColorStop(0.45, "rgba(220,236,255,.45)"); rg.addColorStop(1, "rgba(220,236,255,.1)");
    g.fillStyle = rg; g.beginPath(); g.arc(1.5, 1.5, 1.5, 0, Math.PI * 2); g.fill();
  });
  // Làn gió: vệt khí rộng, mềm, mờ dần ra mép (chồng nhiều vệt dọc đường cong thành một làn)
  const puff = sprite(80, 22, 3, g => {
    const rg = g.createRadialGradient(40, 40, 0, 40, 40, 40);
    rg.addColorStop(0, "rgba(255,255,255,.8)"); rg.addColorStop(1, "rgba(255,255,255,0)");
    g.scale(1, 22 / 80); g.fillStyle = rg; g.fillRect(0, 0, 80, 80); // dải màu tròn bị nén dọc → vệt bầu dục mờ đều ra mép
  });
  const DROPS = [[drop(2.2, 0.9), drop(1.8, 0.9)], [drop(3.4, 0.45), drop(3, 0.45)], [drop(5.2, 0.2), drop(4.4, 0.2)]];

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
    for (const d of drops) if (d.layer !== "far") target(d);
  }
  // Giọt gần/giữa vỡ trên một nóc khung dọc đường rơi (chọn ngẫu nhiên, cố định theo giọt) hoặc rơi tới đáy màn hình
  function target(d) {
    const tops = [];
    for (const r of rects) {
      if (r.top < d.y) continue;
      const x = d.x + d.vx * (r.top - d.y) / d.vy;
      if (x >= r.left + 4 && x <= r.right - 4) tops.push(r.top);
    }
    tops.sort((a, b) => a - b);
    const i = Math.floor(d.pick * (tops.length + 1));
    d.hit = i < tops.length; d.hitY = d.hit ? tops[i] : innerHeight + 30;
  }
  function spawnDrop(layer, kind, tilt) {
    const [, speed, alpha, si] = LAYERS[layer], f = 0.85 + Math.random() * 0.3;
    const vy = speed * kind.pace * f * (layer === "far" ? 1 : kind.drizzle ? 0.6 : 1);
    const t = layer === "far" ? tilt * 0.6 : layer === "near" ? tilt * 1.15 : tilt;
    const d = { layer, sp: DROPS[si][Math.random() < 0.5 ? 0 : 1], k: (0.8 + Math.random() * 0.45) * (kind.drizzle ? 0.7 : 1),
      x: Math.random() * (innerWidth + 160) - 80, y: -20, vy, vx: -Math.tan(t * Math.PI / 180) * vy,
      alpha: alpha * (0.75 + Math.random() * 0.25), pick: Math.random(), hitY: innerHeight + 30 };
    if (layer !== "far") target(d);
    drops.push(d);
  }
  // Tóe nước: vành vương miện dựng lên rồi sụp, hạt tròn văng sang hai bên (góc thấp, hơi theo gió), vòng loang dẹt
  function burst(x, y, size) {
    const east = cssNum("--wind-east"), n = Math.round(4 + size * 6 + Math.random() * 3);
    splashes.push({ x, y, t: 0, life: 0.35 + size * 0.25, s: size, beads: Array.from({ length: n }, () => {
      const side = Math.random() < 0.5 ? -1 : 1, elev = (0.25 + Math.random() * 0.75) * Math.PI / 3; // 15°–60° so với mặt khung
      const v = (70 + Math.random() * 130) * (0.6 + size * 0.6);
      return { vx: side * Math.cos(elev) * v + east * 35, vy: -Math.sin(elev) * v, r: (1.6 + Math.random() * 1.6) * (0.6 + size * 0.5) };
    }) });
  }

  function drawRain(kind, dt) {
    const tilt = cssNum("--rain-tilt");
    for (const layer of ["far", "mid", "near"]) {
      let n = LAYERS[layer][0] * kind.dens * innerWidth / 1000 * dt;
      while (n > 0 && drops.length < 900) { if (n >= 1 || Math.random() < n) spawnDrop(layer, kind, tilt); n -= 1; }
    }
    drops = drops.filter(d => {
      d.x += d.vx * dt; d.y += d.vy * dt;
      if (d.y >= d.hitY) {
        if (d.hit && splashes.length < 140) burst(d.x - d.vx * (d.y - d.hitY) / d.vy, d.hitY, (d.layer === "near" ? 1 : 0.55) * (kind.drizzle ? 0.6 : 1));
        return false;
      }
      if (d.y > innerHeight + 30) return false;
      // Xoay giọt theo hướng rơi: (0,1) của hình → (vx,vy); đáy giọt nằm tại (x,y)
      const v = Math.hypot(d.vx, d.vy), sin = -d.vx / v, cos = d.vy / v, sp = d.sp, w = sp.w * d.k, h = sp.h * d.k, p = sp.pad * d.k;
      ctx.setTransform(dpr * cos, dpr * sin, -dpr * sin, dpr * cos, dpr * d.x, dpr * d.y);
      ctx.globalAlpha = d.alpha;
      ctx.drawImage(sp.img, -w / 2 - p, -h - p, w + p * 2, h + p * 2);
      return true;
    });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    splashes = splashes.filter(p => (p.t += dt) < p.life);
    for (const p of splashes) {
      const q = p.t / p.life, a = 1 - q;
      // vòng nước loang dẹt trên mặt khung (hai vòng nối nhau)
      for (const [delay, k] of [[0, 1], [0.07, 0.55]]) {
        const t = p.t - delay; if (t <= 0) continue;
        ctx.globalAlpha = 0.7 * a * k; ctx.strokeStyle = "rgb(225,240,255)"; ctx.lineWidth = 0.9;
        ctx.beginPath(); ctx.ellipse(p.x, p.y + 0.5, (2 + t * 80) * (0.6 + p.s * 0.6), (0.6 + t * 6) * (0.6 + p.s * 0.6), 0, 0, Math.PI * 2); ctx.stroke();
      }
      // vành vương miện: tấm nước mỏng dựng lên thành hình chén rồi sụp (0,16 s đầu)
      if (p.t < 0.16) {
        const u = p.t / 0.16, h = Math.sin(u * Math.PI) * 9 * (0.5 + p.s * 0.7), rx = (2.5 + u * 7) * (0.6 + p.s * 0.6);
        const crown = ctx.createLinearGradient(0, p.y - h, 0, p.y);
        crown.addColorStop(0, "rgba(235,246,255,.75)"); crown.addColorStop(1, "rgba(220,238,255,.1)");
        ctx.globalAlpha = 1 - u * 0.5; ctx.fillStyle = crown;
        ctx.beginPath(); ctx.moveTo(p.x - rx, p.y);
        ctx.quadraticCurveTo(p.x - rx * 1.25, p.y - h, p.x - rx * 0.85, p.y - h * 0.92); // mép trái loe ra
        ctx.quadraticCurveTo(p.x, p.y - h * 0.35, p.x + rx * 0.85, p.y - h * 0.92);       // lòng chén
        ctx.quadraticCurveTo(p.x + rx * 1.25, p.y - h, p.x + rx, p.y);                     // mép phải loe ra
        ctx.closePath(); ctx.fill();
      }
      // hạt nước tròn bay theo đường parabol, chạm lại mặt khung thì mất
      for (const b of p.beads) {
        const x = p.x + b.vx * p.t, y = p.y + b.vy * p.t + 520 * p.t * p.t;
        if (y > p.y + 0.5) continue;
        ctx.globalAlpha = 0.95 * Math.min(1, a * 1.6);
        ctx.drawImage(bead.img, x - b.r / 2 - bead.pad, y - b.r / 2 - bead.pad, b.r + bead.pad * 2, b.r + bead.pad * 2);
      }
    }
    ctx.globalAlpha = 1;
  }

  // Gió: làn khí rộng, mờ, khe khẽ (chuỗi vệt mềm dọc đường sóng, đậm ở giữa, tan ở hai đầu); bụi li ti bay theo (ban ngày)
  function drawWind(dt) {
    const wind = cssNum("--wind"); // 0,6 + km/h ÷ 25 (đặt trong weather-theme.js)
    if (!wind) { gusts = []; motes = []; return false; }
    const kmh = Math.max(0, (wind - 0.6) * 25), dir = cssNum("--breeze-flip") || 1, night = document.body.dataset.phase === "night";
    const want = Math.min(12, 5 + kmh * 0.4), speed = 90 + kmh * 7, H = innerHeight * 0.75;
    clock += dt;
    const first = !gusts.length; // lần đầu: rải khắp màn hình; sau đó làn mới bay vào từ mép theo hướng gió
    while (gusts.length < want) gusts.push({ x0: first ? Math.random() * innerWidth : dir > 0 ? -200 - Math.random() * innerWidth * 0.3 : innerWidth + 200 + Math.random() * innerWidth * 0.3,
      y0: 20 + Math.random() * H, amp: 12 + Math.random() * 28, freq: 0.003 + Math.random() * 0.003, ph: Math.random() * 6.28,
      v: speed * (0.75 + Math.random() * 0.5), thick: 1.6 + Math.random() * 1.8, len: 240 + Math.random() * 220, age: first ? Math.random() * 2 : 0, life: 5 + Math.random() * 3 });
    if (gusts.length > want) gusts.length = Math.floor(want);
    const peak = night ? 0.14 : 0.26;
    gusts = gusts.map(g => {
      g.age += dt;
      const head = g.x0 + dir * g.v * g.age;
      if (g.age > g.life || (dir > 0 ? head - g.len > innerWidth : head + g.len < 0)) return { ...g, x0: dir > 0 ? -200 : innerWidth + 200, y0: 20 + Math.random() * H, age: 0, ph: Math.random() * 6.28 };
      const fade = Math.min(1, g.age / 1.2, (g.life - g.age) / 1.2), N = 9;
      const yAt = x => g.y0 + g.amp * Math.sin(x * g.freq + g.ph + clock * 0.5);
      for (let i = 0; i < N; i++) {
        const u = i / (N - 1), x = head - dir * g.len * u, y = yAt(x), shape = Math.sin(Math.PI * Math.min(1, Math.max(0, u * 0.95 + 0.025)));
        const slope = Math.atan(g.amp * g.freq * Math.cos(x * g.freq + g.ph + clock * 0.5)), w = 80 * (0.7 + 0.5 * shape), h = 22 * g.thick * (0.5 + 0.6 * shape);
        ctx.setTransform(dpr * Math.cos(slope), dpr * Math.sin(slope), -dpr * Math.sin(slope), dpr * Math.cos(slope), dpr * x, dpr * y);
        ctx.globalAlpha = peak * fade * shape;
        ctx.drawImage(puff.img, -w / 2, -h / 2, w, h);
      }
      return g;
    });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const wantMotes = night ? 8 : 22;
    while (motes.length < wantMotes) motes.push({ x: Math.random() * innerWidth, y: Math.random() * H, r: 0.6 + Math.random() * 1.1, v: 0.35 + Math.random() * 0.4, ph: Math.random() * 6.28 });
    ctx.fillStyle = "rgb(255,250,235)";
    for (const m of motes) {
      m.x += dir * speed * m.v * dt; m.y += Math.sin(clock * 1.3 + m.ph) * 8 * dt;
      if (m.x > innerWidth + 10) m.x = -10; else if (m.x < -10) m.x = innerWidth + 10;
      ctx.globalAlpha = (night ? 0.16 : 0.32) * (0.6 + 0.4 * Math.sin(clock * 2 + m.ph));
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
