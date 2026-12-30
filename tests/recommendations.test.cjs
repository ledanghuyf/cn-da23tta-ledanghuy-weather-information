const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const fixture = require('./weather-fixture.cjs');
const context = vm.createContext({ Intl, Date });
for (const file of ['weather-config.js', 'weather-theme.js', 'model-merge.js', 'recommendations.js', 'dashboard.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../dist/js', file), 'utf8'), context);
const { MayAdvice: advice, MayTheme: theme } = context;
test('Bảng giờ: 24 giờ tới, qua ngày theo địa phương, chọn ngày cuối đúng 24 mốc', () => {
  const d = fixture(); let rows = context.MayDashboardData.hours(d); assert.equal(rows.length, 24); assert.equal(rows[0].time, '2026-10-09T14:00'); assert.equal(rows[23].time, '2026-10-10T13:00'); // 14:15: ô đầu là giờ đang diễn ra (Bây giờ)
  rows = context.MayDashboardData.hours(d, '2026-10-15'); assert.equal(rows.length, 24); assert.ok(rows.every(row => row.time.startsWith('2026-10-15')));
  assert.equal(context.MayDashboardData.hours(d, '2026-02-30').length, 0);
});
test('Bảng giờ không biến null/sai đơn vị/mảng lệch thành số liệu', () => {
  const d = fixture(); d.hourly.temperature_2m = Array(168).fill(30); d.hourly_units.temperature_2m = '°C';
  assert.equal(context.MayDashboardData.hours(d)[0].temperature_2m, 30);
  d.hourly.temperature_2m[14] = null; assert.equal(context.MayDashboardData.hours(d)[0].temperature_2m, null);
  d.hourly_units.temperature_2m = '°F'; assert.equal(context.MayDashboardData.hours(d)[1].temperature_2m, null);
  d.hourly.wind_speed_10m.pop(); assert.equal(context.MayDashboardData.hours(d)[0].wind_speed_10m, null);
});
test('Mặt trời lấy ngày/giờ API, hỗ trợ đêm cực và dữ liệu thiếu', () => {
  const d = fixture(); d.daily = { time: ['2026-10-09'], sunrise: ['2026-10-09T05:42'], sunset: ['2026-10-09T17:41'], daylight_duration: [43140] }; d.daily_units = { sunrise: 'iso8601', sunset: 'iso8601', daylight_duration: 's' };
  const s = context.MayDashboardData.sun(d, '2026-10-09'); assert.equal(s.rise, '2026-10-09T05:42'); assert.equal(s.seconds, 43140);
  d.daily.sunrise[0] = null; d.daily.sunset[0] = '2026-10-10T17:41'; d.daily.daylight_duration[0] = 0;
  const missing = context.MayDashboardData.sun(d, '2026-10-09'); assert.equal(missing.rise, null); assert.equal(missing.set, null); assert.equal(missing.seconds, 0);
});
test('Chỉ số bổ sung đúng miền và hướng gió khớp góc', () => {
  const d = fixture(); d.current_units.visibility = 'm'; d.current.visibility = 10000; assert.equal(context.MayDashboardData.value(d, 'current', 'visibility'), 10000);
  d.current.visibility = -1; assert.equal(context.MayDashboardData.value(d, 'current', 'visibility'), null);
  for (const [angle, name] of [[0, 'Bắc'], [90, 'Đông'], [180, 'Nam'], [270, 'Tây'], [360, 'Bắc']]) assert.equal(context.MayDashboardData.direction(angle), name);
  assert.equal(context.MayDashboardData.direction(null), null);
});
test('Ngày/đêm tách khỏi mưa/mây/giông; mã không biết có giao diện mặc định', () => {
  // [mã, chủ đề ban đêm, chủ đề ban ngày]: mã 2 ban ngày là "Nhiều nắng" (nền xanh); ban đêm mã 1–2 là mây rời (partly), mã 3 u ám.
  for (const [code, night, day1] of [[0, 'sunny', 'sunny'], [1, 'partly', 'sunny'], [2, 'partly', 'sunny'], [3, 'cloudy', 'cloudy'], [61, 'rain', 'rain'], [95, 'storm', 'storm'], [97, 'storm', 'storm']]) {
    for (const day of [0, 1]) { const t = theme.select({ weather_code: code, is_day: day }); assert.equal(t.weather, day ? day1 : night); assert.equal(t.phase, day ? 'day' : 'night'); }
  }
  // Ban ngày mã 3 dùng thời gian nắng: ≥50% nắng, 20–50% nắng xen mây, <20% (hoặc không có dữ liệu) nhiều mây; ban đêm và mưa không đổi.
  for (const [code, day, sec, weather] of [[3, 1, 800, 'sunny'], [3, 1, 450, 'sunny'], [3, 1, 300, 'partly'], [3, 1, 100, 'cloudy'], [3, 1, undefined, 'cloudy'], [3, 1, 1200, 'cloudy'], [3, 0, 800, 'cloudy'], [61, 1, 800, 'rain'], [95, 1, 800, 'storm']])
    assert.equal(theme.select({ weather_code: code, is_day: day, sunshine_duration: sec, interval: 900 }).weather, weather, `mã ${code} ngày ${day} nắng ${sec}`);
  // Cường độ mưa: mưa phùn khác hẳn mưa to/giông
  for (const [code, rain] of [[51, 'drizzle'], [55, 'drizzle'], [61, ''], [63, ''], [65, 'heavy'], [82, 'heavy'], [95, ''], [0, '']]) assert.equal(theme.select({ weather_code: code, is_day: 1 }).rain, rain, `mã ${code}`);
  assert.equal(theme.select(null).scene, 'default'); assert.equal(theme.select({ weather_code: 999, is_day: 1 }).weather, 'default');
});
test('Ranh giới Việt Nam: nhận cả miền Bắc, biên giới, đảo; loại Lào, Campuchia, Thái Lan, Trung Quốc', () => {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../dist/js/vietnam-border.js'), 'utf8'), context);
  const vn = context.MayVietnam;
  for (const [name, lat, lon] of [['Hà Nội', 21.0245, 105.84], ['Sa Pa', 22.34, 103.84], ['Lũng Cú', 23.36, 105.32], ['A Pa Chải', 22.4, 102.15], ['Móng Cái', 21.53, 107.97], ['Vinh', 18.67, 105.69], ['Mũi Cà Mau', 8.6, 104.72], ['Phú Quốc', 10.22, 103.96], ['Côn Đảo', 8.68, 106.61], ['Lao Bảo', 16.62, 106.6], ['Mộc Bài', 11.07, 106.18], ['Châu Đốc', 10.7, 105.12], ['Hà Tiên', 10.38, 104.48], ['Bạch Long Vĩ', 20.13, 107.72], ['Thổ Chu', 9.29, 103.47], ['Lý Sơn', 15.38, 109.12], ['Hoàng Sa', 16.5, 112], ['Trường Sa', 8.65, 111.92]])
    assert.equal(vn.contains(lat, lon), true, `${name} phải thuộc Việt Nam`);
  for (const [name, lat, lon] of [['Viêng Chăn', 17.97, 102.6], ['Luang Prabang', 19.89, 102.13], ['Savannakhet', 16.55, 104.75], ['Phonsavan', 19.45, 103.2], ['Phnôm Pênh', 11.56, 104.92], ['Kampot', 10.61, 104.18], ['Bangkok', 13.75, 100.5], ['Nam Ninh', 22.82, 108.32], ['Côn Minh', 25.04, 102.7], ['Hải Nam', 19.2, 109.7], ['Paris', 48.85, 2.35]])
    assert.equal(vn.contains(lat, lon), false, `${name} phải ngoài Việt Nam`);
  assert.equal(vn.contains(NaN, 106), false);
  // Tên tỉnh (có/không dấu, có tiền tố, tên gọi khác) → tỉnh lỵ; tên thành phố thường để dịch vụ tìm.
  for (const [query, town] of [['Nghệ An', 'Vinh'], ['nghe an', 'Vinh'], ['Tỉnh Gia Lai', 'Pleiku'], ['Quảng Nam', 'Tam Kỳ'], ['dak lak', 'Buôn Ma Thuột'], ['Bà Rịa - Vũng Tàu', 'Vũng Tàu'], ['TP HCM', 'TP. Hồ Chí Minh'], ['Sài Gòn', 'TP. Hồ Chí Minh'], ['Thừa Thiên Huế', 'Huế']])
    assert.equal(vn.province(query)?.name, town, query);
  for (const query of ['Paris', 'Vinh', 'An', '']) assert.equal(vn.province(query), null, query);
  // Tên tỉnh cũ vẫn tìm được nhưng chỉ hiện tỉnh hiện hành (34 tỉnh, thành từ 1/7/2025)
  for (const [query, now] of [['Kiên Giang', 'An Giang'], ['Trà Vinh', 'Vĩnh Long'], ['Bình Dương', 'Hồ Chí Minh'], ['Quảng Nam', 'Đà Nẵng'], ['Thừa Thiên Huế', 'Huế'], ['Nghệ An', 'Nghệ An']])
    assert.equal(vn.province(query)?.admin1, now, query);
  assert.equal(vn.nearest(10.01, 105.08).admin1, 'An Giang');
  // Dòng phụ chỉ ghi tỉnh như các kết quả khác, không thêm ", Việt Nam"
  assert.equal(vn.province('kien giang').country, ''); assert.equal(vn.nearest(10.01, 105.08).country, '');
  // Tỉnh kiểu GeoNames (Open-Meteo Geocoding) → tỉnh hiện hành có dấu
  for (const [raw, now] of [['Vinh Long', 'Vĩnh Long'], ['Hanoi', 'Hà Nội'], ['Ho Chi Minh City', 'Hồ Chí Minh'], ['Lao Cai', 'Lào Cai'], ['Kien Giang', 'An Giang'], ['Dak Lak', 'Đắk Lắk'], ['Tinh Ben Tre', 'Vĩnh Long']])
    assert.equal(vn.currentProvince(raw), now, raw);
  assert.equal(vn.currentProvince('Paris'), null); assert.equal(vn.currentProvince(undefined), null);
  // Kết quả thiếu tỉnh: tỉnh cũ → tỉnh hiện hành, tỉnh/thành hiện hành → Việt Nam, nơi khác → Việt Nam (chưa rõ tỉnh). Không đoán theo
  // tỉnh lỵ gần nhất (F04): Phường Long Bình, TP.HCM (10.8481, 106.8314) gần Biên Hòa hơn nên từng bị ghi Đồng Nai.
  for (const [name, lat, lon, region] of [['Hà Giang', 22.82, 104.98, 'Tuyên Quang'], ['Huế', 16.46, 107.59, 'Việt Nam'], ['Phường Hòa Thuận', 9.93, 106.35, 'Việt Nam'], ['Phường Long Bình', 10.8480998, 106.8314228, 'Việt Nam']]) {
    const r = vn.fromOSM({ name, lat, lon, address: { country_code: 'vn' } }); assert.equal(r.admin1 || r.country, region, name);
  }
});
test('Gợi ý theo thời tiết: mức theo ngưỡng khí tượng VN, trang phục theo nhiệt độ mặc đồ (NWS), câu ngắn', () => {
  // Giờ hiện tại 15:15 (đã quá giờ phơi đồ), hôm nay 25–31°C; các giờ tới giống giờ hiện tại trừ khi đặt riêng.
  const make = (patch, rain = {}, day = {}) => {
    const d = fixture(); Object.assign(d.current_units, { uv_index: '', apparent_temperature: '°C', relative_humidity_2m: '%' });
    Object.assign(d.current, { time: '2026-10-09T15:15', weather_code: 1, is_day: 1, temperature_2m: 25, apparent_temperature: 25, relative_humidity_2m: 60, precipitation_probability: 10, wind_speed_10m: 5, uv_index: 2 }, patch);
    d.daily = { time: ['2026-10-09'], temperature_2m_max: [31], temperature_2m_min: [25], ...Object.fromEntries(Object.entries(day).map(([k, v]) => [k, [v]])) };
    d.daily_units = { temperature_2m_max: '°C', temperature_2m_min: '°C', temperature_2m_mean: '°C' };
    Object.assign(d.hourly_units, { temperature_2m: '°C', relative_humidity_2m: '%' });
    const fill = v => d.hourly.time.map(() => v);
    Object.assign(d.hourly, { precipitation_probability: fill(0), apparent_temperature: fill(d.current.apparent_temperature), uv_index: fill(d.current.uv_index),
      temperature_2m: fill(d.current.temperature_2m), relative_humidity_2m: fill(d.current.relative_humidity_2m), wind_speed_10m: fill(d.current.wind_speed_10m) });
    for (const [hour, p] of Object.entries(rain)) d.hourly.precipitation_probability[d.hourly.time.indexOf('2026-10-09T' + hour)] = p; return d;
  };
  const a = (patch, rain, day) => advice.outfitAdvice(make(patch, rain, day)); const line = (r, kind) => r.lines.find(l => l.kind === kind)?.text;
  // Ngưỡng: nóng khi cao nhất VƯỢT QUÁ 35°C; lạnh khi TB ngày dưới 15°C (rét đậm), dưới 13°C (rét hại); thiếu TB thì (cao + thấp) / 2
  for (const [day, level] of [[{ temperature_2m_max: 35 }, 'normal'], [{ temperature_2m_max: 35.2 }, 'hot'], [{ temperature_2m_mean: 15 }, 'normal'], [{ temperature_2m_mean: 14.9 }, 'cold'], [{ temperature_2m_max: 18, temperature_2m_min: 10 }, 'cold'], [{ temperature_2m_max: 20, temperature_2m_min: 12 }, 'normal']])
    assert.equal(a({}, {}, day).level, level, JSON.stringify(day));
  let r = a({}); assert.equal(r.title, 'Bình thường · 25°'); assert.equal(r.detail, ''); assert.equal(r.scale, 28);
  assert.deepEqual(Array.from(r.lines, l => [l.kind, l.icon]), [['clothes', 'i-shirt'], ['activity', 'i-walk']], 'không cần mang gì thì bỏ mục Vật dụng');
  assert.deepEqual(Array.from(a({ weather_code: 61 }).lines, l => l.kind), ['clothes', 'items', 'activity']);
  r = a({ temperature_2m: 34, apparent_temperature: 39, relative_humidity_2m: 50 }, {}, { temperature_2m_max: 36.4 }); assert.equal(r.title, 'Nóng · 34°'); assert.equal(r.detail, 'Nắng nóng, cao nhất 36,4°'); assert.equal(r.scale, 36.4); assert.equal(line(r, 'clothes'), 'Đồ mỏng, sáng màu, thấm mồ hôi.');
  r = a({ temperature_2m: 13, apparent_temperature: 12 }, {}, { temperature_2m_mean: 14 }); assert.equal(r.title, 'Lạnh · 13°'); assert.equal(r.detail, 'Rét đậm, trung bình 14°'); assert.equal(line(r, 'clothes'), 'Áo ấm, áo khoác dày.');
  r = a({ temperature_2m: 14, apparent_temperature: 13 }, {}, { temperature_2m_mean: 14.96 }); assert.equal(r.detail, 'Rét đậm, trung bình 14,9°');
  r = a({ temperature_2m: 33, apparent_temperature: 36 }, {}, { temperature_2m_max: 35.04 }); assert.equal(r.detail, 'Nắng nóng, cao nhất 35,1°');
  r = a({ temperature_2m: 10, apparent_temperature: 8 }, {}, { temperature_2m_mean: 11 }); assert.match(r.detail, /^Rét hại/); assert.equal(line(r, 'clothes'), 'Áo khoác dày, khăn, găng tay.');
  const noDaily = make({}); delete noDaily.daily; assert.equal(advice.outfitAdvice(noDaily).level, 'normal');
  // Trang phục theo nhiệt độ mặc đồ: nhiệt độ không khí; chỉ số nóng bức (NWS) khi từ 27 °C; không dùng chỉ số cảm nhận bị thổi lên do ẩm
  for (const [t, rh, want] of [[15, 60, 'Áo ấm, áo khoác.'], [18, 60, 'Áo khoác nhẹ, quần dài.'], [22, 60, 'Áo dài tay mỏng.'], [25, 60, 'Áo thun, sơ mi mỏng.'], [27, 80, 'Áo thun mỏng, vải thấm mồ hôi.'], [28, 85, 'Đồ mỏng, sáng màu, thấm mồ hôi.']])
    assert.equal(line(a({ temperature_2m: t, apparent_temperature: t + 5, relative_humidity_2m: rh }), 'clothes'), want, `${t}° ẩm ${rh}%`);
  r = a({ temperature_2m: 23, apparent_temperature: 28, relative_humidity_2m: 97 }); assert.equal(line(r, 'clothes'), 'Áo dài tay mỏng.', '23° ẩm 97%: không phải đồ mỏng thấm mồ hôi');
  assert.equal(a({ temperature_2m: 8, apparent_temperature: 8, wind_speed_10m: 20 }, {}, { temperature_2m_max: 12, temperature_2m_min: 6 }).feels, 5, 'gió lạnh NWS: 8 °C gió 20 km/h ≈ 5 °C');
  // Hoạt động: ban ngày còn sớm thì có chuyện phơi đồ; chiều tối thì không; ban đêm theo độ oi
  assert.equal(line(a({ time: '2026-10-09T10:15' }), 'activity'), 'Hợp đi dạo, tập ngoài trời. Phơi đồ mau khô.');
  assert.equal(line(a({ time: '2026-10-09T10:15', relative_humidity_2m: 85 }), 'activity'), 'Hợp đi dạo, tập ngoài trời. Đồ phơi lâu khô.');
  assert.equal(line(a({}), 'activity'), 'Hợp đi dạo, tập ngoài trời.', '15:15 thôi nhắc phơi đồ');
  assert.equal(line(a({ temperature_2m: 18, apparent_temperature: 18 }), 'activity'), 'Se lạnh, hợp đi bộ nhanh.');
  assert.equal(line(a({ time: '2026-10-09T20:15', is_day: 0 }), 'activity'), 'Tối dễ chịu, hợp đi dạo.');
  assert.equal(line(a({ time: '2026-10-09T20:15', is_day: 0, temperature_2m: 18, apparent_temperature: 18 }), 'activity'), 'Tối lạnh, tập trong nhà dễ chịu hơn.');
  assert.equal(line(a({ time: '2026-10-09T20:15', is_day: 0, temperature_2m: 29, apparent_temperature: 34, relative_humidity_2m: 80 }), 'activity'), 'Tối oi, đi dạo nhẹ, uống đủ nước.');
  assert.equal(line(a({ temperature_2m: 33, apparent_temperature: 38, relative_humidity_2m: 50 }), 'activity'), 'Còn nóng, đợi trời mát hãy tập.', 'chiều không nhắc khung giờ đã qua');
  assert.match(line(a({ time: '2026-10-09T10:15', temperature_2m: 33, apparent_temperature: 38, relative_humidity_2m: 50 }), 'activity'), /^Tránh nắng trưa, tập sáng sớm hoặc chiều mát\./);
  // Mưa: ≥ 40% (trung bình hai mô hình, giờ này và 3 giờ tới, chọn bằng đối chiếu METAR); dưới 60% nói "phòng mưa"
  assert.equal(line(a({ precipitation_probability: 39 }), 'items'), undefined);
  assert.equal(line(a({ precipitation_probability: 40 }), 'items'), 'Mang ô phòng mưa trong vài giờ tới (40%).');
  r = a({}, { '17:00': 65 }); assert.equal(line(r, 'items'), 'Mang ô, mưa lúc 17:00 (65%).'); assert.equal(line(r, 'activity'), 'Xong việc ngoài trời trước 17:00, cất đồ phơi.');
  r = a({ weather_code: 61 }); assert.equal(line(r, 'items'), 'Ô hoặc áo mưa mỏng, đang mưa nhỏ.'); assert.equal(line(r, 'activity'), 'Cất đồ phơi, ưu tiên việc trong nhà.');
  r = a({ weather_code: 95 }); assert.match(line(r, 'items'), /dông/); assert.equal(line(r, 'activity'), 'Ở trong nhà khi có sấm sét.'); assert.equal(r.detail, 'Đang có dông');
  assert.match(line(a({ wind_speed_10m: 42 }), 'activity'), /Gió mạnh 42 km\/h, đi xe cẩn thận\./);
  assert.equal(a({ temperature_2m: null }), null);
  for (const d of [make({}), make({ is_day: 0 })]) assert.doesNotMatch(JSON.stringify(advice.outfitAdvice(d)), /lý tưởng|tuyệt vời|hãy tận hưởng/);
});
test('Gợi ý theo cả ngày, sát thực tế: sáng mát trưa nóng, tối mát, cường độ mưa, mưa muộn, dông sắp tới, UV theo giờ, phơi đồ, gió giật, AQI', () => {
  const base = (time, patch = {}) => { const d = fixture(); Object.assign(d.current_units, { uv_index: '', apparent_temperature: '°C', relative_humidity_2m: '%', wind_gusts_10m: 'km/h' });
    Object.assign(d.current, { time, weather_code: 1, is_day: 1, temperature_2m: 25, apparent_temperature: 25, relative_humidity_2m: 60, precipitation_probability: 0, wind_speed_10m: 5, wind_gusts_10m: 10, uv_index: 2 }, patch);
    d.daily = { time: ['2026-10-09'], temperature_2m_max: [31], temperature_2m_min: [25] }; d.daily_units = { temperature_2m_max: '°C', temperature_2m_min: '°C' };
    Object.assign(d.hourly_units, { precipitation: 'mm', wind_gusts_10m: 'km/h', temperature_2m: '°C', relative_humidity_2m: '%' });
    const fill = v => d.hourly.time.map(() => v);
    Object.assign(d.hourly, { precipitation: fill(0), wind_gusts_10m: fill(10), precipitation_probability: fill(0), apparent_temperature: fill(d.current.apparent_temperature), uv_index: fill(2),
      temperature_2m: fill(d.current.temperature_2m), relative_humidity_2m: fill(d.current.relative_humidity_2m), wind_speed_10m: fill(5) });
    return d; };
  const set = (d, key, hour, v) => { d.hourly[key][d.hourly.time.indexOf('2026-10-09T' + hour)] = v; return d; };
  const line = (r, kind) => r.lines.find(l => l.kind === kind)?.text;
  // Sáng sương ẩm 23° ở Đà Nẵng, 9 giờ đã nóng: giờ hiện tại nặng gấp đôi nên vẫn là áo thun, không phải đồ thấm mồ hôi
  let d = base('2026-10-09T07:15', { temperature_2m: 23.4, apparent_temperature: 28.2, relative_humidity_2m: 97 });
  set(set(d, 'temperature_2m', '08:00', 26.3), 'relative_humidity_2m', '08:00', 88); set(set(d, 'temperature_2m', '09:00', 27.4), 'relative_humidity_2m', '09:00', 79);
  assert.equal(line(advice.outfitAdvice(d), 'clothes'), 'Áo thun, sơ mi mỏng.');
  // Sáng mặc áo dài tay, trưa nóng: nhắc mặc áo mỏng bên trong
  d = base('2026-10-09T07:15', { temperature_2m: 21, apparent_temperature: 21, relative_humidity_2m: 70 }); set(set(d, 'temperature_2m', '13:00', 32), 'relative_humidity_2m', '13:00', 60);
  assert.match(line(advice.outfitAdvice(d), 'clothes'), /^Áo dài tay mỏng\. Trưa nóng lên khoảng \d+°, mặc áo mỏng bên trong\.$/);
  // Ban ngày áo thun, tối xuống dưới 22°: mang áo khoác mỏng; dưới 18°: áo khoác; 23° thì thôi
  for (const [t, want] of [[17, 'Áo thun, sơ mi mỏng. Tối còn 17°, mang áo khoác.'], [21, 'Áo thun, sơ mi mỏng. Tối còn 21°, mang áo khoác mỏng.'], [23, 'Áo thun, sơ mi mỏng.']])
    assert.equal(line(advice.outfitAdvice(set(base('2026-10-09T15:15', { temperature_2m: 26, apparent_temperature: 26 }), 'temperature_2m', '21:00', t)), 'clothes'), want, `tối ${t}°`);
  // Cường độ mưa theo mm/giờ và mức chắc chắn
  assert.equal(line(advice.outfitAdvice(set(set(base('2026-10-09T15:15'), 'precipitation_probability', '17:00', 65), 'precipitation', '17:00', 1.2)), 'items'), 'Mang ô, mưa nhỏ lúc 17:00 (65%).');
  let r = advice.outfitAdvice(set(set(base('2026-10-09T15:15'), 'precipitation_probability', '17:00', 45), 'precipitation', '17:00', 9));
  assert.equal(line(r, 'items'), 'Mang áo mưa phòng mưa to lúc 17:00 (45%).'); assert.equal(r.detail, 'Có thể mưa to lúc 17:00');
  assert.equal(line(advice.outfitAdvice(base('2026-10-09T15:15', { weather_code: 51 })), 'items'), 'Ô hoặc áo mưa mỏng, đang mưa nhỏ.');
  r = advice.outfitAdvice(base('2026-10-09T15:15', { weather_code: 65 })); assert.equal(line(r, 'items'), 'Áo mưa kín, đang mưa to.'); assert.equal(r.detail, 'Đang mưa to'); assert.equal(line(r, 'activity'), 'Hạn chế ra đường, dễ ngập và trơn.');
  // Mưa muộn hơn trong ngày: mang ô nếu đi lâu, cất đồ phơi trước giờ mưa
  r = advice.outfitAdvice(set(base('2026-10-09T10:15'), 'precipitation_probability', '20:00', 70));
  assert.equal(line(r, 'items'), 'Mang ô nếu đi lâu, tối nay có thể mưa lúc 20:00 (70%).'); assert.equal(line(r, 'activity'), 'Hợp đi dạo, tập ngoài trời. Cất đồ phơi trước 20:00.');
  // Dông sắp tới lên đầu thẻ, kể cả khi đang nắng nóng
  d = set(base('2026-10-09T15:15'), 'weather_code', '17:00', 95); d.daily.temperature_2m_max = [36];
  r = advice.outfitAdvice(d); assert.equal(r.detail, 'Có thể dông lúc 17:00. Nắng nóng, cao nhất 36°'); assert.equal(line(r, 'items'), 'Áo mưa, có thể dông lúc 17:00.'); assert.equal(line(r, 'activity'), 'Ở trong nhà khi có sấm sét.');
  // Ô "Bây giờ" (mã của giờ đang diễn ra) là mưa/dông dù khối hiện tại chưa mưa: vẫn nhắc, không khuyên đi dạo
  r = advice.outfitAdvice(set(set(base('2026-10-09T15:15'), 'weather_code', '15:00', 61), 'precipitation_probability', '15:00', 35));
  assert.equal(line(r, 'items'), 'Mang ô phòng mưa nhỏ trong giờ này (35%).'); assert.equal(line(r, 'activity'), 'Cất đồ phơi, đi đâu nhớ mang ô.');
  r = advice.outfitAdvice(set(base('2026-10-09T15:15'), 'weather_code', '15:00', 95));
  assert.equal(r.detail, 'Có thể dông trong giờ này'); assert.equal(line(r, 'activity'), 'Ở trong nhà khi có sấm sét.');
  // Nhiều tín hiệu mưa: báo giờ sớm nhất, cường độ theo chính giờ đó; không khuyên chờ đến giờ khả năng cao nhất
  d = set(set(set(base('2026-10-09T15:15', { weather_code: 0, precipitation_probability: 5 }), 'weather_code', '15:00', 61), 'precipitation', '15:00', 0.3), 'precipitation_probability', '17:00', 80);
  set(d, 'precipitation_probability', '15:00', 5); r = advice.outfitAdvice(d);
  assert.equal(line(r, 'items'), 'Mang ô phòng mưa nhỏ trong giờ này (5%), khả năng cao nhất lúc 17:00 (80%).'); assert.equal(line(r, 'activity'), 'Cất đồ phơi, đi đâu nhớ mang ô.');
  d = set(set(set(base('2026-10-09T15:15'), 'weather_code', '16:00', 61), 'precipitation_probability', '16:00', 20), 'precipitation_probability', '18:00', 90); r = advice.outfitAdvice(d);
  assert.equal(line(r, 'items'), 'Mang ô phòng mưa nhỏ lúc 16:00 (20%), khả năng cao nhất lúc 18:00 (90%).'); assert.equal(line(r, 'activity'), 'Xong việc ngoài trời trước 16:00, cất đồ phơi.');
  d = set(set(set(base('2026-10-09T15:15'), 'precipitation_probability', '16:00', 50), 'precipitation', '17:00', 9), 'precipitation_probability', '17:00', 70); r = advice.outfitAdvice(d);
  assert.equal(line(r, 'items'), 'Mang áo mưa phòng mưa nhỏ lúc 16:00 (50%), mưa to lúc 17:00.'); assert.equal(r.detail, 'Mưa to lúc 17:00');
  // Giờ này 45%, 2 giờ sau mưa to: vật dụng và hoạt động cùng nói áo mưa
  d = set(set(set(base('2026-10-09T14:15'), 'precipitation_probability', '14:00', 45), 'precipitation', '16:00', 9), 'precipitation_probability', '16:00', 80); r = advice.outfitAdvice(d);
  assert.equal(line(r, 'items'), 'Mang áo mưa phòng mưa nhỏ trong giờ này (45%), mưa to lúc 16:00.'); assert.equal(line(r, 'activity'), 'Cất đồ phơi, đi đâu nhớ mang áo mưa.');
  // Cả chuỗi dữ liệu hai mô hình → MayModels.merge → gợi ý: khối 15 phút trời quang, giờ 14:00 mưa nhỏ, 16:00 mưa to
  d = base('2026-10-09T14:15', { weather_code: 0 });
  const ix = hh => d.hourly.time.indexOf('2026-10-09T' + hh), wc = d.hourly.weather_code.slice(), mm = d.hourly.precipitation.slice(), pp = d.hourly.precipitation_probability.slice();
  // API ghi mưa cho giờ trước mốc: mốc 15:00 = 14:00–15:00 (giờ đang diễn ra), mốc 17:00 = 16:00–17:00
  wc[ix('15:00')] = 61; mm[ix('15:00')] = 0.3; pp[ix('15:00')] = 5; wc[ix('17:00')] = 65; mm[ix('17:00')] = 9; pp[ix('17:00')] = 80;
  for (const [key, arr] of [['weather_code', wc], ['precipitation', mm], ['precipitation_probability', pp]]) {
    for (const m of ['icon_seamless', 'best_match']) { d.hourly[`${key}_${m}`] = arr.slice(); d.hourly_units[`${key}_${m}`] = d.hourly_units[key]; }
    delete d.hourly[key];
  }
  context.MayModels.merge(d); r = advice.outfitAdvice(d);
  assert.equal(d.current.weather_code, 61, 'thẻ chính theo ô "Bây giờ"');
  assert.equal(line(r, 'items'), 'Áo mưa, đang mưa nhỏ, có thể mưa to lúc 16:00.'); assert.equal(r.detail, 'Mưa to lúc 16:00'); assert.equal(line(r, 'activity'), 'Hạn chế ra đường, dễ ngập và trơn.');
  // 22 giờ: mưa lúc 0 giờ hôm sau vẫn nằm trong 3 giờ tới
  d = base('2026-10-09T22:15', { is_day: 0 }); d.hourly.precipitation_probability[d.hourly.time.indexOf('2026-10-10T00:00')] = 70;
  r = advice.outfitAdvice(d); assert.equal(line(r, 'items'), 'Mang ô, mưa nhỏ lúc 00:00 (70%).'); assert.equal(line(r, 'activity'), 'Xong việc ngoài trời trước 00:00, cất đồ phơi.');
  // UV theo giờ: khung nắng gắt kết thúc ở đầu giờ kế tiếp; đang trong khung thì "đến …"; ban đêm không nhắc
  d = base('2026-10-09T09:15'); for (const hh of ['10:00', '11:00', '12:00', '13:00', '14:00']) set(d, 'uv_index', hh, 8);
  r = advice.outfitAdvice(d); assert.equal(line(r, 'items'), 'Mũ, kính râm, kem chống nắng (UV 8, 10:00–15:00).'); assert.match(line(r, 'activity'), /^Tránh nắng 10:00–15:00, tập sáng sớm hoặc chiều mát\./);
  d.current.time = '2026-10-09T12:15'; r = advice.outfitAdvice(d); assert.equal(line(r, 'items'), 'Mũ, kính râm, kem chống nắng (UV 8, đến 15:00).');
  d.current.is_day = 0; assert.doesNotMatch(JSON.stringify(advice.outfitAdvice(d)), /kem chống nắng/);
  // Phơi đồ theo độ ẩm thấp nhất của các giờ còn sáng, không theo độ ẩm lúc sáng sớm
  d = base('2026-10-09T08:15', { relative_humidity_2m: 90 }); for (const hh of ['08:00', '09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00']) set(d, 'relative_humidity_2m', hh, hh < '11:00' ? 88 : 55);
  assert.match(line(advice.outfitAdvice(d), 'activity'), /Phơi đồ mau khô\./);
  // Gió giật từ cấp 6 (39 km/h)
  assert.match(line(advice.outfitAdvice(base('2026-10-09T15:15', { wind_gusts_10m: 45 })), 'activity'), /Gió giật 45 km\/h, đi xe máy giữ chắc tay lái\./);
  assert.doesNotMatch(line(advice.outfitAdvice(base('2026-10-09T15:15', { wind_gusts_10m: 38 })), 'activity'), /Gió giật/);
  // Không khí theo thang US AQI (US EPA): ≤ 100 không nhắc; 101–150 người nhạy cảm; > 150 lên đầu thẻ và không khuyên ra ngoài
  assert.doesNotMatch(JSON.stringify(advice.outfitAdvice(base('2026-10-09T15:15'), { aqi: 95 })), /AQI/);
  assert.equal(line(advice.outfitAdvice(base('2026-10-09T15:15'), { aqi: 120 }), 'activity'), 'Hợp đi dạo, tập ngoài trời. Người nhạy cảm nên bớt vận động mạnh ngoài trời (AQI 120).');
  r = advice.outfitAdvice(base('2026-10-09T15:15'), { aqi: 165 }); assert.equal(r.detail, 'Không khí xấu (AQI 165)'); assert.equal(line(r, 'activity'), 'Hạn chế vận động ngoài trời (AQI 165).');
  // Ngày bình thường, không có gì đặc biệt: gọn, không có mục Vật dụng
  r = advice.outfitAdvice(base('2026-10-09T15:15')); assert.equal(r.detail, ''); assert.equal(line(r, 'items'), undefined);
});
test('Nominatim: chuẩn hóa viết tắt, đổi kết quả sang địa điểm, tên tỉnh lỵ gần nhất khi không tra được', () => {
  const vn = context.MayVietnam;
  for (const [raw, want] of [['X. đông hải', 'Xã đông hải'], ['x.đông hải', 'Xã đông hải'], ['P.1, Q.3', 'Phường 1, Quận 3'], ['TT. Cái Nhum', 'Thị trấn Cái Nhum'], ['H. Đầm Dơi', 'Huyện Đầm Dơi'], ['TP. Huế', 'Thành phố Huế'], ['tx.Bình Minh', 'Thị xã Bình Minh'], ['xa dong hai', 'xa dong hai'], ['Hồ Chí Minh', 'Hồ Chí Minh']])
    assert.equal(vn.expand(raw), want, raw);
  const commune = { lat: '8.97', lon: '105.38', name: 'Xã Đông Hải', address: { village: 'Xã Đông Hải', county: 'Huyện Đầm Dơi', state: 'Tỉnh Cà Mau', country_code: 'vn' } };
  assert.deepEqual({ ...vn.fromOSM(commune) }, { name: 'Xã Đông Hải', admin1: 'Tỉnh Cà Mau', country: '', country_code: 'VN', latitude: 8.97, longitude: 105.38 });
  assert.equal(vn.fromOSM({ ...commune, address: { ...commune.address, country_code: 'la' } }), null);
  assert.equal(vn.fromOSM({ ...commune, lat: 'x' }), null);
  // Định vị: tiêu đề lấy cấp xã/phường, không lấy tên đường; thiếu xã thì lấy huyện
  // Thôn/ấp ở cấp thấp hơn không thay tên xã/phường (đối chiếu 26 xã/phường thật 26/11/2026: Xã Phú Lý từng hiện 'Ấp Lý Lịch').
  const hamlet = { lat: '11.1', lon: '107.0', address: { village: 'Ấp Lý Lịch', town: 'Xã Phú Lý', city: 'Thành phố Đồng Nai', country_code: 'vn' } };
  assert.equal(context.MayVietnam.fromOSM(hamlet, true).name, 'Xã Phú Lý'); assert.equal(context.MayVietnam.fromOSM(hamlet, true).admin1, 'Thành phố Đồng Nai');
  const rev = { name: 'Đường 1', address: { road: 'Đường 1', quarter: 'Phường 4', city: 'Thành phố Vĩnh Long', state: 'Tỉnh Vĩnh Long', country_code: 'vn' }, lat: 10.25, lon: 105.97 };
  assert.equal(vn.fromOSM(rev, true).name, 'Phường 4'); assert.equal(vn.fromOSM(rev, true).admin1, 'Tỉnh Vĩnh Long', 'bỏ cấp huyện/thành phố thuộc tỉnh đã giải thể từ 1/7/2025');
  // Vị trí đang đứng như iPhone: chỉ xã/phường + tỉnh; không ghi số nhà, đường, ấp/khóm/thôn (OSM hay cũ, Google Maps thường không có)
  const house = { lat: '10.25', lon: '105.97', address: { house_number: '88', road: 'Đường Hoàng Thái Hiếu', quarter: 'Khóm 3', suburb: 'Phường Long Châu', state: 'Tỉnh Vĩnh Long', country_code: 'vn' } };
  assert.deepEqual([vn.fromOSM(house, true).name, vn.fromOSM(house, true).admin1], ['Phường Long Châu', 'Tỉnh Vĩnh Long']);
  const old = { lat: '15.7', lon: '108.1', address: { village: 'Cà Dy', town: 'Xã Bến Giằng', city: 'Thành phố Đà Nẵng', country_code: 'vn' } };
  assert.deepEqual([vn.fromOSM(old, true).name, vn.fromOSM(old, true).admin1], ['Xã Bến Giằng', 'Thành phố Đà Nẵng'], 'tên làng/xã cũ không tiền tố không làm tên vị trí');
  const hn = { lat: '21', lon: '105.7', address: { hamlet: 'Thôn 2', road: 'Đường Kim Lan', suburb: 'Xã Bát Tràng', city: 'Hà Nội', country_code: 'vn' } };
  assert.deepEqual([vn.fromOSM(hn, true).name, vn.fromOSM(hn, true).admin1], ['Xã Bát Tràng', 'Hà Nội']);
  assert.equal(vn.fromOSM({ ...rev, address: { county: 'Huyện Đầm Dơi', state: 'Tỉnh Cà Mau', country_code: 'vn' } }, true).name, 'Tỉnh Cà Mau', 'không hiện huyện đã giải thể');
  assert.equal(vn.fromOSM({ lat: 1, lon: 1, address: { country_code: 'vn' } }, true), null);
  assert.equal(vn.nearest(10.2538, 105.9722).name, 'Gần Vĩnh Long'); assert.equal(vn.nearest(21.03, 105.85).name, 'Gần Hà Nội');
  assert.equal(vn.nearest(8.97, 105.38).latitude, 8.97);
  assert.equal(vn.isCommune('Thị trấn Cái Nhum'), false); assert.equal(vn.isCommune('Đặc khu Phú Quốc'), true);
});
test('Ban đêm gọi tên theo mây che phủ: Song Lộc mã 2 + mây 62% → Nhiều mây; ban ngày và mưa giữ nguyên mã', () => {
  const n = theme.nightCode;
  assert.equal(n(2, 0, 62), 3); assert.equal(n(0, 0, 5), 0); assert.equal(n(0, 0, 15), 1); assert.equal(n(3, 0, 40), 2);
  assert.equal(n(2, 1, 62), 2, 'ban ngày dùng tỉ lệ nắng'); assert.equal(n(61, 0, 95), 61, 'mưa giữ mã'); assert.equal(n(2, 0, undefined), 2); assert.equal(n(2, 0, 140), 2);
  assert.equal(theme.select({ weather_code: 2, is_day: 0, cloud_cover: 62 }).weather, 'cloudy'); assert.equal(theme.select({ weather_code: 2, is_day: 0, cloud_cover: 5 }).weather, 'sunny');
});
test('Giờ địa phương từ API: ngày không có thật, sai định dạng hoặc thiếu thì không thành mốc thời gian', () => {
  assert.equal(advice.localStamp('2026-10-09T15:00'), Date.UTC(2026, 9, 9, 15));
  for (const bad of ['2026-02-30T12:00', '2026-10-09T24:00', '2026-10-09 15:00', '', null, undefined]) assert.ok(Number.isNaN(advice.localStamp(bad)), String(bad));
});
test('Lượng mây cho hiệu ứng: quang · ít mây · mây rải rác · u ám (nhiều mây, mưa, dông)', () => {
  const c = (code, day, extra = {}) => theme.select({ weather_code: code, is_day: day, ...extra }).clouds;
  assert.equal(c(0, 1), 'none'); assert.equal(c(1, 1), 'few'); assert.equal(c(0, 0), 'none');
  assert.equal(c(1, 0), 'few'); assert.equal(c(2, 0), 'scattered'); assert.equal(c(3, 0), 'overcast');
  assert.equal(c(3, 1, { sunshine_duration: 300, interval: 900 }), 'scattered', 'ban ngày nắng xen mây'); assert.equal(c(3, 1, { sunshine_duration: 60, interval: 900 }), 'overcast');
  for (const code of [51, 61, 95]) assert.equal(c(code, 1), 'overcast');
  assert.equal(theme.select(null).clouds, '');
});
test('Pha Mặt Trăng theo ngày thật: trăng tròn 03/01/2026, trăng mới 18/01/2026; hình trăng đúng phía sáng', () => {
  const p = theme.moonPhase;
  assert.ok(Math.abs(p(Date.UTC(2026, 0, 3, 10, 3)) - 0.5) < 0.03, 'trăng tròn');
  const nw = p(Date.UTC(2026, 0, 18, 19, 52)); assert.ok(nw < 0.03 || nw > 0.97, 'trăng mới');
  assert.ok(p(Date.UTC(2026, 0, 10)) > 0.5 && p(Date.UTC(2026, 0, 10)) < 1, 'giữa hai mốc: trăng khuyết cuối tháng');
  assert.match(theme.moonPath(0.1), /A\d+(\.\d+)? 50 0 0 0 50 0Z/, 'lưỡi liềm đầu tháng: sáng bên phải');
  assert.match(theme.moonPath(0.4), / 0 0 1 50 0Z/, 'trăng gần tròn');
  assert.ok(theme.moonPath(0.9).includes('matrix(-1 0 0 1 100 0)'), 'cuối tháng: sáng bên trái');
});
test('Tìm theo tên: bỏ chữ chỉ cấp hành chính ở đầu vì tên GeoNames không kèm cấp', () => {
  const vn = context.MayVietnam;
  assert.deepEqual({ ...vn.splitQuery('X. đông hải') }, { level: 'xa', core: 'đông hải' }); assert.deepEqual({ ...vn.splitQuery('phường long châu') }, { level: 'phuong', core: 'long châu' });
  assert.deepEqual({ ...vn.splitQuery('Hà Nội') }, { level: '', core: 'Hà Nội' }); assert.deepEqual({ ...vn.splitQuery('Xã') }, { level: 'xa', core: 'Xã' });
});

