"use strict";
globalThis.MayTheme = (() => {
  const config = MayWeatherConfig;
  // Tỉ lệ thời gian có nắng (0–1) trong một khoảng; dữ liệu thiếu hoặc vô lý trả NaN.
  const ratio = (seconds, span) =>
    Number.isFinite(seconds) && Number.isFinite(span) && span > 0 && seconds >= 0 && seconds <= span ? seconds / span : NaN;
  // Mã WMO của Open-Meteo xếp "u ám" (mã 3) theo tổng lượng mây, kể cả mây ti mỏng mà nắng vẫn xuyên qua.
  // Rà soát 60 tỉnh thành 13–16/11/2026: 80% giờ ban ngày mang mã 3 vẫn có ≥ 45 phút nắng.
  // Vì vậy ban ngày, khi không mưa/sương/dông, dùng thời gian nắng để chọn trạng thái như Thời tiết iPhone.
  // Mây che gần kín thì không gọi là nắng dù mô hình báo đủ phút nắng (Song Lộc 24/11 15:15: mây 99%, "nắng" 900/900 s,
  // trong khi sân bay Cần Thơ quan trắc dông mưa): mây ≥ 90% → tối đa "nhiều mây", ≥ 70% → tối đa "nắng xen mây".
  const daySun = (sun, cloud) => !Number.isFinite(sun) || !Number.isFinite(cloud) ? sun : cloud >= 90 ? Math.min(sun, 0.19) : cloud >= 70 ? Math.min(sun, 0.49) : sun;
  function sky(code, isDay, sun) {
    if (isDay !== 1 || ![0, 1, 2, 3].includes(code)) return null;
    if (config.sunnyDayCodes.includes(code)) return "sunny";
    if (!Number.isFinite(sun)) return "cloudy";
    return sun >= 0.5 ? "sunny" : sun >= 0.2 ? "partly" : "cloudy";
  }
  // Ban đêm không có giờ nắng để đo: gọi tên theo tỉ lệ mây che phủ (%) của chính Open-Meteo, ngưỡng gần với
  // cách ứng dụng điện thoại gọi tên (vd. Song Lộc 18/11 20:45: mã 2 "mây rải rác" nhưng mây 62% → "Nhiều mây").
  function nightCode(code, isDay, cloud) {
    if (isDay !== 0 || ![0, 1, 2, 3].includes(code) || !Number.isFinite(cloud) || cloud < 0 || cloud > 100) return code;
    return cloud >= 60 ? 3 : cloud >= 30 ? 2 : cloud >= 10 ? 1 : 0;
  }
  const DRIZZLE = [51, 53, 55, 56, 57], HEAVY = [65, 67, 82];
  function select(current) {
    if (!current || ![0, 1].includes(current.is_day)) return { weather: "default", phase: "unknown", rain: "", clouds: "", scene: "default" };
    const code = nightCode(current.weather_code, current.is_day, current.cloud_cover);
    const state = sky(code, current.is_day, daySun(ratio(current.sunshine_duration, current.interval), current.cloud_cover));
    const weather = config.stormCodes.includes(code) ? "storm"
      : config.rainCodes.includes(code) ? "rain"
      : state ? state
      : code === 0 ? "sunny"
      : [1, 2].includes(code) ? "partly" // ban đêm ít mây/mây rải rác: vài đám mây rời, vẫn thấy sao (không phủ kín như u ám)
      : [3, 45, 48, 71, 73, 75, 77, 85, 86].includes(code) ? "cloudy" : "default";
    const phase = current.is_day === 0 ? "night" : "day";
    // Cường độ mưa cho hiệu ứng: mưa phùn (hạt li ti, sương) khác hẳn mưa to/giông (hạt dài, nghiêng, nhanh).
    const rain = DRIZZLE.includes(code) ? "drizzle" : HEAVY.includes(code) ? "heavy" : "";
    // Lượng mây cho hiệu ứng: nắng (gần như không mây) · ít mây · mây rải rác · u ám (nhiều mây, mưa, dông).
    const clouds = ["cloudy", "rain", "storm"].includes(weather) ? "overcast" : weather === "partly" ? (code === 1 ? "few" : "scattered")
      : weather === "sunny" ? (code === 0 ? "none" : "few") : "";
    return { weather, phase, rain, clouds, scene: phase === "night" ? "night" : weather === "sunny" ? "day" : weather };
  }
  // Pha Mặt Trăng (0 = trăng mới, 0,5 = trăng tròn), tính từ trăng mới 06/01/2000 18:14 UTC, chu kỳ 29,53 ngày.
  const moonPhase = date => (((date - Date.UTC(2000, 0, 6, 18, 14)) / 864e5 / 29.530588853) % 1 + 1) % 1;
  // Phần sáng của Mặt Trăng (khung 100×100): nửa đĩa + đường ranh sáng tối hình elip; trăng khuyết cuối tháng lật ngang.
  function moonPath(f) {
    const k = f < 0.5 ? f : 1 - f, rx = (50 * Math.abs(Math.cos(2 * Math.PI * k))).toFixed(2);
    const lit = `<path d="M50 0A50 50 0 0 1 50 100A${rx} 50 0 0 ${k < 0.25 ? 0 : 1} 50 0Z"/>`;
    return f < 0.5 ? lit : `<g transform="matrix(-1 0 0 1 100 0)">${lit}</g>`;
  }
  // Gió thật: mưa nghiêng theo thành phần gió đông–tây, mây trôi nhanh chậm theo tốc độ gió (Open-Meteo: hướng gió thổi từ).
  function wind(current) {
    const speed = current?.wind_speed_10m, from = current?.wind_direction_10m, style = document.body.style;
    if (!Number.isFinite(speed) || !Number.isFinite(from) || speed < 0) { delete document.body.dataset.windy; for (const p of ["--rain-tilt", "--wind", "--wind-east", "--drift-dir", "--breeze-flip", "--gust"]) style.removeProperty(p); return; }
    const east = -Math.sin(from * Math.PI / 180) * speed; // km/h, dương = gió thổi về phía đông (sang phải)
    // Lặng gió (thành phần đông–tây dưới 3 km/h) mưa rơi thẳng; có gió thì nghiêng nhẹ 5–7° theo chiều gió
    const mag = Math.abs(east) < 3 ? 0 : Math.min(7, Math.max(5, Math.abs(east) * 0.35)), tilt = east > 0 ? -mag : mag;
    style.setProperty("--rain-tilt", `${tilt.toFixed(1)}deg`);
    style.setProperty("--wind", Math.max(0.6, Math.min(2.5, 0.6 + speed / 25)).toFixed(2));
    style.setProperty("--wind-east", (east / 40).toFixed(2));
    style.setProperty("--drift-dir", east < 0 ? "reverse" : "normal"); // mây trôi theo hướng gió thổi
    style.setProperty("--breeze-flip", east < 0 ? "-1" : "1"); // làn gió lướt theo hướng gió thổi
    if (speed >= 25) document.body.dataset.windy = ""; else delete document.body.dataset.windy; // gió mạnh (cấp 4 trở lên): ảnh trời mây bị gió kéo vệt
    const gusts = current?.wind_gusts_10m; // cơn gió giật mạnh hơn gió trung bình bao nhiêu lần
    if (Number.isFinite(gusts) && speed > 0) style.setProperty("--gust", Math.max(1, Math.min(3, gusts / speed)).toFixed(2)); else style.removeProperty("--gust");
  }
  function moon() {
    const el = document.querySelector(".sky-moon");
    if (!el) return;
    // Ảnh chụp thật mặt gần của Mặt Trăng (NASA LRO, public domain); phần được chiếu sáng theo pha thật với ranh giới
    // sáng tối mềm, phần khuất vẫn mờ mờ nhờ ánh sáng Trái Đất phản chiếu. Chuỗi chỉ gồm số do moonPath tạo.
    el.innerHTML = `<svg viewBox="0 0 100 100" width="100" height="100"><defs>
      <filter id="mn-soft" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="1.8"/></filter>
      <mask id="mn-lit"><rect width="100" height="100" fill="#000"/><g fill="#fff" filter="url(#mn-soft)">${moonPath(moonPhase(Date.now()))}</g></mask></defs>
      <image href="assets/moon.webp" width="100" height="100" opacity=".1"/><image href="assets/moon.webp" width="100" height="100" mask="url(#mn-lit)"/></svg>`;
  }
  // night: xem ngày khác lúc trời tối — thời tiết tính theo cả ngày (có giờ nắng) nhưng nền là ban đêm.
  function apply(current = null, night = false) {
    const theme = select(current);
    if (night && theme.phase === "day") Object.assign(theme, { phase: "night", scene: "night" });
    wind(current); moon();
    document.body.dataset.weather = theme.weather;
    document.body.dataset.phase = theme.phase;
    document.body.dataset.rain = theme.rain;
    document.body.dataset.clouds = theme.clouds;
    // Mật độ hạt mưa theo cường độ (mã WMO): phùn nhẹ thưa nhất, mưa vừa = 1, mưa rào rất to và dông dày nhất.
    const dens = { 51: 0.35, 53: 0.5, 56: 0.45, 55: 0.65, 57: 0.65, 61: 0.6, 66: 0.6, 80: 0.75, 63: 1, 81: 1.15, 65: 1.4, 67: 1.4, 82: 1.65, 95: 1.6, 96: 1.75, 99: 1.9 }[current?.weather_code];
    if (dens) document.body.style.setProperty("--rain-dens", dens); else document.body.style.removeProperty("--rain-dens");
    const panel = document.getElementById("current-panel");
    panel.dataset.scene = theme.scene;
    panel.dataset.weather = theme.weather;
    return theme;
  }
  return { select, apply, sky, ratio, daySun, nightCode, moonPhase, moonPath };
})();

