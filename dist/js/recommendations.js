"use strict";
globalThis.MayAdvice = (() => {
  const cfg = MayWeatherConfig;
  const fmt = value => new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(value);
  // API trả ISO địa phương với offset cố định trong một phản hồi. Gắn Z chỉ
  // để làm số học trên trục giờ này; tuyệt đối không dùng múi giờ máy người xem.
  function localStamp(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(value)) return NaN;
    const stamp = Date.parse(`${value}:00Z`);
    return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 16) === value ? stamp : NaN;
  }
  function number(data, group, key, unit, index = null) {
    if (data?.[`${group}_units`]?.[key] !== unit) return null;
    const value = index === null ? data?.[group]?.[key] : data?.[group]?.[key]?.[index];
    return Number.isFinite(value) ? value : null;
  }
  // Nhiệt độ để chọn trang phục. Chỉ số cảm nhận của Open-Meteo cao hơn nhiệt độ thật 4–5° cả khi trời 23–24 °C ẩm, làm lời khuyên
  // lệch về "nóng"; nên dùng công thức của NWS (Cục Khí tượng Mỹ) đúng miền của nó: chỉ số nóng bức (Rothfusz) khi từ 27 °C trở lên,
  // chỉ số gió lạnh khi từ 10 °C trở xuống và gió từ 4,8 km/h; còn lại là nhiệt độ không khí.
  function heatIndex(c, rh) {
    const t = c * 9 / 5 + 32, simple = 0.5 * (t + 61 + (t - 68) * 1.2 + rh * 0.094);
    let hi = simple;
    if ((simple + t) / 2 >= 80) {
      hi = -42.379 + 2.04901523 * t + 10.14333127 * rh - 0.22475541 * t * rh - 0.00683783 * t * t - 0.05481717 * rh * rh
        + 0.00122874 * t * t * rh + 0.00085282 * t * rh * rh - 0.00000199 * t * t * rh * rh;
      if (rh < 13 && t >= 80 && t <= 112) hi -= ((13 - rh) / 4) * Math.sqrt((17 - Math.abs(t - 95)) / 17);
      else if (rh > 85 && t >= 80 && t <= 87) hi += ((rh - 85) / 10) * ((87 - t) / 5);
    }
    return (hi - 32) * 5 / 9;
  }
  const windChill = (c, v) => 13.12 + 0.6215 * c - 11.37 * v ** 0.16 + 0.3965 * c * v ** 0.16;
  function wearTemp(air, rh, wind, feels) {
    if (air === null) return feels;
    if (air >= 27 && rh !== null) return Math.max(air, heatIndex(air, rh));
    if (air <= 10 && wind !== null && wind >= 4.8) return Math.min(air, windChill(air, wind));
    return air;
  }
  // Cường độ mưa theo giờ (bảng thuật ngữ JetStream của NWS/NOAA): nhỏ < 2,5 mm/h; vừa 2,5–7,6 mm/h; to > 7,6 mm/h.
  const rainByMm = mm => (mm === null ? null : mm > 7.6 ? "heavy" : mm >= 2.5 ? "moderate" : "light");
  // Cường độ theo mã thời tiết WMO đang diễn ra: mưa phùn, mưa nhẹ, mưa rào nhẹ là nhỏ; 63/81 vừa; 65/67/82 to.
  const rainByCode = code => ([51, 53, 55, 56, 57, 61, 66, 80].includes(code) ? "light" : [63, 81].includes(code) ? "moderate" : [65, 67, 82].includes(code) ? "heavy" : null);
  const rainWord = { light: "mưa nhỏ", moderate: "mưa vừa", heavy: "mưa to" };
  // Thang US AQI của US EPA (AirNow): chỉ nhắc từ mức "kém cho nhóm nhạy cảm" (101) trở lên.
  function airAdvice(aqi) {
    if (!Number.isFinite(aqi) || aqi <= 100) return null;
    const v = fmt(Math.round(aqi));
    if (aqi <= 150) return { severe: false, text: `Người nhạy cảm nên bớt vận động mạnh ngoài trời (AQI ${v}).` };
    return { severe: true, head: `${aqi <= 200 ? "Không khí xấu" : aqi <= 300 ? "Không khí rất xấu" : "Không khí nguy hại"} (AQI ${v})`,
      text: aqi <= 300 ? `Hạn chế vận động ngoài trời (AQI ${v}).` : `Không nên vận động ngoài trời (AQI ${v}).` };
  }

  // Gợi ý theo thời tiết, viết ngắn như ứng dụng Thời tiết trên điện thoại, cho khoảng thời gian người dùng sắp ra ngoài:
  //   - Trang phục theo nhiệt độ mặc đồ (wearTemp) trung bình giờ này và 2 giờ tới; nhắc khi trưa nóng lên hoặc tối mát đi từ 6° trở lên.
  //   - Mưa: nhắc mang ô khi khả năng mưa cao nhất giờ này và 3 giờ tới ≥ cfg.rainChance (40%, trung bình hai mô hình) hoặc có
  //     giờ được gọi là mưa (chọn bằng đối chiếu METAR, xem scripts/so-quy-tac.cjs); từ cfg.rainLikely (60%) nói chắc hơn;
  //     cường độ theo mm/giờ; mưa muộn hơn trong ngày.
  //   - UV: khung giờ UV ≥ cfg.highUV còn lại trong ngày; gió giật ≥ cfg.strongGust; không khí theo US AQI (tải sau thời tiết).
  //   - Không nói điều đã qua (khung giờ nắng đã hết) hay không còn ích (phơi đồ lúc chiều tối).
  // Mức Lạnh/Bình thường/Nóng theo ngưỡng khí tượng Việt Nam, dùng số liệu cả ngày hôm nay:
  //   Nóng: nhiệt độ cao nhất trong ngày > 35°C ("nắng nóng" — Quyết định 18/2021/QĐ-TTg, Điều 5 khoản 21).
  //   Lạnh: nhiệt độ trung bình ngày < 15°C ("rét đậm" — Thông tư 25/2022/TT-BTNMT, Điều 3 khoản 6); < 13°C là "rét hại" (QĐ 18/2021, khoản 18).
  // Trả { level, title, detail, lines }; detail là điều quan trọng nhất, trống nếu không có. Thiếu nhiệt độ thì null (không đoán).
  function outfitAdvice(data, extra = {}) {
    const current = data?.current || {}, code = current.weather_code, night = current.is_day === 0;
    const temp = number(data, "current", "temperature_2m", "°C");
    if (temp === null) return null;
    const feelsNow = number(data, "current", "apparent_temperature", "°C");
    const humidity = number(data, "current", "relative_humidity_2m", "%");
    const wind = number(data, "current", "wind_speed_10m", "km/h");
    const uvNow = number(data, "current", "uv_index", "");
    const times = Array.isArray(data?.hourly?.time) ? data.hourly.time : [];
    const start = times.findIndex(time => String(time).slice(0, 13) === String(current.time || "").slice(0, 13));
    const today = String(current.time || "").slice(0, 10), hourNow = Number(String(current.time || "").slice(11, 13));
    const at = i => times[i].slice(11, 16), hourOf = i => Number(times[i].slice(11, 13)), h = (key, unit, i) => number(data, "hourly", key, unit, i);
    const rest = [], soon = []; // các giờ còn lại trong ngày (tối đa 12 giờ) và 3 giờ tới (kể cả qua nửa đêm, để 22 giờ vẫn nhắc mưa lúc 0 giờ)
    if (start >= 0) for (let i = start; i < Math.min(start + 13, times.length); i++) { if (times[i].startsWith(today)) rest.push(i); if (i <= start + 3) soon.push(i); }
    const wearAt = i => { const a = h("temperature_2m", "°C", i), f = h("apparent_temperature", "°C", i);
      return a === null && f === null ? null : wearTemp(a, h("relative_humidity_2m", "%", i), h("wind_speed_10m", "km/h", i), f); };

    // Nhiệt độ mặc đồ đại diện: trung bình giờ này (nặng gấp đôi) và 2 giờ tới.
    const nowWear = wearTemp(temp, humidity, wind, feelsNow ?? temp), near = [nowWear, nowWear, ...soon.slice(1, 3).map(wearAt).filter(v => v !== null)];
    const f = Math.round(near.reduce((a, b) => a + b, 0) / near.length);
    let hot = null, cool = null;
    for (const i of rest.slice(1)) { const v = wearAt(i); if (v === null) continue; if (!hot || v > hot.v) hot = { v, i }; if (!cool || v < cool.v) cool = { v, i }; }

    // Mưa và dông.
    const storm = cfg.stormCodes.includes(code), raining = storm || cfg.rainCodes.includes(code);
    // firstAt: giờ sớm nhất có nguy cơ mưa (được gọi là mưa, hoặc khả năng ≥ ngưỡng) — báo theo giờ này, không theo giờ khả năng cao nhất,
    // để không khuyên "xong việc trước 17:00" khi 15:00 đã mưa. heavyAt: giờ sớm nhất mưa to (> 7,6 mm). Cường độ lấy theo chính giờ được báo.
    let peak = number(data, "current", "precipitation_probability", "%"), peakAt = null, stormAt = null, soonMm = null, firstAt = null, heavyAt = null;
    for (const i of soon) {
      const chance = h("precipitation_probability", "%", i), mm = h("precipitation", "mm", i), c = h("weather_code", "wmo code", i);
      if (chance !== null && (peak === null || chance > peak)) { peak = chance; peakAt = i; }
      if (mm !== null && (soonMm === null || mm > soonMm)) soonMm = mm;
      // Tính cả giờ đang diễn ra: ô "Bây giờ" của dải theo giờ vẽ mã của giờ này, có thể là mưa dù khối hiện tại (15 phút) chưa mưa.
      if (stormAt === null && cfg.stormCodes.includes(c)) stormAt = i;
      if (firstAt === null && (cfg.rainCodes.includes(c) || cfg.stormCodes.includes(c) || (chance !== null && chance >= cfg.rainChance))) firstAt = i;
      if (heavyAt === null && rainByMm(mm) === "heavy") heavyAt = i;
    }
    let later = null; // mưa muộn hơn trong ngày (sau 3 giờ tới)
    for (const i of rest) if (i > start + 3) { const chance = h("precipitation_probability", "%", i); if (chance !== null && chance >= cfg.rainChance && (!later || chance > later.p)) later = { p: chance, i }; }
    const wetSoon = raining || firstAt !== null || (peak !== null && peak >= cfg.rainChance);
    const whenAt = firstAt ?? peakAt; // firstAt trống khi chỉ khối hiện tại (15 phút) có khả năng mưa cao
    const when = i => i === null ? "trong vài giờ tới" : i > start ? `lúc ${at(i)}` : "trong giờ này";
    const chanceAt = i => i === null ? peak : h("precipitation_probability", "%", i), soonAt = when(whenAt), whenChance = chanceAt(whenAt);
    const rainKind = raining ? rainByCode(code) : !wetSoon ? null : heavyAt !== null ? "heavy"
      : rainByMm(whenAt === null ? soonMm : h("precipitation", "mm", whenAt) ?? soonMm);
    const likely = whenChance !== null && whenChance >= cfg.rainLikely, heavyLater = raining && rainKind !== "heavy" && heavyAt !== null;

    // UV còn lại trong ngày, gió giật, không khí.
    const uvHours = night ? [] : rest.filter(i => (h("uv_index", "", i) ?? -1) >= cfg.highUV);
    const uvMax = uvHours.length ? Math.max(...uvHours.map(i => h("uv_index", "", i))) : null;
    // Giá trị theo giờ là trung bình của giờ đó, nên khung nắng gắt kết thúc ở đầu giờ kế tiếp; đang trong khung thì nói "đến …".
    const endOf = i => `${String((hourOf(i) + 1) % 24).padStart(2, "0")}:00`;
    const uvSpan = uvHours.length ? (uvHours[0] === start ? `đến ${endOf(uvHours.at(-1))}` : `${at(uvHours[0])}–${endOf(uvHours.at(-1))}`) : null;
    const strongUV = !night && (uvHours.length > 0 || (start < 0 && uvNow !== null && uvNow >= cfg.highUV));
    let gust = number(data, "current", "wind_gusts_10m", "km/h");
    for (const i of soon) { const g = h("wind_gusts_10m", "km/h", i); if (g !== null && (gust === null || g > gust)) gust = g; }
    const air = airAdvice(extra.aqi);

    const deg = value => `${fmt(Math.round(value))}°`;
    const tmax = number(data, "daily", "temperature_2m_max", "°C", 0), tmin = number(data, "daily", "temperature_2m_min", "°C", 0);
    const mean = number(data, "daily", "temperature_2m_mean", "°C", 0) ?? (tmax !== null && tmin !== null ? (tmax + tmin) / 2 : temp);
    const high = tmax ?? temp;
    const level = high > 35 ? "hot" : mean < 15 ? "cold" : "normal";
    const label = { cold: "Lạnh", normal: "Bình thường", hot: "Nóng" }[level];
    // Câu theo ngưỡng giữ 1 chữ số thập phân, làm tròn về phía ngưỡng đúng: 14,96 °C không thành "rét đậm, trung bình 15°"
    const tenth = (value, round) => `${fmt(round(value * 10 + (round === Math.floor ? 1e-9 : -1e-9)) / 10)}°`;
    const official = level === "hot" ? `Nắng nóng, cao nhất ${tenth(high, Math.ceil)}` : level === "cold" ? `${mean < 13 ? "Rét hại" : "Rét đậm"}, trung bình ${tenth(mean, Math.floor)}` : "";
    const humid = humidity !== null && humidity >= 75;
    const veryHot = f > 31 || level === "hot", chilly = level === "cold" || f < 20;
    const daylight = !night && hourNow < 15; // còn đủ nắng để phơi đồ
    // Đồ phơi khô nhanh hay chậm theo độ ẩm thấp nhất của các giờ còn sáng hôm nay, không theo độ ẩm lúc sáng sớm.
    const dayRh = rest.filter(i => hourOf(i) < 17).map(i => h("relative_humidity_2m", "%", i)).filter(v => v !== null);
    const slowDry = (dayRh.length ? Math.min(...dayRh) : humidity ?? 0) >= 75;

    // Trang phục: ngắn, theo nhiệt độ mặc đồ; nhắc khi trong ngày nóng lên hoặc mát đi rõ.
    let clothes = level === "cold" ? (mean < 13 ? "Áo khoác dày, khăn, găng tay." : "Áo ấm, áo khoác dày.")
      : f < 16 ? "Áo ấm, áo khoác." : f < 20 ? "Áo khoác nhẹ, quần dài." : f < 24 ? "Áo dài tay mỏng."
      : f < 27 ? "Áo thun, sơ mi mỏng." : !veryHot ? (humid ? "Áo thun mỏng, vải thấm mồ hôi." : "Áo thun, quần thoáng.") : "Đồ mỏng, sáng màu, thấm mồ hôi.";
    // Chỉ nhắc khi đổi cách mặc thật: sáng còn mặc áo dài tay mà trưa nóng; ban ngày mặc áo thun mà tối xuống dưới 22°.
    if (hot && f < 24 && hot.v >= 28) clothes += ` ${hourNow < 11 ? "Trưa" : "Lát nữa"} nóng lên khoảng ${deg(hot.v)}, mặc áo mỏng bên trong.`;
    else if (cool && f >= 24 && cool.v < 22) clothes += ` ${hourOf(cool.i) >= 18 ? "Tối" : "Lát nữa"} còn ${deg(cool.v)}, mang ${cool.v < 18 ? "áo khoác" : "áo khoác mỏng"}.`;

    // Vật dụng: chỉ khi cần mang.
    const items = [];
    if (storm) items.push("Áo mưa; đang có dông, đừng dùng ô");
    else if (stormAt !== null) items.push(`Áo mưa, có thể dông ${when(stormAt)}`);
    // Đang mưa nhỏ/vừa mà sắp mưa to: khuyên áo mưa và báo giờ mưa to, không kém thận trọng hơn lúc chưa mưa.
    else if (heavyLater) items.push(`Áo mưa, đang ${rainWord[rainKind] || "mưa"}, có thể mưa to ${when(heavyAt)}`);
    else if (raining) items.push({ light: "Ô hoặc áo mưa mỏng, đang mưa nhỏ", moderate: "Áo mưa, đang mưa vừa", heavy: "Áo mưa kín, đang mưa to" }[rainKind] || "Ô hoặc áo mưa, đang mưa");
    else if (wetSoon) {
      // Mưa to đến sau giờ báo đầu tiên: giờ đầu gọi theo lượng mưa của chính nó, thêm giờ mưa to; nếu không, thêm giờ khả năng cao nhất.
      const lateHeavy = heavyAt !== null && heavyAt !== whenAt, gear = rainKind === "heavy" ? "áo mưa" : "ô";
      const what = rainWord[lateHeavy ? rainByMm(h("precipitation", "mm", whenAt)) ?? "light" : rainKind] || "mưa";
      const more = lateHeavy ? `, mưa to ${when(heavyAt)}` : peakAt !== null && peakAt !== whenAt && peak >= cfg.rainChance ? `, khả năng cao nhất ${when(peakAt)} (${fmt(peak)}%)` : "";
      items.push(`${likely ? `Mang ${gear}, ${what}` : `Mang ${gear} phòng ${what}`} ${soonAt}${whenChance !== null ? ` (${fmt(whenChance)}%)` : ""}${more}`);
    } else if (later) {
      const part = hourOf(later.i) < 12 ? "trưa nay" : hourOf(later.i) < 18 ? "chiều nay" : "tối nay";
      items.push(`Mang ô nếu đi lâu, ${part} có thể mưa lúc ${at(later.i)} (${fmt(later.p)}%)`);
    }
    if (strongUV) items.push(uvMax !== null ? `Mũ, kính râm, kem chống nắng (UV ${fmt(uvMax)}, ${uvSpan})` : `Mũ, kính râm, kem chống nắng (UV ${fmt(uvNow)})`);

    // Hoạt động: một câu chính, thêm lưu ý gió, không khí, phơi đồ khi còn ích.
    let activity;
    if (storm || stormAt !== null) activity = "Ở trong nhà khi có sấm sét.";
    else if (raining) activity = rainKind === "heavy" || heavyLater ? "Hạn chế ra đường, dễ ngập và trơn." : night ? "Hạn chế ra đường tối nay, đường trơn." : "Cất đồ phơi, ưu tiên việc trong nhà.";
    else if (wetSoon) activity = whenAt !== null && whenAt > start ? `Xong việc ngoài trời trước ${at(whenAt)}, cất đồ phơi.` : `Cất đồ phơi, đi đâu nhớ mang ${rainKind === "heavy" ? "áo mưa" : "ô"}.`;
    else if (air?.severe) activity = air.text;
    else if (night) activity = chilly ? "Tối lạnh, tập trong nhà dễ chịu hơn." : f >= 29 ? "Tối oi, đi dạo nhẹ, uống đủ nước." : "Tối dễ chịu, hợp đi dạo.";
    else if (veryHot || strongUV) activity = uvSpan ? `Tránh nắng ${uvSpan}, tập sáng sớm hoặc chiều mát.` : hourNow < 15 ? "Tránh nắng trưa, tập sáng sớm hoặc chiều mát." : "Còn nóng, đợi trời mát hãy tập.";
    else activity = level === "cold" ? "Trời rét, tập trong nhà dễ chịu hơn." : chilly ? "Se lạnh, hợp đi bộ nhanh." : "Hợp đi dạo, tập ngoài trời.";
    if (later && !raining && !wetSoon) activity += ` Cất đồ phơi trước ${at(later.i)}.`;
    else if (daylight && !raining && !wetSoon) activity += slowDry ? " Đồ phơi lâu khô." : " Phơi đồ mau khô.";
    if (gust !== null && gust >= cfg.strongGust) activity += ` Gió giật ${fmt(Math.round(gust))} km/h, đi xe máy giữ chắc tay lái.`;
    else if (wind !== null && wind >= cfg.strongWind) activity += ` Gió mạnh ${fmt(Math.round(wind))} km/h, đi xe cẩn thận.`;
    if (air && !air.severe) activity += ` ${air.text}`;

    // Điều quan trọng nhất lên đầu thẻ.
    const alert = storm ? "Đang có dông" : stormAt !== null ? `Có thể dông ${when(stormAt)}`
      : raining && rainKind === "heavy" ? "Đang mưa to" : wetSoon && heavyAt !== null ? `${(chanceAt(heavyAt) ?? 0) >= cfg.rainLikely ? "Mưa to" : "Có thể mưa to"} ${when(heavyAt)}`
      : air?.severe ? air.head : "";
    return {
      // scale: con số quyết định mức (cao nhất khi nóng, trung bình ngày khi lạnh/bình thường) để đặt chấm trên thang.
      level, feels: f, scale: level === "hot" ? high : mean, title: `${label} · ${deg(temp)}`,
      detail: [alert, official].filter(Boolean).join(". "),
      // Không có gì cần mang thì bỏ hẳn mục Vật dụng cho gọn.
      lines: [
        { kind: "clothes", icon: "i-shirt", label: "Trang phục", text: clothes },
        ...(items.length ? [{ kind: "items", icon: "i-bag", label: "Vật dụng", text: `${items.join(". ")}.` }] : []),
        { kind: "activity", icon: "i-walk", label: "Hoạt động", text: activity },
      ],
    };
  }
  return { outfitAdvice, localStamp };
})();
