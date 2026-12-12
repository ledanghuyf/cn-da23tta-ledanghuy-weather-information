const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const fixture = require('./weather-fixture.cjs');
const context = vm.createContext({ Intl, Date });
for (const file of ['weather-config.js', 'weather-theme.js', 'recommendations.js', 'dashboard.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../dist/js', file), 'utf8'), context);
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
});
test('Gợi ý theo thời tiết: mức theo ngưỡng khí tượng VN (nóng: cao nhất ngày > 35°C; lạnh: TB ngày < 15°C, rét hại < 13°C), 3 dòng đúng số liệu', () => {
  // Giờ hiện tại 15:xx, hôm nay 25–31°C, 3 giờ tới không mưa trừ khi đặt riêng.
  const make = (patch, rain = {}, day = {}) => {
    const d = fixture(); Object.assign(d.current_units, { uv_index: '', apparent_temperature: '°C', relative_humidity_2m: '%' });
    Object.assign(d.current, { time: '2026-10-09T15:15', weather_code: 1, is_day: 1, temperature_2m: 27, apparent_temperature: 27, relative_humidity_2m: 60, precipitation_probability: 10, wind_speed_10m: 5, uv_index: 2 }, patch);
    d.daily = { time: ['2026-10-09'], temperature_2m_max: [31], temperature_2m_min: [25], ...Object.fromEntries(Object.entries(day).map(([k, v]) => [k, [v]])) };
    d.daily_units = { temperature_2m_max: '°C', temperature_2m_min: '°C', temperature_2m_mean: '°C' };
    d.hourly.precipitation_probability = d.hourly.precipitation_probability.map(() => 0);
    // Mặc định cảm nhận các giờ tới bằng cảm nhận hiện tại, UV theo giờ bằng UV hiện tại (ca riêng tự đặt khác).
    d.hourly.apparent_temperature = d.hourly.apparent_temperature.map(() => d.current.apparent_temperature);
    d.hourly.uv_index = d.hourly.uv_index.map(() => d.current.uv_index);
    for (const [hour, p] of Object.entries(rain)) d.hourly.precipitation_probability[d.hourly.time.indexOf('2026-10-09T' + hour)] = p; return d;
  };
  const a = (patch, rain, day) => advice.outfitAdvice(make(patch, rain, day)); const line = (r, kind) => r.lines.find(l => l.kind === kind)?.text;
  // Ngưỡng: nóng khi cao nhất VƯỢT QUÁ 35°C; lạnh khi TB ngày dưới 15°C (rét đậm), dưới 13°C (rét hại); thiếu TB thì (cao + thấp) / 2
  for (const [day, level] of [[{ temperature_2m_max: 35 }, 'normal'], [{ temperature_2m_max: 35.2 }, 'hot'], [{ temperature_2m_mean: 15 }, 'normal'], [{ temperature_2m_mean: 14.9 }, 'cold'], [{ temperature_2m_max: 18, temperature_2m_min: 10 }, 'cold'], [{ temperature_2m_max: 20, temperature_2m_min: 12 }, 'normal']])
    assert.equal(a({}, {}, day).level, level, JSON.stringify(day));
  let r = a({}); assert.equal(r.title, 'Bình thường · 27°'); assert.equal(r.detail, '', 'mức bình thường: không nhắc lại cao/thấp, cảm giác, độ ẩm'); assert.equal(r.scale, 28);
  assert.deepEqual(Array.from(r.lines, l => [l.kind, l.icon]), [['clothes', 'i-shirt'], ['activity', 'i-walk']], 'không cần mang gì thì bỏ mục Vật dụng');
  assert.deepEqual(Array.from(a({ weather_code: 61 }).lines, l => l.kind), ['clothes', 'items', 'activity']);
  r = a({ temperature_2m: 34, apparent_temperature: 39 }, {}, { temperature_2m_max: 36.4 }); assert.equal(r.title, 'Nóng · 34°'); assert.match(r.detail, /^Nắng nóng, cao nhất hôm nay 36°/); assert.equal(r.scale, 36.4); assert.match(line(r, 'clothes'), /đồ mỏng, sáng màu/);
  r = a({ temperature_2m: 13, apparent_temperature: 12 }, {}, { temperature_2m_mean: 14 }); assert.equal(r.title, 'Lạnh · 13°'); assert.match(r.detail, /^Rét đậm, trung bình hôm nay 14°/); assert.match(line(r, 'clothes'), /áo ấm/);
  r = a({ temperature_2m: 10, apparent_temperature: 8 }, {}, { temperature_2m_mean: 11 }); assert.match(r.detail, /^Rét hại/); assert.match(line(r, 'clothes'), /áo khoác dày.*găng tay/);
  // Không có số liệu ngày: dùng nhiệt độ hiện tại
  const noDaily = make({}); delete noDaily.daily; assert.equal(advice.outfitAdvice(noDaily).level, 'normal');
  // Trang phục/hoạt động theo nhiệt độ cảm nhận trong mức Bình thường
  assert.equal(line(a({}), 'items'), undefined); assert.match(line(a({}), 'activity'), /đi dạo.*Đồ phơi mau khô/);
  assert.match(line(a({ relative_humidity_2m: 85 }), 'clothes'), /thấm mồ hôi/); assert.match(line(a({ relative_humidity_2m: 85 }), 'activity'), /Độ ẩm cao \(85%\)/);
  assert.match(line(a({ temperature_2m: 22, apparent_temperature: 22 }), 'clothes'), /Áo dài tay mỏng/); assert.match(line(a({ temperature_2m: 18, apparent_temperature: 18, is_day: 0 }), 'activity'), /Tối lạnh/);
  // Cảm nhận trên 30° hoặc UV cao: tránh nắng giữa trưa; ban đêm không nhắc chống nắng
  r = a({ temperature_2m: 33, apparent_temperature: 36, uv_index: 8.4 }); assert.match(line(r, 'items'), /UV cao nhất 8,4.*kính râm/); assert.match(line(r, 'activity'), /Tránh vận động ngoài trời từ 15:00 đến/);
  r = a({ temperature_2m: 33, apparent_temperature: 36, uv_index: 2 }); assert.match(line(r, 'activity'), /khoảng 10–15 giờ/, 'nóng mà không có giờ UV cao: khung giờ chung');
  r = a({ temperature_2m: 33, apparent_temperature: 36, is_day: 0, uv_index: 0 }); assert.doesNotMatch(JSON.stringify(r), /kem chống nắng|kính râm/); assert.match(line(r, 'activity'), /Tối vẫn oi/);
  assert.doesNotMatch(line(a({}), 'activity'), /10–15 giờ/, 'cảm nhận 27° chưa cần tránh nắng giữa trưa');
  // Mưa: ≥ 30% (cả 3 giờ tới, ngưỡng chọn bằng đối chiếu METAR) → nhắc ô kèm giờ; 29% thì chưa; đang mưa/dông
  assert.match(line(a({}, { '17:00': 65 }), 'items'), /Khoảng 17:00 nhiều khả năng mưa \(65%\), nhớ mang ô hoặc áo mưa/); assert.match(line(a({}, { '17:00': 65 }), 'activity'), /Phơi đồ dưới mái che/);
  assert.equal(line(a({ precipitation_probability: 29 }), 'items'), undefined); assert.match(line(a({ precipitation_probability: 30 }), 'items'), /Vài giờ tới có thể mưa \(30%\), nhớ mang ô/);
  assert.match(line(a({ weather_code: 61 }), 'items'), /Trời đang mưa nhỏ/); assert.match(line(a({ weather_code: 61 }), 'activity'), /Đừng phơi đồ ngoài trời/);
  r = a({ weather_code: 95 }); assert.match(line(r, 'items'), /dông/); assert.match(line(r, 'activity'), /sấm sét/);
  assert.match(line(a({ wind_speed_10m: 42 }), 'activity'), /Gió khá mạnh \(42 km\/h\)/); assert.match(line(a({ is_day: 0 }), 'activity'), /Buổi tối dễ chịu/);
  assert.equal(a({ temperature_2m: null }), null);
  for (const d of [make({}), make({ is_day: 0 })]) assert.doesNotMatch(JSON.stringify(advice.outfitAdvice(d)), /lý tưởng|tuyệt vời|hãy tận hưởng/);
});
test('Gợi ý theo cả ngày, không máy móc: cảm nhận trung bình 3 giờ, nóng lên/mát đi, cường độ mưa, mưa muộn, dông sắp tới, UV theo giờ, gió giật, AQI', () => {
  const base = (time, patch = {}) => { const d = fixture(); Object.assign(d.current_units, { uv_index: '', apparent_temperature: '°C', relative_humidity_2m: '%', wind_gusts_10m: 'km/h' });
    Object.assign(d.current, { time, weather_code: 1, is_day: 1, temperature_2m: 27, apparent_temperature: 27, relative_humidity_2m: 60, precipitation_probability: 0, wind_speed_10m: 5, wind_gusts_10m: 10, uv_index: 2 }, patch);
    d.daily = { time: ['2026-10-09'], temperature_2m_max: [31], temperature_2m_min: [25] }; d.daily_units = { temperature_2m_max: '°C', temperature_2m_min: '°C' };
    d.hourly_units.precipitation = 'mm'; d.hourly_units.wind_gusts_10m = 'km/h';
    d.hourly.precipitation = d.hourly.time.map(() => 0); d.hourly.wind_gusts_10m = d.hourly.time.map(() => 10);
    d.hourly.precipitation_probability = d.hourly.time.map(() => 0); d.hourly.apparent_temperature = d.hourly.time.map(() => d.current.apparent_temperature); d.hourly.uv_index = d.hourly.time.map(() => 2);
    return d; };
  const set = (d, key, hour, v) => { d.hourly[key][d.hourly.time.indexOf('2026-10-09T' + hour)] = v; return d; };
  const line = (r, kind) => r.lines.find(l => l.kind === kind)?.text;
  // Một giờ nóng đột ngột không làm đổi hẳn trang phục: 31° bây giờ, 27° hai giờ tới → trung bình 28°
  let d = base('2026-10-09T15:15', { apparent_temperature: 31 }); set(d, 'apparent_temperature', '16:00', 27); set(d, 'apparent_temperature', '17:00', 27);
  assert.doesNotMatch(line(advice.outfitAdvice(d), 'clothes'), /đồ mỏng/i); assert.equal(advice.outfitAdvice(d).feels, 28);
  // Sáng mát, trưa nóng: nhắc mặc lớp mỏng; chiều nóng, tối mát: nhắc mang áo khoác
  d = base('2026-10-09T07:15', { apparent_temperature: 22 }); set(d, 'apparent_temperature', '13:00', 34);
  assert.match(line(advice.outfitAdvice(d), 'clothes'), /Trưa nóng dần, khoảng 13:00 cảm giác tới 34°/);
  d = base('2026-10-09T15:15', { apparent_temperature: 30 }); set(d, 'apparent_temperature', '21:00', 22);
  assert.match(line(advice.outfitAdvice(d), 'clothes'), /Tối trời mát dần, khoảng 21:00 cảm giác chỉ còn 22°, nhớ mang theo áo khoác/);
  // Cường độ mưa theo mm/giờ và mức chắc chắn theo khả năng mưa
  d = set(set(base('2026-10-09T15:15'), 'precipitation_probability', '17:00', 65), 'precipitation', '17:00', 1.2);
  assert.match(line(advice.outfitAdvice(d), 'items'), /^Khoảng 17:00 nhiều khả năng mưa nhỏ \(65%\), mang ô hoặc áo mưa mỏng là đủ/);
  d = set(set(base('2026-10-09T15:15'), 'precipitation_probability', '17:00', 45), 'precipitation', '17:00', 9);
  let r = advice.outfitAdvice(d); assert.match(line(r, 'items'), /^Khoảng 17:00 có thể mưa to \(45%\), mang áo mưa và hạn chế đi xa/); assert.equal(r.detail, 'Khoảng 17:00 có thể mưa to');
  assert.match(line(advice.outfitAdvice(base('2026-10-09T15:15', { weather_code: 51 })), 'items'), /^Trời đang mưa nhỏ/);
  r = advice.outfitAdvice(base('2026-10-09T15:15', { weather_code: 65 })); assert.match(line(r, 'items'), /^Trời đang mưa to/); assert.equal(r.detail, 'Đang mưa to'); assert.match(line(r, 'activity'), /đường dễ ngập/);
  // Mưa muộn hơn trong ngày (ngoài 3 giờ tới): nhắc mang theo khi đi lâu, không coi là sắp mưa
  r = advice.outfitAdvice(set(base('2026-10-09T15:15'), 'precipitation_probability', '20:00', 70));
  assert.match(line(r, 'items'), /^Tối nay có thể mưa vào khoảng 20:00 \(70%\), đi lâu thì mang theo ô/); assert.doesNotMatch(line(r, 'activity'), /Phơi đồ dưới mái che|mau khô/); assert.match(line(r, 'activity'), /cất trước khoảng 20:00/);
  // Dông sắp tới lên đầu thẻ, kể cả khi đang nắng nóng
  d = set(base('2026-10-09T15:15'), 'weather_code', '17:00', 95); d.daily.temperature_2m_max = [36];
  r = advice.outfitAdvice(d); assert.equal(r.detail, 'Khoảng 17:00 có thể có dông. Nắng nóng, cao nhất hôm nay 36°'); assert.match(line(r, 'items'), /^Khoảng 17:00 có thể có dông/); assert.match(line(r, 'activity'), /sấm sét/);
  // UV theo giờ: khung giờ UV cao còn lại trong ngày; ban đêm không nhắc
  d = base('2026-10-09T09:15'); for (const hh of ['10:00', '11:00', '12:00', '13:00', '14:00']) set(d, 'uv_index', hh, 8);
  r = advice.outfitAdvice(d); assert.match(line(r, 'items'), /Nắng gắt từ 10:00 đến 14:00 \(UV cao nhất 8\)/); assert.match(line(r, 'activity'), /Tránh vận động ngoài trời từ 10:00 đến 14:00/);
  d.current.is_day = 0; assert.doesNotMatch(JSON.stringify(advice.outfitAdvice(d)), /kem chống nắng/);
  // Gió giật từ cấp 6 (39 km/h)
  assert.match(line(advice.outfitAdvice(base('2026-10-09T15:15', { wind_gusts_10m: 45 })), 'activity'), /Gió giật mạnh, có lúc tới 45 km\/h/);
  assert.doesNotMatch(line(advice.outfitAdvice(base('2026-10-09T15:15', { wind_gusts_10m: 38 })), 'activity'), /Gió giật/);
  // Không khí theo thang US AQI (US EPA): ≤ 100 không nhắc; 101–150 nhóm nhạy cảm; > 150 lên đầu thẻ
  assert.doesNotMatch(JSON.stringify(advice.outfitAdvice(base('2026-10-09T15:15'), { aqi: 95 })), /AQI/);
  assert.match(line(advice.outfitAdvice(base('2026-10-09T15:15'), { aqi: 120 }), 'activity'), /Không khí không tốt cho người nhạy cảm \(AQI 120\)/);
  r = advice.outfitAdvice(base('2026-10-09T15:15'), { aqi: 165 }); assert.equal(r.detail, 'Không khí xấu (AQI 165)'); assert.match(line(r, 'activity'), /mọi người nên bớt vận động mạnh/); assert.doesNotMatch(line(r, 'activity'), /hợp đi dạo/, 'không khí xấu thì không khuyên ra ngoài');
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
  // Photon tra ngược (dự phòng khi Nominatim lỗi): ưu tiên tên xã/phường đầy đủ trong trường địa chỉ; ngoài VN thì bỏ qua
  const ph = (props) => vn.fromPhotonReverse([{ properties: { countrycode: 'VN', ...props } }], 9.93, 106.34);
  assert.deepEqual([ph({ name: 'Ấp 1', district: 'Phường Hòa Thuận', city: 'Thành phố Trà Vinh', state: 'Tỉnh Vĩnh Long' }).name, ph({ district: 'Phường Hòa Thuận', state: 'Tỉnh Vĩnh Long' }).admin1], ['Phường Hòa Thuận', 'Tỉnh Vĩnh Long']);
  assert.equal(ph({ name: 'Xã Long Đức', county: 'Huyện Châu Thành', state: 'Tỉnh Vĩnh Long' }).name, 'Xã Long Đức');
  // Chỉ có tên trơn (dữ liệu thật: locality "Long Châu" ở TP Vĩnh Long, district "Hoàn Kiếm" ở Hà Nội): dùng đúng tên đó, không đoán phường/xã
  assert.deepEqual([ph({ name: 'Thanh tra tỉnh', city: 'Vĩnh Long', locality: 'Long Châu', state: 'Vĩnh Long' }).name, ph({ city: 'Vĩnh Long', locality: 'Long Châu', state: 'Vĩnh Long' }).admin1], ['Long Châu', 'Vĩnh Long']);
  assert.equal(ph({ district: 'Hoàn Kiếm', city: 'Hà Nội', locality: 'Tổ dân phố Lý Thái Tổ 2' }).name, 'Hoàn Kiếm');
  assert.equal(ph({ district: 'Sài Gòn', city: 'Thành phố Hồ Chí Minh', locality: 'Khu phố 3' }).admin1, 'Thành phố Hồ Chí Minh');
  assert.equal(ph({ name: 'Đường 1', county: 'Huyện Châu Thành', state: 'Tỉnh Vĩnh Long' }), null, 'chỉ có huyện cũ thì không đoán');
  assert.equal(ph({ district: 'Sóc Trăng', city: 'Cần Thơ', locality: 'Đồng Tiến' }).name, 'Sóc Trăng', 'tên phường bắt đầu bằng Sóc/Buôn không bị coi là ấp');
  assert.equal(ph({ locality: '3 Dương Đông', city: 'Phú Quốc', state: 'An Giang' }).name, 'Phú Quốc', 'khu phố đánh số không làm tên vị trí');
  assert.equal(ph({ district: 'Phường Đạo Thạnh', state: 'Tiền Giang' }).admin1, 'Đồng Tháp', 'tên tỉnh cũ trong dữ liệu → tỉnh hiện hành');
  assert.equal(vn.fromPhotonReverse([{ properties: { countrycode: 'KH', district: 'Phường X' } }], 1, 1), null);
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
test('Tìm khi gõ: tách chữ cấp hành chính, sắp tên khớp và cấp lớn lên trước, bỏ trùng và nơi ngoài Việt Nam', () => {
  const vn = context.MayVietnam;
  assert.deepEqual({ ...vn.splitQuery('X. đông hải') }, { level: 'xa', core: 'đông hải' }); assert.deepEqual({ ...vn.splitQuery('phường long châu') }, { level: 'phuong', core: 'long châu' });
  assert.deepEqual({ ...vn.splitQuery('Hà Nội') }, { level: '', core: 'Hà Nội' }); assert.deepEqual({ ...vn.splitQuery('Xã') }, { level: 'xa', core: 'Xã' });
  const f = (name, kind, state, lat = 10, lon = 106, cc = 'VN') => ({ geometry: { coordinates: [lon, lat] }, properties: { name, osm_value: kind, state, countrycode: cc } });
  const names = (q, list) => Array.from(vn.rankPlaces(q, list), p => p.name + '|' + p.admin1);
  assert.deepEqual(names('lý sơn', [f('Lý Sơn', 'village', 'Thành phố Hồ Chí Minh'), f('Đảo Lý Sơn', 'island', 'Quảng Ngãi'), f('Đặc khu Lý Sơn', 'administrative', 'Quảng Ngãi'), f('Xã Nhân Lý', 'administrative', 'Lạng Sơn')]),
    ['Đảo Lý Sơn|Quảng Ngãi', 'Đặc khu Lý Sơn|Quảng Ngãi', 'Lý Sơn|Thành phố Hồ Chí Minh', 'Xã Nhân Lý|Lạng Sơn']);
  assert.deepEqual(names('xã đông hải', [f('Đông Hải', 'suburb', 'Hải Phòng'), f('Xã Đông Hải', 'administrative', 'Cà Mau'), f('Xã Đông Hải', 'administrative', 'Cà Mau'), f('Dong Hai', 'city', 'Savannakhet', 16, 104, 'LA'), f('Quảng trường', 'square', 'Cà Mau')]),
    ['Xã Đông Hải|Cà Mau', 'Đông Hải|Hải Phòng']);
  assert.deepEqual(names('sa p', [f('Phường Sa Đéc', 'administrative', 'Đồng Tháp'), f('Sa Pa', 'city', 'Lào Cai')]), ['Sa Pa|Lào Cai', 'Phường Sa Đéc|Đồng Tháp'], 'chữ đang gõ không khớp nhầm cấp hành chính');
  assert.deepEqual(names('vinh lo', [f('Trà Vinh', 'city', 'Vĩnh Long'), f('Vĩnh Long', 'state', '')]), ['Vĩnh Long|', 'Trà Vinh|Vĩnh Long'], 'gõ một phần, không dấu');
  const p = vn.rankPlaces('sa pa', [f('Sa Pa', 'city', 'Lào Cai', 22.333, 103.843)])[0]; assert.equal(p.latitude, 22.333); assert.equal(p.longitude, 103.843); assert.equal('kind' in p, false);
});

test('Tìm tới số nhà, đường, ấp: ghép tên nhà không tên, gõ địa chỉ thì địa chỉ lên trước, gõ địa danh thì kèm tối đa 3 địa chỉ', () => {
  const vn = context.MayVietnam, F = (name, key, value, extra = {}) => ({ properties: { name, osm_key: key, osm_value: value, countrycode: 'VN', state: 'Vĩnh Long', ...extra }, geometry: { coordinates: [106, 10] } });
  const house = F(undefined, 'place', 'house', { housenumber: '123', street: 'Đường Nguyễn Trãi', district: 'Bến Thành' });
  assert.equal(vn.rankPlaces('123 nguyễn trãi', [house])[0].name, '123 Đường Nguyễn Trãi');
  const shop = F('Bon Bon', 'shop', 'clothes', { street: 'Đường Nguyễn Trãi' }); assert.match(vn.rankPlaces('bon bon', [shop])[0].admin1, /^Đường Nguyễn Trãi/);
  assert.equal(vn.rankPlaces('bến xe', [F('Bến xe', 'highway', 'bus_stop')]).length, 0, 'bỏ trạm xe buýt, lối mòn');
  // Đơn vị đã giải thể 1/7/2025 không hiện; tỉnh/thành hiện hành, xã/phường và địa điểm (POI) mang tên cũ vẫn giữ
  const gone = ['Tỉnh Kiên Giang', 'Thành phố Trà Vinh', 'Huyện Đầm Dơi', 'Quận 1', 'Thị xã Bình Minh', 'Thị trấn Cái Nhum'].map(n => F(n, 'boundary', 'administrative'));
  assert.equal(vn.rankPlaces('x', gone).length, 0);
  assert.deepEqual(Array.from(vn.rankPlaces('x', [F('Tỉnh Vĩnh Long', 'boundary', 'administrative'), F('Thành phố Cần Thơ', 'place', 'city'), F('Phường Trà Vinh', 'boundary', 'administrative'), F('Bệnh viện tỉnh Kiên Giang', 'amenity', 'hospital')]), p => p.name),
    ['Tỉnh Vĩnh Long', 'Thành phố Cần Thơ', 'Phường Trà Vinh', 'Bệnh viện tỉnh Kiên Giang']);
  const list = [F('Ấp Long Hòa', 'place', 'hamlet'), F('Xã Long Hòa', 'boundary', 'administrative'), F('Đường Long Hòa', 'highway', 'residential')];
  assert.deepEqual(Array.from(vn.rankPlaces('ấp long hòa', list), p => p.name).slice(0, 1), ['Ấp Long Hòa']);
  assert.equal(vn.rankPlaces('long hòa', list)[0].name, 'Xã Long Hòa');
  const many = [F('Xã Hà', 'boundary', 'administrative'), ...[1, 2, 3, 4, 5].map(i => F('Quán Hà ' + i, 'amenity', 'cafe'))];
  assert.equal(vn.rankPlaces('hà', many).length, 4, 'địa danh + tối đa 3 địa chỉ'); assert.equal(vn.rankPlaces('số 5 hà', many).length, 6);
  assert.equal(vn.addressQuery('12 Lê Lợi'), true); assert.equal(vn.addressQuery('hẻm 59'), true); assert.equal(vn.addressQuery('Song Lộc'), false);
});
