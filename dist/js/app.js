"use strict";

// 1. Cấu hình: không lưu khóa API hay dữ liệu thời tiết giả trong mã nguồn.
const API = {
  nominatim: "https://nominatim.openstreetmap.org", // OSM: tên nơi theo tọa độ (tra ngược); dữ liệu © OpenStreetMap (ODbL)
  geocoding: "https://geocoding-api.open-meteo.com/v1/search",
  forecast: "https://api.open-meteo.com/v1/forecast",
};
const WEATHER_CODES = {
  0: ["Trời quang", "☀️"], 1: ["Ít mây", "🌤️"],
  2: ["Mây rải rác", "⛅"], 3: ["Nhiều mây", "☁️"],
  // Mã 45, 48 của mô hình: đối chiếu METAR 27/11–28/12/2026 (9 sân bay có số liệu) chưa lần nào trùng sương mù FG hay tầm nhìn < 1 km trong mẫu đó, nên ghi "Có thể"
  45: ["Có thể có sương mù", "🌫️"], 48: ["Có thể có sương mù đóng băng", "🌫️"],
  51: ["Mưa phùn nhẹ", "🌦️"], 53: ["Mưa phùn vừa", "🌦️"],
  55: ["Mưa phùn dày", "🌧️"], 56: ["Mưa phùn đóng băng nhẹ", "🌧️"],
  57: ["Mưa phùn đóng băng dày", "🌧️"],
  61: ["Mưa nhẹ", "🌧️"], 63: ["Mưa vừa", "🌧️"], 65: ["Mưa to", "🌧️"],
  66: ["Mưa đóng băng nhẹ", "🌧️"], 67: ["Mưa đóng băng mạnh", "🌧️"],
  71: ["Tuyết nhẹ", "🌨️"], 73: ["Tuyết vừa", "🌨️"], 75: ["Tuyết dày", "🌨️"],
  77: ["Hạt tuyết", "🌨️"], 80: ["Mưa rào nhẹ", "🌦️"],
  81: ["Mưa rào vừa", "🌧️"], 82: ["Mưa rào mạnh", "🌧️"],
  85: ["Mưa tuyết nhẹ", "🌨️"], 86: ["Mưa tuyết mạnh", "🌨️"],
  95: ["Dông", "⛈️"], 96: ["Dông, mưa đá nhẹ", "⛈️"], 97: ["Dông mạnh", "⛈️"], 99: ["Dông, mưa đá mạnh", "⛈️"],
};

// 2. Tham chiếu DOM và trạng thái. Hai luồng tìm kiếm/lấy thời tiết hủy độc lập.
const $ = (id) => document.getElementById(id);
const state = {
  // location: nơi đang xem; here: nơi người dùng đang đứng (bắt buộc có trước khi hiện thời tiết, xem location.js).
  location: null, here: null, weather: null, results: [],
  searchController: null, weatherController: null,
};
const numberFormat = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
const formatNumber = (value, round = false) =>
  Number.isFinite(value) ? numberFormat.format(round ? Math.round(value) : value) : "—";

function setStatus(id, message, kind = "info") {
  $(id).textContent = message;
  $(id).dataset.kind = kind;
}

function regionLabel(location) {
  return [...new Set([location.admin1, location.country].filter(Boolean))].join(", ") || "Việt Nam"; // trang chỉ có địa điểm Việt Nam
}

// Trạng thái trời ban ngày (xem MayTheme.sky): nắng / nắng xen mây / nhiều mây.
const SKY_STATES = {
  sunny: { label: "Nhiều nắng", night: "Trời quang", icon: "☀️", symbol: "clear" },
  partly: { label: "Nắng xen mây", night: "Ít mây", icon: "⛅", symbol: "partly-cloudy" },
  cloudy: { label: "Nhiều mây", night: "Nhiều mây", icon: "☁️", symbol: "cloudy" },
};
// sun: tỉ lệ thời gian có nắng 0–1 (NaN nếu không có dữ liệu).
// asNight: dự báo cả ngày nhưng đang xem lúc trời tối (nền đêm) → gọi "Trời quang"/"Ít mây", không nói "nắng" dưới bầu trời đêm.
function describeWeather(code, isDay = 1, sun = NaN, asNight = false) {
  const state = SKY_STATES[MayTheme.sky(code, isDay === 0 ? 0 : 1, sun)];
  if (state) return { label: asNight ? state.night : state.label, icon: state.icon };
  const [label, icon] = WEATHER_CODES[code] || ["Chưa có mô tả", "☁️"];
  return { label, icon: isDay === 0 && code === 0 ? "🌙" : icon };
}

// "C:32°  T:26°" (cao trước, thấp sau, làm tròn, không chữ C); trình đọc màn hình nghe câu đầy đủ.
function highLowNodes(max, min) {
  const high = formatNumber(max, true), low = formatNumber(min, true);
  const visual = document.createElement("span"), spoken = document.createElement("span");
  visual.setAttribute("aria-hidden", "true"); visual.textContent = `C:${high}°  T:${low}°`;
  spoken.className = "visually-hidden"; spoken.textContent = `Cao nhất ${high} độ, thấp nhất ${low} độ`;
  return [visual, spoken];
}

// Biểu tượng SVG cục bộ: không phụ thuộc font emoji hoặc dịch vụ ảnh bên ngoài.
function weatherSymbol(code, isDay = 1, sun = NaN) {
  if (!Object.hasOwn(WEATHER_CODES, code)) return "unknown";
  const state = SKY_STATES[MayTheme.sky(code, isDay ? 1 : 0, sun)];
  if (state) return state.symbol;
  if (code === 0) return "moon";
  if ([1, 2].includes(code)) return "night-cloud";
  if ([45, 48].includes(code)) return "fog";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "snow";
  if ([95, 96, 97, 99].includes(code)) return "storm";
  if ([80, 81, 82].includes(code)) return isDay ? "showers" : "night-rain";
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67].includes(code)) return isDay ? "rain" : "night-rain";
  return isDay ? "cloudy" : "night-cloud";
}

function svgElement(tag, attributes = {}) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
  return element;
}

function weatherGraphic(code, isDay = 1, sun = NaN) {
  const svg = svgElement("svg", { viewBox: "0 0 160 160", width: "160", height: "160", "aria-hidden": "true", focusable: "false" });
  svg.append(svgElement("use", { href: `#${weatherSymbol(code, isDay, sun)}` }));
  return svg;
}

function validateLocation(location) {
  if (!location || typeof location.name !== "string" || !location.name.trim() ||
      !Number.isFinite(location.latitude) || location.latitude < -90 || location.latitude > 90 ||
      !Number.isFinite(location.longitude) || location.longitude < -180 || location.longitude > 180) {
    throw new Error("Thông tin địa điểm không hợp lệ.");
  }
  return location;
}