test('Tra ngược ở cấp xã/phường (mức 10): lấy tên xã, phường, đặc khu; bỏ ấp, đường và huyện cũ; tên tỉnh cũ đổi sang tỉnh hiện hành', () => {
  const vn = context.MayVietnam, at = address => vn.fromOSM({ lat: 10.25, lon: 105.97, address: { country_code: 'vn', ...address } }, true);
  assert.equal(at({ suburb: 'Phường Thanh Đức', state: 'Tỉnh Vĩnh Long' }).name, 'Phường Thanh Đức');
  assert.equal(at({ village: 'Ấp Long Hòa', town: 'Xã Song Lộc', state: 'Tỉnh Vĩnh Long' }).name, 'Xã Song Lộc', 'bỏ ấp, lấy xã');
  assert.equal(at({ county: 'Huyện Châu Thành', village: 'Xã Long Đức', state: 'Tỉnh Vĩnh Long' }).name, 'Xã Long Đức', 'bỏ huyện đã giải thể');
  assert.equal(at({ city: 'Đặc khu Phú Quốc', state: 'An Giang' }).name, 'Đặc khu Phú Quốc');
  assert.equal(at({ suburb: 'Tổ dân phố 4', city: 'Buôn Ma Thuột', state: 'Tỉnh Đắk Lắk' }).name, 'Buôn Ma Thuột', 'không lấy tổ dân phố (dữ liệu thật ở Buôn Ma Thuột)');
  assert.equal(at({ suburb: 'Phường Đạo Thạnh', state: 'Tiền Giang' }).admin1, 'Đồng Tháp', 'tỉnh cũ trong dữ liệu bản đồ');
  assert.equal(vn.isCommune(at({ road: 'Đường số 1', state: 'Tỉnh Vĩnh Long' }).name), false, 'chỉ có đường: không phải tên xã, phải hỏi lại');
});

