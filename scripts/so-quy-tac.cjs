// So các quy tắc kết hợp hai mô hình (icon_seamless, best_match) để quyết định trang ghi "mưa" hay "không mưa", với quan trắc METAR.
// Dùng: node scripts/so-quy-tac.cjs [ngày đầu] [ngày cuối]   (chạy riêng hai giai đoạn để chọn quy tắc ở giai đoạn này, kiểm ở giai đoạn kia)
// Dữ liệu và cách căn giờ giống scripts/so-mo-hinh.cjs: dự báo từ Historical Forecast API; mã thời tiết, lượng mưa ở mốc t mô tả giờ (t-1, t]
// nên so với các bản tin METAR trong giờ địa phương t-1; trạm có mưa khi bản tin có RA, DZ, SH, GR, GS (bỏ VC). Giờ ban ngày 06–17.
// "Sai nặng": trạm có mưa mà trang ghi "Nhiều nắng" (ban ngày mã 0–2, hoặc mã 3 mà nắng ≥ 50 % giờ), đúng quy tắc gọi tên của trang.
"use strict";
const STATIONS = [["VVCT", 10.085, 105.712], ["VVTS", 10.819, 106.652], ["VVPQ", 10.171, 103.991], ["VVDN", 16.044, 108.199],
  ["VVNB", 21.221, 105.807], ["VVCI", 20.819, 106.725], ["VVPB", 16.401, 107.703], ["VVCR", 11.998, 109.219], ["VVBM", 12.668, 108.120],
  ["VVDL", 11.750, 108.367], ["VVCA", 15.403, 108.706], ["VVVH", 18.738, 105.671], ["VVTH", 13.050, 109.334], ["VVPC", 13.955, 109.042],
  ["VVCM", 9.177, 105.178], ["VVRG", 9.958, 105.132], ["VVCS", 8.732, 106.633], ["VVDH", 17.515, 106.591], ["VVPK", 14.004, 108.017]];
const OFFSET = 7;
const [start = "2026-11-27", end = "2026-12-11"] = process.argv.slice(2);
const isRain = wx => wx.split(" ").some(t => !t.startsWith("VC") && /(RA|DZ|SH|GR|GS)/.test(t));
const get = async (url, kind) => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); return kind === "t" ? r.text() : r.json(); };
const local = utc => new Date(new Date(utc.replace(" ", "T") + ":00Z").getTime() + OFFSET * 3600e3);
const key = d => d.toISOString().slice(0, 13);
const sunnyLabel = (code, sun) => [0, 1, 2].includes(code) || (code === 3 && sun >= 1800); // quy tắc gọi tên ban ngày của trang

// Mỗi quy tắc trả "rain" | "maybe" | "dry"; i = ICON, b = best_match: { code, mm, p }
const RULES = {
  "Chỉ ICON (hiện tại)": (i) => i.code >= 51 ? "rain" : "dry",
  "Chỉ best_match": (i, b) => b.code >= 51 ? "rain" : "dry",
  "Một trong hai": (i, b) => i.code >= 51 || b.code >= 51 ? "rain" : "dry",
  "Cả hai": (i, b) => i.code >= 51 && b.code >= 51 ? "rain" : "dry",
  "ICON hoặc best ≥ 0,2 mm": (i, b) => i.code >= 51 || (b.code >= 51 && b.mm >= 0.2) ? "rain" : "dry",
  "ICON hoặc best ≥ 0,5 mm": (i, b) => i.code >= 51 || (b.code >= 51 && b.mm >= 0.5) ? "rain" : "dry",
  "ICON hoặc best ≥ 1 mm": (i, b) => i.code >= 51 || (b.code >= 51 && b.mm >= 1) ? "rain" : "dry",
  "ICON ≥ 0,3 mm hoặc best ≥ 0,3 mm": (i, b) => (i.code >= 51 && i.mm >= 0.3) || (b.code >= 51 && b.mm >= 0.3) ? "rain" : "dry",
  "ICON ≥ 0,5 mm hoặc best ≥ 0,5 mm": (i, b) => (i.code >= 51 && i.mm >= 0.5) || (b.code >= 51 && b.mm >= 0.5) ? "rain" : "dry",
  "ICON; bất đồng → có thể mưa": (i, b) => i.code >= 51 ? "rain" : b.code >= 51 ? "maybe" : "dry",
};