// Dữ liệu hợp lệ về cú pháp JSON vẫn có thể sai cấu trúc hoặc sai đơn vị.
function isISODate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validateWeather(data) {
  const invalid = () => { throw new Error("Dịch vụ trả về dữ liệu thời tiết chưa đầy đủ hoặc không hợp lệ. Vui lòng thử lại."); };
  const current = data.current;
  const daily = data.daily;
  if (!current || !daily) invalid();
  if (!["temperature_2m", "relative_humidity_2m", "wind_speed_10m", "apparent_temperature", "precipitation"]
    .every((key) => Number.isFinite(current[key]))) invalid();
  if (current.relative_humidity_2m < 0 || current.relative_humidity_2m > 100 ||
      current.wind_speed_10m < 0 || current.precipitation < 0 ||
      !Number.isInteger(current.weather_code) || ![0, 1].includes(current.is_day)) invalid();
  if (typeof current.time !== "string" || !/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(current.time) ||
      !isISODate(current.time.slice(0, 10)) || typeof data.timezone !== "string" || !data.timezone) invalid();
  if (!Array.isArray(daily.time) || daily.time.length < 7 ||
      !["weather_code", "temperature_2m_max", "temperature_2m_min", "precipitation_probability_max"]
        .every((key) => Array.isArray(daily[key]) && daily[key].length === daily.time.length)) invalid();
  if (daily.time[0] !== current.time.slice(0, 10)) invalid();
  daily.time.slice(0, 7).forEach((date, index) => {
    if (!isISODate(date) || (index > 0 && Date.parse(date) - Date.parse(daily.time[index - 1]) !== 86400000)) invalid();
    const high = daily.temperature_2m_max[index];
    const low = daily.temperature_2m_min[index];
    const rain = daily.precipitation_probability_max[index];
    if (!Number.isFinite(high) || !Number.isFinite(low) || high < low || !Number.isInteger(daily.weather_code[index])) invalid();
    // Xác suất có thể chưa được nhà cung cấp hỗ trợ; null không có nghĩa là 0%.
    if (rain !== null && (!Number.isFinite(rain) || rain < 0 || rain > 100)) invalid();
  });
  const expectedCurrent = { temperature_2m: "°C", apparent_temperature: "°C", relative_humidity_2m: "%", wind_speed_10m: "km/h", precipitation: "mm" };
  const expectedDaily = { temperature_2m_max: "°C", temperature_2m_min: "°C", precipitation_probability_max: "%" };
  if (!Object.entries(expectedCurrent).every(([key, unit]) => data.current_units?.[key] === unit) ||
      !Object.entries(expectedDaily).every(([key, unit]) => data.daily_units?.[key] === unit)) invalid();
  return data;
}

// 3. Gửi HTTP GET, kiểm tra mã trạng thái, đọc JSON và giới hạn thời gian chờ.
// array: dịch vụ trả về mảng (Nominatim); timeout ngắn hơn khi còn nguồn dự phòng.
async function fetchJSON(url, signal, { array = false, timeout = 15000 } = {}) {
  const controller = new AbortController();
  let timedOut = false;
  const abort = () => controller.abort();
  if (signal.aborted) controller.abort();
  signal.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeout);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(response.status === 429
        ? "Dịch vụ đang giới hạn số lần tra cứu. Vui lòng thử lại sau."
        : `Dịch vụ chưa phản hồi thành công (${response.status >= 500 ? "lỗi máy chủ, " : ""}mã ${response.status}). Vui lòng thử lại.`); // dùng chung cho tìm địa điểm, thời tiết, không khí
    }
    const data = await response.json();
    if (!data || typeof data !== "object" || Array.isArray(data) !== array) {
      throw new Error("Dữ liệu trả về chưa đúng cấu trúc. Vui lòng thử lại.");
    }
    if (!array && data.error) throw new Error("Dịch vụ không thể xử lý yêu cầu này.");
    return data;
  } catch (error) {
    if (signal.aborted) throw error;
    if (timedOut) throw new Error("Kết nối mất quá nhiều thời gian. Vui lòng thử lại.");
    if (error instanceof TypeError) throw new Error("Không kết nối được dịch vụ. Kiểm tra Internet rồi thử lại.");
    if (error instanceof SyntaxError) throw new Error("Dữ liệu trả về chưa đúng định dạng. Vui lòng thử lại.");
    throw error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}

