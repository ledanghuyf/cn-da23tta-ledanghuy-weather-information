// Kiểm thử hồi quy cho các lỗi F01–F13 (review độc lập 30/12/2026). Kỳ vọng ghi tay từ dữ liệu đầu vào, không tính lại bằng chính
// hàm cần kiểm (khác tests/merge-models.cjs, vốn dùng model-merge.js để so giao diện với API thật).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ctx = vm.createContext({ Intl, Date }); ctx.globalThis = ctx;
for (const file of ['vietnam-border.js', 'model-merge.js', 'news.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../dist/js', file), 'utf8'), ctx);
const { MayVietnam: vn, MayModels: M, MayNews: news } = ctx;

test('F03 Khóm, ấp: dòng phụ ghi xã/phường đọc từ county, municipality…; không lấy huyện đã giải thể', () => {
  const osm = (address, lat = '9.917678', lon = '106.3259839') => vn.fromOSM({ name: 'Khóm 1', lat, lon, address: { country_code: 'vn', ...address } });
  assert.equal(osm({ quarter: 'Khóm 1', county: 'Phường Nguyệt Hóa', state: 'Tỉnh Vĩnh Long' }).admin1, 'Phường Nguyệt Hóa, Tỉnh Vĩnh Long');
  assert.equal(osm({ quarter: 'Khóm 1', city: 'Cà Mau', county: 'Phường Tân Thành', state: 'Tỉnh Cà Mau' }, '9.1755', '105.1481').admin1, 'Phường Tân Thành, Tỉnh Cà Mau');
  assert.equal(osm({ quarter: 'Khóm 1', municipality: 'Xã Long Hữu', state: 'Tỉnh Vĩnh Long' }).admin1, 'Xã Long Hữu, Tỉnh Vĩnh Long');
  assert.equal(osm({ quarter: 'Khóm 1', county: 'Huyện Đầm Dơi', state: 'Tỉnh Cà Mau' }, '8.97', '105.2').admin1, 'Tỉnh Cà Mau', 'county là huyện cũ: không ghi');
  assert.equal(osm({ quarter: 'Khóm 1', county: 'Thị trấn Cái Nhum', state: 'Tỉnh Vĩnh Long' }).admin1, 'Tỉnh Vĩnh Long', 'thị trấn đã giải thể');
  // Năm Khóm 1 ở Vĩnh Long (dữ liệu Nominatim thật 30/12/2026) có năm dòng phụ khác nhau
  const five = [['Phường Nguyệt Hóa', 9.917678, 106.3259839], ['Phường Trà Vinh', 9.9505883, 106.3395652], ['Phường Long Đức', 9.9387069, 106.3433289], ['Phường Cái Vồn', 10.0690446, 105.8231797], ['Phường Thanh Đức', 10.258006, 105.9806784]]
    .map(([county, lat, lon]) => osm({ quarter: 'Khóm 1', county, state: 'Tỉnh Vĩnh Long' }, String(lat), String(lon)).admin1);
  assert.equal(new Set(five).size, 5);
});

test('F12 Tọa độ thiếu hoặc sai bị loại, không thành 0,0; đảo và nơi sát biên giới vẫn nhận', () => {
  const at = (lat, lon) => vn.fromOSM({ name: 'Ấp A', lat, lon, address: { country_code: 'vn', state: 'Tỉnh Cà Mau' } });
  for (const [lat, lon] of [[null, ''], [undefined, undefined], ['', ''], ['  ', ' '], ['abc', '105'], [NaN, 105], [Infinity, 105], [{}, []], [true, false], ['9.1e', '105'], [95, 105], [9.1, 190], ['0', '0'], [13.75, 100.5]])
    assert.equal(at(lat, lon), null, `${String(lat)},${String(lon)}`);
  assert.equal(at(' 9.1794611 ', '105.531866').latitude, 9.1794611, 'chuỗi số có khoảng trắng hai đầu vẫn là số');
  for (const [lat, lon, where] of [['15.384', '109.118', 'Lý Sơn'], ['10.0', '104.0', 'Phú Quốc'], ['21.53', '107.97', 'Móng Cái'], ['22.4', '102.15', 'A Pa Chải'], ['8.68', '106.6', 'Côn Đảo'], ['16.5', '112.0', 'Hoàng Sa']])
    assert.ok(at(lat, lon), where);
});

