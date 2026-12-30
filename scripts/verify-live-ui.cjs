// Đối chiếu dữ liệu thật (JSON Open-Meteo bắt được trên trang) với từng phần giao diện trên trang đã triển khai.
// Giá trị mong đợi tính lại độc lập từ JSON, không gọi hàm của ứng dụng.
// Chạy: npm run verify:live [-- URL trang] [--all]  (mặc định: bản trên Netlify, 12 địa điểm; --all: 63 tỉnh lỵ + Sa Pa, Phú Quốc, Côn Đảo)
const { chromium } = require('playwright');
const args = process.argv.slice(2);
const BASE = args.find(a => a.startsWith('http')) || 'https://thoitiet-ledanghuy.netlify.app/dist/';
const SAMPLE = [["Hà Nội",21.0245,105.84117],["Sa Pa",22.3364,103.8438],["Hạ Long",20.9517,107.0806],["Vinh",18.6733,105.6922],["Huế",16.4637,107.5909],["Đà Nẵng",16.0678,108.2208],["Quy Nhơn",13.7765,109.2237],["Đà Lạt",11.9404,108.4583],["Phan Thiết",10.9333,108.1],["TP. Hồ Chí Minh",10.82302,106.62965],["Vĩnh Long",10.2537,105.9722],["Cà Mau",9.1769,105.15]];
// 63 tỉnh lỵ (theo ranh giới tỉnh trước 7/2025, phủ đều cả nước) và vài điểm du lịch/đảo.
const ALL = [["Hà Nội",21.0245,105.84117],["Hải Phòng",20.8449,106.6881],["Hạ Long",20.9517,107.0806],["Hải Dương",20.9373,106.3146],["Hưng Yên",20.6464,106.0511],["Bắc Ninh",21.1861,106.0763],["Bắc Giang",21.2731,106.1946],["Vĩnh Yên",21.3089,105.6049],["Việt Trì",21.3227,105.4019],["Phủ Lý",20.5411,105.9139],["Nam Định",20.4337,106.1771],["Thái Bình",20.4463,106.3366],["Ninh Bình",20.2506,105.9745],["Hòa Bình",20.8171,105.3376],["Thái Nguyên",21.5928,105.8442],["Bắc Kạn",22.1470,105.8348],["Cao Bằng",22.6657,106.2522],["Lạng Sơn",21.8537,106.7615],["Tuyên Quang",21.8233,105.2142],["Hà Giang",22.8233,104.9836],["Yên Bái",21.7051,104.8702],["Lào Cai",22.4856,103.9707],["Sa Pa",22.3364,103.8438],["Lai Châu",22.3964,103.4582],["Điện Biên Phủ",21.3860,103.0230],["Sơn La",21.3270,103.9141],["Thanh Hóa",19.8075,105.7764],["Vinh",18.6733,105.6922],["Hà Tĩnh",18.3428,105.9057],["Đồng Hới",17.4689,106.6223],["Đông Hà",16.8163,107.1003],["Huế",16.4637,107.5909],["Đà Nẵng",16.0678,108.2208],["Tam Kỳ",15.5736,108.4740],["Quảng Ngãi",15.1214,108.8044],["Quy Nhơn",13.7765,109.2237],["Tuy Hòa",13.0955,109.3209],["Nha Trang",12.2388,109.1967],["Phan Rang",11.5643,108.9886],["Phan Thiết",10.9333,108.1000],["Kon Tum",14.3497,108.0005],["Pleiku",13.9833,108.0000],["Buôn Ma Thuột",12.6667,108.0500],["Gia Nghĩa",12.0042,107.6907],["Đà Lạt",11.9404,108.4583],["TP. Hồ Chí Minh",10.82302,106.62965],["Biên Hòa",10.9574,106.8427],["Thủ Dầu Một",10.9804,106.6519],["Vũng Tàu",10.3460,107.0843],["Tây Ninh",11.3100,106.0983],["Đồng Xoài",11.5349,106.8832],["Tân An",10.5357,106.4136],["Mỹ Tho",10.3600,106.3600],["Bến Tre",10.2434,106.3756],["Vĩnh Long",10.2537,105.9722],["Trà Vinh",9.9347,106.3453],["Cao Lãnh",10.4602,105.6329],["Long Xuyên",10.3864,105.4351],["Cần Thơ",10.0452,105.7469],["Vị Thanh",9.7845,105.4701],["Sóc Trăng",9.6025,105.9739],["Bạc Liêu",9.2941,105.7278],["Cà Mau",9.1769,105.1500],["Rạch Giá",10.0125,105.0809],["Phú Quốc",10.2270,103.9640],["Côn Đảo",8.6833,106.6083]];
const PLACES = args.includes('--all') ? ALL : SAMPLE;

