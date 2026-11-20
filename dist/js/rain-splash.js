"use strict";
// Mưa và gió vẽ trên canvas, không bắt chuột, theo devicePixelRatio.
// • Canvas (.rain-splash, sau các khung kính): giọt mưa nhỏ, trong, mờ, rải đều (dãy tỉ lệ vàng, không chỗ dày chỗ thưa),
//   3 lớp chiều sâu, rơi liên tục, vị trí ngẫu nhiên kiểu best-candidate (đều mà không có hàng lối); giọt rơi trúng nóc khung (như vật cản, giống Thời tiết iPhone) bật vương miện nước
//   và văng hạt nước tròn theo parabol, hạt lớn nảy lại một lần, hạt bay qua mép khung rơi tiếp xuống.
//   Gió (khi không mưa): dải mây mỏng như khói trôi theo gió thật, có cơn gió giật; bụi li ti bay theo.
// Dừng hẳn requestAnimationFrame khi tắt hiệu ứng, ẩn trang hoặc không còn gì để vẽ.
(() => {
  const SURFACES = ".glass-card, .metric, .daily-metric, .extra-metric, .sun-card";
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const motionOn = () => { const m = document.documentElement.dataset.motion; return m ? m === "on" : !still.matches; };
  const rainKind = () => {
    const b = document.body.dataset;
    if (b.weather !== "rain" && b.weather !== "storm") return null;
    const dens = cssNum("--rain-dens") || (b.weather === "storm" ? 1.7 : b.rain === "drizzle" ? 0.5 : b.rain === "heavy" ? 1.4 : 1); // theo cường độ mưa thật
    return b.rain === "drizzle" ? { dens, pace: 0.75, drizzle: true } : { dens, pace: b.weather === "storm" || b.rain === "heavy" ? 1.1 : 1 };
  };
  // [giọt/giây trên 1000 px ngang, tốc độ px/s, độ đậm, chỉ số hình giọt]
  const LAYERS = { far: [240, 560, 0.45, 0], mid: [240, 1000, 0.62, 1], near: [185, 1450, 0.72, 2] };

  const make = cls => { const c = document.createElement("canvas"); c.className = cls; c.setAttribute("aria-hidden", "true"); document.body.append(c); return c; };
  const canvas = make("rain-splash");
  const ctx = canvas.getContext("2d");
  let dpr = 1, drops = [], splashes = [], gusts = [], motes = [], els = [], rects = [];
  let scanned = 0, last = 0, frame = 0, dirty = true, clock = 0;
  const recent = { far: [], mid: [], near: [] };
  function pickX(layer, W) { // best-candidate (Mitchell): ngẫu nhiên, không có quy luật, nhưng không dồn cục hay để trống mảng lớn
    const list = recent[layer]; let best = 0, gap = -1;
    for (let k = 0; k < 4; k++) {
      const x = Math.random() * W - 80; let near = Infinity;
      for (const p of list) near = Math.min(near, Math.abs(p - x));
      if (near > gap) { gap = near; best = x; }
    }
    list.push(best); if (list.length > Math.max(6, W / 90)) list.shift();
    return best;
  }
  const acc = { far: 0, mid: 0, near: 0 };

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
    body.addColorStop(0, "rgba(205,224,248,.14)"); body.addColorStop(0.5, "rgba(215,232,254,.36)"); body.addColorStop(1, "rgba(240,248,255,.8)");
    g.fillStyle = body; g.fill();
    g.lineWidth = Math.max(0.25, w * 0.08); g.strokeStyle = "rgba(240,248,255,.75)"; g.stroke();
    g.fillStyle = "rgba(255,255,255,.9)";
    g.beginPath(); g.ellipse(cx - r * 0.38, cy - r * 0.35, r * 0.18, r * 0.28, -0.35, 0, Math.PI * 2); g.fill();
  });
  // Hạt nước tròn (giọt bắn, giọt đọng trên kính): sáng ở đỉnh trái, tối nhẹ ở đáy phải như thấu kính nhỏ
  const bead = sprite(3, 3, 0.12, g => {
    const rg = g.createRadialGradient(1.05, 1.05, 0.1, 1.5, 1.5, 1.5);
    rg.addColorStop(0, "rgba(255,255,255,.95)"); rg.addColorStop(0.4, "rgba(222,238,255,.42)"); rg.addColorStop(0.85, "rgba(150,180,215,.28)"); rg.addColorStop(1, "rgba(220,236,255,.05)");
    g.fillStyle = rg; g.beginPath(); g.arc(1.5, 1.5, 1.5, 0, Math.PI * 2); g.fill();
  });
  const DROPS = [[drop(1.5, 0.8), drop(1.3, 0.8)], [drop(2.1, 0.5), drop(1.8, 0.5)], [drop(2.7, 0.3), drop(2.4, 0.3)]]; // hạt vừa đủ thấy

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
  function spawnDrop(layer, kind, tilt, x, y) {
    const [, speed, alpha, si] = LAYERS[layer], f = 0.88 + Math.random() * 0.24;
    const vy = speed * kind.pace * f * (layer === "far" ? 1 : kind.drizzle ? 0.6 : 1);
    const t = layer === "far" ? tilt * 0.6 : layer === "near" ? tilt * 1.15 : tilt;
    const d = { layer, sp: DROPS[si][Math.random() < 0.5 ? 0 : 1], k: (0.85 + Math.random() * 0.3) * (kind.drizzle ? 0.75 : 1),
      x, y: y ?? -10 - Math.random() * 90, vy, vx: -Math.tan(t * Math.PI / 180) * vy, alpha: alpha * (0.8 + Math.random() * 0.2), pick: Math.random(), hitY: innerHeight + 30 };
    if (layer !== "far") target(d);
    drops.push(d);
  }
  // Nước văng như giọt mưa đập xuống mặt phẳng cứng: tức thì bật lên một vương miện nước mảnh (các tia xòe hình quạt,
  // ~0,12 giây), đầu tia đứt thành hạt nước tròn văng ra theo đường parabol, hạt càng nhanh càng kéo dài theo hướng bay.
  // Hạt rơi lại mặt khung thì nảy thấp một lần (hạt lớn) hoặc vỡ tan; hạt bay ra ngoài mép khung thì rơi tiếp xuống.
  const drip = sprite(4, 4, 0, g => { // hạt nước tròn: thân trong, viền sáng mảnh, chấm phản chiếu
    g.fillStyle = "rgba(215,232,252,.55)"; g.beginPath(); g.arc(2, 2, 1.85, 0, Math.PI * 2); g.fill();
    g.lineWidth = 0.3; g.strokeStyle = "rgba(245,250,255,.9)"; g.stroke();
    g.fillStyle = "#fff"; g.beginPath(); g.arc(1.4, 1.35, 0.55, 0, Math.PI * 2); g.fill();
  });
  const G = 620;
  function burst(x, y, size, r) {
    const east = cssNum("--wind-east"), n = 2 + Math.round(Math.random() * 4 * Math.min(1, size));
    const nj = 4 + Math.round(Math.random() * 2), jets = Array.from({ length: nj }, (_, i) => (0.18 + 0.64 * (i + Math.random() * 0.6) / nj) * Math.PI);
    splashes.push({ x, y, t: 0, size, jets, left: r ? r.left : -1e4, right: r ? r.right : 1e4,
      beads: Array.from({ length: n }, () => {
        const elev = (48 + Math.random() * 34) * Math.PI / 180, side = Math.random() < 0.5 ? -1 : 1;
        const v = (95 + Math.random() * 110) * (0.6 + size * 0.45), big = Math.random() < 0.2;
        return { x, y: y - 1, vx: side * Math.cos(elev) * v + east * 18, vy: -Math.sin(elev) * v, r: (big ? 0.95 + Math.random() * 0.35 : 0.45 + Math.random() * 0.4) * (0.75 + size * 0.3), age: 0, bounced: false };
      }) });
  }
  function drawSplashes(dt) {
    ctx.lineCap = "round";
    splashes = splashes.filter(p => {
      p.t += dt;
      // vương miện: tia mọc nhanh rồi co lại, mờ dần
      if (p.t < 0.13) {
        const grow = p.t < 0.045 ? p.t / 0.045 : 1 - (p.t - 0.045) / 0.085, L = (3.5 + 4 * p.size) * grow;
        ctx.globalAlpha = 0.3 * Math.min(1, grow * 1.5); ctx.strokeStyle = "rgba(225,238,255,1)"; ctx.lineWidth = 0.3 + p.size * 0.2;
        ctx.beginPath();
        for (const a of p.jets) { const c = Math.cos(a), sn = Math.sin(a); ctx.moveTo(p.x + c * 1.5, p.y - sn * 0.6); ctx.lineTo(p.x + c * L * 0.9, p.y - sn * L); }
        ctx.stroke();
      }
      let alive = p.t < 0.13;
      for (const b of p.beads) {
        if (b.gone) continue;
        b.age += dt; b.vy += G * dt; b.vx *= 1 - 0.6 * dt; b.x += b.vx * dt; b.y += b.vy * dt;
        const onCard = b.x > p.left && b.x < p.right;
        if (onCard && b.vy > 0 && b.y >= p.y) { // chạm lại mặt khung
          if (!b.bounced && b.r > 0.95) { b.bounced = true; b.y = p.y; b.vy *= -0.28; b.vx *= 0.5; b.r *= 0.7; }
          else { b.gone = true; continue; }
        }
        if (b.y > innerHeight + 10 || b.age > 1.6) { b.gone = true; continue; }
        alive = true;
        const sp = Math.hypot(b.vx, b.vy), stretch = 1 + Math.min(1.6, sp / 140), sz = b.r * 2;
        const fade = onCard ? 1 : Math.max(0, 1 - (b.y - p.y) / 260); // rơi qua mép: mờ dần khi xuống thấp
        const cos = b.vx / sp, sin = b.vy / sp;
        ctx.setTransform(dpr * cos, dpr * sin, -dpr * sin, dpr * cos, dpr * b.x, dpr * b.y);
        ctx.globalAlpha = 0.7 * fade;
        ctx.drawImage(drip.img, -sz * stretch / 2, -sz / 2, sz * stretch, sz); // kéo dài theo hướng bay
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return alive;
    });
    ctx.globalAlpha = 1;
  }

  function drawRain(kind, dt) {
    const tilt = cssNum("--rain-tilt"), W = innerWidth + 160;
    for (const layer of ["far", "mid", "near"]) {
      const at = () => pickX(layer, W);
      const rate = LAYERS[layer][0] * kind.dens * innerWidth / 1000;
      if (!drops.some(d => d.layer === layer)) { // lần đầu: rải sẵn giọt trên cả chiều cao màn hình như mưa đã rơi từ trước
        const fill = Math.round(rate * innerHeight / LAYERS[layer][1]);
        for (let i = 0; i < fill; i++) { const y = Math.random() * innerHeight, d = (spawnDrop(layer, kind, tilt, at(), y), drops[drops.length - 1]); d.x -= d.vx * y / d.vy; if (layer !== "far") target(d); }
      }
      acc[layer] += rate * dt; // tích lũy phần lẻ: số giọt mỗi khung hình đều nhau, không dồn cục
      while (acc[layer] >= 1 && drops.length < 3000) { spawnDrop(layer, kind, tilt, at()); acc[layer] -= 1; }
    }
    drops = drops.filter(d => {
      d.x += d.vx * dt; d.y += d.vy * dt;
      if (d.y >= d.hitY) {
        const hx = d.x - d.vx * (d.y - d.hitY) / d.vy;
        if (d.hit && splashes.length < 200 && Math.random() < (d.layer === "near" ? 0.6 : 0.3)) burst(hx, d.hitY, (d.layer === "near" ? 1 : 0.6) * (kind.drizzle ? 0.6 : 1), rects[d.card]);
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
    const ratio = Math.min(3, Math.max(1.2, cssNum("--gust") || 1.6)), H = innerHeight * 0.36; // khói gió chỉ ở phần trên như mây
    clock += dt;
    // cơn gió giật mỗi ~9 giây, dâng lên rồi lặng dần trong ~2,5 giây
    const ph = (clock % 9) / 2.5, gust = ph < 1 ? 1 + (ratio - 1) * Math.sin(ph * Math.PI) : 1;
    const speed = (14 + kmh * 1.3) * gust, want = Math.min(7, 3 + kmh * 0.2);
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
