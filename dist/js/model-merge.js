"use strict";
// Gộp phản hồi hai mô hình của Open-Meteo (icon_seamless trước, best_match sau) thành một bộ số liệu cho trang.
// Ba quy tắc dưới đây chọn bằng đối chiếu với quan trắc METAR 9 sân bay ở hai giai đoạn riêng (scripts/so-quy-tac.cjs,
// docs/thuc-nghiem/so-quy-tac-*.txt); mỗi quy tắc đều tốt hơn "chỉ dùng ICON" ở cả hai giai đoạn:
// 1. Theo giờ: ICON không báo mưa mà best_match báo mưa từ 0,5 mm/giờ thì lấy mã thời tiết và lượng mưa của best_match.
// 2. Khả năng mưa: trung bình của hai mô hình (một mô hình thiếu thì lấy mô hình còn lại).
// 3. Theo ngày: mưa khi một trong hai mô hình dự báo mưa với tổng từ 2 mm; ICON báo mưa nhưng dưới 2 mm (và best_match
//    cũng dưới 2 mm) thì không gọi là ngày mưa nhưng luôn gọi "Nhiều mây" (không gọi "Nhiều nắng" theo giờ nắng), vì vẫn có thể
//    mưa bất chợt. Dông (mã ≥ 95) ở mô hình nào cũng được giữ, xét trước mưa thường (cả hai báo dông thì lấy mã nặng hơn), để không
//    bỏ sót nguy hiểm. Theo giờ: ICON đã báo mưa mà best_match báo dông thì lấy dông.
// Khối "current" chỉ có mô hình đầu: mã, lượng mưa, khả năng mưa lấy theo giờ đang diễn ra của bảng theo giờ đã gộp
// (đúng ô "Bây giờ" của dải dự báo), trừ dông tức thời của khối 15 phút nặng hơn mã giờ; UV và tầm nhìn còn trống cũng lấy từ đó.
// Bảng theo giờ đã gộp được dời một mốc cho các biến tính trên giờ trước mốc (SHIFT); mã thời tiết chỉ dời phần mưa, phần
// mây và sương mù là giá trị tức thời nên giữ đúng mốc (tài liệu Open-Meteo: "Instant for clouds and fog, preceding hour for precipitation").
// 4. Nhiệt độ: trung bình của hai mô hình (theo giờ, cảm nhận, cao nhất, thấp nhất, trung bình ngày, và hiện tại với best_match
//    nội suy theo giờ). Đối chiếu METAR 9 sân bay ở hai giai đoạn (scripts/so-nhiet-do.cjs): sai số thấp hơn chỉ dùng ICON ở cả hai.
globalThis.MayModels = (() => {
  const MODELS = ["icon_seamless", "best_match"];
  const RAIN_MM_HOUR = 0.5, RAIN_MM_DAY = 2, STORM = 95;
  // biến tính cho giờ trước mốc; gió giật theo tài liệu Open-Meteo là "maximum of the preceding hour"
  const SHIFT = ["precipitation", "precipitation_probability", "sunshine_duration", "wind_gusts_10m"];
  const byCloud = c => !Number.isFinite(c) ? 3 : c >= 60 ? 3 : c >= 30 ? 2 : c >= 10 ? 1 : 0; // mã trời không mưa theo mây che phủ (%)
  const isRain = c => Number.isInteger(c) && c >= 51;

  function merge(data, models = MODELS) {
    const [main, spare] = models;
    const keys = Object.keys(data?.hourly || {}), merged = [main, spare].every(m => keys.some(k => k.endsWith("_" + m))); // phản hồi đúng là hai mô hình
    for (const group of ["hourly", "daily"]) {
      const values = data?.[group], units = data?.[group + "_units"];
      if (!values) continue;
      for (const key of Object.keys(values)) {
        if (!key.endsWith("_" + main)) continue;
        const base = key.slice(0, -main.length - 1), a = values[key], b = values[base + "_" + spare];
        values[base] = Array.isArray(a) ? a.map((v, i) => v ?? b?.[i] ?? null) : a;
        if (units) units[base] = units[key] && units[key] !== "undefined" ? units[key] : units[base + "_" + spare];
      }
    }
    const h = data?.hourly, d = data?.daily, col = (g, k, m) => g?.[`${k}_${m}`];
    const mean2 = (a, b) => Number.isFinite(a) && Number.isFinite(b) ? Math.round((a + b) * 5) / 10 : Number.isFinite(a) ? a : Number.isFinite(b) ? b : null;
    // 4. Nhiệt độ: trung bình hai mô hình (giá trị tức thời hoặc của cả ngày, không dời mốc)
    if (merged) for (const [g, keys] of [[h, ["temperature_2m", "apparent_temperature"]], [d, ["temperature_2m_max", "temperature_2m_min", "temperature_2m_mean"]]])
      for (const k of keys) { const a = col(g, k, main), b = col(g, k, spare); if (Array.isArray(a) && Array.isArray(b)) g[k] = a.map((v, i) => mean2(v, b[i])); }
    // 1 + 2. Theo giờ
    let averaged = false;
    if (h && Array.isArray(h.time)) {
      const [ca, cb, mb] = [col(h, "weather_code", main), col(h, "weather_code", spare), col(h, "precipitation", spare)];
      if (Array.isArray(ca) && Array.isArray(cb) && Array.isArray(mb)) h.time.forEach((_, i) => {
        // Dông nặng hơn mưa thường: ICON đã báo mưa mà best_match báo dông (hoặc dông nặng hơn) thì lấy dông của best_match.
        // Không biến giờ khô của ICON thành dông khi best_match dưới 0,5 mm: giữ đúng quy tắc mưa theo giờ đã đối chiếu METAR.
        if ((!isRain(ca[i]) && isRain(cb[i]) && mb[i] >= RAIN_MM_HOUR) || (isRain(ca[i]) && cb[i] >= STORM && cb[i] > ca[i])) {
          h.weather_code[i] = cb[i]; if (Array.isArray(h.precipitation) && mb[i] != null) h.precipitation[i] = mb[i]; // best_match thiếu lượng mưa: giữ số ICON
        }
      });
      const [pa, pb] = [col(h, "precipitation_probability", main), col(h, "precipitation_probability", spare)];
      if (Array.isArray(pa) && Array.isArray(pb)) averaged = true, h.precipitation_probability = pa.map((v, i) =>
        Number.isFinite(v) && Number.isFinite(pb[i]) ? Math.round((v + pb[i]) / 2) : Number.isFinite(v) ? v : Number.isFinite(pb[i]) ? pb[i] : null);
      // Open-Meteo ghi lượng mưa, khả năng mưa, giờ nắng và phần mưa của mã thời tiết ở mốc giờ cho giờ TRƯỚC mốc
      // (mốc 17:00 = 16:00–17:00). Dời sớm một mốc để mốc HH:00 là giờ HH:00–HH+1:00: ô "Bây giờ", khối hiện tại và lời nhắc
      // nói đúng giờ đang diễn ra, "mưa lúc 17:00" là mưa từ 17:00. Mốc cuối không có giờ sau nên để trống.
      if (merged) for (const key of SHIFT) if (Array.isArray(h[key])) h[key] = [...h[key].slice(1), null];
      // Mã thời tiết của giờ HH:00–HH+1:00: mưa của giờ đó nằm ở mốc HH+1; không mưa thì mây, sương mù tại mốc HH. Mã mưa ở mốc HH
      // là mưa của giờ trước nên không dùng cho giờ này: gọi theo mây che phủ của mốc HH.
      if (merged && Array.isArray(h.weather_code)) { const c = h.weather_code, cl = h.cloud_cover;
        h.weather_code = c.map((v, i) => isRain(c[i + 1]) ? c[i + 1] : isRain(v) ? byCloud(cl?.[i]) : v ?? null); }
    }
    // 3. Theo ngày
    if (d && Array.isArray(d.time)) {
      const [ca, cb, sa, sb] = [col(d, "weather_code", main), col(d, "weather_code", spare), col(d, "precipitation_sum", main), col(d, "precipitation_sum", spare)];
      // precipitation_sum_model: mô hình thật sự cho tổng lượng mưa của ngày (null khi cả hai thiếu). Quy tắc ngày (một mô hình từ 2 mm) và
      // quy tắc giờ (best_match từ 0,5 mm/giờ) được chọn riêng bằng đối chiếu METAR, nên tổng ngày có thể khác tổng các ô giờ.
      // ICON thiếu tổng ngày (ngày cuối vượt tầm dự báo ICON) thì bước gộp chung ở trên đã lấy best_match: ghi đúng là best_match.
      const own = i => sa[i] != null ? main : sb[i] != null ? spare : null;
      if (Array.isArray(ca) && Array.isArray(cb) && Array.isArray(sa) && Array.isArray(sb)) d.precipitation_sum_model = d.time.map((_, i) => {
        const wetA = isRain(ca[i]) && sa[i] >= RAIN_MM_DAY, wetB = isRain(cb[i]) && sb[i] >= RAIN_MM_DAY;
        // Lấy mã của best_match; tổng mưa cũng của best_match nếu có số, thiếu thì giữ tổng ICON (không xóa số hợp lệ) và ghi đúng nguồn.
        const takeB = () => { d.weather_code[i] = cb[i]; if (sb[i] == null) return own(i); if (Array.isArray(d.precipitation_sum)) d.precipitation_sum[i] = sb[i]; return spare; };
        // Dông trước mưa thường: mô hình nào báo dông cũng giữ; cả hai cùng báo thì lấy mã nặng hơn (95 < 96 < 97 < 99).
        if (cb[i] >= STORM && !(ca[i] >= cb[i])) return takeB();
        if (wetA || ca[i] >= STORM) return own(i); // giữ ICON
        if (wetB) return takeB();
        if (isRain(ca[i])) {
          // mưa rất ít: không gọi là ngày mưa, nhưng vẫn có thể mưa nên gọi "Nhiều mây"
          d.weather_code[i] = 3;
          if (Array.isArray(d.sunshine_duration)) d.sunshine_duration[i] = null; // giờ nắng chỉ dùng để gọi tên ngày; bỏ đi thì MayTheme.sky trả "cloudy"
        }
        return own(i);
      });
      // Khả năng mưa cao nhất trong ngày = cao nhất của khả năng mưa (đã lấy trung bình) theo giờ trong ngày đó
      if (averaged && Array.isArray(d.precipitation_probability_max))
        d.time.forEach((day, i) => {
          const hours = h.time.map((t, k) => t.startsWith(day) ? h.precipitation_probability[k] : undefined).filter(v => v !== undefined);
          const p = hours.filter(Number.isFinite);
          // ngày cuối thiếu đúng một giờ (mốc cuối để trống sau khi dời): vẫn lấy theo bảng giờ để thẻ ngày khớp các ô giờ
          if (p.length && p.length >= hours.length - 1 && hours.length >= 23) d.precipitation_probability_max[i] = Math.max(...p);
        });
    }
    // Khối hiện tại theo giờ đang diễn ra
    const current = data?.current;
    if (current && Array.isArray(h?.time)) {
      const i = h.time.findLastIndex(t => t <= current.time);
      if (i >= 0) {
        // Theo giờ đang diễn ra (không chỉ khi best_match thay mã): thẻ chính và ô "Bây giờ" không lệch nhau kiểu một bên mưa, một bên mây.
        // Trừ dông (≥ 95) của khối 15 phút nặng hơn mã giờ (giờ không báo dông, hoặc dông nhẹ hơn: 99 có mưa đá không bị hạ thành 95):
        // không để mã đầu giờ xóa nguy hiểm vừa xuất hiện. Sương mù 15 phút thì không giữ riêng (theo ô giờ): đối chiếu METAR 27/11–28/12/2026
        // (hỏi 19 sân bay, 9 sân bay có số liệu) cho thấy mã 45/48 theo giờ của mô hình chưa lần nào trùng sương mù FG hay tầm nhìn < 1 km
        // trong mẫu đó (chỉ 1–3 nhóm giờ có sương mù thật). Đây là lựa chọn thận trọng; chưa so trực tiếp mã 15 phút với mã giờ trên cùng mẫu.
        const raw = current.weather_code, hour = h.weather_code?.[i];
        if (merged && Number.isInteger(hour) && !(raw >= STORM && !(hour >= raw))) current.weather_code = hour;
        if (merged && Number.isFinite(h.precipitation?.[i])) current.precipitation = h.precipitation[i];
        // Dữ liệu chỉ để gọi tên trời (nắng/mây, ban đêm theo mây che phủ) như ô "Bây giờ": giờ nắng trên cả giờ, mây của giờ đó.
        // Để riêng trong current.sky, không ghi đè current.cloud_cover vì chỉ số "Mây che phủ" vẫn hiện số 15 phút.
        if (merged) {
          const sun = h.sunshine_duration?.[i], cloud = h.cloud_cover?.[i];
          current.sky = Number.isFinite(sun) ? { sunshine_duration: sun, interval: 3600 } : { sunshine_duration: current.sunshine_duration, interval: current.interval };
          current.sky.cloud_cover = Number.isFinite(cloud) ? cloud : current.cloud_cover;
        }
        if (averaged && Number.isFinite(h.precipitation_probability[i])) current.precipitation_probability = h.precipitation_probability[i];
        // Nhiệt độ hiện tại: khối current chỉ có ICON (15 phút); best_match lấy nội suy tuyến tính giữa hai mốc giờ kề nhau
        if (merged) for (const k of ["temperature_2m", "apparent_temperature"]) {
          const b = col(h, k, spare), w = (Date.parse(current.time + "Z") - Date.parse(h.time[i] + "Z")) / 3600e3;
          const bNow = Number.isFinite(b?.[i]) && Number.isFinite(b?.[i + 1]) ? b[i] + (b[i + 1] - b[i]) * w : b?.[i];
          if (Number.isFinite(current[k]) && Number.isFinite(bNow)) current[k] = mean2(current[k], bNow);
        }
        for (const key of ["uv_index", "visibility"]) if (current[key] == null && h[key]?.[i] != null) {
          current[key] = h[key][i]; if (data.current_units && data.hourly_units) data.current_units[key] = data.hourly_units[key];
        }
      }
    }
    return data;
  }
  return { MODELS, merge };
})();
if (typeof module === "object" && module.exports) module.exports = globalThis.MayModels; // cho kiểm thử Node đọc JSON API thật