// ---- Quy tắc hiển thị (đặc tả), viết lại độc lập ----
const NAMES = {0:"Trời quang",1:"Ít mây",2:"Mây rải rác",3:"Nhiều mây",45:"Có thể có sương mù",48:"Có thể có sương mù đóng băng",51:"Mưa phùn nhẹ",53:"Mưa phùn vừa",55:"Mưa phùn dày",56:"Mưa phùn đóng băng nhẹ",57:"Mưa phùn đóng băng dày",61:"Mưa nhẹ",63:"Mưa vừa",65:"Mưa to",66:"Mưa đóng băng nhẹ",67:"Mưa đóng băng mạnh",71:"Tuyết nhẹ",73:"Tuyết vừa",75:"Tuyết dày",77:"Hạt tuyết",80:"Mưa rào nhẹ",81:"Mưa rào vừa",82:"Mưa rào mạnh",85:"Mưa tuyết nhẹ",86:"Mưa tuyết mạnh",95:"Dông",96:"Dông, mưa đá nhẹ",97:"Dông mạnh",99:"Dông, mưa đá mạnh"};
const RAIN = [51,53,55,56,57,61,63,65,66,67,80,81,82], STORM = [95,96,97,99];
// Gộp phản hồi 2 mô hình (viết lại độc lập từ đặc tả ở mục 3.4.5–3.4.6 của báo cáo): ưu tiên icon_seamless, thiếu thì best_match;
// giờ mưa khi best_match ≥ 0,5 mm, ICON mưa mà best_match dông thì dông; khả năng mưa trung bình; nhiệt độ trung bình (0,1 °C);
// ngày: dông ở mô hình nào cũng giữ (cả hai thì mã nặng hơn), rồi mưa khi một mô hình ≥ 2 mm, ICON mưa ít thì "Nhiều mây";
// lượng mưa, khả năng mưa, giờ nắng dời sớm một mốc; mã thời tiết chỉ dời phần mưa (mây, sương mù là tức thời);
// khối hiện tại theo giờ đang diễn ra, nhiệt độ hiện tại = trung bình ICON 15 phút và best_match nội suy theo giờ.
function merge(d) {
  for (const g of ["hourly", "daily"]) for (const k of Object.keys(d[g] || {})) {
    const m = k.match(/^(.*)_icon_seamless$/); if (!m) continue;
    const b = d[g][m[1] + "_best_match"]; d[g][m[1]] = d[g][k].map((v, i) => v ?? b?.[i] ?? null);
    d[g + "_units"][m[1]] = d[g + "_units"][k] !== "undefined" ? d[g + "_units"][k] : d[g + "_units"][m[1] + "_best_match"];
  }
  const h = d.hourly, dy = d.daily, c = d.current, A = (g, k) => g[k + "_icon_seamless"], B = (g, k) => g[k + "_best_match"], wet = x => x >= 51;
  const avg = (a, b) => a != null && b != null ? Math.round((a + b) * 5) / 10 : a ?? b ?? null; // trung bình làm tròn 0,1
  for (const [g, keys] of [[h, ["temperature_2m", "apparent_temperature"]], [dy, ["temperature_2m_max", "temperature_2m_min", "temperature_2m_mean"]]])
    for (const k of keys) if (A(g, k) && B(g, k)) g[k] = A(g, k).map((v, i) => avg(v, B(g, k)[i]));
  h.time.forEach((_, i) => {
    const ca = A(h, "weather_code")[i], cb = B(h, "weather_code")[i];
    if ((!wet(ca) && wet(cb) && B(h, "precipitation")[i] >= 0.5) || (wet(ca) && cb >= 95 && cb > ca)) { h.weather_code[i] = cb; if (B(h, "precipitation")[i] != null) h.precipitation[i] = B(h, "precipitation")[i]; }
  });
  const pa = A(h, "precipitation_probability"), pb = B(h, "precipitation_probability");
  h.precipitation_probability = pa.map((v, i) => v != null && pb[i] != null ? Math.round((v + pb[i]) / 2) : v ?? pb[i] ?? null);
  dy.time.forEach((_, i) => {
    const ca = A(dy, "weather_code")[i], cb = B(dy, "weather_code")[i], sa = A(dy, "precipitation_sum")[i], sb = B(dy, "precipitation_sum")[i];
    if (cb >= 95 && !(ca >= cb)) { dy.weather_code[i] = cb; if (sb != null) dy.precipitation_sum[i] = sb; return; }
    if ((wet(ca) && sa >= 2) || ca >= 95) return;
    if (wet(cb) && sb >= 2) { dy.weather_code[i] = cb; if (sb != null) dy.precipitation_sum[i] = sb; } else if (wet(ca)) { dy.weather_code[i] = 3; dy.sunshine_duration[i] = null; }
  });
  for (const k of ["precipitation", "precipitation_probability", "sunshine_duration", "wind_gusts_10m"]) if (h[k]) h[k] = [...h[k].slice(1), null];
  // ô HH (giờ HH–HH+1): mưa ở mốc HH+1 nếu có; mốc HH có mã mưa (của giờ trước) thì gọi theo mây của mốc HH; còn lại giữ mã mốc HH
  const code = h.weather_code, byCloud = cl => cl == null ? 3 : cl >= 60 ? 3 : cl >= 30 ? 2 : cl >= 10 ? 1 : 0;
  h.weather_code = code.map((v, k) => wet(code[k + 1]) ? code[k + 1] : wet(v) ? byCloud(h.cloud_cover[k]) : v ?? null);
  dy.time.forEach((day, i) => { // ngày cuối thiếu đúng một giờ (mốc cuối trống sau khi dời) vẫn tính theo bảng giờ
    const all = h.time.map((t, k) => t.startsWith(day) ? h.precipitation_probability[k] : undefined).filter(v => v !== undefined), p = all.filter(v => v != null);
    if (p.length && all.length >= 23 && p.length >= all.length - 1) dy.precipitation_probability_max[i] = Math.max(...p);
  });
  const i = h.time.filter(t => t <= c.time).length - 1;
  for (const k of ["temperature_2m", "apparent_temperature"]) { // best_match nội suy tuyến tính giữa hai mốc giờ kề nhau
    const b = B(h, k), w = (Date.parse(c.time + "Z") - Date.parse(h.time[i] + "Z")) / 3600e3, bNow = b?.[i] != null && b?.[i + 1] != null ? b[i] + (b[i + 1] - b[i]) * w : b?.[i];
    if (c[k] != null && bNow != null) c[k] = avg(c[k], bNow);
  }
  // dông (≥ 95) tức thời của khối 15 phút nặng hơn ô giờ thì giữ; còn lại (kể cả sương mù) theo ô giờ đang diễn ra
  const raw = c.weather_code, hour = h.weather_code[i];
  if (!(raw >= 95 && !(hour >= raw))) c.weather_code = hour;
  c.precipitation = h.precipitation[i]; c.precipitation_probability = h.precipitation_probability[i];
  c.sky = { sunshine_duration: h.sunshine_duration[i] ?? c.sunshine_duration, interval: h.sunshine_duration[i] != null ? 3600 : c.interval, cloud_cover: h.cloud_cover[i] ?? c.cloud_cover };
  for (const k of ["uv_index", "visibility"]) if (c[k] == null) { c[k] = h[k]?.[i]; d.current_units[k] = d.hourly_units[k]; }
  return d;
}
const ratio = (s, span) => Number.isFinite(s) && span > 0 && s >= 0 && s <= span ? s / span : NaN;
function sky(code, day, r) {               // null = không áp dụng (đêm, mưa, sương…)
  if (day !== 1 || code > 3) return null;
  if (code <= 2) return "sunny";
  if (!Number.isFinite(r)) return "cloudy";
  return r >= 0.5 ? "sunny" : r >= 0.2 ? "partly" : "cloudy";
}
// Ban đêm: tên theo mây che phủ (<10% quang, <30% ít mây, <60% mây rải rác, còn lại nhiều mây) — viết lại độc lập để đối chiếu.
const nightCode = (code, day, cloud) => day === 0 && code <= 3 && Number.isFinite(cloud) ? (cloud >= 60 ? 3 : cloud >= 30 ? 2 : cloud >= 10 ? 1 : 0) : code;
function expect(code, day, r) {
  const s = sky(code, day, r);
  if (s) return { label: { sunny: "Nhiều nắng", partly: "Nắng xen mây", cloudy: "Nhiều mây" }[s], symbol: { sunny: "clear", partly: "partly-cloudy", cloudy: "cloudy" }[s], theme: s };
  const symbol = code === 0 ? "moon" : [1, 2].includes(code) ? "night-cloud" : [45, 48].includes(code) ? "fog" : [71, 73, 75, 77, 85, 86].includes(code) ? "snow"
    : STORM.includes(code) ? "storm" : [80, 81, 82].includes(code) ? (day ? "showers" : "night-rain") : RAIN.includes(code) ? (day ? "rain" : "night-rain") : day ? "cloudy" : "night-cloud";
  const theme = STORM.includes(code) ? "storm" : RAIN.includes(code) ? "rain" : code === 0 ? "sunny" : [1, 2].includes(code) ? "partly" : [3, 45, 48, 71, 73, 75, 77, 85, 86].includes(code) ? "cloudy" : "default";
  return { label: NAMES[code] || "Chưa có mô tả", symbol, theme };
}
const nf = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
const f = n => nf.format(n), r0 = n => nf.format(Math.round(n));
const uvLevel = n => n < 3 ? "Thấp" : n < 6 ? "Trung bình" : n < 8 ? "Cao" : n < 11 ? "Rất cao" : "Cực cao";
const dir = d => ["Bắc", "Đông Bắc", "Đông", "Đông Nam", "Nam", "Tây Nam", "Tây", "Tây Bắc"][Math.round(d / 45) % 8];
const airBand = v => [[50, "Tốt"], [100, "Trung bình"], [150, "Kém với nhóm nhạy cảm"], [200, "Không tốt"], [300, "Rất không tốt"], [Infinity, "Nguy hại"]].find(([l]) => v <= l)[1];