// 4. Tìm địa điểm bằng tên. Dùng textContent để hiển thị an toàn dữ liệu API.
async function searchLocations(rawQuery, { submit = false } = {}) {
  state.searchController?.abort();
  const controller = new AbortController();
  state.searchController = controller;
  const query = typeof rawQuery === "string" ? rawQuery.trim() : "";
  // Bấm "Tìm thêm" (hoặc một kết quả đang có focus) mà danh sách sắp bị vẽ lại: đưa focus về dòng trạng thái ngay trên danh sách,
  // không để focus rơi về đầu trang; không đưa về ô nhập vì trên điện thoại sẽ bật bàn phím.
  const refocus = Boolean(document.activeElement?.closest?.("#search-results"));
  $("search-results").replaceChildren();
  state.results = [];
  // Quá ngắn (trống/1 ký tự) thì không tìm, không báo lỗi: ô trống đã có gợi ý "Gần bạn" (location.js).
  const letters = /[\p{L}\p{N}]/u.test(query); // chỉ ký hiệu/emoji ("!!!", "🙂"): dịch vụ trả về nơi ngẫu nhiên → không tìm
  if (query.length < 2 || query.length > 120 || !letters) {
    setStatus("search-status", query && !letters ? "Hãy gõ tên địa điểm bằng chữ, ví dụ: Cần Thơ." : "");
    $("search-form").removeAttribute("aria-busy");
    return [];
  }
  $("search-form").setAttribute("aria-busy", "true");
  setStatus("search-status", "Đang tìm địa điểm…");
  if (refocus) $("search-status").focus({ preventScroll: true });
  // Gõ đúng tên tỉnh (cả tên cũ): tỉnh lỵ lên đầu (dịch vụ không có tên tỉnh); kết quả đã có đúng nơi đó (cùng tên, cách < 5 km) thì
  // đưa chính kết quả ấy lên, không thêm bản thứ hai ("TP. Hồ Chí Minh" và "Thành phố Hồ Chí Minh" là một).
  const province = MayVietnam.province(query);
  // Bấm Enter hoặc "Tìm thêm": Open-Meteo và Nominatim chạy độc lập, nguồn nào về trước hiện trước (một nguồn treo hay lỗi không chặn
  // kết quả nguồn kia); nguồn sau về thì ghép (mergeOSM), xếp hạng lại, giữ focus đúng địa điểm. Đang gõ thì chỉ Open-Meteo:
  // chính sách Nominatim cấm tìm tự động khi gõ. src.x: null = đang chờ, { list } hoặc { error }.
  const src = { geo: null, osm: submit ? null : { list: [] } };
  const update = () => {
    let list = src.geo?.list || [], replaced = null;
    if (province) { const i = list.findIndex(r => samePlace(r, province, 5)); list = [{ ...(i >= 0 ? list[i] : province), capital: true }, ...list.filter((_, k) => k !== i)]; }
    if (src.osm?.list?.length) ({ list, replaced } = mergeOSM(list, src.osm.list));
    state.results = rankPlaces(list, query);
    const waiting = !src.geo || !src.osm, geoError = src.geo?.error, osmError = src.osm?.error, n = state.results.length;
    state.searchMore = !submit || (!waiting && Boolean(geoError || osmError)); // nút "Tìm thêm": chưa tra Nominatim, hoặc còn nguồn lỗi để thử lại
    renderSearchResults(replaced);
    if (!waiting) $("search-form").removeAttribute("aria-busy");
    // Open-Meteo lỗi mà vẫn có kết quả (tỉnh lỵ từ bảng tỉnh trong máy): báo "Tìm thấy", kèm nguồn lỗi, không nói "chưa tìm được".
    const found = n ? `Tìm thấy ${n} địa điểm.` : "Chưa tìm được địa điểm.";
    if (!submit) {
      if (geoError) setStatus("search-status", `${n ? `${found} Chưa tra được Open-Meteo:` : found} ${geoError.message} Bấm “Tìm thêm” hoặc Enter để tìm cả trong OpenStreetMap.`, "error");
      else setStatus("search-status", n
        ? `Tìm thấy ${n} địa điểm. Chọn nơi bạn muốn xem. Không thấy nơi cần tìm? Bấm “Tìm thêm” hoặc Enter.`
        : "Chưa thấy địa điểm. Bấm “Tìm thêm” hoặc Enter để tìm trong OpenStreetMap.");
      return;
    }
    const geoNote = geoError ? ` Chưa tra được Open-Meteo: ${geoError.message}` : "";
    const osmNote = osmError ? ` Chưa tra thêm được trong OpenStreetMap: ${osmError.message}${waiting ? "" : " Bấm “Tìm thêm” để thử lại."}` : "";
    if (waiting) {
      const where = src.osm ? "trong Open-Meteo" : "trong OpenStreetMap";
      if (geoError) setStatus("search-status", `${n ? `${found} Chưa tra được Open-Meteo:` : found} ${geoError.message} Đang tìm thêm ${where}…`, "error");
      else setStatus("search-status", `${n ? `Tìm thấy ${n} địa điểm.` : ""}${osmNote} Đang tìm thêm ${where}…`.trim(), osmError ? "error" : "info");
    } else if (n) setStatus("search-status", `Tìm thấy ${n} địa điểm. Chọn nơi bạn muốn xem.${geoNote}${osmNote}`);
    else if (osmError || geoError) setStatus("search-status", `${geoError ? `Chưa tìm được địa điểm. ${geoError.message}` : "Chưa tìm được địa điểm."}${osmNote}`, "error");
    else setStatus("search-status", "Không tìm thấy địa điểm ở Việt Nam. Thử tên tỉnh, thành khác hoặc gõ không dấu.");
  };
  // lượt tìm đã bị thay hoặc ô đã đổi chữ: bỏ kết quả cũ
  const settle = (key, promise) => promise.then(list => ({ list }), error => ({ error })).then(result => {
    if (controller.signal.aborted || state.searchController !== controller || $("location-input").value.trim() !== query) return;
    src[key] = result; update();
  });
  const geo = settle("geo", findPlaces(query, controller.signal));
  if (submit) void settle("osm", searchNominatim(query, controller.signal));
  await geo;
  return controller.signal.aborted ? [] : state.results;
}

// Cùng một nơi khi: cùng id GeoNames, hoặc cùng tên (đúng dấu khi cả hai có dấu: nameMatch), không khác cấp đã ghi ("Xã Bình An" khác
// "Phường Bình An"), không khác tỉnh, xã/phường đã biết ở dòng phụ và cách nhau dưới `km` (Haversine). Cùng tên, cùng tỉnh nhưng cách
// xa (hai Long Bình ở Đồng Nai cách ~77 km; hai Ấp Long Bình ở Đồng Tháp ~147 km), hoặc hai Khóm 1 ở hai phường cách 0,9 km, là hai nơi.
const communeOf = place => { const first = String(place.admin1 || "").split(",")[0].trim(); return MayVietnam.isCommune(first) ? first : ""; };
const conflict = (x, y) => Boolean(x && y && x !== y);
function samePlace(a, b, km = 1) {
  if (a.id != null && a.id === b.id) return true;
  return MayVietnam.nameMatch(a.name, b.name) > 0 && !conflict(MayVietnam.levelOf(a.name), MayVietnam.levelOf(b.name))
    && !conflict(MayVietnam.provinceOfPlace(a), MayVietnam.provinceOfPlace(b)) && !conflict(communeOf(a), communeOf(b)) && MayVietnam.distanceBetween(a, b) < km;
}
const dedupePlaces = list => list.filter((item, i) => !list.slice(0, i).some(other => samePlace(other, item)));
const placeKey = place => `${place.latitude},${place.longitude},${place.name}`;

// Ghép kết quả OSM vào kết quả GeoNames: chỉ ghép khi cùng tên (cả hai có dấu thì phải đúng dấu), không khác cấp đã ghi, không khác
// tỉnh đã biết và đủ gần: ≤ 12 km khi cùng tỉnh và tên đúng dấu; ≤ 3 km khi một bên chưa rõ tỉnh hoặc tên chỉ khớp sau khi bỏ dấu.
// Xét mọi cặp, ghép cặp gần nhất trước; mỗi bản ghi chỉ ghép một lần. Bản ghép dùng trọn bản ghi OSM để tên đầy đủ, tỉnh và tọa độ là
// của cùng một nơi. Chưa đủ cơ sở thì giữ riêng. Tỉnh lỵ không bị thay.
function mergeOSM(geo, osm) {
  const pairs = [];
  geo.forEach((g, i) => osm.forEach((o, j) => {
    const match = MayVietnam.nameMatch(g.name, o.name), pg = MayVietnam.provinceOfPlace(g), po = MayVietnam.provinceOfPlace(o);
    if (g.capital || !match || conflict(MayVietnam.levelOf(g.name), MayVietnam.levelOf(o.name)) || conflict(pg, po) || conflict(communeOf(g), communeOf(o))) return;
    const km = MayVietnam.distanceBetween(g, o);
    if (km <= (pg && po && match === 2 ? 12 : 3)) pairs.push([km, i, j]);
  }));
  pairs.sort((x, y) => x[0] - y[0]);
  const list = geo.slice(), usedGeo = new Set(), usedOsm = new Set(), replaced = new Map();
  for (const [, i, j] of pairs) {
    if (usedGeo.has(i) || usedOsm.has(j)) continue;
    usedGeo.add(i); usedOsm.add(j); replaced.set(placeKey(geo[i]), placeKey(osm[j])); list[i] = osm[j];
  }
  return { list: [...list, ...osm.filter((_, j) => !usedOsm.has(j))], replaced };
}