// Trời sao: ~1 sao / 2.600 px² rải ngẫu nhiên (nhiều sao nhỏ mờ, ít sao lớn sáng, vài sao ánh xanh/vàng), thưa dần về chân trời.
// Mỗi ngôi có nhịp riêng: khoảng 1/3 sáng lên rồi tắt hẳn một lúc mới sáng lại, số còn lại chập chờn nhẹ. Chỉ chạy khi trời tối,
// đang bật hiệu ứng và trang đang hiện (~20 khung hình/giây); tắt hiệu ứng thì vẽ đứng yên. Độ hiện theo thời tiết do CSS.
(() => {
  const sky = typeof document !== "undefined" && document.querySelector(".sky"); // test logic chạy không có trang
  if (!sky) return;
  const field = document.createElement("canvas"); field.className = "sky-starfield"; sky.prepend(field);
  const g = field.getContext("2d"), still = matchMedia("(prefers-reduced-motion: reduce)");
  const moving = () => { const m = document.documentElement.dataset.motion; return m ? m === "on" : !still.matches; };
  let stars = [], dpr = 1, w = 0, h = 0, frame = 0, last = 0;
  const build = () => {
    dpr = Math.min(devicePixelRatio || 1, 2); w = innerWidth; h = Math.round(innerHeight * 0.75);
    field.width = w * dpr; field.height = h * dpr;
    stars = Array.from({ length: Math.round(w * h / 2600) }, () => {
      const y = h * Math.pow(Math.random(), 1.35), bright = Math.random() ** 3, tint = Math.random();
      return { x: Math.random() * w, y, r: 0.35 + bright * 1.1, a: (0.25 + bright * 0.75) * (1 - 0.5 * y / h),
        c: tint < 0.12 ? "#cfe0ff" : tint > 0.94 ? "#fff1d6" : "#fff", blink: Math.random() < 0.35,
        p: 3 + Math.random() * 7, ph: Math.random() };
    });
  };
  const paint = t => {
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    for (const s of stars) {
      const u = (t / s.p + s.ph) % 1;
      // sao nhấp nháy: sáng dần rồi tắt trong 60% chu kỳ, 40% còn lại tắt hẳn; sao thường: chập chờn 70–100%
      const k = t < 0 ? 1 : s.blink ? (u < 0.6 ? Math.sin(Math.PI * u / 0.6) ** 2 : 0) : 0.7 + 0.3 * Math.sin(u * Math.PI * 2);
      if (k < 0.02) continue;
      g.globalAlpha = s.a * k; g.fillStyle = s.c;
      g.beginPath(); g.arc(s.x, s.y, s.r, 0, Math.PI * 2); g.fill();
    }
  };
  const loop = now => {
    frame = 0;
    if (document.body.dataset.phase !== "night" || document.hidden || !moving()) { paint(-1); return; } // đứng yên
    if (now - last > 50) { last = now; paint(now / 1000); }
    frame = requestAnimationFrame(loop);
  };
  const wake = () => { if (!frame) frame = requestAnimationFrame(loop); };
  const twinkle = sky.querySelector(".sky-twinkle");
  if (twinkle) for (let i = 0; i < 25; i++) { // thêm sao lấp lánh ở vị trí ngẫu nhiên
    const b = document.createElement("b");
    b.style.cssText = `--x:${(Math.random() * 100).toFixed(1)}%;--y:${(Math.pow(Math.random(), 1.3) * 65).toFixed(1)}%;--s:${(1.4 + Math.random() * 1.6).toFixed(1)}px;--t:${(4.5 + Math.random() * 4).toFixed(1)}s;--d:-${(Math.random() * 8).toFixed(1)}s`;
    twinkle.append(b);
  }
  let wide = innerWidth;
  build(); wake();
  addEventListener("resize", () => { if (Math.abs(innerWidth - wide) > 80) { wide = innerWidth; build(); paint(-1); wake(); } }); // điện thoại cuộn đổi chiều cao: không vẽ lại
  new MutationObserver(wake).observe(document.body, { attributes: true, attributeFilter: ["data-phase"] });
  new MutationObserver(wake).observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
  document.addEventListener("visibilitychange", wake);
})();

