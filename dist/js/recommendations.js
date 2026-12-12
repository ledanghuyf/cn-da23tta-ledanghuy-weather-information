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
  // Cường độ mưa theo giờ (Glossary of Meteorology, AMS): nhỏ < 2,5 mm/h; vừa 2,5–7,6 mm/h; to > 7,6 mm/h.
  const rainByMm = mm => (mm === null ? null : mm > 7.6 ? "heavy" : mm >= 2.5 ? "moderate" : "light");
  // Cường độ theo mã thời tiết WMO đang diễn ra: mưa phùn, mưa nhẹ, mưa rào nhẹ là nhỏ; 63/81 vừa; 65/67/82 to.
  const rainByCode = code => ([51, 53, 55, 56, 57, 61, 66, 80].includes(code) ? "light" : [63, 81].includes(code) ? "moderate" : [65, 67, 82].includes(code) ? "heavy" : null);
  // Khuyến cáo theo thang US AQI của US EPA (AirNow): chỉ nhắc khi từ mức "kém cho nhóm nhạy cảm" (101) trở lên.
  function airAdvice(aqi) {
    if (!Number.isFinite(aqi) || aqi <= 100) return null;
    const v = fmt(Math.round(aqi));
    if (aqi <= 150) return { severe: false, text: `Không khí kém với nhóm nhạy cảm (AQI ${v}): trẻ em, người lớn tuổi, người có bệnh hô hấp nên giảm vận động mạnh ngoài trời.` };
    if (aqi <= 200) return { severe: true, head: `Không khí xấu (AQI ${v})`, text: `Không khí xấu (AQI ${v}): mọi người nên giảm vận động mạnh, kéo dài ngoài trời; nhóm nhạy cảm nên tránh.` };
    if (aqi <= 300) return { severe: true, head: `Không khí rất xấu (AQI ${v})`, text: `Không khí rất xấu (AQI ${v}): tránh vận động kéo dài ngoài trời; nhóm nhạy cảm nên ở trong nhà.` };
    return { severe: true, head: `Không khí nguy hại (AQI ${v})`, text: `Không khí nguy hại (AQI ${v}): mọi người tránh mọi hoạt động thể chất ngoài trời.` };
  }

  // Gợi ý theo thời tiết (trang phục, vật dụng, hoạt động) cho khoảng thời gian người dùng sắp ra ngoài, không chỉ lúc này:
  //   - Trang phục theo nhiệt độ cảm nhận trung bình giờ này và 2 giờ tới (đỡ đổi lời khuyên khi số liệu dao động quanh ngưỡng),
  //     kèm nhắc khi phần còn lại của ngày (tối đa 12 giờ) nóng lên hoặc mát đi rõ rệt.
  //   - Mưa: nhắc mang ô khi khả năng mưa cao nhất giờ này và 3 giờ tới ≥ cfg.rainChance (30%, chọn bằng đối chiếu METAR,
  //     xem scripts/backtest-rain.cjs); nói theo mức chắc chắn và cường độ mưa (mm/giờ); mưa muộn hơn trong ngày thì nhắc để đi lâu mang theo.
  //   - UV: khung giờ UV ≥ cfg.highUV còn lại trong ngày. Gió: gió giật ≥ cfg.strongGust. Không khí: US AQI (tải sau thời tiết).
  // Mức Lạnh/Bình thường/Nóng theo ngưỡng khí tượng Việt Nam, dùng số liệu cả ngày hôm nay:
  //   Nóng: nhiệt độ cao nhất trong ngày > 35°C ("nắng nóng" — Quyết định 18/2021/QĐ-TTg, Điều 5 khoản 21).
  //   Lạnh: nhiệt độ trung bình ngày < 15°C ("rét đậm" — Thông tư 41/2016/TT-BTNMT); < 13°C là "rét hại" (QĐ 18/2021, khoản 18).
  // Trả { level, title, detail, lines }; detail là điều quan trọng nhất (dông, mưa to, nắng nóng/rét, không khí xấu), trống nếu không có.
  // Thiếu nhiệt độ thì null (không đoán).
  function outfitAdvice(data, extra = {}) {
    const current = data?.current || {}, code = current.weather_code, night = current.is_day === 0;
    const temp = number(data, "current", "temperature_2m", "°C");
    if (temp === null) return null;
    const feelsNow = number(data, "current", "apparent_temperature", "°C") ?? temp;
    const humidity = number(data, "current", "relative_humidity_2m", "%");
    const wind = number(data, "current", "wind_speed_10m", "km/h");
    const uvNow = number(data, "current", "uv_index", "");
    const times = Array.isArray(data?.hourly?.time) ? data.hourly.time : [];
    const start = times.findIndex(time => String(time).slice(0, 13) === String(current.time || "").slice(0, 13));
    const today = String(current.time || "").slice(0, 10), hourNow = Number(String(current.time || "").slice(11, 13));
    const at = i => times[i].slice(11, 16), h = (key, unit, i) => number(data, "hourly", key, unit, i);
    // Các giờ còn lại trong ngày (tối đa 12 giờ) và 3 giờ tới, tính từ giờ hiện tại.
    const rest = [], soon = [];
    if (start >= 0) for (let i = start; i < Math.min(start + 13, times.length) && times[i].startsWith(today); i++) { rest.push(i); if (i <= start + 3) soon.push(i); }

    // Nhiệt độ cảm nhận đại diện: trung bình giờ này và 2 giờ tới.
    const near = [feelsNow, ...soon.slice(1, 3).map(i => h("apparent_temperature", "°C", i)).filter(v => v !== null)];
    const f = Math.round(near.reduce((a, b) => a + b, 0) / near.length);
    let hot = null, cool = null; // giờ cảm nhận cao nhất / thấp nhất trong phần còn lại của ngày
    for (const i of rest.slice(1)) { const v = h("apparent_temperature", "°C", i); if (v === null) continue; if (!hot || v > hot.v) hot = { v, i }; if (!cool || v < cool.v) cool = { v, i }; }

    // Mưa và dông.
    const storm = cfg.stormCodes.includes(code), raining = storm || cfg.rainCodes.includes(code);
    let peak = number(data, "current", "precipitation_probability", "%"), peakAt = null, stormAt = null, soonMm = null;
    for (const i of soon) {
      const chance = h("precipitation_probability", "%", i), mm = h("precipitation", "mm", i), c = h("weather_code", "wmo code", i);
      if (chance !== null && (peak === null || chance > peak)) { peak = chance; peakAt = i; }
      if (mm !== null && (soonMm === null || mm > soonMm)) soonMm = mm;
      if (stormAt === null && i > start && cfg.stormCodes.includes(c)) stormAt = i;
    }
    let later = null; // mưa muộn hơn trong ngày (sau 3 giờ tới)
    for (const i of rest) if (i > start + 3) { const chance = h("precipitation_probability", "%", i); if (chance !== null && chance >= cfg.rainChance && (!later || chance > later.p)) later = { p: chance, i }; }
    const wetSoon = raining || (peak !== null && peak >= cfg.rainChance);
    const when = peakAt !== null && peakAt > start ? ` lúc ${at(peakAt)}` : "";
    const rainKind = raining ? rainByCode(code) : wetSoon ? rainByMm(soonMm) : null;
    const likely = peak !== null && peak >= cfg.rainLikely;

    // UV còn lại trong ngày, gió giật, không khí.
    const uvHours = night ? [] : rest.filter(i => (h("uv_index", "", i) ?? -1) >= cfg.highUV);
    const uvMax = uvHours.length ? Math.max(...uvHours.map(i => h("uv_index", "", i))) : null;
    const uvSpan = uvHours.length ? (uvHours.length > 1 ? `từ ${at(uvHours[0])} đến ${at(uvHours.at(-1))}` : `khoảng ${at(uvHours[0])}`) : null;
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
    const official = level === "hot" ? `Nắng nóng: cao nhất hôm nay ${deg(high)}` : level === "cold" ? `${mean < 13 ? "Rét hại" : "Rét đậm"}: trung bình hôm nay ${deg(mean)}` : "";
    const humid = humidity !== null && humidity >= 75;
    const veryHot = f > 30 || level === "hot", chilly = level === "cold" || f < 20;

    // Trang phục: theo cảm nhận đại diện, rồi nhắc nếu trong ngày nóng lên hoặc mát đi rõ (chênh ≥ 6°).
    let clothes = level === "cold" ? (mean < 13 ? "Áo khoác dày hoặc áo len, khăn quàng, găng tay và tất; giữ ấm khi ra ngoài." : "Áo ấm hoặc áo khoác dày, quần dài; giữ ấm cổ, tay chân.")
      : veryHot ? "Đồ mỏng, sáng màu, vải cotton hoặc linen thấm hút; tránh đồ tối màu, bó sát."
      : f < 20 ? "Áo khoác nhẹ hoặc áo len mỏng, quần dài; giữ ấm cổ khi ra ngoài."
      : f < 23 ? "Áo dài tay mỏng, hoặc áo thun kèm áo khoác nhẹ; quần dài."
      : f <= 26 ? "Áo thun hoặc sơ mi mỏng là vừa."
      : humid ? "Áo thun cotton hoặc linen, quần thoáng; trời ẩm nên chọn vải thấm hút mồ hôi." : "Áo thun, quần thoáng, vải nhẹ là vừa.";
    if (hot && hot.v - f >= 6 && hot.v >= 28) clothes += ` ${hourNow < 11 ? "Trưa" : "Lát nữa"} sẽ nóng hơn, cảm giác khoảng ${deg(hot.v)} lúc ${at(hot.i)}: mặc lớp mỏng để dễ cởi bớt.`;
    else if (cool && f - cool.v >= 6 && cool.v < 24) clothes += ` ${Number(at(cool.i).slice(0, 2)) >= 18 ? "Tối" : "Lát nữa"} mát hơn, cảm giác khoảng ${deg(cool.v)} lúc ${at(cool.i)}: mang thêm áo khoác.`;
    if (strongUV && level !== "cold") clothes += " Ra nắng thì mặc thêm áo khoác chống nắng.";

    // Vật dụng: điều gấp nhất trước.
    const items = [], chance = peak !== null ? ` (khả năng ${fmt(peak)}%)` : "";
    if (storm) items.push("Đang có dông: mang áo mưa, không dùng ô khi có sấm sét");
    else if (stormAt !== null) items.push(`Có thể có dông lúc ${at(stormAt)}: mang áo mưa, tránh trú dưới cây cao`);
    else if (raining) items.push({ light: "Đang mưa nhỏ: ô hoặc áo mưa mỏng là đủ", moderate: "Đang mưa vừa: mang áo mưa", heavy: "Đang mưa to: mặc áo mưa kín, tránh đường hay ngập" }[rainKind] || "Đang mưa: mang ô hoặc áo mưa");
    else if (wetSoon) {
      const may = likely ? "Nhiều khả năng mưa" : "Có thể mưa";
      items.push({ light: `${may} nhỏ${when}${chance}: mang ô hoặc áo mưa mỏng`, moderate: `${may} vừa${when}${chance}: mang áo mưa`, heavy: `${may} to${when}${chance}: mang áo mưa, tránh đi xa` }[rainKind]
        || `Mang ô hoặc áo mưa, khả năng mưa ${fmt(peak)}%${when}`);
    } else if (later) {
      const part = Number(at(later.i).slice(0, 2)) < 12 ? "Trưa nay" : Number(at(later.i).slice(0, 2)) < 18 ? "Chiều nay" : "Tối nay";
      items.push(`${part} có thể mưa (khả năng ${fmt(later.p)}% lúc ${at(later.i)}): đi lâu thì mang theo ô`);
    }
    if (strongUV) items.push(uvMax !== null ? `Che nắng: mũ rộng vành, kính râm, kem chống nắng SPF 50+ (UV cao nhất ${fmt(uvMax)}, ${uvSpan})` : `Che nắng: mũ rộng vành, kính râm, kem chống nắng SPF 50+ (UV ${fmt(uvNow)})`);

    // Hoạt động.
    let activity;
    if (storm || stormAt !== null) activity = "Ở trong nhà, tránh nơi trống trải và cây cao khi có sấm sét.";
    else if (raining) activity = rainKind === "heavy" ? "Mưa to: ở trong nhà nếu có thể, đường dễ ngập và trơn; đồ phơi đem vào."
      : night ? "Hạn chế ra ngoài tối nay, đường dễ trơn; đồ phơi nên đem vào." : "Không nên phơi đồ ngoài trời; ưu tiên hoạt động trong nhà.";
    else if (wetSoon) activity = `Có thể mưa${when}: phơi đồ dưới mái che, đi dạo nhớ mang ô.`;
    else if (night) activity = chilly ? "Tối lạnh: ra ngoài nhớ mặc ấm, tập trong nhà dễ chịu hơn."
      : veryHot ? "Tối vẫn oi: đi dạo nhẹ và uống đủ nước." : "Buổi tối dễ chịu, hợp đi dạo hoặc tập nhẹ ngoài trời.";
    else if (veryHot || strongUV) activity = `Tránh vận động ngoài trời ${uvSpan || "khoảng 10–15 giờ"}; đi dạo, tập luyện vào sáng sớm hoặc chiều mát. Nắng tốt để phơi đồ.`;
    else activity = (chilly ? "Trời se lạnh, hợp đi bộ nhanh." : "Thời tiết hợp đi dạo, tập thể dục ngoài trời.")
      + (humid ? ` Độ ẩm cao (${fmt(humidity)}%), đồ phơi lâu khô.` : " Trời khô ráo, phơi đồ nhanh khô.");
    if (gust !== null && gust >= cfg.strongGust) activity += ` Gió giật mạnh (tới ${fmt(Math.round(gust))} km/h): cẩn thận khi đi xe máy, tránh đứng gần cây, biển quảng cáo.`;
    else if (wind !== null && wind >= cfg.strongWind) activity += ` Gió mạnh (${fmt(wind)} km/h): cẩn thận khi đi xe máy.`;
    if (air) activity += ` ${air.text}`;

    // Điều quan trọng nhất lên đầu thẻ.
    const alert = storm ? "Đang có dông" : stormAt !== null ? `Có thể có dông lúc ${at(stormAt)}`
      : raining && rainKind === "heavy" ? "Đang mưa to" : wetSoon && rainKind === "heavy" ? `${likely ? "Nhiều khả năng mưa to" : "Có thể mưa to"}${when}`
      : air?.severe ? air.head : "";
    return {
      // scale: con số quyết định mức (cao nhất khi nóng, trung bình ngày khi lạnh/bình thường) để đặt chấm trên thang.
      level, feels: f, scale: level === "hot" ? high : mean, title: `${label} · ${deg(temp)}`,
      detail: [alert, official].filter(Boolean).join("; "),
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