// Xếp hạng: tỉnh lỵ khi gõ tên tỉnh; đúng cấp người dùng gõ (xã, phường, đặc khu, ấp, khóm…); đúng tên; đúng xã/phường và đúng tỉnh
// ghi sau dấu phẩy, từng phần riêng ("khóm 1, phường thanh đức, vĩnh long"; phần không phải tên tỉnh là xã/phường); bằng nhau thì
// giữ thứ tự của nguồn.
function rankPlaces(list, query) {
  const [head, ...rest] = query.split(",").map(part => part.trim()), level = MayVietnam.levelOf(head), want = MayVietnam.canonical(head);
  // Tỉnh chỉ xét ở phần cuối; phần đứng trước là xã/phường, kể cả khi trùng tên tỉnh cũ ("khóm 1, trà vinh, vĩnh long": Phường Trà Vinh).
  // Chỉ có một phần mà là tên tỉnh thì xét cả hai cách.
  const parts = rest.filter(Boolean), hint = MayVietnam.currentProvince(parts.at(-1) || "") || null;
  const commune = MayVietnam.canonical((hint && parts.length > 1 ? parts.slice(0, -1) : parts)[0] || "") || undefined;
  const score = place => [place.capital ? 1 : 0, level && MayVietnam.levelOf(place.name) === level ? 1 : 0,
    MayVietnam.canonical(place.name) === want ? 1 : 0, commune && MayVietnam.canonical(communeOf(place)) === commune ? 1 : 0,
    hint && MayVietnam.provinceOfPlace(place) === hint ? 1 : 0];
  const order = (x, y) => { const k = x.s.findIndex((v, n) => v !== y.s[n]); return k < 0 ? x.i - y.i : y.s[k] - x.s[k]; };
  return list.map((place, i) => ({ place, i, s: score(place) })).sort(order).map(x => x.place);
}

// Tìm theo tên bằng Open-Meteo Geocoding (dữ liệu GeoNames): tới cấp xã, phường, thị trấn; không có số nhà, tên đường.
// Không dùng máy chủ Photon công cộng: komoot chỉ cho dùng khi tìm "rất thỉnh thoảng", và máy chủ đã từ chối yêu cầu từ trang này (403).
// Nominatim công cộng thì cấm tìm khi đang gõ.
function findPlaces(query, signal) {
  return searchOpenMeteo(MayVietnam.splitQuery(query).core, signal, 15000);
}

// Tìm thêm bằng Nominatim khi người dùng bấm Enter hoặc nút "Tìm thêm" (chính sách Nominatim cấm tìm khi đang gõ): giữ xã, phường,
// đặc khu; gõ rõ "ấp …", "khóm …", "thôn …" (có dấu hay không dấu) thì giữ cả nơi cùng cấp đó nếu biết nó thuộc xã, phường nào.
// Nhớ kết quả trong phiên để bấm lại cùng một truy vấn không gọi lại dịch vụ. shortcut: chỉ nhớ trong bộ nhớ trang, mở lại trang thì tra lại.
const nominatimSearches = new Map();
async function searchNominatim(query, signal) {
  const q = MayVietnam.expand(query), cacheKey = q.normalize("NFC").toLowerCase();
  if (!nominatimSearches.has(cacheKey)) nominatimSearches.set(cacheKey, await nominatimJSON("search", { q, countrycodes: "vn", limit: "8" }, signal));
  const sub = MayVietnam.subunitOf(query);
  // Xã/phường mà địa chỉ lại nằm trong một xã/phường khác là đơn vị cũ đã nhập (OSM còn giữ), vd "Phường Đông Hải" thuộc Phường Hạc Thành
  // (Thanh Hóa) từ 1/7/2025: bỏ. Ấp, khóm… thì phải biết thuộc xã/phường nào mới giữ.
  return dedupePlaces(nominatimSearches.get(cacheKey).map(item => MayVietnam.fromOSM(item)).filter(place => place && ((MayVietnam.isCommune(place.name) && !communeOf(place))
    || (sub && MayVietnam.levelOf(place.name) === sub && communeOf(place)))));
}

// Hàng đợi Nominatim: các lần gọi (tìm kiếm, tên vị trí, gợi ý lân cận) chạy lần lượt, cách nhau ít nhất 1 giây
// (chính sách Nominatim); lần gọi đã hủy trong lúc chờ thì bỏ qua. Mốc gọi gần nhất ghi cả vào localStorage để các tab cùng trình duyệt
// cũng giãn cách nhau. shortcut: chỉ giới hạn trong một trình duyệt; giới hạn chung mọi người dùng cần máy chủ trung gian có cache dùng chung.
let nominatimQueue = Promise.resolve(), lastNominatim = 0;
const NOMINATIM_KEY = "may.nominatim.last";
// Chỉ nhận mốc hữu hạn, không ở tương lai (cùng máy thì cùng đồng hồ): "Infinity", chuỗi rác, mốc tương lai → bỏ qua, không chờ mãi.
const sharedLast = () => { try { const t = Number(localStorage.getItem(NOMINATIM_KEY)); return Number.isFinite(t) && t <= Date.now() ? t : 0; } catch { return 0; } };
function nominatimJSON(path, params, signal) {
  const run = nominatimQueue.then(async () => {
    // Chờ tới khi đủ 1 giây sau lần gọi gần nhất (của tab này hoặc tab khác); mỗi vòng chờ tối đa 1 giây, tối đa 5 vòng, hủy thì dừng ngay.
    for (let round = 0, wait; round < 5 && !signal.aborted && (wait = Math.max(lastNominatim, sharedLast()) + 1000 - Date.now()) > 0; round++)
      await new Promise(resolve => setTimeout(resolve, Math.min(wait, 1000)));
    if (signal.aborted) throw new DOMException("Đã hủy", "AbortError");
    lastNominatim = Date.now();
    try { localStorage.setItem(NOMINATIM_KEY, String(lastNominatim)); } catch { /* chặn lưu trữ: chỉ giãn cách trong tab này */ }
    const url = new URL(`${API.nominatim}/${path}`);
    url.search = new URLSearchParams({ format: "json", addressdetails: "1", "accept-language": "vi", ...params });
    return fetchJSON(url, signal, { array: path === "search", timeout: 8000 });
  });
  nominatimQueue = run.catch(() => {});
  return run;
}