test('F09 Cấp gõ không dấu, NFC hay NFD đều nhận đúng; tên so khớp bỏ dấu, viết tắt, tiền tố hành chính', () => {
  for (const [q, level] of [['ap long binh', 'ap'], ['Ấp Long Bình', 'ap'], ['Ấp Long Bình'.normalize('NFD'), 'ap'], ['khom 1', 'khom'], ['Khóm 1'.normalize('NFD'), 'khom'],
    ['thon 3', 'thon'], ['xom moi', 'xom'], ['ban na', 'ban'], ['soc trang', 'soc'], ['khu pho 2', 'khu pho'], ['to dan pho 5', 'to dan pho'],
    ['X. đông hải', 'xa'], ['xa dong hai', 'xa'], ['P.1', 'phuong'], ['đặc khu lý sơn', 'dac khu'], ['DAC KHU LY SON', 'dac khu'], ['thị trấn Cái Nhum', ''], ['long bình', '']])
    assert.equal(vn.levelOf(q), level, q);
  assert.equal(vn.subunitOf('ap long binh'), 'ap'); assert.equal(vn.subunitOf('xã đông hải'), '');
  assert.equal(vn.canonical('Phường Long Bình'.normalize('NFD')), vn.canonical('phuong long binh'));
  assert.equal(vn.canonical('TP. Hồ Chí Minh'), 'ho chi minh'); assert.equal(vn.canonical('Thành phố Hồ Chí Minh'), 'ho chi minh');
  assert.equal(vn.canonical('Ấp Long Bình'), 'ap long binh', 'không bỏ chữ ấp: Ấp Long Bình khác Long Bình');
  assert.equal(vn.canonical('Đà Lạt'), vn.canonical('Ðà Lạt'.replace(/Ð/g, 'Đ')));
});

test('F01, F02 Tỉnh của địa điểm và khoảng cách Haversine (các cặp trùng tên trong dữ liệu thật)', () => {
  assert.equal(vn.provinceOfPlace({ admin1: 'Xã Mỹ Yên, Tỉnh Tây Ninh' }), 'Tây Ninh');
  assert.equal(vn.provinceOfPlace({ admin1: 'Thành phố Đồng Nai' }), 'Đồng Nai');
  assert.equal(vn.provinceOfPlace({ admin1: 'Thành phố Hồ Chí Minh' }), 'Hồ Chí Minh');
  assert.equal(vn.provinceOfPlace({ admin1: '' }), null); assert.equal(vn.provinceOfPlace({ admin1: 'Paris' }), null);
  const km = (a, b, c, d) => vn.distanceBetween({ latitude: a, longitude: b }, { latitude: c, longitude: d });
  assert.ok(Math.abs(km(10.9, 106.85, 11.56362, 106.65813) - 76.6) < 1.5, 'hai Long Bình ở Đồng Nai cách ~77 km');
  assert.ok(Math.abs(km(10.3, 106.56667, 10.81667, 105.33333) - 146.7) < 2, 'hai Ấp Long Bình ở Đồng Tháp cách ~147 km');
  assert.ok(km(10.85, 106.83333, 10.8480998, 106.8314228) < 0.5, 'GeoNames và OSM của Phường Long Bình TP.HCM cùng một nơi');
  assert.ok(km(10.9, 106.85, 10.8480998, 106.8314228) < 7, 'Long Bình Đồng Nai sát Long Bình TP.HCM: chỉ khoảng cách thì dễ ghép nhầm');
});