(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  const summary = []; let total = 0, bad = 0;
  for (const [name, lat, lon] of PLACES) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, timezoneId: "Asia/Ho_Chi_Minh", geolocation: { latitude: 10.2537, longitude: 105.9722 }, permissions: ["geolocation"] }); // trang bắt buộc có vị trí trước khi mở link
    const errors = []; page.on("pageerror", e => errors.push(e.message));
    let wx = null, air = null;
    page.on("response", async res => {
      const u = res.url(); if (!res.ok()) return;
      try { if (u.includes("api.open-meteo.com/v1/forecast") && new URL(u).searchParams.has("hourly")) wx = merge(await res.json()); else if (u.includes("air-quality-api")) air = await res.json(); } catch {}
    });
    await page.goto(`${BASE}?lat=${lat}&lon=${lon}&place=${encodeURIComponent(name)}`);
    await page.waitForFunction(() => document.querySelector("#weather-content")?.getAttribute("aria-busy") === "false" && /\d/.test(document.querySelector("#temperature").textContent), null, { timeout: 45000 })
      .catch(async error => { throw new Error(`${name}: trang chưa có thời tiết sau 45 giây — "${await page.locator("#weather-status").innerText().catch(() => "?")}" (${error.message.split("\n")[0]})`); });
    await page.waitForFunction(() => document.querySelectorAll(".hour-tile").length > 0, null, { timeout: 20000 });
    await page.waitForFunction(() => !/Đang lấy/.test(document.querySelector("#air-status")?.textContent || ""), null, { timeout: 20000 }).catch(() => {});
    const fails = [], ok = (cond, what, got, want) => { total++; if (!cond) { bad++; fails.push(`${what}: giao diện "${got}" ≠ dữ liệu "${want}"`); } };
    const eq = async (sel, want, what, prop = "innerText") => { const got = (await page.locator(sel).first().evaluate((el, p) => p === "href" ? el.getAttribute("href") : el[p], prop)).trim(); ok(got === want, what, got, want); };
    const c = wx.current, d = wx.daily, h = wx.hourly;

    // 1. Thời tiết hiện tại
    const cur = expect(nightCode(c.weather_code, c.is_day, c.sky.cloud_cover), c.is_day, ratio(c.sky.sunshine_duration, c.sky.interval));
    await eq("#place-name", name, "Tên địa điểm");
    await eq("#temperature", r0(c.temperature_2m), "Nhiệt độ hiện tại");
    await eq("#condition", cur.label, `Tình trạng (mã ${c.weather_code}, nắng ${Math.round(ratio(c.sky.sunshine_duration, c.sky.interval) * 100)}%)`);
    await eq("#weather-icon use", `#${cur.symbol}`, "Biểu tượng hiện tại", "href");
    ok(await page.locator("body").getAttribute("data-weather") === cur.theme, "Nền trời", await page.locator("body").getAttribute("data-weather"), cur.theme);
    await eq("#day-label", c.is_day ? "Ban ngày" : "Ban đêm", "Ngày/đêm");
    await eq("#today-range [aria-hidden]", `C:${r0(d.temperature_2m_max[0])}°  T:${r0(d.temperature_2m_min[0])}°`, "C/T hôm nay");
    await eq("#humidity", r0(c.relative_humidity_2m), "Độ ẩm");
    await eq("#wind", f(c.wind_speed_10m), "Gió");
    await eq("#feels-like", r0(c.apparent_temperature), "Cảm nhận");
    await eq("#precipitation", f(c.precipitation), "Lượng mưa");
    const [dt, tm] = c.time.split("T");
    await eq("#data-time", `Số liệu mô hình lúc ${tm.slice(0, 5)} · ${dt.slice(8)}/${dt.slice(5, 7)}/${dt.slice(0, 4)} · giờ địa phương`, "Mốc cập nhật");
    // Gợi ý theo thời tiết: đang mưa/giông thì dòng Vật dụng phải nhắc áo mưa/ô
    const items = await page.locator('#outfit-list [data-kind="items"]').innerText().catch(() => "");
    if (STORM.includes(c.weather_code) || RAIN.includes(c.weather_code)) ok(/áo mưa|ô/.test(items), "Gợi ý khi mưa/giông", items, "nhắc áo mưa/ô");

    // 2. Chỉ số mở rộng hiện tại
    const ex = async (key, want, label) => eq(`[data-extra="${key}"] .extra-value`, want, label);
    await ex("uv_index", `${f(c.uv_index)} · ${uvLevel(c.uv_index)}`, "UV");
    await ex("visibility", c.visibility < 1000 ? `${f(Math.round(c.visibility))} m` : `${f(c.visibility / 1000)} km`, "Tầm nhìn"); // dưới 1 km ghi mét
    await ex("cloud_cover", `${f(c.cloud_cover)} %`, "Mây che phủ");
    await eq('[data-extra="cloud_cover"] .metric-note', `Số liệu lúc ${c.time.slice(11, 16)}`, "Mây che phủ: thời điểm số liệu");
    await ex("surface_pressure", `${f(c.surface_pressure)} hPa`, "Áp suất");
    await ex("wind_direction_10m", `${dir(c.wind_direction_10m)} · ${f(c.wind_direction_10m)}°`, "Hướng gió");
    await ex("wind_gusts_10m", `${f(c.wind_gusts_10m)} km/h`, "Gió giật");
    await eq("#sunrise-time", d.sunrise[0].slice(11), "Mặt trời mọc");
    await eq("#sunset-time", d.sunset[0].slice(11), "Mặt trời lặn");
    const mins = Math.round(d.daylight_duration[0] / 60);
    await eq("#sun-duration", `Ban ngày kéo dài ${Math.floor(mins / 60)} giờ ${mins % 60} phút`, "Độ dài ban ngày");

    // 3. Không khí
    if (air?.current) {
      for (const k of ["us_aqi", "pm2_5", "pm10", "nitrogen_dioxide", "ozone"]) await eq(`#air-${k}`, f(air.current[k]), `Không khí ${k}`);
      await eq("#air-band", airBand(air.current.us_aqi), "Mức AQI");
    } else ok(false, "Không khí", "không bắt được phản hồi", "có dữ liệu");

    // 4. 24 giờ tới: từng ô khớp đúng giờ trong JSON
    const tiles = await page.locator(".hour-tile").evaluateAll(els => els.map(e => ({ time: e.dataset.time, t: e.querySelector(".hour-time").innerText, temp: e.querySelector(".hour-main-value").innerText, unit: e.querySelector(".hour-unit").innerText, icon: e.querySelector("use")?.getAttribute("href") })));
    const wantTimes = h.time.filter(t => t.slice(0, 13) >= c.time.slice(0, 13)).slice(0, 24); // ô đầu là giờ đang diễn ra ("Bây giờ")
    ok(tiles.length === 24 && tiles[0].time === wantTimes[0] && tiles.at(-1).time === wantTimes.at(-1), "Dải 24 giờ", `${tiles.length} ô ${tiles[0]?.time}→${tiles.at(-1)?.time}`, `24 ô ${wantTimes[0]}→${wantTimes.at(-1)}`);
    for (const tile of tiles) {
      const i = h.time.indexOf(tile.time), e = expect(nightCode(h.weather_code[i], h.is_day[i], h.cloud_cover?.[i]), h.is_day[i], ratio(h.sunshine_duration[i], 3600));
      ok(tile.temp === `${f(h.temperature_2m[i])}°`, `Giờ ${tile.time.slice(11)} nhiệt độ`, tile.temp, `${f(h.temperature_2m[i])}°`);
      ok(tile.unit === `${f(h.precipitation_probability[i])}%`, `Giờ ${tile.time.slice(11)} khả năng mưa`, tile.unit, `${f(h.precipitation_probability[i])}%`);
      ok(tile.icon === `#${e.symbol}`, `Giờ ${tile.time.slice(11)} biểu tượng (mã ${h.weather_code[i]})`, tile.icon, `#${e.symbol}`);
    }

    // 5. Danh sách 7 ngày
    const days = await page.locator(".forecast-day").evaluateAll(els => els.map(e => ({ date: e.querySelector(".forecast-date").innerText, cond: e.querySelector(".forecast-condition").innerText, icon: e.querySelector(".forecast-icon use").getAttribute("href"), aria: e.querySelector(".forecast-icon").getAttribute("aria-label"), hi: e.querySelector(".forecast-temperature span:not(.low)").innerText, lo: e.querySelector(".forecast-temperature .low").innerText })));
    ok(days.length === 7, "Số ngày dự báo", days.length, 7);
    days.forEach((day, i) => {
      const e = expect(d.weather_code[i], 1, ratio(d.sunshine_duration[i], d.daylight_duration[i])), tag = `Ngày ${d.time[i].slice(8)}/${d.time[i].slice(5, 7)}`;
      ok(day.date === `${d.time[i].slice(8)}/${d.time[i].slice(5, 7)}`, `${tag} ngày`, day.date, d.time[i]);
      ok(day.cond === e.label && day.aria === e.label, `${tag} tình trạng (mã ${d.weather_code[i]}, nắng ${Math.round(ratio(d.sunshine_duration[i], d.daylight_duration[i]) * 100)}%)`, day.cond, e.label);
      ok(day.icon === `#${e.symbol}`, `${tag} biểu tượng`, day.icon, `#${e.symbol}`);
      ok(day.hi === `${r0(d.temperature_2m_max[i])}°` && day.lo === `${r0(d.temperature_2m_min[i])}°`, `${tag} cao/thấp`, `${day.hi}/${day.lo}`, `${r0(d.temperature_2m_max[i])}°/${r0(d.temperature_2m_min[i])}°`);
    });

    // 6. Xem từng ngày khác (1–6)
    for (let i = 1; i < 7; i++) {
      await page.locator("#weather-date").selectOption(d.time[i]);
      const e = expect(d.weather_code[i], 1, ratio(d.sunshine_duration[i], d.daylight_duration[i])), tag = `Xem ngày ${d.time[i].slice(8)}/${d.time[i].slice(5, 7)}`;
      await eq("#daily-high", `${r0(d.temperature_2m_max[i])}°`, `${tag} nhiệt độ chính`);
      await eq("#daily-hilo [aria-hidden]", `C:${r0(d.temperature_2m_max[i])}°  T:${r0(d.temperature_2m_min[i])}°`, `${tag} C/T`);
      const nightWord = { "Nhiều nắng": "Trời quang", "Nắng xen mây": "Ít mây" }; // xem ngày khác lúc trời tối: không nói "nắng" dưới nền đêm
      await eq("#daily-condition", c.is_day === 0 ? nightWord[e.label] || e.label : e.label, `${tag} tình trạng`);
      await eq("#daily-icon use", `#${e.symbol}`, `${tag} biểu tượng`, "href");
      ok(await page.locator("body").getAttribute("data-weather") === e.theme, `${tag} nền trời`, await page.locator("body").getAttribute("data-weather"), e.theme);
      await eq('[data-metric="precipitation_probability_max"] .daily-value', `${f(d.precipitation_probability_max[i])} %`, `${tag} xác suất mưa`);
      await eq('[data-metric="wind_speed_10m_max"] .daily-value', `${f(d.wind_speed_10m_max[i])} km/h`, `${tag} gió`);
      await eq('[data-metric="precipitation_sum"] .daily-value', `${f(d.precipitation_sum[i])} mm`, `${tag} lượng mưa`);
      await eq('[data-metric="uv_index_max"] .daily-value', f(d.uv_index_max[i]), `${tag} UV`);
      await eq("#sunrise-time", d.sunrise[i].slice(11), `${tag} mặt trời mọc`);
    }
    await page.locator("#weather-date").selectOption("");
    ok(errors.length === 0, "Lỗi JavaScript", errors.join(" | "), "không có");
    summary.push({ name, current: `${c.time.slice(11)} mã ${c.weather_code} nắng ${Math.round(ratio(c.sky.sunshine_duration, c.sky.interval) * 100) || 0}% → ${cur.label}`, fails });
    console.log(`… ${name}: ${fails.length} lệch`); // tiến độ, vì 12 địa điểm chạy vài phút
    await page.close();
  }
  await browser.close();
  for (const s of summary) { console.log(`${s.fails.length ? "✗" : "✓"} ${s.name} (${s.current})`); s.fails.forEach(x => console.log("    - " + x)); }
  console.log(`\nĐã đối chiếu ${total} giá trị ở ${PLACES.length} địa điểm: ${total - bad} khớp, ${bad} lệch.`);
  process.exitCode = bad ? 1 : 0;
})();