// Tên xã/phường cho tọa độ định vị (giữ tọa độ GPS gốc). Nominatim ở mức chi tiết 18 (mức nhà) không có tên xã thì hỏi lại ở mức 10
// (cấp xã/phường, như danh sách “Gần bạn”); vẫn không được mới ghi "Gần <tỉnh lỵ>". Không bao giờ hiện tọa độ thô.
// Tỉnh hiện hành đọc được từ một kết quả tra ngược (dòng phụ, hoặc tên khi kết quả chỉ có cấp tỉnh: phải ghi "Tỉnh …"/"Thành phố …");
// không có → null. Tên trơn trùng tên tỉnh (làng "Vĩnh Long" ở Hà Tĩnh) không phải bằng chứng về tỉnh.
const verifiedProvince = place => !place ? null : MayVietnam.provinceOfPlace(place)
  || (/^(Tỉnh|Thành phố) /.test(place.name) ? MayVietnam.currentProvince(place.name.replace(/^(Tỉnh|Thành phố) /, "")) : null);
async function nameCoordinates(latitude, longitude) {
  const at = { lat: String(latitude), lon: String(longitude) };
  let place = null;
  for (let attempt = 0; attempt < 2; attempt++) { // thử lại một lần: Nominatim đôi khi tạm từ chối khi nhiều lượt gọi
    try {
      place = MayVietnam.fromOSM({ ...await nominatimJSON("reverse", { ...at, zoom: "18" }, new AbortController().signal), lat: latitude, lon: longitude }, true);
      break; // trả lời được (có hay không có tên xã): không cần thử lại
    } catch { /* bị chặn hoặc lỗi mạng */ }
  }
  if (place && MayVietnam.isCommune(place.name)) return place;
  let commune = null;
  if (place) { // mức 18 trả về nhưng thiếu tên xã (ví dụ chỉ có ấp, đường): hỏi lại ở cấp xã/phường
    try {
      commune = MayVietnam.fromOSM({ ...await nominatimJSON("reverse", { ...at, zoom: "10" }, new AbortController().signal), lat: latitude, lon: longitude }, true);
      if (commune && MayVietnam.isCommune(commune.name)) return commune;
    } catch { /* bỏ qua, dùng tỉnh lỵ gần nhất */ }
  }
  // Không dùng tên trơn (thiếu chữ Xã/Phường): OSM còn giữ tên phường cũ đã sáp nhập (vd "Phước Hòa" nay thuộc Phường Nha Trang).
  // Tên "Gần <tỉnh lỵ>" nhưng tỉnh lấy từ địa chỉ tra ngược (đã xác minh); không tra được thì để trống (dòng phụ ghi Việt Nam), không lấy
  // tỉnh của tỉnh lỵ gần nhất vì sát ranh giới có thể sai tỉnh.
  const fallback = MayVietnam.nearest(latitude, longitude);
  fallback.admin1 = [place, commune].map(verifiedProvince).find(Boolean) || "";
  return fallback;
}

async function searchOpenMeteo(query, signal, timeout) {
  const data = await fetchJSON(geocodingURL(query), signal, { timeout });
  if (data.results !== undefined && !Array.isArray(data.results)) {
    throw new Error("Danh sách địa điểm trả về không hợp lệ. Vui lòng thử lại.");
  }
  const valid = Array.isArray(data.results) ? data.results.filter((item) => {
    try { validateLocation(item); return true; } catch { return false; }
  }) : [];
  if (data.results?.length && !valid.length) {
    throw new Error("Dịch vụ trả về địa điểm thiếu thông tin tọa độ. Vui lòng thử lại.");
  }
  // GeoNames ghi tỉnh không dấu, tên cũ hoặc tiếng Anh ("Vinh Long", "Hanoi", "Lao Cai"): đổi sang tỉnh hiện hành có dấu như các nguồn khác.
  // GeoNames có khi ghi "Ðà Lạt" bằng Ð (U+00D0, chữ Iceland) thay vì Đ (U+0110).
  return valid.filter(inVietnam).map(item => {
    const admin1 = MayVietnam.currentProvince(item.admin1), name = item.name.normalize("NFC").replace(/Ð/g, "Đ");
    return admin1 ? { ...item, name, admin1, country: "" } : { ...item, name };
  }).filter((item, i, all) => !all.slice(0, i).some(other => samePlace(other, item))); // bản trùng thật (cùng id hoặc cùng tên, cùng tỉnh, cách < 1 km)
}

// Ứng dụng chỉ hỗ trợ địa điểm ở Việt Nam: nhờ dịch vụ lọc sẵn (countryCode) và tự kiểm tra lại từng kết quả, cả mã nước lẫn tọa độ
// (mã VN mà tọa độ 0,0 hay ngoài lãnh thổ là bản ghi hỏng), cùng ranh giới với GPS, link chia sẻ và OSM.
function geocodingURL(query) {
  const url = new URL(API.geocoding);
  url.search = new URLSearchParams({ name: query, count: "8", language: "vi", format: "json", countryCode: "VN" });
  return url;
}
const inVietnam = (item) => item?.country_code === "VN" && MayVietnam.contains(item.latitude, item.longitude);

// replaced: bản GeoNames → bản OSM đã ghép (mergeOSM). Danh sách đổi thứ tự khi kết quả OSM đến sau: focus theo địa điểm, không theo vị trí,
// để Enter không chọn nhầm nơi khác.
function renderSearchResults(replaced = null) {
  const focused = document.activeElement?.closest?.("#search-results .result-button")?.dataset.key, target = replaced?.get(focused) || focused;
  const fragment = document.createDocumentFragment();
  // Hai dòng cùng tên, cùng dòng phụ (hai Ấp Long Bình ở Đồng Tháp cách 147 km): thêm thông tin phân biệt có sẵn trong dữ liệu, không đoán
  // tên xã mới: admin2 của GeoNames và khoảng cách tới nơi bạn đang đứng. admin2 ghi "Huyện/Quận/Thị xã/Thành phố …" là cấp huyện đã giải
  // thể từ 1/7/2025 → "khu vực … cũ"; ghi "Xã/Phường/Đặc khu …" (GeoNames đã cập nhật, vd "Xã Lai Vung") → giữ nguyên tên; không rõ cấp → "khu vực …".
  const label = location => `${location.name}\n${regionLabel(location)}`, counts = new Map();
  for (const location of state.results) counts.set(label(location), (counts.get(label(location)) || 0) + 1);
  const regionText = location => {
    if (counts.get(label(location)) < 2) return regionLabel(location);
    const area = String(location.admin2 || "").normalize("NFC").trim(), old = /^(Huyện|Quận|Thị [xX]ã|Thành [pP]hố) /;
    const areaText = !area ? "" : old.test(area) ? `khu vực ${area.replace(old, "")} cũ` : MayVietnam.isCommune(area) ? area : `khu vực ${area}`;
    return [regionLabel(location), areaText, state.here && `cách bạn ${formatNumber(MayVietnam.distanceBetween(state.here, location), true)} km`].filter(Boolean).join(" · ");
  };
  for (const location of state.results) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "result-button";
    button.dataset.key = placeKey(location);
    button.setAttribute("aria-pressed", String(isSameLocation(location, state.location)));
    const name = document.createElement("span");
    name.className = "result-name";
    name.textContent = location.name;
    const region = document.createElement("span");
    region.className = "result-region";
    region.textContent = regionText(location);
    button.append(name, region);
    button.addEventListener("click", () => loadWeather(location));
    fragment.append(button);
  }
  if (state.searchMore) {
    const more = document.createElement("button");
    more.type = "submit"; more.setAttribute("form", "search-form"); more.className = "search-more"; // gửi form như Enter
    more.textContent = "Tìm thêm xã, phường, ấp trong OpenStreetMap";
    fragment.append(more);
  }
  $("search-results").replaceChildren(fragment);
  if (target) [...$("search-results").querySelectorAll(".result-button")].find(b => b.dataset.key === target)?.focus({ preventScroll: true });
}