test('F04 Tỉnh lỵ gần nhất chỉ là tên dự phòng; kết quả OSM thiếu tỉnh không bị gán tỉnh đoán', () => {
  // Phường Long Bình (TP.HCM) gần Biên Hòa hơn trung tâm TP.HCM: tỉnh lỵ gần nhất thuộc Đồng Nai
  assert.equal(vn.nearest(10.8480998, 106.8314228).name, 'Gần Biên Hòa');
  const r = vn.fromOSM({ name: 'Phường Long Bình', lat: '10.8480998', lon: '106.8314228', address: { country_code: 'vn' } });
  assert.equal(r.admin1, '', 'không ghi Đồng Nai'); assert.equal(r.country, 'Việt Nam');
  const ok = vn.fromOSM({ name: 'Phường Long Bình', lat: '10.8480998', lon: '106.8314228', address: { suburb: 'Phường Long Bình', city: 'Thành phố Hồ Chí Minh', country_code: 'vn' } });
  assert.equal(vn.provinceOfPlace(ok), 'Hồ Chí Minh');
});

test('F11 Tin theo vùng của tỉnh trước, tên địa điểm chỉ là dự phòng', () => {
  const region = (name, admin1, latitude, longitude = 106) => news.regionOf({ name, admin1, latitude, longitude });
  assert.equal(region('Vĩnh Long', 'Hà Tĩnh', 18.43733, 105.78052), 'trung', 'Vĩnh Long thuộc Hà Tĩnh');
  assert.equal(region('Vĩnh Long', 'Gia Lai', 14.06667, 109.03333), 'trung');
  assert.equal(region('Vĩnh Long', 'Vĩnh Long', 10.25369), 'nam');
  assert.equal(region('Ấp Long Bình', 'Xã Mỹ Yên, Tỉnh Tây Ninh', 10.642), 'nam');
  assert.equal(region('Vịnh Long', 'Hải Phòng', 20.95713), 'bac');
  assert.equal(region('Hà Nội', 'Ninh Bình', 20.47366), 'bac', 'tên trùng thủ đô nhưng tỉnh là Ninh Bình');
  assert.equal(region('Huế', '', 16.4619), 'trung', 'chưa rõ tỉnh: xét tên'); assert.equal(region('Nơi lạ', '', 21.0), 'bac', 'không khớp tên: xét vĩ độ');
});

// Phản hồi hai mô hình ghi tay (thứ tự mốc theo API: lượng mưa ở mốc HH là của giờ HH-1 → HH).
function twoModels({ ca = [3, 3, 3], cb = [3, 3, 3], ma = [0, 0, 0], mb = [0, 0, 0], day = {} } = {}) {
  return {
    current: { time: '2026-12-30T00:15', temperature_2m: 26, apparent_temperature: 29, precipitation: 0, weather_code: 3, is_day: 0 },
    hourly: { time: ['2026-12-30T00:00', '2026-12-30T01:00', '2026-12-30T02:00'],
      weather_code_icon_seamless: ca, weather_code_best_match: cb, precipitation_icon_seamless: ma, precipitation_best_match: mb,
      precipitation_probability_icon_seamless: [10, 40, 61], precipitation_probability_best_match: [20, 39, 80],
      temperature_2m_icon_seamless: [26, 25, 24], temperature_2m_best_match: [27, 26.5, 24.2], cloud_cover_icon_seamless: [80, 80, 80], cloud_cover_best_match: [80, 80, 80] },
    daily: { time: ['2026-12-30'], weather_code_icon_seamless: [day.ca ?? 3], weather_code_best_match: [day.cb ?? 3],
      precipitation_sum_icon_seamless: [day.sa ?? 0], precipitation_sum_best_match: [day.sb ?? 0],
      temperature_2m_max_icon_seamless: [31], temperature_2m_max_best_match: [32], temperature_2m_min_icon_seamless: [24], temperature_2m_min_best_match: [24.5] },
  };
}