// Không làm nhòe trong SVG (đo được: nhòe làm lộ vạch ở chỗ nối ô vân); ánh sáng tính trên nhiễu mượt (tính trên alpha đã cắt
// ngưỡng sẽ ra gợn và viền sắc); độ mềm do CSS blur của từng tầng.
// Mây thật, không lặp quy luật: mỗi lần mở trang mỗi tầng mây có vân fractal riêng (seed ngẫu nhiên, 6 octave, chiếu sáng nên có
// khối sáng tối), ngưỡng alpha tạo khe trời theo độ phủ mây thật; mỗi tầng bắt đầu ở vị trí ngẫu nhiên, chu kỳ trôi/phồng lệch nhau.
(() => {
  const sky = typeof document !== "undefined" && document.querySelector(".sky");
  if (!sky) return;
  // [độ dốc, ngưỡng]: càng ít mây ngưỡng càng cao → nhiều khe trời
  const COVER = { none: [2.4, 1.48], few: [2.4, 1.42], scattered: [2.4, 1.32], overcast: [2.4, 1.2] }; // ngưỡng mềm: mép mây tan dần, nhiều khe trời
  const LAYERS = [[".sheet-far", ".0024 .011", 24], [".sky-cloudband", ".0017 .0085", 30], [".sheet-near", ".0012 .0068", 34]]; // [tầng, tần số vân theo px, cao (vh)]: tầng xa vân nhỏ, gần vân to
  const cloud = (seed, freq, [k, b], w, h) => "data:image/svg+xml," + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><filter id="c" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">` +
    `<feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="5" seed="${seed}" stitchTiles="stitch" result="n"/>` +
    `<feColorMatrix in="n" values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 ${k} -${b}" result="a"/>` +
    `<feDiffuseLighting in="n" surfaceScale="4" diffuseConstant="1.15" lighting-color="#fff" result="l"><feDistantLight azimuth="235" elevation="56"/></feDiffuseLighting>` +
    `<feComposite in="l" in2="a" operator="in"/></filter><rect width="${w}" height="${h}" filter="url(#c)"/></svg>`);
  // Vẽ SVG ra ảnh bitmap một lần: SVG có bộ lọc vân bị trình duyệt vẽ lại liên tục khi cuộn (đo được ~15% khung hình bị giật).
  const bitmap = (src, w, h) => new Promise(done => {
    const img = new Image();
    img.onload = () => { const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").drawImage(img, 0, 0); c.toBlob(b => done(b ? URL.createObjectURL(b) : src)); };
    img.onerror = () => done(src); img.src = src;
  });
  const urls = new Map();
  let shown = "";
  const paint = () => {
    const cover = document.body.dataset.clouds || "none", key = cover + innerWidth;
    if (key === shown) return; shown = key;
    // ô vân = 2 màn hình ngang × chiều cao tầng, đúng số px thật nên mây không bị kéo giãn trên màn hình rộng
    for (const [sel, freq, vh] of LAYERS) {
      const el = sky.querySelector(sel); if (!el) continue;
      const k = Math.min(1.9, Math.max(1, 1100 / innerWidth) ** .6), f = freq.split(" ").map(v => (v * k).toFixed(4)).join(" "); // màn hẹp: vân nhỏ lại để vẫn thấy nhiều mây
      const w = Math.round(innerWidth * 2), h = Math.round(innerHeight * vh / 100), want = key;
      void bitmap(cloud(1 + Math.floor(Math.random() * 9999), f, COVER[cover] || COVER.scattered, w, h), w, h).then(url => {
        if (shown !== want) { if (url.startsWith("blob:")) URL.revokeObjectURL(url); return; } // thời tiết đã đổi trong lúc vẽ
        if (urls.has(el)) URL.revokeObjectURL(urls.get(el)); if (url.startsWith("blob:")) urls.set(el, url);
        el.style.setProperty("--cloud-img", `url("${url}")`);
      });
      el.style.animationDelay = `-${Math.round(Math.random() * 900)}s, -${Math.round(Math.random() * 30)}s`; // bắt đầu ở chỗ ngẫu nhiên
    }
  };
  paint();
  let wide = innerWidth; addEventListener("resize", () => { if (Math.abs(innerWidth - wide) > 80) { wide = innerWidth; paint(); } });
  new MutationObserver(paint).observe(document.body, { attributes: true, attributeFilter: ["data-clouds"] });
})();