function isSameLocation(a, b) {
  return Boolean(a && b) && a.latitude === b.latitude && a.longitude === b.longitude;
}

// Hai mô hình (ICON trước, best_match sau) và cách gộp: xem js/model-merge.js.
// Truy vấn dự báo dùng chung cho màn hình chính, định vị và địa điểm đã lưu.
function forecastURL(location, includeHourly = false) {
  const url = new URL(API.forecast);
  url.search = new URLSearchParams({
    latitude: String(location.latitude), longitude: String(location.longitude),
    current: "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m,precipitation_probability,uv_index,cloud_cover,surface_pressure,visibility,wind_direction_10m,wind_gusts_10m,sunshine_duration",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_probability_max,wind_speed_10m_max,uv_index_max,precipitation_sum,sunrise,sunset,daylight_duration,sunshine_duration",
    temperature_unit: "celsius", wind_speed_unit: "kmh", precipitation_unit: "mm",
    timezone: "auto", forecast_days: "7", models: MayModels.MODELS.join(","),
  });
  if (includeHourly) url.searchParams.set("hourly", "temperature_2m,relative_humidity_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,is_day,uv_index,sunshine_duration,cloud_cover,visibility");
  return url;
}

// 5. Lấy thời tiết hiện tại và dự báo 7 ngày bằng vĩ độ/kinh độ.
async function loadWeather(location) {
  validateLocation(location);
  outfitAQI = null;
  window.MayDashboard?.onLoading();
  window.MayLive?.onLoading();
  state.weatherController?.abort();
  const controller = new AbortController();
  state.weatherController = controller;
  $("weather-content").setAttribute("aria-busy", "true");
  $("weather-date").disabled = true;
  $("retry-button").hidden = true;
  MayTheme.apply();
  if (!state.weather) {
    $("empty-title").textContent = "Đang tải thời tiết";
    $("empty-message").textContent = `Đang kết nối để xem bầu trời tại ${location.name}…`;
  }
  setStatus("weather-status", `Đang tải thời tiết ${location.name}…`);
  const url = forecastURL(location, true);
  try {
    // Mọi nguồn (GPS, link chia sẻ, kết quả tìm, nơi đã lưu) kiểm tra theo cùng ranh giới Việt Nam trước khi gọi API.
    // (Không dùng múi giờ: Open-Meteo gán Asia/Bangkok cho cả miền Bắc nên Hà Nội, Sa Pa, Vinh từng bị từ chối nhầm.)
    if (!MayVietnam.contains(location.latitude, location.longitude)) {
      throw Object.assign(new Error("Vị trí này nằm ngoài Việt Nam. Ứng dụng chỉ hỗ trợ địa điểm ở Việt Nam, hãy tìm một nơi bằng tên."), { outside: true });
    }
    const data = MayModels.merge(await fetchJSON(url, controller.signal));
    if (controller.signal.aborted) return null;
    validateWeather(data);
    state.location = location;
    state.weather = data;
    renderWeather(location, data);
    window.MayLive?.onLoaded(location, data, url);
    renderSearchResults();
    setStatus("weather-status", `Đã cập nhật thời tiết ${location.name}.`, "success");
    return data;
  } catch (error) {
    if (controller.signal.aborted) return null;
    state.lastError = error;
    MayTheme.apply();
    window.MayLive?.onError();
    const retained = state.weather ? ` Đang giữ thông tin đã tải của ${state.location.name}.` : "";
    setStatus("weather-status", error.message + retained, "error");
    if (!state.weather) {
      $("empty-title").textContent = "Chưa thể tải thời tiết";
      $("empty-message").textContent = "Chưa tải được dữ liệu. Bạn có thể thử lại hoặc tìm một địa điểm khác.";
    }
    $("retry-button").hidden = Boolean(error.outside); // thử lại cũng vẫn ngoài Việt Nam
    $("retry-button").onclick = () => loadWeather(location);
    return null;
  } finally {
    if (state.weatherController === controller) {
      $("weather-content").setAttribute("aria-busy", "false");
      $("weather-date").disabled = !state.weather || $("weather-status").dataset.kind === "error";
    }
  }
}

// Chỉ số US AQI hiện tại của nơi đang xem; tải sau thời tiết nên thẻ gợi ý được vẽ lại khi có.
let outfitAQI = null;
function refreshOutfitAir(aqi) {
  outfitAQI = Number.isFinite(aqi) ? aqi : null;
  if (state.weather) renderOutfit(state.weather);
}

// Thẻ "Gợi ý theo thời tiết": mức nhiệt (màu viền) + 3 dòng trang phục, vật dụng, hoạt động.
function renderOutfit(data) {
  const advice = MayAdvice.outfitAdvice(data, { aqi: outfitAQI });
  $("outfit-card").hidden = !advice;
  if (!advice) return;
  $("outfit-card").dataset.level = advice.level; // màu theo mức khí tượng: lạnh/bình thường/nóng
  // Thang 3 vùng rộng bằng nhau (lạnh 5–15°C, bình thường 15–35°C, nóng 35–45°C): chấm nằm trong vùng của mức, đúng tỉ lệ trong vùng đó.
  const t = advice.scale, pos = t < 15 ? (Math.max(t, 5) - 5) / 30 : t <= 35 ? 1 / 3 + (t - 15) / 60 : 2 / 3 + Math.min(t - 35, 10) / 30;
  $("outfit-card").style.setProperty("--pos", String(pos));
  $("outfit-level").textContent = advice.title;
  $("outfit-detail").textContent = advice.detail;
  $("outfit-list").replaceChildren(...advice.lines.map(line => {
    const item = document.createElement("li"), body = document.createElement("div"), label = document.createElement("span"), text = document.createElement("p");
    item.className = "outfit-line"; item.dataset.kind = line.kind;
    const icon = svgElement("svg", { class: "icon", width: "20", height: "20", "aria-hidden": "true" });
    icon.append(svgElement("use", { href: `#${line.icon}` }));
    label.className = "outfit-label"; label.textContent = line.label; text.textContent = line.text;
    body.append(label, text); item.append(icon, body);
    return item;
  }));
}