test('F05 Dông không bị bỏ sót khi gộp: theo ngày, theo giờ, cả hai mô hình báo dông khác mức', () => {
  const day = (ca, sa, cb, sb) => M.merge(twoModels({ day: { ca, sa, cb, sb } })).daily;
  // [ICON mã, mm, best_match mã, mm] → [mã, mm, mô hình của tổng mưa]
  for (const [input, want] of [[[61, 3, 95, 6], [95, 6, 'best_match']], [[95, 1, 99, 2], [99, 2, 'best_match']], [[99, 5, 95, 8], [99, 5, 'icon_seamless']],
    [[96, 4, 96, 9], [96, 4, 'icon_seamless']], [[97, 2, 95, 0.1], [97, 2, 'icon_seamless']], [[0, 0, 95, 0.4], [95, 0.4, 'best_match']], [[61, 3, 63, 9], [61, 3, 'icon_seamless']]]) {
    const d = day(...input);
    assert.deepEqual([d.weather_code[0], d.precipitation_sum[0], d.precipitation_sum_model[0]], want, input.join(','));
  }
  // Theo giờ (mốc API 01:00 = giờ 00–01): ICON mưa 61, best_match dông 95 → ô 00:00 là dông với lượng mưa của best_match
  const h = M.merge(twoModels({ ca: [3, 61, 3], cb: [3, 95, 3], ma: [0, 1.2, 0], mb: [0, 4, 0] })).hourly;
  assert.equal(h.weather_code[0], 95); assert.equal(h.precipitation[0], 4);
  // ICON khô, best_match dông nhưng dưới 0,5 mm: giữ quy tắc mưa theo giờ (không đổi), như phép đối chiếu METAR
  assert.equal(M.merge(twoModels({ ca: [3, 3, 3], cb: [3, 95, 3], mb: [0, 0.2, 0] })).hourly.weather_code[0], 3);
  // Cả hai báo dông: lấy mã nặng hơn
  assert.equal(M.merge(twoModels({ ca: [3, 99, 3], cb: [3, 95, 3], ma: [0, 5, 0], mb: [0, 6, 0] })).hourly.weather_code[0], 99);
  assert.equal(M.merge(twoModels({ ca: [3, 95, 3], cb: [3, 96, 3], ma: [0, 5, 0], mb: [0, 6, 0] })).hourly.weather_code[0], 96);
});

test('F07 Tổng mưa ngày theo best_match được ghi nguồn; các ô giờ vẫn theo quy tắc giờ (không sửa số)', () => {
  // Đông Hải, Cà Mau 30/12/2026: ICON 0 mm, best_match 2,6 mm rải nhiều giờ nhỏ (mỗi giờ < 0,5 mm)
  const d = M.merge(twoModels({ ca: [3, 51, 51], cb: [3, 51, 51], ma: [0, 0, 0], mb: [0, 0.3, 0.4], day: { ca: 3, sa: 0, cb: 51, sb: 2.6 } }));
  assert.equal(d.daily.precipitation_sum[0], 2.6); assert.equal(d.daily.precipitation_sum_model[0], 'best_match');
  assert.deepEqual([...d.hourly.precipitation], [0, 0, null], 'giờ giữ ICON vì best_match dưới 0,5 mm/giờ; mốc cuối trống sau khi dời');
});

test('Gộp hai mô hình: giá trị kỳ vọng tính tay từ đầu vào (không dùng lại model-merge.js)', () => {
  const d = M.merge(twoModels({ ca: [3, 3, 61], cb: [3, 63, 3], ma: [0, 0, 2], mb: [0, 0.6, 0] }));
  // Khả năng mưa: trung bình làm tròn đến 1 % rồi dời một mốc: mốc API [15, 39.5→40, 70.5→71] → ô [40, 71, null]
  assert.deepEqual([...d.hourly.precipitation_probability], [40, 71, null]);
  // Mưa theo giờ: mốc API 01:00 ICON khô, best_match 63 với 0,6 mm ≥ 0,5 → lấy best_match; mốc 02:00 ICON đã mưa 61 → giữ ICON
  assert.deepEqual([...d.hourly.precipitation], [0.6, 2, null]);
  assert.deepEqual([...d.hourly.weather_code], [63, 61, 3], 'ô 02:00 không có giờ sau, mưa ở mốc 02:00 là của giờ trước → gọi theo mây 80 %');
  // Nhiệt độ: trung bình làm tròn 0,1 °C: (26+27)/2 = 26,5; (25+26,5)/2 = 25,75 → 25,8; (24+24,2)/2 = 24,1
  assert.deepEqual([...d.hourly.temperature_2m], [26.5, 25.8, 24.1]);
  assert.equal(d.daily.temperature_2m_max[0], 31.5); assert.equal(d.daily.temperature_2m_min[0], 24.3);
  // Hiện tại 00:15: ICON 26; best_match nội suy 27 + (26,5 − 27) × 0,25 = 26,875 → trung bình (26 + 26,875)/2 = 26,4375 → 26,4
  assert.equal(d.current.temperature_2m, 26.4);
  assert.equal(d.current.weather_code, 63); assert.equal(d.current.precipitation, 0.6); assert.equal(d.current.precipitation_probability, 40);
});

