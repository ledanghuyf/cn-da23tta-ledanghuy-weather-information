// So nhiệt độ của icon_seamless, best_match và trung bình hai mô hình với quan trắc METAR (cùng các sân bay như scripts/so-quy-tac.cjs).
// Dùng: node scripts/so-nhiet-do.cjs [ngày đầu] [ngày cuối]   (chạy riêng hai giai đoạn; chỉ đổi cách tính khi tốt hơn ở cả hai)
// Theo giờ: nhiệt độ ở mốc t là giá trị tức thời, so với bản tin METAR gần t nhất trong ±30 phút, cả 24 giờ (như so-mo-hinh.cjs).
// Theo ngày: cao nhất, thấp nhất của mô hình so với giá trị lớn nhất, nhỏ nhất của các bản tin trong ngày (giờ địa phương),
// chỉ tính ngày có từ 40 bản tin trở lên. Chỉ số: MAE (trung bình |dự báo − quan trắc|) và độ lệch (trung bình dự báo − quan trắc).
"use strict";
const STATIONS = [["VVCT", 10.085, 105.712], ["VVTS", 10.819, 106.652], ["VVPQ", 10.171, 103.991], ["VVDN", 16.044, 108.199],
  ["VVNB", 21.221, 105.807], ["VVCI", 20.819, 106.725], ["VVPB", 16.401, 107.703], ["VVCR", 11.998, 109.219], ["VVDL", 11.750, 108.367]];
const OFFSET = 7;
const [start = "2026-11-27", end = "2026-12-11"] = process.argv.slice(2);
const get = async (url, kind) => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); return kind === "t" ? r.text() : r.json(); };
const WAYS = { "ICON (hiện tại)": (i, b) => i, "best_match": (i, b) => b, "Trung bình hai mô hình": (i, b) => (i + b) / 2 };
const acc = () => Object.fromEntries(Object.keys(WAYS).map(k => [k, { n: 0, abs: 0, bias: 0 }]));
const add = (r, f, o) => { r.n++; r.abs += Math.abs(f - o); r.bias += f - o; };
const show = (title, r) => { console.log(title); for (const [k, v] of Object.entries(r)) console.log(`  ${k} | MAE ${(v.abs / v.n).toFixed(2)} °C | độ lệch ${(v.bias / v.n >= 0 ? "+" : "") + (v.bias / v.n).toFixed(2)} °C | ${v.n}`); };

(async () => {
  const s = new Date(start + "T00:00Z"); s.setUTCDate(s.getUTCDate() - 1);
  const e = new Date(end + "T00:00Z"); e.setUTCDate(e.getUTCDate() + 1);
  const iem = new URL("https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py");
  STATIONS.forEach(([id]) => iem.searchParams.append("station", id));
  for (const [k, v] of Object.entries({ year1: s.getUTCFullYear(), month1: s.getUTCMonth() + 1, day1: s.getUTCDate(), hour1: 17,
    year2: e.getUTCFullYear(), month2: e.getUTCMonth() + 1, day2: e.getUTCDate(), tz: "Etc/UTC", format: "onlycomma", latlon: "no",
    missing: "M", trace: "T", direct: "no", data: "tmpc" })) iem.searchParams.set(k, v);
  ["3", "4"].forEach(t => iem.searchParams.append("report_type", t));
  const obs = {}; // trạm → [[thời điểm UTC ms, °C]]
  for (const line of (await get(iem, "t")).trim().split("\n").slice(1)) {
    const [st, valid, tmpc] = line.split(",");
    if (tmpc !== "M") (obs[st] ??= []).push([new Date(valid.replace(" ", "T") + ":00Z").getTime(), +tmpc]);
  }
  const hourly = acc(), dmax = acc(), dmin = acc(), south = acc();
  for (const [id, lat, lon] of STATIONS) {
    const o = obs[id]; if (!o) continue;
    const url = new URL("https://historical-forecast-api.open-meteo.com/v1/forecast");
    url.search = new URLSearchParams({ latitude: lat, longitude: lon, start_date: start, end_date: end, hourly: "temperature_2m",
      daily: "temperature_2m_max,temperature_2m_min", models: "icon_seamless,best_match", timezone: "Asia/Bangkok" });
    const { hourly: h, daily: d } = await get(url);
    h.time.forEach((t, k) => {
      const i = h.temperature_2m_icon_seamless[k], b = h.temperature_2m_best_match[k];
      if (i == null || b == null) return;
      const at = new Date(t + ":00Z").getTime() - OFFSET * 3600e3; // giờ địa phương → UTC
      const near = o.filter(([x]) => Math.abs(x - at) <= 30 * 60e3).sort((p, q) => Math.abs(p[0] - at) - Math.abs(q[0] - at))[0];
      if (!near) return;
      for (const [w, f] of Object.entries(WAYS)) { add(hourly[w], f(i, b), near[1]); if (["VVCT", "VVTS", "VVPQ"].includes(id)) add(south[w], f(i, b), near[1]); }
    });
    d.time.forEach((day, k) => {
      const t0 = new Date(day + "T00:00Z").getTime() - OFFSET * 3600e3, vals = o.filter(([x]) => x >= t0 && x < t0 + 864e5).map(([, v]) => v);
      if (vals.length < 40) return;
      const [hi, lo] = [Math.max(...vals), Math.min(...vals)];
      const [ia, ba, ib, bb] = [d.temperature_2m_max_icon_seamless[k], d.temperature_2m_max_best_match[k], d.temperature_2m_min_icon_seamless[k], d.temperature_2m_min_best_match[k]];
      if ([ia, ba, ib, bb].some(v => v == null)) return;
      for (const [w, f] of Object.entries(WAYS)) { add(dmax[w], f(ia, ba), hi); add(dmin[w], f(ib, bb), lo); }
    });
  }
  console.log(`Giai đoạn ${start} → ${end}, ${STATIONS.length} sân bay (METAR, kho Iowa Environmental Mesonet)`);
  show("Nhiệt độ theo giờ (cả 24 giờ) | cách tính | MAE | độ lệch | số giờ", hourly);
  show("Riêng ba sân bay phía Nam (Cần Thơ, Tân Sơn Nhất, Phú Quốc)", south);
  show("Cao nhất trong ngày | số ngày-trạm", dmax);
  show("Thấp nhất trong ngày | số ngày-trạm", dmin);
})().catch(e => { console.error(e.message); process.exitCode = 1; });
