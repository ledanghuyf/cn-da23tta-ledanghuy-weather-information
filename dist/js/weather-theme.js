"use strict";
globalThis.MayTheme = (() => {
  const config = MayWeatherConfig;
  // Tỉ lệ thời gian có nắng (0–1) trong một khoảng; dữ liệu thiếu hoặc vô lý trả NaN.
  const ratio = (seconds, span) =>
    Number.isFinite(seconds) && Number.isFinite(span) && span > 0 && seconds >= 0 && seconds <= span ? seconds / span : NaN;
  // Mã WMO của Open-Meteo xếp "u ám" (mã 3) theo tổng lượng mây, kể cả mây ti mỏng mà nắng vẫn xuyên qua.
  // Rà soát 60 tỉnh thành 13–16/11/2026: 80% giờ ban ngày mang mã 3 vẫn có ≥ 45 phút nắng.
  // Vì vậy ban ngày, khi không mưa/sương/dông, dùng thời gian nắng để chọn trạng thái như Thời tiết iPhone.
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
    const state = sky(code, current.is_day, ratio(current.sunshine_duration, current.interval));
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
    if (!Number.isFinite(speed) || !Number.isFinite(from) || speed < 0) { style.removeProperty("--rain-tilt"); style.removeProperty("--wind"); return; }
    const east = -Math.sin(from * Math.PI / 180) * speed; // km/h, dương = gió thổi về phía đông (sang phải)
    const tilt = Math.max(-35, Math.min(35, -east * 0.8));
    style.setProperty("--rain-tilt", `${Math.abs(tilt) < 4 ? (tilt < 0 ? -4 : 4) : tilt.toFixed(1)}deg`);
    style.setProperty("--wind", Math.max(0.6, Math.min(2.5, 0.6 + speed / 25)).toFixed(2));
    style.setProperty("--wind-east", (east / 40).toFixed(2));
  }
  function moon() {
    const el = document.querySelector(".sky-moon");
    if (!el) return;
    // Mặt trăng như thật: các biển tối (Mưa, Yên tĩnh, Bão tố…), miệng Tycho và Copernicus có tia sáng, mép tối dần.
    // Phần được chiếu sáng theo pha thật (ranh giới sáng tối mềm); phần khuất vẫn mờ mờ nhờ ánh sáng Trái Đất phản chiếu.
    // Chuỗi chỉ gồm số do moonPath tạo, không có dữ liệu từ bên ngoài.
    const maria = [[36, 32, 13, 11, .42], [58, 33, 8, 8, .38], [65, 47, 10, 8, .4], [80, 38, 5, 4.5, .45], [72, 61, 6, 8, .32], [61, 63, 4, 4, .3],
      [24, 50, 12, 19, .3], [43, 68, 8, 6, .3], [28, 67, 5, 5, .34], [50, 22, 7, 4, .25]]
      .map(([x, y, rx, ry, o]) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#7d7868" fill-opacity="${o}"/>`).join("");
    const rays = Array.from({ length: 12 }, (_, i) => { const a = i * Math.PI / 6 + .2, l = 9 + (i % 3) * 7;
      return `<line x1="46" y1="82" x2="${(46 + Math.cos(a) * l).toFixed(1)}" y2="${(82 + Math.sin(a) * l).toFixed(1)}"/>`; }).join("");
    const craters = [[30, 40, 2.2], [70, 25, 1.8], [55, 76, 2.4], [82, 55, 1.6], [20, 30, 1.5], [62, 88, 1.8], [38, 86, 1.4]]
      .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#6f6a5d" fill-opacity=".25" stroke="#fffaf0" stroke-opacity=".25" stroke-width=".5"/>`).join("");
    el.innerHTML = `<svg viewBox="0 0 100 100" width="100" height="100"><defs>
      <radialGradient id="mn-base" cx="44%" cy="40%" r="62%"><stop offset="0" stop-color="#fbf7ea"/><stop offset=".72" stop-color="#e9e1c7"/><stop offset="1" stop-color="#bfb69b"/></radialGradient>
      <filter id="mn-blur" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation=".9"/></filter>
      <filter id="mn-soft" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="1.6"/></filter>
      <clipPath id="mn-disc"><circle cx="50" cy="50" r="48"/></clipPath>
      <mask id="mn-lit"><rect width="100" height="100" fill="#000"/><g fill="#fff" filter="url(#mn-soft)" transform="translate(2 2) scale(.96)">${moonPath(moonPhase(Date.now()))}</g></mask>
      <g id="mn-tex" clip-path="url(#mn-disc)"><circle cx="50" cy="50" r="48" fill="url(#mn-base)"/><g filter="url(#mn-blur)">${maria}</g>
        <g stroke="#fffaf0" stroke-opacity=".22" stroke-width=".6">${rays}</g>${craters}
        <circle cx="46" cy="82" r="2" fill="#fffdf5"/><circle cx="38" cy="47" r="1.7" fill="#fffaf0" fill-opacity=".9"/><circle cx="31" cy="27" r="1.2" fill="#fffaf0" fill-opacity=".7"/></g>
      </defs><use href="#mn-tex" opacity=".12"/><use href="#mn-tex" mask="url(#mn-lit)"/></svg>`;
  }
  function apply(current = null) {
    const theme = select(current);
    wind(current); moon();
    document.body.dataset.weather = theme.weather;
    document.body.dataset.phase = theme.phase;
    document.body.dataset.rain = theme.rain;
    document.body.dataset.clouds = theme.clouds;
    const panel = document.getElementById("current-panel");
    panel.dataset.scene = theme.scene;
    panel.dataset.weather = theme.weather;
    return theme;
  }
  return { select, apply, sky, ratio, nightCode, moonPhase, moonPath };
})();