// ---- Review lần 2 (R01–R11, 31/12/2026) ----
test('R01 Tên trùng sau khi bỏ dấu chưa phải một nơi: cả hai có dấu thì phải đúng dấu; kiểu bỏ dấu cũ/mới, NFC/NFD vẫn bằng nhau', () => {
  for (const [a, b, want] of [['Đông Hải', 'Xã Đông Hải', 2], ['Đồng Hai', 'Xã Đông Hải', 0], ['Long Hoà', 'Long Hòa', 2], ['Thuỷ', 'Thủy', 2],
    ['Xã Đông Hải'.normalize('NFD'), 'Đông Hải', 2], ['Dong Hai', 'Xã Đông Hải', 1], ['TP. Hồ Chí Minh', 'Thành phố Hồ Chí Minh', 2], ['Ðà Lạt', 'Đà Lạt', 2], ['Long Bình', 'Long Hòa', 0]])
    assert.equal(vn.nameMatch(a, b), want, `${a} | ${b}`);
  assert.equal(vn.levelOf('Xã Bình An'), 'xa'); assert.equal(vn.levelOf('Phường Bình An'), 'phuong', 'khác cấp: samePlace không coi là một');
});

test('R03 ICON thiếu tổng mưa ngày (ngày cuối): số lấy best_match thì nguồn ghi best_match; 0 mm là có số, không phải thiếu', () => {
  const day = (sa, sb, ca = 3, cb = 3) => { const d = twoModels(); Object.assign(d.daily, { precipitation_sum_icon_seamless: [sa], precipitation_sum_best_match: [sb], weather_code_icon_seamless: [ca], weather_code_best_match: [cb] });
    const m = M.merge(d).daily; return [m.precipitation_sum[0], m.precipitation_sum_model[0]]; };
  // Vĩnh Long 06/01/2027 (API thật 31/12/2026): ICON null, best_match 0,6 mm; Đông Hải (Cà Mau): ICON null, best_match 1,8 mm
  assert.deepEqual(day(null, 0.6, null, 61), [0.6, 'best_match']);
  assert.deepEqual(day(null, 1.8, null, 61), [1.8, 'best_match']);
  assert.deepEqual(day(0, 0.6, 3, 61), [0, 'icon_seamless'], 'ICON có số 0 mm: vẫn là ICON');
  assert.deepEqual(day(null, null, null, null), [null, null], 'cả hai thiếu: không ghi nguồn');
  assert.deepEqual(day(1.2, null, 61, null), [1.2, 'icon_seamless']);
});

