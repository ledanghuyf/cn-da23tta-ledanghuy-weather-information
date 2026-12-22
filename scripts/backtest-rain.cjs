// Đo độ đúng của lời nhắc "mang ô" trong thẻ Gợi ý theo thời tiết bằng quan trắc thật.
// Dự báo: Open-Meteo Historical Forecast API (bản dự báo đã lưu, mô hình ICON như trang web, thiếu thì best_match).
// Quan trắc: METAR của 5 sân bay từ kho Iowa Environmental Mesonet (mưa = mã RA, DZ, SH, GR tại trạm, bỏ VC… là mưa vùng lân cận).
// Cách tính: mỗi giờ ban ngày 06–18 giờ địa phương, ứng dụng nhắc mang ô nếu khả năng mưa cao nhất trong giờ đó và 3 giờ tới ≥ ngưỡng;
// "trúng" nếu trong 4 giờ đó trạm có ghi nhận mưa. Dùng: node scripts/backtest-rain.cjs [ngày đầu] [ngày cuối] [--can-chinh]
// Mặc định lấy cùng nhãn giờ ở hai nguồn, giống cách trang web đọc dự báo. --can-chinh: khả năng mưa ở mốc t là của giờ (t-1, t],
// nên giờ quan trắc h..h+3 được so với mốc dự báo h+1..h+4 (hai khoảng thời gian trùng nhau).
"use strict";
const STATIONS = [
  ["VVCT", "Cần Thơ", 10.085, 105.712], ["VVTS", "Tân Sơn Nhất", 10.819, 106.652], ["VVPQ", "Phú Quốc", 10.171, 103.991],
  ["VVDN", "Đà Nẵng", 16.044, 108.199], ["VVNB", "Nội Bài", 21.221, 105.807],
];
const OFFSET = 7; // giờ Việt Nam (UTC+7)
const ALIGN = process.argv.includes("--can-chinh") ? 1 : 0;
const [start = "2026-11-27", end = "2026-12-11"] = process.argv.slice(2).filter(a => !a.startsWith("--"));
const pad = n => String(n).padStart(2, "0");
const localHour = utc => { const d = new Date(utc.replace(" ", "T") + ":00Z"); d.setUTCHours(d.getUTCHours() + OFFSET); return d.toISOString().slice(0, 13); };
const isRain = wx => wx.split(" ").some(t => !t.startsWith("VC") && /(RA|DZ|SH|GR|GS)/.test(t));

async function json(url) { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); return r.json(); }
async function text(url) { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); return r.text(); }

async function main() {
  const [y1, m1, d1] = start.split("-"), endPlus = new Date(end + "T00:00Z"); endPlus.setUTCDate(endPlus.getUTCDate() + 1);
  const iem = new URL("https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py");
  for (const [id] of STATIONS) iem.searchParams.append("station", id);
  Object.entries({ data: "wxcodes", year1: y1, month1: +m1, day1: +d1, year2: endPlus.getUTCFullYear(), month2: endPlus.getUTCMonth() + 1, day2: endPlus.getUTCDate(),
    tz: "Etc/UTC", format: "onlycomma", latlon: "no", missing: "M", trace: "T", direct: "no" }).forEach(([k, v]) => iem.searchParams.set(k, v));
  iem.searchParams.append("report_type", "3"); iem.searchParams.append("report_type", "4");
  const rainAt = {}; // trạm → giờ địa phương → có mưa
  for (const line of (await text(iem)).trim().split("\n").slice(1)) {
    const [st, valid, wx] = line.split(",");
    const h = localHour(valid); (rainAt[st] ??= {})[h] = (rainAt[st][h] || false) || (wx !== "M" && isRain(wx));
  }
  const rows = []; // [khả năng mưa cao nhất 4 giờ, có mưa thật trong 4 giờ]
  for (const [id, name, lat, lon] of STATIONS) {
    const url = new URL("https://historical-forecast-api.open-meteo.com/v1/forecast");
    url.search = new URLSearchParams({ latitude: lat, longitude: lon, start_date: start, end_date: end, hourly: "precipitation_probability", models: "icon_seamless,best_match", timezone: "Asia/Bangkok" });
    const f = (await json(url)).hourly, n0 = rows.length;
    const prob = f.time.map((_, i) => f.precipitation_probability_icon_seamless[i] ?? f.precipitation_probability_best_match[i]);
    for (let i = 0; i + 3 + ALIGN < f.time.length; i++) {
      const hour = +f.time[i].slice(11, 13); if (hour < 6 || hour > 18) continue;
      const span = [0, 1, 2, 3].map(k => f.time[i + k].slice(0, 13));
      const window = prob.slice(i + ALIGN, i + ALIGN + 4);
      if (span.some(h => rainAt[id]?.[h] === undefined) || window.some(p => p === null)) continue; // thiếu quan trắc hoặc dự báo thì bỏ
      rows.push([Math.max(...window), span.some(h => rainAt[id][h])]);
    }
    console.log(`${name}: ${rows.length - n0} giờ ban ngày, ${rows.slice(n0).filter(r => r[1]).length} giờ có mưa trong 4 giờ tới`);
  }
  console.log(`\nTổng ${rows.length} giờ ban ngày, ${start} đến ${end}${ALIGN ? " (căn chỉnh 1 giờ)" : ""}. Nhắc mang ô khi khả năng mưa cao nhất (giờ này + 3 giờ tới) ≥ ngưỡng:`);
  console.log("ngưỡng  trúng  nhắc nhầm  bỏ sót  đúng khi không nhắc  POD   FAR   CSI   PSS");
  const out = [];
  for (let t = 20; t <= 80; t += 10) {
    let h = 0, fa = 0, m = 0, cn = 0;
    for (const [p, rain] of rows) { const warn = p >= t; if (warn && rain) h++; else if (warn) fa++; else if (rain) m++; else cn++; }
    const pod = h / (h + m), far = fa / (h + fa || 1), csi = h / (h + m + fa), pss = pod - fa / (fa + cn);
    out.push({ t, h, fa, m, cn, pod, far, csi, pss });
    console.log(`${pad(t)}%     ${String(h).padStart(5)}  ${String(fa).padStart(9)}  ${String(m).padStart(6)}  ${String(cn).padStart(19)}  ${pod.toFixed(2)}  ${far.toFixed(2)}  ${csi.toFixed(2)}  ${pss.toFixed(2)}`);
  }
  const best = out.reduce((a, b) => (b.pss > a.pss ? b : a));
  console.log(`\nNgưỡng có điểm Peirce (PSS = tỉ lệ trúng − tỉ lệ báo nhầm) cao nhất: ${best.t}%`);
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
