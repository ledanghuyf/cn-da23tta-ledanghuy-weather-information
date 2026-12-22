// So hai mô hình Open-Meteo (icon_seamless, best_match) với quan trắc METAR của 5 sân bay, giờ ban ngày 06–18 giờ địa phương.
// Dùng: node scripts/so-mo-hinh.cjs [ngày đầu] [ngày cuối]  (mặc định 2026-11-27 2026-12-11)
// Dự báo: Historical Forecast API (chuỗi dự báo đã lưu). Quan trắc: kho Iowa Environmental Mesonet, bản tin METAR thường và đặc biệt.
// Căn thời gian: weather_code ở mốc t mô tả giờ (t-1, t] nên so với các bản tin METAR trong giờ địa phương t-1;
// nhiệt độ ở mốc t là giá trị tức thời nên so với bản tin METAR gần t nhất trong ±30 phút.
// Chỉ số: (1) báo mưa theo giờ: mô hình báo mưa khi weather_code ≥ 51 (mưa phùn, mưa, mưa rào, dông); trạm có mưa khi có mã
// RA, DZ, SH, GR, GS (bỏ VC: mưa vùng lân cận). Tính trúng, nhắc nhầm, bỏ sót, tỉ lệ giờ phân loại đúng.
// (2) MAE nhiệt độ: trung bình |dự báo − quan trắc| (°C).
"use strict";
const STATIONS = [["VVCT", "Cần Thơ", 10.085, 105.712], ["VVTS", "Tân Sơn Nhất", 10.819, 106.652], ["VVPQ", "Phú Quốc", 10.171, 103.991],
  ["VVDN", "Đà Nẵng", 16.044, 108.199], ["VVNB", "Nội Bài", 21.221, 105.807]];
const OFFSET = 7;
const [start = "2026-11-27", end = "2026-12-11"] = process.argv.slice(2);
const isRain = wx => wx.split(" ").some(t => !t.startsWith("VC") && /(RA|DZ|SH|GR|GS)/.test(t));
const get = async (url, kind) => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); return kind === "t" ? r.text() : r.json(); };
const local = utc => new Date(new Date(utc.replace(" ", "T") + ":00Z").getTime() + OFFSET * 3600e3); // Date có giờ "địa phương" trong trường UTC
const key = d => d.toISOString().slice(0, 13);

(async () => {
  // Lấy từ 17:00 UTC ngày trước ngày đầu (= 00:00 giờ Việt Nam) để giờ 06 của ngày đầu không bị thiếu
  const s = new Date(start + "T00:00Z"); s.setUTCDate(s.getUTCDate() - 1);
  const e = new Date(end + "T00:00Z"); e.setUTCDate(e.getUTCDate() + 1);
  const iem = new URL("https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py");
  STATIONS.forEach(([id]) => iem.searchParams.append("station", id));
  for (const [k, v] of Object.entries({ year1: s.getUTCFullYear(), month1: s.getUTCMonth() + 1, day1: s.getUTCDate(), hour1: 17,
    year2: e.getUTCFullYear(), month2: e.getUTCMonth() + 1, day2: e.getUTCDate(), tz: "Etc/UTC", format: "onlycomma", latlon: "no",
    missing: "M", trace: "T", direct: "no" })) iem.searchParams.set(k, v);
  ["tmpc", "wxcodes"].forEach(d => iem.searchParams.append("data", d));
  ["3", "4"].forEach(t => iem.searchParams.append("report_type", t));
  const rainHour = {}, temps = {};
  for (const line of (await get(iem, "t")).trim().split("\n").slice(1)) {
    const [st, valid, tmpc, wx] = line.split(",");
    const d = local(valid), h = key(d);
    (rainHour[st] ??= {})[h] = (rainHour[st][h] || false) || (wx !== "M" && isRain(wx));
    if (tmpc !== "M") (temps[st] ??= []).push([d.getTime(), +tmpc]);
  }
  const res = {};
  for (const [id, name, lat, lon] of STATIONS) {
    const url = new URL("https://historical-forecast-api.open-meteo.com/v1/forecast");
    url.search = new URLSearchParams({ latitude: lat, longitude: lon, start_date: start, end_date: end, hourly: "temperature_2m,weather_code",
      models: "icon_seamless,best_match", timezone: "Asia/Bangkok" });
    const f = (await get(url)).hourly;
    for (const m of ["icon_seamless", "best_match"]) {
      const r = (res[m] ??= { n: 0, ok: 0, hit: 0, fa: 0, miss: 0, tn: 0, tErr: 0, per: {} });
      const p = (r.per[name] ??= { n: 0, ok: 0, tn: 0, tErr: 0 });
      f.time.forEach((t, i) => {
        const hour = +t.slice(11, 13); if (hour < 7 || hour > 18) return; // mốc 07..18 mô tả các giờ 06..17
        const code = f[`weather_code_${m}`][i], temp = f[`temperature_2m_${m}`][i];
        const prev = new Date(t + ":00Z"); prev.setUTCHours(prev.getUTCHours() - 1);
        const obs = rainHour[id]?.[key(prev)];
        if (code !== null && obs !== undefined) {
          const fc = code >= 51; r.n++; p.n++;
          if (fc === obs) { r.ok++; p.ok++; }
          if (fc && obs) r.hit++; else if (fc) r.fa++; else if (obs) r.miss++;
        }
        const at = new Date(t + ":00Z").getTime(), near = (temps[id] || []).filter(([x]) => Math.abs(x - at) <= 30 * 60e3)
          .sort((a, b) => Math.abs(a[0] - at) - Math.abs(b[0] - at))[0];
        if (temp !== null && near) { r.tn++; p.tn++; r.tErr += Math.abs(temp - near[1]); p.tErr += Math.abs(temp - near[1]); }
      });
    }
  }
  console.log(`Giai đoạn ${start} đến ${end}, giờ ban ngày 06–17 (mốc 07–18), 5 sân bay`);
  for (const [m, r] of Object.entries(res)) {
    console.log(`\n${m}: ${r.n} giờ có cả dự báo và quan trắc mưa; phân loại đúng ${r.ok} (${(100 * r.ok / r.n).toFixed(1)} %); ` +
      `trúng ${r.hit}, nhắc nhầm ${r.fa}, bỏ sót ${r.miss}; MAE nhiệt độ ${(r.tErr / r.tn).toFixed(2)} °C trên ${r.tn} giờ`);
    for (const [name, p] of Object.entries(r.per)) console.log(`  ${name}: đúng ${p.ok}/${p.n} (${(100 * p.ok / p.n).toFixed(1)} %), MAE ${(p.tErr / p.tn).toFixed(2)} °C (${p.tn} giờ)`);
  }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