test('R04, T03 Dông của khối 15 phút nặng hơn mã giờ thì giữ (cả khi giờ cũng báo dông nhẹ hơn); sương mù 15 phút theo ô giờ', () => {
  const now = (raw, ca, cb = [3, 3, 3], ma = [0, 0, 0], mb = [0, 0, 0]) => { const d = twoModels({ ca, cb, ma, mb }); d.current.weather_code = raw; return M.merge(d).current.weather_code; };
  // [mã 15 phút, mã ô giờ] → mã thẻ hiện tại: luôn là mã dông nặng hơn trong hai mã
  for (const [raw, hour, want] of [[99, 95, 99], [96, 95, 96], [95, 99, 99], [99, 3, 99], [95, 61, 95], [97, 1, 97], [95, 95, 95]]) {
    const wet = hour >= 51, ca = [3, wet ? hour : 3, 3];
    assert.equal(now(raw, wet ? ca : [hour, 3, 3], [3, 3, 3], [0, wet ? 2 : 0, 0]), want, `${raw} → ${hour}`);
  }
  // Sương mù: theo ô giờ (Hà Nội 00:15 31/12/2026, API thật: current 45, mốc 00:00 mã 1). Lựa chọn thận trọng theo đối chiếu METAR
  // 27/11–28/12/2026 (9 sân bay có số liệu): mã 45/48 theo giờ của mô hình chưa lần nào trùng sương mù FG hay tầm nhìn < 1 km trong mẫu.
  assert.equal(now(45, [1, 45, 3]), 1); assert.equal(now(45, [3, 61, 3], [3, 3, 3], [0, 2, 0]), 61, 'giờ có mưa: lấy mưa');
  assert.equal(now(3, [3, 61, 3], [3, 3, 3], [0, 2, 0]), 61); assert.equal(now(1, [45, 3, 3]), 45, 'giờ có sương mù: lấy theo giờ');
});

test('T08 Mô hình được ưu tiên vì báo dông nhưng thiếu lượng mưa: giữ mã dông, không xóa lượng mưa hợp lệ của mô hình kia', () => {
  const d = twoModels({ ca: [3, 61, 3], cb: [3, 95, 3], ma: [0, 2, 0], mb: [0, null, 0] });
  Object.assign(d.daily, { weather_code_icon_seamless: [61], precipitation_sum_icon_seamless: [3], weather_code_best_match: [95], precipitation_sum_best_match: [null] });
  const m = M.merge(d);
  assert.deepEqual([m.daily.weather_code[0], m.daily.precipitation_sum[0], m.daily.precipitation_sum_model[0]], [95, 3, 'icon_seamless']);
  assert.equal(m.hourly.weather_code[0], 95); assert.equal(m.hourly.precipitation[0], 2, 'ô giờ giữ 2 mm của ICON');
});

test('T05, T06 Định vị: dòng phụ chỉ ghi tỉnh (không đưa phường cũ vào); tên làng trùng tỉnh cũ ở nơi khác không thành tỉnh đó', () => {
  const rev = (address, lat, lon) => vn.fromOSM({ lat, lon, address: { country_code: 'vn', ...address } }, true);
  const r = rev({ suburb: 'Phường Đông Hải', county: 'Phường Hạc Thành', state: 'Tỉnh Thanh Hóa' }, '19.8068895', '105.811989');
  assert.deepEqual([r.name, r.admin1], ['Phường Hạc Thành', 'Tỉnh Thanh Hóa']);
  const m = rev({ municipality: 'Xã A', state: 'Tỉnh Vĩnh Long' }, '10.0', '106.0');
  assert.deepEqual([m.name, m.admin1], ['Xã A', 'Tỉnh Vĩnh Long'], 'municipality được xét khi định vị như khi tìm kiếm');
  const hg = rev({ village: 'Hà Giang' }, '18.43733', '105.78052');
  assert.deepEqual([hg.name, hg.admin1], ['Hà Giang', ''], 'làng "Hà Giang" ở Hà Tĩnh (giả lập): không suy ra Tuyên Quang');
  assert.equal(vn.fromOSM({ name: 'Hà Giang', lat: 22.82, lon: 104.98, address: { country_code: 'vn' } }).admin1, 'Tuyên Quang', 'ở chính Hà Giang cũ thì vẫn nhận');
  assert.equal(vn.fromOSM({ name: 'Tỉnh Hà Giang', lat: 18.43733, lon: 105.78052, address: { country_code: 'vn' } }).admin1, 'Tuyên Quang', 'ghi rõ "Tỉnh" thì nhận');
});

test('Gió giật theo giờ là cực đại của giờ trước mốc (tài liệu Open-Meteo): dời một mốc như lượng mưa', () => {
  const d = twoModels(); Object.assign(d.hourly, { wind_gusts_10m_icon_seamless: [12, 30, 20], wind_gusts_10m_best_match: [14, 28, 22] });
  assert.deepEqual([...M.merge(d).hourly.wind_gusts_10m], [30, 20, null], 'ô 00:00 (giờ 00–01) lấy mốc 01:00 của ICON');
});

