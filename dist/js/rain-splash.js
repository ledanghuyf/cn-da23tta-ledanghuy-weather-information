"use strict";
// Mưa và gió vẽ trên canvas, không bắt chuột, theo devicePixelRatio.
// • Canvas (.rain-splash, sau các khung kính): giọt mưa nhỏ, trong, mờ, rải đều (dãy tỉ lệ vàng, không chỗ dày chỗ thưa),
//   3 lớp chiều sâu; giọt rơi trúng nóc khung (như vật cản, giống Thời tiết iPhone) bắn vài hạt li ti thấp sang hai bên.
//   Gió (khi không mưa): dải mây mỏng như khói trôi theo gió thật, có cơn gió giật; bụi li ti bay theo.
//   Nước đáp gần mép nóc khung chảy ra mép, men theo cạnh hông chảy xuống rồi nhỏ giọt ở chân (vẽ ngoài khung, không đè chữ).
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
  const canvas = make("rain-splash");
  const ctx = canvas.getContext("2d");
  let dpr = 1, drops = [], splashes = [], runs = [], gusts = [], motes = [], els = [], rects = [];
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
  // Tóe nước khi giọt rơi xuống mặt phẳng: lóe sáng tại điểm chạm, bụi nước mờ phồng ra rồi tan, giọt bắn to nhỏ khác nhau
  // (ít giọt to, nhiều giọt li ti) bay thấp sang hai bên, nhòe kéo dài theo hướng bay như mắt nhìn thấy.
  const mist = sprite(20, 20, 2, g => {
    const rg = g.createRadialGradient(10, 10, 0, 10, 10, 10);
    rg.addColorStop(0, "rgba(235,245,255,.6)"); rg.addColorStop(1, "rgba(235,245,255,0)");
    g.fillStyle = rg; g.fillRect(0, 0, 20, 20);
  });
  function burst(x, y, size) {
    const east = cssNum("--wind-east"), n = 3 + Math.round(size * 4 * Math.random());
    splashes.push({ x, y, t: 0, life: 0.28 + size * 0.14, s: size, beads: Array.from({ length: n }, () => {
      const big = Math.random() < 0.25, side = Math.random() < 0.5 ? -1 : 1, elev = (0.15 + Math.random() * 0.7) * Math.PI / 3;
      const v = (big ? 55 + Math.random() * 55 : 85 + Math.random() * 120) * (0.6 + size * 0.5);
      return { vx: side * Math.cos(elev) * v + east * 25, vy: -Math.sin(elev) * v, r: (big ? 2.4 + Math.random() * 1.1 : 1.2 + Math.random() * 0.8) * (0.7 + size * 0.4) };
    }) });
  }
  function drawSplashes(dt) {
    splashes = splashes.filter(p => (p.t += dt) < p.life);
    for (const p of splashes) {
      const a = 1 - p.t / p.life;
      if (p.t < 0.06) { // lóe sáng nhỏ đúng chỗ giọt chạm
        ctx.globalAlpha = (1 - p.t / 0.06) * Math.min(1, p.s + 0.3); ctx.fillStyle = "rgb(248,252,255)";
        ctx.beginPath(); ctx.ellipse(p.x, p.y, 2.5 + p.s * 1.5, 1, 0, 0, Math.PI * 2); ctx.fill();
      }
      const m = (6 + p.t * 70) * (0.6 + p.s * 0.6); // bụi nước phồng ra rồi tan
      ctx.globalAlpha = 0.38 * a * Math.min(1, p.s + 0.2);
      ctx.drawImage(mist.img, p.x - m, p.y - m * 0.55, m * 2, m * 0.8);
      for (const b of p.beads) {
        const vy = b.vy + 1040 * p.t, x = p.x + b.vx * p.t, y = p.y + b.vy * p.t + 520 * p.t * p.t;
        if (y > p.y + 0.5) continue;
        const sp = Math.hypot(b.vx, vy) || 1, len = b.r * (1 + sp * 0.012); // nhòe theo hướng bay
        ctx.setTransform(dpr * b.vx / sp, dpr * vy / sp, -dpr * vy / sp, dpr * b.vx / sp, dpr * x, dpr * y);
        ctx.globalAlpha = 0.9 * Math.min(1, a * 1.6);
        ctx.drawImage(bead.img, -len / 2, -b.r / 2, len, b.r);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }
    ctx.globalAlpha = 1;
  }

  // Nước đáp gần mép nóc khung: chảy ra mép, vòng qua góc bo, men theo cạnh hông chảy xuống, tới chân thì phồng lên thành
  // hình giọt nước rồi rời ra. Hạt nước đọng lấp lánh trên nóc; hạt gần mép lăn ra mép rồi chảy xuống.
  // Lưu theo khung (tọa độ tương đối) để cuộn trang vẫn đúng chỗ; vẽ ngoài khung nên không đè chữ.
  const R = 18; // bán kính bo góc của khung (app.css)
  let rims = [];
  function startRun(card, x) {
    const r = rects[card]; if (!r || runs.length > 24) return;
    const left = x - r.left < r.width / 2, edge = left ? x - r.left : r.right - x;
    if (edge > 110) return false; // chỉ nước gần mép mới chảy xuống hông
    runs.push({ el: els[card], left, s: 0, flat: Math.max(0, edge - R), r: 1.1 + Math.random() * 0.8, v: 25 + Math.random() * 25, rest: 0, hang: 0, hangT: 1, trail: [], age: 0, seed: Math.random() * 6.28 });
    return true;
  }
  function addRim(card, x) {
    const r = rects[card]; if (!r || rims.length > 30) return;
    rims.push({ el: els[card], ox: Math.min(Math.max(x - r.left, R), r.width - R), r: 0.9 + Math.random() * 1.1, age: 0, life: 2 + Math.random() * 4, ph: Math.random() * 6.28 });
  }
  // Vị trí theo quãng đường s: đoạn phẳng trên nóc → cung góc bo → cạnh hông (bám sát mép ngoài, uốn nhẹ như màng nước)
  function runPos(w, r, s = w.s) {
    const side = w.left ? -1 : 1, cx = w.left ? r.left + R : r.right - R, o = w.r + 1, arc = Math.PI / 2 * (R + 1);
    if (s < w.flat) return [cx - side * (w.flat - s), r.top - o];
    if (s < w.flat + arc) { const t = (s - w.flat) / (R + 1); return [cx + side * Math.sin(t) * (R + o), r.top + R - Math.cos(t) * (R + o)]; }
    const down = s - w.flat - arc;
    return [(w.left ? r.left - o : r.right + o) + side * 0.7 * Math.sin(down * 0.11 + w.seed), r.top + R + down];
  }
  function drawRuns(dt) {
    // hạt nước đọng trên nóc: lấp lánh; hết thời gian thì hạt gần mép lăn ra mép chảy xuống, hạt khác khô dần
    rims = rims.filter(m => {
      const i = els.indexOf(m.el), r = rects[i];
      if (i < 0 || !r) return false;
      m.age += dt;
      if (m.age > m.life) { if (!startRun(i, r.left + m.ox)) { if (m.age > m.life + 0.8) return false; } else return false; }
      const fadeOut = m.age > m.life ? 1 - (m.age - m.life) / 0.8 : 1, sz = m.r * 2;
      ctx.globalAlpha = (0.55 + 0.35 * Math.sin(m.age * 3 + m.ph)) * Math.min(1, m.age * 4) * fadeOut;
      ctx.drawImage(bead.img, r.left + m.ox - sz / 2, r.top - sz * 0.85, sz, sz * 0.8); // hạt dẹt nằm trên mặt nóc
      return true;
    });
    runs = runs.filter(w => {
      const i = els.indexOf(w.el), r = rects[i];
      if (i < 0 || !r) return false;
      w.age += dt;
      const arc = Math.PI / 2 * (R + 1), onSide = w.s >= w.flat + arc * 0.5, end = w.flat + arc + Math.max(0, r.height - R * 1.6);
      if (w.hang > 0) { // treo ở chân cạnh hông: phồng và kéo dài dần thành hình giọt nước rồi rời ra
        w.hang -= dt; w.r = Math.min(w.r + dt * 1.3, 2.8);
        if (w.hang <= 0) {
          const [x, y] = runPos(w, r);
          drops.push({ layer: "mid", sp: DROPS[2][0], k: w.r / 1.8, x, y: y + w.r * 2.2, vy: 220, vx: 0, alpha: 0.85, pick: 1, hitY: innerHeight + 30, hit: false });
          addRim(i, w.left ? r.left + R : r.right - R); // để lại hạt nhỏ ở góc
          return false;
        }
      } else if (w.rest > 0) { w.rest -= dt; }
      else {
        if (onSide) { w.v = Math.min(w.v + 240 * dt, 150 * (0.6 + w.r / 3)); if (Math.random() < dt * 1.2) { w.rest = 0.12 + Math.random() * 0.5; w.v *= 0.3; } } // nhanh dần, thỉnh thoảng bám lại
        w.s += w.v * dt;
        if (w.s >= end) { w.s = end; w.hang = w.hangT = 0.5 + Math.random() * 0.8; }
        w.trail.push([w.s, w.age]);
      }
      w.trail = w.trail.filter(p => w.age - p[1] < 2.4);
      if (w.trail.length > 1) { // màng nước mỏng: lớp nước trong + đường sáng mảnh phản chiếu, khô dần từ đuôi
        ctx.lineCap = "round"; ctx.lineJoin = "round";
        for (const [width, color, k, dx] of [[w.r * 1.4, "rgb(205,225,248)", 0.2, 0], [0.6, "rgb(250,252,255)", 0.5, w.left ? -0.4 : 0.4]]) {
          ctx.strokeStyle = color; ctx.lineWidth = width;
          for (let j = 1; j < w.trail.length; j++) {
            const [x0, y0] = runPos(w, r, w.trail[j - 1][0]), [x1, y1] = runPos(w, r, w.trail[j][0]);
            ctx.globalAlpha = k * (1 - (w.age - w.trail[j][1]) / 2.4);
            ctx.beginPath(); ctx.moveTo(x0 + dx, y0); ctx.lineTo(x1 + dx, y1); ctx.stroke();
          }
        }
      }
      const [x, y] = runPos(w, r);
      ctx.globalAlpha = 0.9;
      if (w.hang > 0 || (onSide && w.v > 25)) { // hình giọt nước: chảy nhanh thì thuôn, treo thì phồng và dài ra dần
        const grow = w.hang > 0 ? 1 - w.hang / w.hangT : 0, ww = w.r * 2, hh = ww * (w.hang > 0 ? 1.15 + grow * 0.9 : 1.2 + w.v / 220), sp = DROPS[2][0];
        ctx.drawImage(sp.img, x - ww / 2 - sp.pad, y - hh * 0.35 - sp.pad, ww + sp.pad * 2, hh + sp.pad * 2);
      } else {
        const sz = w.r * 2;
        ctx.drawImage(bead.img, x - sz / 2, y - sz / 2, sz, sz);
      }
      return true;
    });
    ctx.globalAlpha = 1;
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
        if (d.hit && d.layer === "near" && Math.random() < (kind.drizzle ? 0.4 : 0.7)) startRun(d.card, hx); // nước đáp gần mép chảy xuống hông khung
        if (d.hit && d.layer === "near" && Math.random() < 0.12) addRim(d.card, hx); // thỉnh thoảng đọng lại trên nóc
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
    drawRuns(dt);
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
    runs = [];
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
    if (!motionOn() || document.hidden) { clearAll(); drops = []; splashes = []; runs = []; rims = []; gusts = []; motes = []; last = 0; return; }
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    if (dirty || now - scanned > 400) scan(now);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    let busy;
    if (kind) { gusts = []; motes = []; drawRain(kind, dt); busy = true; }
    else { drops = []; splashes = []; rims = []; busy = drawWind(dt); }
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
