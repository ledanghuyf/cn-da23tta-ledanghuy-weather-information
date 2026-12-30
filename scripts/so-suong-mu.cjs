// So mã sương mù (45, 48) của hai mô hình với quan trắc METAR. Dùng: node scripts/so-suong-mu.cjs [ngày đầu] [ngày cuối]
// Dự báo từ Historical Forecast API (mã thời tiết theo giờ, giá trị tức thời tại mốc); quan trắc từ kho METAR của Iowa Environmental
// Mesonet, bản tin trong ±30 phút quanh mốc (phút 30 làm tròn lên giờ sau). Sương mù: mã FG tại sân bay (bỏ VCFG, MIFG, BCFG, PRFG)
// hoặc tầm nhìn dưới 0,62 dặm (~1 km; IEM ghi 1000 m thành 0,62 nên bản tin đúng 1000 m không tính). Mù nhẹ trở lên: thêm BR hoặc
// tầm nhìn dưới 3,1 dặm (~5 km). Kết quả dùng ở mục 4.4 của báo cáo; chỉ là mẫu của các sân bay có số liệu trong giai đoạn đã chọn.
"use strict";
const ST = [["VVCT", 10.085, 105.712], ["VVTS", 10.819, 106.652], ["VVPQ", 10.171, 103.991], ["VVDN", 16.044, 108.199], ["VVNB", 21.221, 105.807],
  ["VVCI", 20.819, 106.725], ["VVPB", 16.401, 107.703], ["VVCR", 11.998, 109.219], ["VVBM", 12.668, 108.120], ["VVDL", 11.750, 108.367],
  ["VVCA", 15.403, 108.706], ["VVVH", 18.738, 105.671], ["VVTH", 13.050, 109.334], ["VVPC", 13.955, 109.042], ["VVCM", 9.177, 105.178],
  ["VVRG", 9.958, 105.132], ["VVCS", 8.732, 106.633], ["VVDH", 17.515, 106.591], ["VVPK", 14.004, 108.017]];
const [start = "2026-11-27", end = "2026-12-28"] = process.argv.slice(2);
const get = async (u, text) => { const r = await fetch(u); if (!r.ok) throw new Error(`${r.status} ${u}`); return text ? r.text() : r.json(); };
(async () => {
  const s = new Date(start + "T00:00Z"); s.setUTCDate(s.getUTCDate() - 1);
  const e = new Date(end + "T00:00Z"); e.setUTCDate(e.getUTCDate() + 1);
  const iem = new URL("https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py");
  ST.forEach(([id]) => iem.searchParams.append("station", id));
  for (const [k, v] of Object.entries({ year1: s.getUTCFullYear(), month1: s.getUTCMonth() + 1, day1: s.getUTCDate(), hour1: 17, year2: e.getUTCFullYear(),
    month2: e.getUTCMonth() + 1, day2: e.getUTCDate(), tz: "Etc/UTC", format: "onlycomma", latlon: "no", missing: "M", trace: "T", direct: "no" })) iem.searchParams.set(k, v);
  ["wxcodes", "vsby"].forEach(d => iem.searchParams.append("data", d)); ["3", "4"].forEach(t => iem.searchParams.append("report_type", t));
  const obs = {}; // obs[trạm][giờ địa phương] = { fog, mist }
  for (const line of (await get(iem, true)).trim().split("\n").slice(1)) {
    const [st, valid, wx, vs] = line.split(",");
    const t = new Date(valid.replace(" ", "T") + ":00Z").getTime() + 7 * 3600e3, hour = new Date(Math.round(t / 3600e3) * 3600e3).toISOString().slice(0, 13);
    const v = parseFloat(vs), toks = (wx === "M" ? "" : wx).split(" ");
    const fog = toks.some(x => /FG/.test(x) && !x.startsWith("VC") && !/^(MI|BC|PR)FG/.test(x)) || v < 0.62;
    const mist = fog || toks.some(x => /BR|FG/.test(x) && !x.startsWith("VC")) || v < 3.1;
    const o = ((obs[st] ??= {})[hour] ??= { fog: false, mist: false }); o.fog ||= fog; o.mist ||= mist;
  }
  const res = {}, add = (name, said, o) => { const r = res[name] ??= { said: 0, fog: 0, mist: 0, missed: 0, fogHours: 0 };
    if (o.fog) r.fogHours++; if (said) { r.said++; if (o.fog) r.fog++; if (o.mist) r.mist++; } else if (o.fog) r.missed++; };
  let pairs = 0; const used = [];
  for (const [id, lat, lon] of ST) {
    if (!obs[id]) continue;
    const u = new URL("https://historical-forecast-api.open-meteo.com/v1/forecast");
    u.search = new URLSearchParams({ latitude: lat, longitude: lon, start_date: start, end_date: end, hourly: "weather_code", models: "icon_seamless,best_match", timezone: "Asia/Bangkok" });
    const f = (await get(u)).hourly; let n = 0;
    f.time.forEach((t, k) => {
      const o = obs[id][t.slice(0, 13)], ci = f.weather_code_icon_seamless[k], cb = f.weather_code_best_match[k];
      if (!o || ci == null || cb == null) return;
      const fi = [45, 48].includes(ci), fb = [45, 48].includes(cb); n++; pairs++;
      add("ICON", fi, o); add("best_match", fb, o); add("Cả hai mô hình", fi && fb, o); add("Ít nhất một mô hình", fi || fb, o);
    });
    if (n) used.push(id);
  }
  console.log(`Giai đoạn ${start} – ${end}: hỏi ${ST.length} sân bay, ${used.length} sân bay có số liệu (${used.join(", ")}), ${pairs} cặp trạm–giờ.`);
  console.log(`Giờ có sương mù (FG hoặc tầm nhìn < 1 km): ${res.ICON.fogHours}.`);
  for (const [n, r] of Object.entries(res))
    console.log(`${n.padEnd(20)} báo mã 45/48: ${String(r.said).padStart(4)} giờ | trùng sương mù: ${r.fog} | có mù nhẹ trở lên: ${r.mist} (${r.said ? Math.round(r.mist / r.said * 100) : 0} %) | bỏ sót: ${r.missed}/${r.fogHours}`);
})();