test('R06 Ranh giới Việt Nam: đảo thật GeoNames ghi VN đều nhận; 0,0 và lãnh thổ nước láng giềng vẫn loại', () => {
  // Tọa độ GeoNames thật 31/12/2026 trước đây bị loại nhầm
  for (const [lat, lon, where] of [[20.97268, 107.76578, 'Cô Tô'], [17.15371, 107.33755, 'Cồn Cỏ'], [8.43451, 104.83275, 'Hòn Khoai'], [9.8, 104.63333, 'Lại Sơn'],
    [10.31222, 104.32194, 'Hòn Tre Vinh'], [9.73987, 104.36332, 'Hòn Tre (Nam Du)'], [21.1373, 107.84873, 'Hòn Khoai Lang'],
    // dò toàn bộ 67.173 địa danh GeoNames VN (VN.zip 30/12/2026): các nơi có người ở, đảo, xã còn bị loại nhầm
    [15.95063, 108.52066, 'Xã Tân Hiệp (Cù Lao Chàm)'], [21.36667, 107.86667, 'Vĩnh Thực (Móng Cái)'], [8.94809, 104.52601, 'Hòn Chuối'], [18.79613, 105.96054, 'Hòn Mắt'],
    [20.62389, 107.15778, 'Đảo Long Châu'], [20.76392, 107.47792, 'Đảo Thượng Mai'], [9.97111, 109.08444, 'Hòn Hải'], [9.82028, 104.04432, 'Hòn Anh Tây'], [9.36566, 103.62699, 'Hòn Cái Bàn'], [17.9125, 106.67222, 'Hòn Ông']]) assert.ok(vn.contains(lat, lon), where);
  for (const [lat, lon, where] of [[0, 0, '0,0'], [10.48, 104.3, 'Kep (Campuchia)'], [10.61, 104.18, 'Kampot (Campuchia)'], [10.66, 103.25, 'Koh Rong (Campuchia)'], [13.75, 100.5, 'Bangkok'], [22.0, 108.3, 'Quảng Tây (Trung Quốc)'], [21.55, 108.12, 'Vạn Vĩ (Trung Quốc)'], [21.61, 108.35, 'Phòng Thành Cảng']])
    assert.equal(vn.contains(lat, lon), false, where);
});

test('R11 Tên và địa chỉ NFD từ API được chuẩn hóa NFC; tra ngược có hai xã/phường lồng nhau thì lấy cấp ngoài, như khi tìm kiếm', () => {
  assert.equal(vn.isCommune('Xã Đông Hải'.normalize('NFD')), true);
  const k = vn.fromOSM({ name: 'Khóm 1'.normalize('NFD'), lat: '9.917678', lon: '106.3259839', address: { country_code: 'vn', county: 'Phường Nguyệt Hóa'.normalize('NFD'), state: 'Tỉnh Vĩnh Long'.normalize('NFD') } });
  assert.equal(k.name, 'Khóm 1'); assert.equal(k.admin1, 'Phường Nguyệt Hóa, Tỉnh Vĩnh Long');
  const r = vn.fromOSM({ lat: '19.8068895', lon: '105.811989', address: { country_code: 'vn', suburb: 'Phường Đông Hải', county: 'Phường Hạc Thành', state: 'Tỉnh Thanh Hóa' } }, true);
  assert.equal(r.name, 'Phường Hạc Thành', 'Phường Đông Hải cũ đã nhập vào Phường Hạc Thành (NQ 1686/NQ-UBTVQH15)');
  const nfd = vn.fromOSM({ lat: '9.5646282', lon: '106.4500071', address: { country_code: 'vn', village: 'Ấp Bào'.normalize('NFD'), county: 'Xã Đông Hải'.normalize('NFD'), state: 'Tỉnh Vĩnh Long' } }, true);
  assert.equal(nfd.name, 'Xã Đông Hải');
});