// 6. Tách phần hiển thị khỏi phần gọi API để dễ đọc và sửa.
function renderWeather(location, data) {
  const current = data.current;
  const sky = current.sky ?? current; // hai mô hình: theo giờ đang diễn ra như ô "Bây giờ" (model-merge.js); không thì 15 phút gần nhất
  const sun = MayTheme.ratio(sky.sunshine_duration, sky.interval);
  const code = MayTheme.nightCode(current.weather_code, current.is_day, sky.cloud_cover);
  const weather = describeWeather(code, current.is_day, sun);
  $("place-name").textContent = location.name;
  $("place-region").textContent = regionLabel(location);
  // Nhãn "Vị trí của tôi" như iPhone khi đang xem đúng nơi đang đứng; vị trí ước lượng thì ghi sai số.
  const here = state.here, acc = here?.accuracy;
  const mine = Boolean(here) && Math.abs(location.latitude - here.latitude) < 1e-6 && Math.abs(location.longitude - here.longitude) < 1e-6;
  $("place-mine").hidden = !mine;
  $("place-mine-text").textContent = mine && acc > 200 ? `Vị trí của tôi · ước lượng ±${acc >= 1000 ? formatNumber(acc / 1000) + " km" : Math.round(acc / 10) * 10 + " m"}` : "Vị trí của tôi";
  $("temperature").textContent = formatNumber(current.temperature_2m, true);
  $("condition").textContent = weather.label;
  $("weather-icon").replaceChildren(weatherGraphic(code, current.is_day, sun));
  MayTheme.apply(current);
  $("day-label").textContent = current.is_day === 0 ? "Ban đêm" : "Ban ngày";
  $("humidity").textContent = formatNumber(current.relative_humidity_2m, true);
  $("humidity-fill").style.width = `${current.relative_humidity_2m}%`;
  $("wind").textContent = formatNumber(current.wind_speed_10m);
  $("feels-like").textContent = formatNumber(current.apparent_temperature, true);
  $("precipitation").textContent = formatNumber(current.precipitation);
  $("today-range").replaceChildren(...highLowNodes(data.daily.temperature_2m_max[0], data.daily.temperature_2m_min[0]));
  renderOutfit(data);
  // ISO từ API đã theo timezone của địa điểm; không chuyển bằng múi giờ máy người xem.
  const [date, time] = String(current.time || "").split("T");
  const [year, month, day] = (date || "").split("-");
  $("data-time").textContent = time && day
    ? `Số liệu mô hình lúc ${time.slice(0, 5)} · ${day}/${month}/${year} · giờ địa phương` // mốc của số liệu Open-Meteo, không phải lúc trang tải
    : "Theo giờ địa phương";
  $("page-date").textContent = new Date(`${date}T12:00:00Z`).toLocaleDateString("vi-VN", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
  renderForecast(data.daily);
  renderTemperatureChart(data.daily);
  $("weather-view").hidden = false;
  $("empty-view").hidden = true;
  window.MayDaily?.onWeatherLoaded();
}

function renderForecast(daily) {
  const fragment = document.createDocumentFragment();
  const rangeLow = Math.min(...daily.temperature_2m_min.slice(0, 7));
  const rangeHigh = Math.max(...daily.temperature_2m_max.slice(0, 7));
  const rangeSpan = Math.max(1, rangeHigh - rangeLow);
  daily.time.slice(0, 7).forEach((isoDate, index) => {
    const date = new Date(`${isoDate}T12:00:00Z`);
    const sun = MayTheme.ratio(daily.sunshine_duration?.[index], daily.daylight_duration?.[index]);
    const condition = describeWeather(daily.weather_code[index], 1, sun);
    const article = document.createElement("article");
    article.className = "forecast-day";
    const heading = document.createElement("h4");
    heading.textContent = index === 0 ? "Hôm nay" : date.toLocaleDateString("vi-VN", { weekday: "short", timeZone: "UTC" });
    const dateLabel = document.createElement("p");
    dateLabel.className = "forecast-date";
    dateLabel.textContent = `${isoDate.slice(8, 10)}/${isoDate.slice(5, 7)}`;
    const icon = document.createElement("span");
    icon.className = "forecast-icon";
    icon.append(weatherGraphic(daily.weather_code[index], 1, sun));
    icon.setAttribute("role", "img");
    icon.setAttribute("aria-label", condition.label);
    icon.title = condition.label;
    const description = document.createElement("p");
    description.className = "forecast-condition";
    description.textContent = condition.label;
    const temperature = document.createElement("p");
    temperature.className = "forecast-temperature";
    temperature.setAttribute("aria-label", `Cao nhất ${formatNumber(daily.temperature_2m_max[index], true)} độ C, thấp nhất ${formatNumber(daily.temperature_2m_min[index], true)} độ C`);
    const high = document.createElement("span");
    high.textContent = `${formatNumber(daily.temperature_2m_max[index], true)}°`;
    const low = document.createElement("span");
    low.className = "low";
    low.textContent = `${formatNumber(daily.temperature_2m_min[index], true)}°`;
    temperature.append(high, low);
    const range = document.createElement("div");
    range.className = "range-track";
    range.setAttribute("aria-hidden", "true");
    const fill = document.createElement("span");
    fill.className = "range-fill";
    fill.style.left = `${(daily.temperature_2m_min[index] - rangeLow) / rangeSpan * 100}%`;
    fill.style.width = `${(daily.temperature_2m_max[index] - daily.temperature_2m_min[index]) / rangeSpan * 100}%`;
    range.append(fill);
    const rain = document.createElement("p");
    rain.className = "rain-chance";
    rain.textContent = daily.precipitation_probability_max[index] === null
      ? "Chưa có tỷ lệ mưa" : `Mưa ${formatNumber(daily.precipitation_probability_max[index], true)}%`;
    article.append(heading, dateLabel, icon, description, temperature, range, rain);
    fragment.append(article);
  });
  $("forecast-list").replaceChildren(fragment);
}

const weeklyChart = $("chart-graphic");
let weeklyChartWidth = 0;
// Đồ thị dùng cùng mảng daily với các thẻ; không nội suy số liệu thời tiết mới.
function renderTemperatureChart(daily) {
  const highs = daily.temperature_2m_max.slice(0, 7);
  const lows = daily.temperature_2m_min.slice(0, 7);
  const min = Math.floor(Math.min(...lows)) - 2;
  const max = Math.ceil(Math.max(...highs)) + 2;
  weeklyChartWidth = weeklyChart.clientWidth;
  const width = weeklyChartWidth || 760;
  const compact = width < 400;
  const left = compact ? 28 : 48;
  const right = compact ? 19 : 26;
  const x = (i) => left + i * (width - left - right) / Math.max(1, highs.length - 1);
  const y = (value) => 190 - (value - min) / (max - min) * 150;
  const svg = svgElement("svg", { viewBox: `0 0 ${width} 240`, width: String(width), height: "240", role: "img", "aria-labelledby": "chart-title chart-desc" });
  const title = svgElement("title", { id: "chart-title" });
  title.textContent = "Biểu đồ nhiệt độ cao nhất và thấp nhất trong 7 ngày";
  const description = svgElement("desc", { id: "chart-desc" });
  description.textContent = daily.time.slice(0, 7).map((date, i) => `${date}: cao nhất ${formatNumber(highs[i])} độ C, thấp nhất ${formatNumber(lows[i])} độ C`).join(". ");
  svg.append(title, description);
  const text = (value, attributes) => {
    const label = svgElement("text", { "font-family": "Segoe UI, Arial, sans-serif", "font-size": compact ? 10 : 12, ...attributes });
    label.textContent = value;
    svg.append(label);
  };
  for (let i = 0; i <= 3; i++) {
    const value = min + (max - min) * i / 3;
    svg.append(svgElement("line", { x1: left, x2: width - right, y1: y(value), y2: y(value), class: "chart-gridline" }));
    text(formatNumber(value, true), { x: left - 6, y: y(value) + 4, "text-anchor": "end", class: "chart-axis", "font-size": 10 });
  }
  // Màu do CSS quyết định (.chart-high/.chart-low) để khớp giao diện.
  for (const [series, tone, labelOffset] of [[highs, "chart-high", -13], [lows, "chart-low", 22]]) {
    svg.append(svgElement("polyline", { points: series.map((value, i) => `${x(i)},${y(value)}`).join(" "), class: `chart-line ${tone}` }));
    series.forEach((value, i) => {
      svg.append(svgElement("circle", { cx: x(i), cy: y(value), r: 4, class: `chart-dot ${tone}` }));
      text(`${formatNumber(value)}°`, { x: x(i), y: y(value) + labelOffset, class: `chart-label ${tone}`, "text-anchor": "middle", "font-weight": 600 });
    });
  }
  const tbody = document.createElement("tbody");
  daily.time.slice(0, 7).forEach((date, i) => {
    const short = `${date.slice(8, 10)}/${date.slice(5, 7)}`;
    text(i || compact ? short : "Hôm nay", { x: x(i), y: 229, class: "chart-axis", "text-anchor": "middle" });
    const row = document.createElement("tr");
    [short, formatNumber(highs[i]), formatNumber(lows[i])].forEach((value, index) => {
      const cell = document.createElement(index ? "td" : "th");
      if (!index) cell.scope = "row";
      cell.textContent = value;
      row.append(cell);
    });
    tbody.append(row);
  });
  weeklyChart.replaceChildren(svg);
  $("chart-data").querySelector("tbody").replaceWith(tbody);
}

new ResizeObserver(() => {
  if (state.weather && weeklyChart.clientWidth && weeklyChart.clientWidth !== weeklyChartWidth) {
    renderTemperatureChart(state.weather.daily);
  }
}).observe(weeklyChart);

function setForecastView(view) {
  const isChart = view === "chart";
  $("forecast-list").hidden = isChart;
  $("forecast-chart").hidden = !isChart;
  $("cards-button").setAttribute("aria-pressed", String(!isChart));
  $("chart-button").setAttribute("aria-pressed", String(isChart));
}

// 7. Sự kiện: gõ là tìm (Enter tìm ngay), chọn kết quả, cập nhật địa điểm hiện tại.
let typing = 0;
$("search-form").addEventListener("submit", (event) => {
  event.preventDefault();
  clearTimeout(typing);
  void searchLocations($("location-input").value, { submit: true });
});
$("location-input").addEventListener("input", () => {
  clearTimeout(typing);
  state.searchController?.abort(); // đổi chữ là bỏ ngay lượt tìm cũ (kể cả phần tra thêm Nominatim đang chờ)
  // và bỏ luôn danh sách cũ: trong 350 ms chờ, chọn một dòng cũ sẽ mở nơi không khớp chữ đang gõ
  $("search-results").replaceChildren(); state.results = []; setStatus("search-status", "");
  $("search-form").removeAttribute("aria-busy");
  typing = setTimeout(() => void searchLocations($("location-input").value), 350);
});
$("cards-button").addEventListener("click", () => setForecastView("cards"));
$("chart-button").addEventListener("click", () => setForecastView("chart"));
$("page-date").textContent = "Đang cập nhật";

function updateConnectionStatus() {
  $("connection-status").hidden = navigator.onLine;
}
window.addEventListener("online", updateConnectionStatus);
window.addEventListener("offline", updateConnectionStatus);
updateConnectionStatus();

// Công cụ trình duyệt dùng cùng các hàm xử lý với giao diện, khi được hỗ trợ.
if (document.modelContext?.registerTool) {
  const lifecycle = new AbortController();
  window.addEventListener("pagehide", () => lifecycle.abort(), { once: true });
  const tool = {
    name: "search_weather_locations",
    title: "Tìm địa điểm thời tiết",
    description: "Tìm địa điểm theo tên và hiển thị danh sách kết quả; chưa chọn địa điểm.",
    inputSchema: { type: "object", properties: { query: { type: "string", minLength: 2, maxLength: 120 } }, required: ["query"], additionalProperties: false },
    annotations: { readOnlyHint: false, untrustedContentHint: true },
    async execute(input) {
      if (!input || typeof input.query !== "string" || input.query.trim().length < 2 || input.query.length > 120) throw new Error("Tên địa điểm không hợp lệ.");
      $("location-input").value = input.query;
      const results = await searchLocations(input.query);
      return { locations: results.map(({ name, admin1, country, latitude, longitude }) => ({ name, admin1, country, latitude, longitude })), status: $("search-status").textContent };
    },
  };
  try { Promise.resolve(document.modelContext.registerTool(tool, { signal: lifecycle.signal })).catch(() => {}); } catch { /* Trình duyệt chưa hỗ trợ đầy đủ: giao diện vẫn hoạt động. */ }
}