test('Gộp hai mô hình: mưa theo giờ khi best_match ≥ 0,5 mm, khả năng mưa trung bình, ngày mưa khi một mô hình ≥ 2 mm', () => {
  const M = context.MayModels, T = ['2026-12-30T09:00', '2026-12-30T10:00', '2026-12-30T11:00', '2026-12-30T12:00'];
  const d = { current: { time: '2026-12-30T09:15', weather_code: 2, precipitation: 0, precipitation_probability: 0 }, current_units: {},
    hourly: { time: T, weather_code_icon_seamless: [2, 2, 61, 3], weather_code_best_match: [51, 53, 51, 3], precipitation_icon_seamless: [0, 0, 0.4, 0],
      precipitation_best_match: [0.1, 0.5, 0.2, 0], precipitation_probability_icon_seamless: [0, 3, 50, null], precipitation_probability_best_match: [31, 47, 60, 20] },
    hourly_units: { weather_code_icon_seamless: 'wmo code', weather_code_best_match: 'wmo code', precipitation_icon_seamless: 'mm', precipitation_best_match: 'mm',
      precipitation_probability_icon_seamless: '%', precipitation_probability_best_match: '%' },
    daily: { time: ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'], weather_code_icon_seamless: [2, 61, 61, 95], weather_code_best_match: [61, 3, 63, 3],
      precipitation_sum_icon_seamless: [0, 1.2, 0.5, 0.3], precipitation_sum_best_match: [3, 0, 1.5, 0], precipitation_probability_max_icon_seamless: [3, 40, 50, 70],
      precipitation_probability_max_best_match: [76, 10, 60, 20], sunshine_duration_icon_seamless: [40000, 40000, 40000, 40000] },
    daily_units: {} };
  M.merge(d);
  // Theo mốc API: [2, 53, 61, 3]. Giờ HH:00–HH+1:00 lấy phần mưa ở mốc HH+1; mốc 11:00 là mưa của 10–11 giờ nên giờ 11–12 gọi theo mây
  assert.deepEqual([...d.hourly.weather_code], [53, 61, 3, 3], '0,1 mm của best_match chưa đủ; 0,5 mm thì gọi là mưa; ICON đã mưa thì giữ ICON');
  assert.deepEqual([...d.hourly.precipitation], [0.5, 0.4, 0, null]);
  assert.deepEqual([...d.hourly.precipitation_probability], [25, 55, 20, null], 'trung bình hai mô hình, thiếu một bên thì lấy bên còn lại');
  assert.equal(d.current.weather_code, 53, 'khối hiện tại theo ô "Bây giờ" (giờ 09:00–10:00)'); assert.equal(d.current.precipitation, 0.5); assert.equal(d.current.precipitation_probability, 25);
  assert.deepEqual([...d.daily.weather_code], [61, 3, 3, 95], 'best_match ≥ 2 mm → mưa; ICON mưa < 2 mm và best_match < 2 mm → không mưa; dông luôn giữ');
  assert.equal(d.daily.precipitation_sum[0], 3);
  assert.equal(context.MayTheme.sky(3, 1, context.MayTheme.ratio(d.daily.sunshine_duration[2], 43200)), 'cloudy', 'ngày mưa ít bị hạ thì gọi "Nhiều mây", không gọi theo giờ nắng');
  assert.equal(d.daily.sunshine_duration[0], 40000, 'ngày khác giữ giờ nắng');
  // Một mô hình (dữ liệu mẫu cũ): không đổi gì
  // ICON theo giờ đã mưa (không cần best_match thay) mà khối 15 phút chưa mưa: thẻ chính vẫn theo ô "Bây giờ"
  const now = { current: { time: '2026-12-30T10:20', weather_code: 2, precipitation: 0 }, hourly: { time: T, weather_code_icon_seamless: [2, 2, 61, 3], weather_code_best_match: [2, 2, 61, 3], precipitation_icon_seamless: [0, 0, 0.4, 0], precipitation_best_match: [0, 0, 0, 0] } };
  M.merge(now); assert.equal(now.current.weather_code, 61); assert.equal(now.current.precipitation, 0.4);
  // Tên trời (nắng/mây) của thẻ chính theo giờ đang diễn ra như ô "Bây giờ"; số "Mây che phủ" 15 phút giữ nguyên
  const T2 = ['2026-12-30T10:00', '2026-12-30T11:00'], two = (a, b = a) => ({ icon_seamless: a, best_match: b });
  const skyData = isDay => { const x = { current: { time: '2026-12-30T10:20', weather_code: 3, is_day: isDay, sunshine_duration: 900, interval: 900, cloud_cover: 10 }, hourly: { time: T2 } };
    for (const [key, v] of Object.entries({ weather_code: two([3, 3]), sunshine_duration: two([0, 300]), cloud_cover: two([80, 80]) })) for (const m in v) x.hourly[`${key}_${m}`] = v[m];
    return M.merge(x); };
  for (const isDay of [1, 0]) {
    const x = skyData(isDay), tile = context.MayTheme.nightCode(3, isDay, x.hourly.cloud_cover[0]);
    assert.equal(context.MayTheme.select(x.current).weather, context.MayTheme.sky(tile, isDay, 300 / 3600) ?? 'cloudy', isDay ? 'ban ngày theo giờ nắng của cả giờ' : 'ban đêm theo mây của giờ');
    assert.equal(x.current.cloud_cover, 10);
  }
  assert.equal(M.merge({ current: { time: '2026-12-30T10:20', weather_code: 3 }, hourly: { time: T2, weather_code: [2, 2] } }).current.sky, undefined, 'một mô hình giữ cách cũ');
  const one = { current: { time: '2026-12-30T10:15', weather_code: 2, precipitation_probability: 7 }, hourly: { time: T, weather_code: [2, 2, 2, 2], precipitation_probability: [0, 0, 0, 0] } };
  M.merge(one); assert.equal(one.current.precipitation_probability, 7); assert.deepEqual([...one.hourly.weather_code], [2, 2, 2, 2]);
  // Nhiệt độ: trung bình hai mô hình; hiện tại = trung bình ICON (15 phút) và best_match nội suy giữa hai mốc giờ
  const tt = { current: { time: '2026-12-30T19:30', temperature_2m: 27.2, apparent_temperature: 31 },
    hourly: { time: ['2026-12-30T19:00', '2026-12-30T20:00'], temperature_2m_icon_seamless: [27.4, 27], temperature_2m_best_match: [26.8, 26.4],
      apparent_temperature_icon_seamless: [31, 30.6], apparent_temperature_best_match: [null, 29] },
    daily: { time: ['2026-12-30'], temperature_2m_max_icon_seamless: [31.5], temperature_2m_max_best_match: [30.7], temperature_2m_min_icon_seamless: [26], temperature_2m_min_best_match: [25] } };
  M.merge(tt);
  assert.deepEqual([...tt.hourly.temperature_2m], [27.1, 26.7]); assert.deepEqual([...tt.hourly.apparent_temperature], [31, 29.8], 'thiếu một mô hình thì lấy mô hình còn lại');
  assert.equal(tt.current.temperature_2m, 26.9, '(27,2 + 26,6) / 2'); assert.equal(tt.daily.temperature_2m_max[0], 31.1); assert.equal(tt.daily.temperature_2m_min[0], 25.5);
  assert.equal(M.merge({ current: { time: '2026-12-30T19:30', temperature_2m: 27.2 }, hourly: { time: ['2026-12-30T19:00'], temperature_2m: [27] } }).current.temperature_2m, 27.2, 'một mô hình giữ nguyên');
  // Mã trời: mây, sương mù là tức thời (không dời); mưa của giờ trước không kéo sang giờ sau
  const sky2 = (codes, cloud) => M.merge({ hourly: { time: ['2026-12-30T00:00', '2026-12-30T01:00'], weather_code_icon_seamless: codes, weather_code_best_match: codes,
    cloud_cover_icon_seamless: cloud, cloud_cover_best_match: cloud, precipitation_best_match: [0, 0] } }).hourly.weather_code;
  assert.deepEqual([...sky2([0, 45], [10, 90])], [0, 45], 'sương mù lúc 01:00 không hiện ở ô 00:00');
  assert.deepEqual([...sky2([61, 3], [80, 20])], [3, 3], 'mưa ở mốc 00:00 là của giờ trước: ô 00:00 gọi theo mây 80 %');
  assert.deepEqual([...sky2([3, 61], [80, 90])], [61, 3], 'mưa của 00–01 giờ hiện ở ô 00:00');
  // Ngày cuối thiếu một giờ sau khi dời: khả năng mưa cao nhất vẫn theo bảng giờ (không giữ số của ICON)
  const H = Array.from({ length: 48 }, (_, k) => `2026-12-${k < 24 ? 30 : 31}T${String(k % 24).padStart(2, '0')}:00`), pr = H.map((_, k) => k === 46 ? 32 : 0);
  const last = M.merge({ hourly: { time: H, precipitation_probability_icon_seamless: pr, precipitation_probability_best_match: pr, weather_code_icon_seamless: H.map(() => 3), weather_code_best_match: H.map(() => 3) },
    daily: { time: ['2026-12-30', '2026-12-31'], precipitation_probability_max_icon_seamless: [0, 12], precipitation_probability_max_best_match: [0, 12] } });
  assert.deepEqual([...last.daily.precipitation_probability_max], [0, 32]);
  // Dông chỉ ở best_match (dưới 2 mm) vẫn được giữ
  const st = M.merge({ hourly: { time: ['2026-12-30T00:00'], weather_code_icon_seamless: [0], weather_code_best_match: [0] },
    daily: { time: ['2026-12-30'], weather_code_icon_seamless: [0], weather_code_best_match: [95], precipitation_sum_icon_seamless: [0], precipitation_sum_best_match: [1] } });
  assert.equal(st.daily.weather_code[0], 95);
});
test('Nhắc mang ô khi có giờ được gọi là mưa dù khả năng mưa dưới ngưỡng, không ghi phần trăm rỗng', () => {
  const d = fixture(); d.current.time = '2026-10-09T14:15'; d.current.weather_code = 2; d.current.precipitation_probability = 10;
  const i = d.hourly.time.indexOf('2026-10-09T16:00'); d.hourly.weather_code[i] = 53; d.hourly.precipitation_probability.fill(10);
  const r = advice.outfitAdvice(d), text = (r.lines || []).map(l => l.text || '').join(' ') + JSON.stringify(r);
  assert.match(text, /Mang ô phòng mưa lúc 16:00 \(10%\)/); assert.doesNotMatch(text, /null%/);
});