(async () => {
  const s = new Date(start + "T00:00Z"); s.setUTCDate(s.getUTCDate() - 1);
  const e = new Date(end + "T00:00Z"); e.setUTCDate(e.getUTCDate() + 1);
  const iem = new URL("https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py");
  STATIONS.forEach(([id]) => iem.searchParams.append("station", id));
  for (const [k, v] of Object.entries({ year1: s.getUTCFullYear(), month1: s.getUTCMonth() + 1, day1: s.getUTCDate(), hour1: 17,
    year2: e.getUTCFullYear(), month2: e.getUTCMonth() + 1, day2: e.getUTCDate(), tz: "Etc/UTC", format: "onlycomma", latlon: "no",
    missing: "M", trace: "T", direct: "no" })) iem.searchParams.set(k, v);
  ["wxcodes", "skyc1", "skyc2", "skyc3", "skyc4"].forEach(d => iem.searchParams.append("data", d));
  ["3", "4"].forEach(t => iem.searchParams.append("report_type", t));
  const rainHour = {}, cloudHour = {}; // cloudHour: [số bản tin có BKN/OVC, tổng số bản tin] trong giờ
  for (const line of (await get(iem, "t")).trim().split("\n").slice(1)) {
    const [st, valid, wx, ...sky] = line.split(",");
    const h = key(local(valid));
    const c = ((cloudHour[st] ??= {})[h] ??= [0, 0]); c[1]++; if (sky.some(x => x === "BKN" || x === "OVC" || x === "VV ")) c[0]++;
    (rainHour[st] ??= {})[h] = (rainHour[st][h] || false) || (wx !== "M" && isRain(wx));
  }
  const res = Object.fromEntries(Object.keys(RULES).map(n => [n, { hit: 0, fa: 0, miss: 0, cn: 0, maybeRain: 0, maybeDry: 0, sunnyRain: 0, sunny: 0 }]));
  let hours = 0, rainy = 0; const used = [];
  const lab = { sunny: [0, 0, 0], relabel: [0, 0, 0], keep: [0, 0, 0] }; // [số giờ, giờ có mưa, giờ BKN/OVC phần lớn] (chỉ giờ không mưa theo quy tắc ≥0,5 mm)
  for (const [id, lat, lon] of STATIONS) {
    if (!rainHour[id]) continue;
    const url = new URL("https://historical-forecast-api.open-meteo.com/v1/forecast");
    url.search = new URLSearchParams({ latitude: lat, longitude: lon, start_date: start, end_date: end,
      hourly: "weather_code,precipitation,sunshine_duration,precipitation_probability", models: "icon_seamless,best_match", timezone: "Asia/Bangkok", daily: "weather_code,precipitation_sum" });
    const all = await get(url), f = all.hourly, dly = all.daily; let n = 0;
    // Thẻ theo ngày: ngày có mưa nếu trạm ghi mưa ở giờ 06–17
    dly.time.forEach((day, k) => {
      const hs = Array.from({ length: 12 }, (_, j) => `${day}T${String(6 + j).padStart(2, "0")}`);
      if (hs.filter(h => rainHour[id][h] !== undefined).length < 10) return;
      const ic = dly.weather_code_icon_seamless[k], bc = dly.weather_code_best_match[k], bs = dly.precipitation_sum_best_match[k] ?? 0;
      if (ic == null || bc == null) return;
      DAYS.push({ ic, bc, bs, is: dly.precipitation_sum_icon_seamless[k] ?? 0, rain: hs.some(h => rainHour[id][h]) });
    });
    // Lời nhắc mang ô: cửa sổ 4 giờ (giờ này + 3 giờ tới) lúc người dùng xem trang ở giờ k, căn như trang (model-merge.js dời
    // một mốc): giờ h = (h, h+1] là mốc dự báo h+1, so với các bản tin METAR trong giờ địa phương h. Quan trắc: giờ k..k+3;
    // dự báo: mốc k+1..k+4.
    for (let k = 0; k + 4 < f.time.length; k++) {
      const hr = +f.time[k].slice(11, 13); if (hr < 6 || hr > 18) continue;
      const span = [0, 1, 2, 3].map(j => f.time[k + j].slice(0, 13)), at = j => k + 1 + j;
      if (span.some(h => rainHour[id][h] === undefined)) continue;
      const pi = span.map((_, j) => f.precipitation_probability_icon_seamless[at(j)]), pb = span.map((_, j) => f.precipitation_probability_best_match[at(j)]);
      if (pi.some((v, j) => v == null && pb[j] == null)) continue; // thiếu cả hai mô hình thì bỏ
      // khả năng mưa như trang (model-merge.js): trung bình hai mô hình làm tròn đến 1 %, thiếu một bên thì lấy bên còn lại
      const pm = pi.map((v, j) => v != null && pb[j] != null ? Math.round((v + pb[j]) / 2) : v ?? pb[j]);
      const mmB = Math.max(...span.map((_, j) => (f.weather_code_best_match[at(j)] >= 51 ? f.precipitation_best_match[at(j)] ?? 0 : 0)));
      UMB.push({ i: Math.max(...pi.map(v => v ?? 0)), b: Math.max(...pb.map(v => v ?? 0)), mx: Math.max(...pi.map((v, j) => Math.max(v ?? 0, pb[j] ?? 0))), mean: Math.max(...pm), mmB, ruleRain: span.some((_, j) => f.weather_code_icon_seamless[at(j)] >= 51 || (f.weather_code_best_match[at(j)] >= 51 && (f.precipitation_best_match[at(j)] ?? 0) >= 0.5)), rain: span.some(h => rainHour[id][h]) });
    }
    f.time.forEach((t, k) => {
      const hour = +t.slice(11, 13); if (hour < 7 || hour > 18) return;
      const prev = new Date(t + ":00Z"); prev.setUTCHours(prev.getUTCHours() - 1);
      const obs = rainHour[id][key(prev)];
      const m = s => ({ code: f[`weather_code_${s}`][k], mm: f[`precipitation_${s}`][k] ?? 0, sun: f[`sunshine_duration_${s}`][k] });
      const i = m("icon_seamless"), b = m("best_match");
      if (obs === undefined || i.code === null || b.code === null) return;
      hours++; n++; if (obs) rainy++;
      const ch = cloudHour[id]?.[key(prev)], cloudy = ch ? ch[0] * 2 > ch[1] : false;
      const rainRule = i.code >= 51 || (b.code >= 51 && b.mm >= 0.5);
      if (!rainRule && sunnyLabel(i.code, i.sun)) {
        const t = b.code >= 51 ? lab.relabel : lab.keep;
        for (const x of [t, lab.sunny]) { x[0]++; if (obs) x[1]++; if (cloudy) x[2]++; }
      }
      for (const [name, rule] of Object.entries(RULES)) {
        const r = res[name], v = rule(i, b);
        if (v === "maybe") { obs ? r.maybeRain++ : r.maybeDry++; continue; }
        const fc = v === "rain";
        if (fc && obs) r.hit++; else if (fc) r.fa++; else if (obs) r.miss++; else r.cn++;
        // "Nhiều nắng" chỉ hiện khi trang ghi không mưa; tên lấy theo ICON (mô hình gọi tên của trang)
        if (!fc && sunnyLabel(i.code, i.sun)) { r.sunny++; if (obs) r.sunnyRain++; }
      }
    });
    if (n) used.push(`${id} ${n}`);
  }
  console.log(`Giai đoạn ${start} → ${end}, giờ ban ngày 06–17; ${hours} giờ có đủ số liệu, ${rainy} giờ trạm có mưa (${(100 * rainy / hours).toFixed(1)} %)`);
  console.log(`Trạm dùng (số giờ): ${used.join(", ")}`);
  console.log("Quy tắc | trúng / nhầm / sót | POD | FAR | CSI | PSS | 'có thể mưa' (mưa/khô) | giờ mưa mà ghi 'Nhiều nắng' / số giờ ghi 'Nhiều nắng'");
  for (const [name, r] of Object.entries(RESULTS = res)) {
    const pod = r.hit / (r.hit + r.miss), far = r.fa / (r.hit + r.fa || 1), csi = r.hit / (r.hit + r.miss + r.fa), pss = pod - r.fa / (r.fa + r.cn);
    const mb = r.maybeRain + r.maybeDry ? `${r.maybeRain}/${r.maybeDry}` : "–";
    console.log(`${name} | ${r.hit} / ${r.fa} / ${r.miss} | ${pod.toFixed(2)} | ${far.toFixed(2)} | ${csi.toFixed(2)} | ${pss.toFixed(2)} | ${mb} | ${r.sunnyRain} / ${r.sunny}`);
  }
  console.log(`
Nhắc mang ô (cửa sổ 4 giờ, ${UMB.length} cửa sổ, ${UMB.filter(u => u.rain).length} có mưa): cách tính | ngưỡng | trúng/nhầm/sót | POD FAR CSI PSS`);
  const WAYS = { "ICON (hiện tại)": u => u.i, "best_match": u => u.b, "lớn hơn của hai": u => u.mx, "trung bình hai": u => u.mean };
  const score = warn => { let h = 0, fa = 0, m = 0, cn = 0; for (const u of UMB) { const w = warn(u); if (w && u.rain) h++; else if (w) fa++; else if (u.rain) m++; else cn++; }
    const pod = h / (h + m), far = fa / (h + fa || 1); return `${h}/${fa}/${m} | ${pod.toFixed(2)} ${far.toFixed(2)} ${(h / (h + m + fa)).toFixed(2)} ${(pod - fa / (fa + cn)).toFixed(2)}`; };
  for (const [name, f] of Object.entries(WAYS)) for (const t of [20, 30, 40, 50]) console.log(`${name} | ${t} % | ${score(u => f(u) >= t)}`);
  for (const t of [30, 40, 50]) console.log(`trung bình ≥ ${t} % hoặc có giờ mưa theo quy tắc giờ | ${t} % | ${score(u => u.mean >= t || u.ruleRain)}`);
  for (const t of [20, 30, 40]) console.log(`ICON ≥ ${t} % hoặc best có giờ ≥ 0,5 mm | ${t} % | ${score(u => u.i >= t || u.mmB >= 0.5)}`);
  const dscore = warn => { let h = 0, fa = 0, m = 0, cn = 0; for (const u of DAYS) { const w = warn(u); if (w && u.rain) h++; else if (w) fa++; else if (u.rain) m++; else cn++; }
    const pod = h / (h + m), far = fa / (h + fa || 1); return `${h}/${fa}/${m}/${cn} | ${pod.toFixed(2)} ${far.toFixed(2)} ${(h / (h + m + fa)).toFixed(2)} ${(pod - fa / (fa + cn)).toFixed(2)}`; };
  console.log(`
Thẻ theo ngày (${DAYS.length} ngày-trạm, ${DAYS.filter(d => d.rain).length} ngày có mưa ban ngày): quy tắc | trúng/nhầm/sót/đúng-khô | POD FAR CSI PSS`);
  console.log(`ICON (hiện tại) | ${dscore(u => u.ic >= 51)}`); console.log(`best_match | ${dscore(u => u.bc >= 51)}`);
  for (const x of [1, 2, 5]) console.log(`ICON hoặc best tổng ≥ ${x} mm | ${dscore(u => u.ic >= 51 || (u.bc >= 51 && u.bs >= x))}`);
  for (const x of [1, 2]) console.log(`ICON tổng ≥ ${x} mm hoặc best tổng ≥ ${x} mm | ${dscore(u => (u.ic >= 51 && u.is >= x) || (u.bc >= 51 && u.bs >= x))}`);
  console.log(`Đang dùng: một mô hình ≥ 2 mm, hoặc dông ở một mô hình | ${dscore(u => (u.ic >= 51 && u.is >= 2) || (u.bc >= 51 && u.bs >= 2) || u.ic >= 95 || u.bc >= 95)}`);
  const pc = (a, b) => `${a} (${(100 * a / (b || 1)).toFixed(0)} %)`;
  console.log(`
Nhãn ban ngày khi quy tắc ≥0,5 mm nói không mưa và ICON gọi "Nhiều nắng": ${lab.sunny[0]} giờ; mưa ${pc(lab.sunny[1], lab.sunny[0])}, BKN/OVC ${pc(lab.sunny[2], lab.sunny[0])}`);
  console.log(`  trong đó best_match báo mưa nhỏ (đề xuất đổi thành "Nhiều mây"): ${lab.relabel[0]} giờ; mưa ${pc(lab.relabel[1], lab.relabel[0])}, BKN/OVC ${pc(lab.relabel[2], lab.relabel[0])}`);
  console.log(`  còn lại giữ "Nhiều nắng": ${lab.keep[0]} giờ; mưa ${pc(lab.keep[1], lab.keep[0])}, BKN/OVC ${pc(lab.keep[2], lab.keep[0])}`);
})().catch(e => { console.error(e.message); process.exitCode = 1; });
var RESULTS; var UMB = [], DAYS = [];
