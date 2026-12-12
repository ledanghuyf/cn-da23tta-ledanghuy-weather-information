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
    if (aqi <= 150) return { severe: false, text: `Không khí không tốt cho người nhạy cảm (AQI ${v}), trẻ nhỏ, người lớn tuổi và người có bệnh hô hấp nên bớt vận động mạnh ngoài trời.` };
    if (aqi <= 200) return { severe: true, head: `Không khí xấu (AQI ${v})`, text: `Không khí xấu (AQI ${v}), mọi người nên bớt vận động mạnh và lâu ngoài trời; người nhạy cảm nên tránh hẳn.` };
    if (aqi <= 300) return { severe: true, head: `Không khí rất xấu (AQI ${v})`, text: `Không khí rất xấu (AQI ${v}), đừng vận động lâu ngoài trời; người nhạy cảm nên ở trong nhà.` };
    return { severe: true, head: `Không khí ở mức nguy hại (AQI ${v})`, text: `Không khí ở mức nguy hại (AQI ${v}), không nên vận động ngoài trời.` };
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
    const official = level === "hot" ? `Nắng nóng, cao nhất hôm nay ${deg(high)}` : level === "cold" ? `${mean < 13 ? "Rét hại" : "Rét đậm"}, trung bình hôm nay ${deg(mean)}` : "";
    const humid = humidity !== null && humidity >= 75;
    const veryHot = f > 30 || level === "hot", chilly = level === "cold" || f < 20;

    // Trang phục: theo cảm nhận đại diện, rồi nhắc nếu trong ngày nóng lên hoặc mát đi rõ (chênh ≥ 6°).
    let clothes = level === "cold" ? (mean < 13 ? "Mặc áo khoác dày hoặc áo len, thêm khăn, găng tay và tất cho đủ ấm." : "Mặc áo ấm hoặc áo khoác dày với quần dài, nhớ giữ ấm cổ và tay chân.")
      : veryHot ? "Mặc đồ mỏng, sáng màu, vải cotton hay linen cho thấm mồ hôi; đồ tối màu, bó sát sẽ nóng hơn."
      : f < 20 ? "Mặc áo khoác nhẹ hoặc áo len mỏng với quần dài, ra ngoài nhớ giữ ấm cổ."
      : f < 23 ? "Áo dài tay mỏng là vừa, hoặc áo thun khoác thêm một lớp mỏng bên ngoài."
      : f <= 26 ? "Áo thun hay sơ mi mỏng là vừa."
      : humid ? "Mặc áo thun cotton hoặc linen, quần thoáng; trời ẩm nên chọn vải thấm mồ hôi." : "Áo thun, quần thoáng là thoải mái.";
    if (hot && hot.v - f >= 6 && hot.v >= 28) clothes += ` ${hourNow < 11 ? "Trưa nóng dần" : "Lát nữa nóng hơn"}, khoảng ${at(hot.i)} cảm giác tới ${deg(hot.v)}, nên mặc nhiều lớp mỏng để cởi bớt.`;
    else if (cool && f - cool.v >= 6 && cool.v < 24) clothes += ` ${Number(at(cool.i).slice(0, 2)) >= 18 ? "Tối trời mát dần" : "Lát nữa trời mát hơn"}, khoảng ${at(cool.i)} cảm giác chỉ còn ${deg(cool.v)}, nhớ mang theo áo khoác.`;
    if (strongUV && level !== "cold") clothes += " Ra nắng thì khoác thêm áo chống nắng.";

    // Vật dụng: điều gấp nhất trước.
    // Giờ dự báo theo từng giờ nên nói "khoảng 17:00"; khả năng mưa lấy giờ có khả năng cao nhất.
    const lead = when ? `Khoảng ${at(peakAt)}` : "Vài giờ tới", items = [];
    if (storm) items.push("Đang có dông, mặc áo mưa và đừng dùng ô khi có sấm sét");
    else if (stormAt !== null) items.push(`Khoảng ${at(stormAt)} có thể có dông, nhớ mang áo mưa và đừng trú dưới cây cao`);
    else if (raining) items.push({ light: "Trời đang mưa nhỏ, ô hay áo mưa mỏng là đủ", moderate: "Trời đang mưa vừa, nhớ mặc áo mưa", heavy: "Trời đang mưa to, mặc áo mưa kín và tránh những đoạn đường hay ngập" }[rainKind] || "Trời đang mưa, nhớ mang ô hoặc áo mưa");
    else if (wetSoon) {
      const may = `${lead} ${likely ? "nhiều khả năng mưa" : "có thể mưa"}`, p = `(${fmt(peak)}%)`;
      items.push({ light: `${may} nhỏ ${p}, mang ô hoặc áo mưa mỏng là đủ`, moderate: `${may} vừa ${p}, nhớ mang áo mưa`, heavy: `${may} to ${p}, mang áo mưa và hạn chế đi xa` }[rainKind]
        || `${may} ${p}, nhớ mang ô hoặc áo mưa`);
    } else if (later) {
      const part = Number(at(later.i).slice(0, 2)) < 12 ? "Trưa nay" : Number(at(later.i).slice(0, 2)) < 18 ? "Chiều nay" : "Tối nay";
      items.push(`${part} có thể mưa vào khoảng ${at(later.i)} (${fmt(later.p)}%), đi lâu thì mang theo ô`);
    }
    if (strongUV) items.push(uvMax !== null ? `Nắng gắt ${uvSpan} (UV cao nhất ${fmt(uvMax)}), ra ngoài nhớ đội mũ rộng vành, đeo kính râm và thoa kem chống nắng SPF 50+`
      : `Nắng đang gắt (UV ${fmt(uvNow)}), ra ngoài nhớ đội mũ rộng vành, đeo kính râm và thoa kem chống nắng SPF 50+`);

    // Hoạt động.
    let activity;
    if (storm || stormAt !== null) activity = "Nên ở trong nhà, tránh chỗ trống trải và cây cao khi có sấm sét.";
    else if (raining) activity = rainKind === "heavy" ? "Không gấp thì nên ở nhà; đường dễ ngập và trơn, đồ phơi nhớ đem vào."
      : night ? "Tối nay mưa, hạn chế ra đường vì dễ trơn; đồ phơi nhớ đem vào." : "Đừng phơi đồ ngoài trời, hôm nay hợp với việc trong nhà hơn.";
    else if (wetSoon) activity = "Phơi đồ dưới mái che, đi dạo thì mang theo ô.";
    else if (air?.severe) activity = ""; // không khí xấu: không khuyên ra ngoài, câu về không khí thêm ở dưới
    else if (night) activity = chilly ? "Tối lạnh, ra ngoài nhớ mặc ấm; tập thể dục trong nhà sẽ dễ chịu hơn."
      : veryHot ? "Tối vẫn oi, đi dạo nhẹ thôi và uống đủ nước." : "Buổi tối dễ chịu, hợp đi dạo hay tập nhẹ ngoài trời.";
    else if (veryHot || strongUV) activity = `Tránh vận động ngoài trời ${uvSpan || "khoảng 10–15 giờ"}, tập vào sáng sớm hoặc chiều mát.${later ? "" : " Nắng thế này phơi đồ rất mau khô."}`;
    else activity = (level === "cold" ? "Trời rét, tập thể dục trong nhà sẽ dễ chịu hơn." : chilly ? "Trời se lạnh, hợp đi bộ nhanh." : "Thời tiết dễ chịu, hợp đi dạo hay tập thể dục ngoài trời.")
      + (later ? "" : humid ? ` Độ ẩm cao (${fmt(humidity)}%) nên đồ phơi lâu khô.` : " Đồ phơi mau khô.");
    if (later && !raining && !wetSoon) activity += ` Có phơi đồ thì nhớ cất trước khoảng ${at(later.i)}.`;
    if (gust !== null && gust >= cfg.strongGust) activity += ` Gió giật mạnh, có lúc tới ${fmt(Math.round(gust))} km/h; đi xe máy cẩn thận, đừng đứng gần cây và biển quảng cáo.`;
    else if (wind !== null && wind >= cfg.strongWind) activity += ` Gió khá mạnh (${fmt(wind)} km/h), đi xe máy nên cẩn thận.`;
    if (air) activity += ` ${air.text}`;
    activity = activity.trim();

    // Điều quan trọng nhất lên đầu thẻ.
    const alert = storm ? "Đang có dông" : stormAt !== null ? `Khoảng ${at(stormAt)} có thể có dông`
      : raining && rainKind === "heavy" ? "Đang mưa to" : wetSoon && rainKind === "heavy" ? `${lead} ${likely ? "nhiều khả năng mưa to" : "có thể mưa to"}`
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
