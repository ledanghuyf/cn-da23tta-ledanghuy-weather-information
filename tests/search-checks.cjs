// Kiểm thử hồi quy tìm kiếm và link chia sẻ (F01–F04, F08–F10, F13; ca 19–22) trên trình duyệt thật.
// Dữ liệu mẫu chép từ phản hồi thật ngày 30/12/2026 của Open-Meteo Geocoding (GeoNames) và Nominatim, giữ đúng cấu trúc (address.county…).
const assert = require('node:assert/strict');
const gn = (id, name, admin1, latitude, longitude, admin2) => ({ id, name, admin1, ...(admin2 && { admin2 }), country: 'Việt Nam', country_code: 'VN', latitude, longitude });
const osm = (name, lat, lon, address) => ({ name, lat: String(lat), lon: String(lon), address: { country_code: 'vn', ...address } });
// "Long Bình": GeoNames có hai nơi ở Đồng Nai cách ~77 km (Biên Hòa; Hớn Quản, tỉnh cũ Bình Phước) và một ở TP.HCM sát Biên Hòa
const LONG_BINH = [gn(1, 'Long Bình', 'Quang Ngai', 15.26667, 108.8), gn(2, 'Long Bình', 'Da Nang', 15.43333, 108.66667), gn(3, 'Long Bình', 'Dak Lak', 13.45, 109.21667),
  gn(4, 'Long Bình', 'Dong Nai', 10.9, 106.85), gn(5, 'Long Bình', 'Binh Phuoc', 11.56362, 106.65813), gn(6, 'Long Bình', 'Ho Chi Minh City', 10.85, 106.83333), gn(7, 'Long Bình', 'Can Tho', 9.70861, 105.59444)];
const LONG_BINH_OSM = [osm('Phường Long Bình', 10.8480998, 106.8314228, { suburb: 'Phường Long Bình', city: 'Thành phố Hồ Chí Minh' }),
  osm('Phường Long Bình', 10.9726546, 106.8874294, { suburb: 'Phường Long Bình', city: 'Đồng Nai', state: 'Thành phố Đồng Nai' }),
  osm('Long Bình', 10.9481, 105.0836, { town: 'Long Bình', county: 'Xã Khánh Bình', state: 'Tỉnh An Giang' }),
  osm('Khóm Long Bình', 9.9535, 106.3464, { quarter: 'Khóm Long Bình', county: 'Phường Long Đức', state: 'Tỉnh Vĩnh Long' })];
// admin2: huyện cũ GeoNames ghi (phản hồi thật 31/12/2026)
const AP_LONG_BINH = [gn(21, 'Ấp Long Bình', 'Dong Thap', 10.3, 106.56667, 'Huyện Gò Công Tây'), gn(22, 'Ấp Long Bình', 'Dong Thap', 10.81667, 105.33333, 'Thị Xã Hồng Ngự'),
  gn(23, 'Ấp Long Bình', 'Vinh Long', 10.1, 106.05, 'Tam Bình'), gn(24, 'Ấp Long Bình', 'Tay Ninh', 11.25, 106.15, 'Huyện Hòa Thành'), gn(25, 'Long Bình', 'Vinh Long', 9.55, 106.41667, 'Huyện Duyên Hải')];
const AP_LONG_BINH_OSM = [osm('Ấp Long Bình', 10.642, 106.5253, { hamlet: 'Ấp Long Bình', village: 'Xã Mỹ Yên', state: 'Tỉnh Tây Ninh' })];
const KHOM_1_OSM = [osm('Khóm 1', 9.1686, 105.1438, { quarter: 'Khóm 1', county: 'Phường Lý Văn Lâm', state: 'Tỉnh Cà Mau' }),
  osm('Khóm 1', 9.1755, 105.1481, { quarter: 'Khóm 1', city: 'Cà Mau', county: 'Phường Tân Thành', state: 'Tỉnh Cà Mau' }),
  ...[['Phường Nguyệt Hóa', 9.917678, 106.3259839], ['Phường Trà Vinh', 9.9505883, 106.3395652], ['Phường Long Đức', 9.9387069, 106.3433289], ['Phường Cái Vồn', 10.0690446, 105.8231797], ['Phường Thanh Đức', 10.258006, 105.9806784]]
    .map(([county, lat, lon]) => osm('Khóm 1', lat, lon, { quarter: 'Khóm 1', county, state: 'Tỉnh Vĩnh Long' })),
  osm('Khóm 1', 16.7025, 107.2555, { village: 'Khóm 1', state: 'Tỉnh Quảng Trị' })]; // không biết thuộc xã nào: bỏ
const DONG_HAI_OSM = [osm('Xã Đông Hải', 9.1794611, 105.531866, { county: 'Xã Đông Hải', state: 'Tỉnh Cà Mau' }), osm('Xã Đông Hải', 9.5646282, 106.4500071, { county: 'Xã Đông Hải', state: 'Tỉnh Vĩnh Long' })];
const DONG_HAI = [gn(31, 'Đông Hải', 'Ha Tinh', 18.16667, 106.28333), gn(32, 'Đông Hải', 'Can Tho', 9.75336, 105.86515)];

module.exports = async ({ page, test, json, reset, ready, base, setGeocoding, setNominatim, setForecast, defaultNominatim, fixture }) => {
  let searches = 0, lastQ = null;
  // Nominatim giả: /search trả `list` (hoặc gọi hàm), /reverse như mặc định; đếm số lần tìm
  const nominatimSearch = list => setNominatim(async r => {
    const u = new URL(r.request().url());
    if (u.pathname !== '/search') return defaultNominatim(r);
    searches++; lastQ = u.searchParams.get('q');
    return typeof list === 'function' ? list(r, u) : json(r, list);
  });
  const names = () => page.locator('#search-results .result-name').allInnerTexts();
  const regions = () => page.locator('#search-results .result-region').allInnerTexts();
  // [tên, dòng phụ, khóa "vĩ độ,kinh độ,tên"] của từng dòng kết quả
  const rows = async () => Promise.all((await page.locator('#search-results .result-button').all()).map(async b => [await b.locator('.result-name').innerText(), await b.locator('.result-region').innerText(), await b.getAttribute('data-key')]));
  const done = () => page.waitForFunction(() => /Chọn nơi bạn muốn xem\.|Không tìm thấy|Chưa tìm được|Chưa tra/.test(document.getElementById('search-status').innerText) && !/Đang tìm thêm/.test(document.getElementById('search-status').innerText), null, { timeout: 10000 });
  const typed = async q => { const sent = page.waitForRequest(/geocoding-api\.open-meteo\.com/, { timeout: 8000 }); await page.locator('#location-input').fill(q); await sent;
    await page.waitForFunction(() => !document.getElementById('search-form').hasAttribute('aria-busy') && /Bấm “Tìm thêm”|Chưa tìm được/.test(document.getElementById('search-status').innerText), null, { timeout: 8000 }); };
  const enter = async () => { await page.locator('#location-input').press('Enter'); await done(); };

  await test('S01 F01, F02 “Long Bình”: giữ hai Long Bình cùng Đồng Nai cách 77 km; Phường Long Bình TP.HCM và Đồng Nai ghép đúng, không mất; không tìm Nominatim khi gõ', async () => {
    await reset(); searches = 0; setGeocoding(r => json(r, { results: LONG_BINH })); nominatimSearch(LONG_BINH_OSM);
    await typed('Long Bình');
    assert.equal(searches, 0, 'đang gõ: không gọi Nominatim tìm kiếm');
    const dongNai = (await regions()).filter(r => r.startsWith('Đồng Nai'));
    assert.equal(dongNai.length, 2, 'Biên Hòa và Hớn Quản là hai nơi'); assert.equal(new Set(dongNai).size, 2, 'R02: hai dòng cùng tên, cùng tỉnh có thông tin phân biệt');
    await enter();
    const r = await rows();
    const hcm = r.find(([n, reg]) => n === 'Phường Long Bình' && reg === 'Thành phố Hồ Chí Minh'), dn = r.find(([n, reg]) => n === 'Phường Long Bình' && reg === 'Thành phố Đồng Nai');
    assert.ok(hcm && hcm[2].startsWith('10.8480998,106.8314228'), 'Phường Long Bình TP.HCM giữ tọa độ OSM của chính nó');
    assert.ok(dn && dn[2].startsWith('10.9726546,106.8874294'), 'Phường Long Bình Đồng Nai giữ tọa độ OSM của chính nó');
    assert.ok(r.some(([n, reg, key]) => n === 'Long Bình' && reg === 'Đồng Nai' && key.startsWith('11.56362')), 'Long Bình Hớn Quản vẫn còn');
    assert.equal(r.filter(([n, reg]) => reg === 'Hồ Chí Minh').length, 0, 'bản GeoNames TP.HCM đã ghép vào bản OSM, không trùng');
    assert.equal(r.length, 7); assert.equal(new Set(r.map(x => x[2])).size, 7, 'mỗi bản ghi chỉ xuất hiện một lần');
    assert.equal(searches, 1);
  });

  await test('S02 F02, F09 Ấp Long Bình: hai ấp cùng Đồng Tháp cách 147 km đều còn; gõ không dấu “ap long binh” vẫn giữ ấp của OSM', async () => {
    await reset(); setGeocoding(r => json(r, { results: AP_LONG_BINH })); nominatimSearch(AP_LONG_BINH_OSM);
    await typed('ấp long bình');
    // R02: hai ấp cùng tên, cùng tỉnh phải phân biệt được bằng chữ (huyện cũ GeoNames ghi, khoảng cách tới nơi đang đứng)
    const dt = (await regions()).filter(r => r.startsWith('Đồng Tháp'));
    assert.equal(dt.length, 2); assert.equal(new Set(dt).size, 2, 'hai dòng Đồng Tháp không được giống hệt nhau');
    assert.ok(dt.some(r => r.includes('khu vực Gò Công Tây cũ')) && dt.some(r => r.includes('khu vực Hồng Ngự cũ')), dt.join(' / '));
    assert.ok(dt.every(r => /cách bạn \d+ km/.test(r)), 'có khoảng cách tới nơi đang đứng');
    assert.ok((await regions()).includes('Vĩnh Long'), 'dòng không trùng thì giữ nguyên dòng phụ ngắn');
    for (const q of ['ap long binh', 'ấp long bình', 'ẤP LONG BÌNH'.normalize('NFD')]) {
      await typed(q); await enter();
      assert.ok((await rows()).some(([n, reg]) => n === 'Ấp Long Bình' && reg === 'Xã Mỹ Yên, Tỉnh Tây Ninh'), q);
    }
    assert.equal((await names()).at(-1), 'Long Bình', 'gõ “ấp”: nơi không phải ấp xếp sau');
  });

  await test('S03 F03, F09 “khóm 1” (cả dạng NFD, không dấu): mỗi khóm ghi đúng phường từ address.county, không còn năm dòng giống nhau', async () => {
    for (const q of ['khóm 1', 'Khóm 1'.normalize('NFD'), 'khom 1']) {
      await reset(); setGeocoding(r => json(r, {})); nominatimSearch(KHOM_1_OSM);
      await typed(q); await enter();
      const reg = await regions();
      assert.equal(reg.length, 7, q); assert.equal(new Set(reg).size, 7, q);
      assert.ok(reg.includes('Phường Nguyệt Hóa, Tỉnh Vĩnh Long') && reg.includes('Phường Tân Thành, Tỉnh Cà Mau') && reg.includes('Phường Lý Văn Lâm, Tỉnh Cà Mau'), q);
    }
  });

  await test('S04 F08 Xếp hạng theo cấp người dùng gõ: “xã” thì xã trước phường; “ấp” thì ấp trước xã', async () => {
    await reset(); setGeocoding(r => json(r, {}));
    nominatimSearch([osm('Phường Long Bình', 10.8480998, 106.8314228, { suburb: 'Phường Long Bình', city: 'Thành phố Hồ Chí Minh' }), osm('Xã Long Bình', 10.4, 105.6, { county: 'Xã Long Bình', state: 'Tỉnh Đồng Tháp' })]);
    await typed('xã long bình'); await enter();
    assert.deepEqual(await names(), ['Xã Long Bình', 'Phường Long Bình']);
    nominatimSearch([osm('Xã Long Hòa', 9.6, 106.5, { county: 'Xã Long Hòa', state: 'Tỉnh Vĩnh Long' }), osm('Ấp Long Hòa', 9.9, 106.1, { hamlet: 'Ấp Long Hòa', village: 'Xã Long Hữu', state: 'Tỉnh Vĩnh Long' })]);
    await typed('ap long hoa'); await enter();
    assert.deepEqual(await names(), ['Ấp Long Hòa', 'Xã Long Hòa']);
  });

  await test('S09 “phường đông hải”: phường cũ nằm trong phường mới (Phường Đông Hải thuộc Phường Hạc Thành, Thanh Hóa) bị bỏ; phường hiện hành cùng tên vẫn giữ', async () => {
    await reset(); setGeocoding(r => json(r, {}));
    nominatimSearch([osm('Phường Đông Hải', 19.8069, 105.812, { suburb: 'Phường Đông Hải', county: 'Phường Hạc Thành', state: 'Tỉnh Thanh Hóa' }),
      osm('Phường Đông Hải', 20.8473, 106.7327, { suburb: 'Phường Đông Hải', city: 'Thành phố Hải Phòng' }), osm('Phường Đông Hải', 11.5622, 109.0129, { suburb: 'Phường Đông Hải', state: 'Khánh Hòa' })]);
    await typed('phường đông hải'); await enter();
    assert.deepEqual(await regions(), ['Thành phố Hải Phòng', 'Khánh Hòa']);
  });

  await test('S05 F10 GeoNames HTTP 503 mà OSM vẫn trả: giữ kết quả OSM, nói rõ nguồn lỗi; Nominatim 429: giữ kết quả GeoNames, có nút thử lại và thử lại được', async () => {
    await reset(); setGeocoding(r => json(r, { reason: 'busy' }, 503)); nominatimSearch(DONG_HAI_OSM);
    await typed('xã đông hải');
    assert.match(await page.locator('#search-status').innerText(), /mã 503/); assert.equal(await page.locator('.search-more').count(), 1, 'đang gõ mà GeoNames lỗi: có nút Tìm thêm');
    await enter();
    assert.deepEqual(await names(), ['Xã Đông Hải', 'Xã Đông Hải']);
    assert.match(await page.locator('#search-status').innerText(), /Tìm thấy 2 địa điểm\..*Chưa tra được Open-Meteo.*mã 503/);
    await reset(); searches = 0; setGeocoding(r => json(r, { results: [gn(41, 'Hưng Mỹ', 'Ca Mau', 8.9, 104.98333)] }));
    let fail = true;
    nominatimSearch(r => fail ? (fail = false, json(r, [], 429)) : json(r, [osm('Xã Hưng Mỹ', 9.913, 106.388, { county: 'Xã Hưng Mỹ', state: 'Tỉnh Vĩnh Long' })]));
    await typed('xã hưng mỹ'); await enter();
    assert.deepEqual(await names(), ['Hưng Mỹ'], 'giữ kết quả GeoNames');
    assert.match(await page.locator('#search-status').innerText(), /Chưa tra thêm được trong OpenStreetMap: Dịch vụ đang giới hạn.*thử lại/);
    assert.equal(await page.locator('.search-more').count(), 1, 'còn nút để thử lại');
    await page.locator('.search-more').click(); await done();
    assert.equal(searches, 2, 'lỗi không được nhớ: thử lại thì gọi lại'); assert.deepEqual(await names(), ['Xã Hưng Mỹ', 'Hưng Mỹ']);
    assert.equal(await page.locator('.search-more').count(), 0);
    // cùng truy vấn đã có kết quả thì không gọi lại dịch vụ (bộ nhớ phiên)
    await typed('xã hưng mỹ'); await enter(); assert.equal(searches, 2);
  });

  await test('S06 F13 “thành phố hồ chí minh”, “tp.hcm”: tỉnh lỵ và kết quả GeoNames cùng tọa độ chỉ hiện một lần', async () => {
    await reset(); setGeocoding(r => json(r, { results: [gn(51, 'Thành phố Hồ Chí Minh', 'Ho Chi Minh City', 10.82302, 106.62965)] }));
    for (const q of ['thành phố hồ chí minh', 'tp.hcm', 'TP. Hồ Chí Minh']) { await typed(q); assert.equal((await names()).length, 1, q); }
    setGeocoding(r => json(r, {})); await typed('kien giang'); assert.deepEqual(await names(), ['Rạch Giá'], 'không có bản GeoNames thì vẫn thêm tỉnh lỵ');
  });

  await test('S07 Ca 19, 20: đang focus một kết quả khi OSM về muộn thì focus vẫn ở đúng nơi; chọn lần lượt hai Xã Đông Hải đúng tên, tỉnh, tọa độ gọi dự báo', async () => {
    await reset(); setGeocoding(r => json(r, { results: DONG_HAI }));
    let release; const hold = new Promise(r => release = r);
    nominatimSearch(async r => { await hold; return json(r, DONG_HAI_OSM); });
    await page.locator('#location-input').fill('xã đông hải'); await page.locator('#location-input').press('Enter');
    await page.waitForFunction(() => document.querySelectorAll('#search-results .result-button').length === 2);
    await page.locator('#search-results .result-button').nth(1).focus();
    release(); await page.waitForFunction(() => document.querySelectorAll('#search-results .result-button').length === 4);
    assert.deepEqual(await names(), ['Xã Đông Hải', 'Xã Đông Hải', 'Đông Hải', 'Đông Hải'], 'xã của OSM lên đầu');
    assert.equal(await page.evaluate(() => document.activeElement?.querySelector('.result-region')?.textContent), 'Cần Thơ', 'focus không nhảy sang nơi khác');
    const asked = [];
    setForecast(r => { const u = new URL(r.request().url()); asked.push([u.searchParams.get('latitude'), u.searchParams.get('longitude')]); return json(r, fixture); });
    for (const [region, lat, lon] of [['Tỉnh Cà Mau', '9.1794611', '105.531866'], ['Tỉnh Vĩnh Long', '9.5646282', '106.4500071']]) {
      if (!(await page.locator('#search-results .result-button').count())) { await page.locator('#location-input').fill('xã đông hải'); await page.locator('#location-input').press('Enter'); await done(); }
      await page.locator('#search-results .result-button', { hasText: region }).click(); await ready();
      assert.equal(await page.locator('#place-name').innerText(), 'Xã Đông Hải'); assert.equal(await page.locator('#place-region').innerText(), region);
      assert.deepEqual(asked.at(-1), [lat, lon], region);
      await page.locator('#location-input').fill('');
    }
  });

  await test('S08 F04 Link chia sẻ Phường Long Bình (TP.HCM) không bị ghi Đồng Nai: tỉnh lấy từ tra ngược; tra ngược lỗi thì ghi Việt Nam', async () => {
    const link = `${base}/?lat=10.8480998&lon=106.8314228&place=${encodeURIComponent('Phường Long Bình')}`;
    const at = (lat, r) => new URL(r.request().url()).searchParams.get('lat') === lat;
    setNominatim(r => at('10.8480998', r) ? json(r, osm('', 10.8480998, 106.8314228, { suburb: 'Phường Long Bình', city: 'Thành phố Hồ Chí Minh' })) : defaultNominatim(r));
    await page.goto(link); await ready();
    await page.waitForFunction(() => document.getElementById('place-name').textContent === 'Phường Long Bình');
    await page.waitForFunction(() => document.getElementById('place-region').textContent === 'Hồ Chí Minh', null, { timeout: 8000 }); // điền sau khi tra ngược xong
    let asked = 0; setNominatim(r => at('10.8480998', r) ? (asked++, r.abort()) : defaultNominatim(r));
    await page.goto(link); await ready();
    await page.waitForFunction(() => document.getElementById('place-name').textContent === 'Phường Long Bình');
    await page.waitForFunction(() => document.getElementById('place-region').textContent === 'Việt Nam');
    await page.waitForTimeout(2500); assert.ok(asked >= 2, 'đã thử tra ngược (kể cả thử lại)');
    assert.equal(await page.locator('#place-region').innerText(), 'Việt Nam', 'chưa xác định được tỉnh: không đoán Đồng Nai');
    setNominatim(defaultNominatim);
  });

  // ---- Review lần 2 (R01–R09, 31/12/2026) ----
  await test('S10 R01 Xã và phường cùng tên cách 0,5 km là hai nơi; “Đồng Hai” không bị ghép vào Xã Đông Hải cách 11 km chỉ vì giống nhau khi bỏ dấu', async () => {
    await reset(); setGeocoding(r => json(r, {}));
    nominatimSearch([osm('Xã Bình An', 10.0, 106.0, { county: 'Xã Bình An', state: 'Tỉnh Vĩnh Long' }), osm('Phường Bình An', 10.0045, 106.0, { suburb: 'Phường Bình An', state: 'Tỉnh Vĩnh Long' })]);
    await typed('phường bình an'); await enter();
    assert.deepEqual(await names(), ['Phường Bình An', 'Xã Bình An'], 'cả hai còn, đúng cấp người dùng gõ đứng đầu');
    setGeocoding(r => json(r, { results: [gn(61, 'Đồng Hai', 'Vinh Long', 9.6646, 106.45)] })); nominatimSearch(DONG_HAI_OSM);
    await typed('xã đông hải'); await enter();
    const r = await rows();
    assert.ok(r.some(([n, reg]) => n === 'Đồng Hai' && reg === 'Vĩnh Long'), 'Đồng Hai còn riêng');
    assert.equal(r.filter(([n]) => n === 'Xã Đông Hải').length, 2);
  });

  await test('S11 R05 GeoNames treo, OSM đã trả: hiện kết quả OSM ngay (không chờ 15 giây), vẫn báo đang chờ; GeoNames về sau thì ghép, hết aria-busy', async () => {
    await reset(); let release; const hold = new Promise(r => release = r);
    setGeocoding(async r => { await hold; return json(r, { results: DONG_HAI }); }); nominatimSearch(DONG_HAI_OSM);
    const started = Date.now();
    await page.locator('#location-input').fill('xã đông hải'); await page.locator('#location-input').press('Enter');
    await page.waitForFunction(() => document.querySelectorAll('#search-results .result-button').length === 2, null, { timeout: 4000 });
    assert.ok(Date.now() - started < 4000, `hiện sau ${Date.now() - started} ms`);
    assert.deepEqual(await names(), ['Xã Đông Hải', 'Xã Đông Hải']);
    assert.match(await page.locator('#search-status').innerText(), /Tìm thấy 2 địa điểm\. Đang tìm thêm trong Open-Meteo/);
    assert.equal(await page.locator('#search-form').getAttribute('aria-busy'), 'true', 'còn một nguồn đang chờ');
    await page.locator('#search-results .result-button').nth(1).focus();
    release(); await done();
    assert.deepEqual(await names(), ['Xã Đông Hải', 'Xã Đông Hải', 'Đông Hải', 'Đông Hải']);
    assert.equal(await page.locator('#search-form').getAttribute('aria-busy'), null);
    assert.equal(await page.evaluate(() => document.activeElement?.querySelector('.result-region')?.textContent), 'Tỉnh Vĩnh Long', 'focus giữ đúng nơi khi nguồn sau về');
  });

  await test('S12 R08 Truy vấn nhiều cấp “khóm 1, phường thanh đức, vĩnh long”: đúng phường lên đầu dù nguồn trả theo thứ tự khác', async () => {
    await reset(); setGeocoding(r => json(r, {})); nominatimSearch(KHOM_1_OSM);
    for (const q of ['khóm 1, phường thanh đức, vĩnh long', 'khom 1, thanh duc, tinh vinh long']) {
      await typed(q); await enter();
      assert.equal((await regions())[0], 'Phường Thanh Đức, Tỉnh Vĩnh Long', q);
    }
    await typed('khóm 1, phường tân thành'); await enter();
    assert.equal((await regions())[0], 'Phường Tân Thành, Tỉnh Cà Mau');
    // T07: phần giữa trùng tên tỉnh cũ (Trà Vinh) là phường; tỉnh chỉ xét ở phần cuối
    await typed('khóm 1, Trà Vinh, Vĩnh Long'); await enter();
    assert.equal((await regions())[0], 'Phường Trà Vinh, Tỉnh Vĩnh Long');
  });

  await test('S13 R06 GeoNames ghi VN mà tọa độ 0,0 hoặc ngoài lãnh thổ: bỏ; đảo xa bờ (Cô Tô) vẫn giữ', async () => {
    await reset();
    setGeocoding(r => json(r, { results: [gn(71, 'Đông Hải', 'Ca Mau', 0, 0), gn(72, 'Đông Hải', 'Ca Mau', 13.75, 100.5), gn(31, 'Đông Hải', 'Ha Tinh', 18.16667, 106.28333)] }));
    await typed('đông hải');
    assert.deepEqual(await regions(), ['Hà Tĩnh']);
    setGeocoding(r => json(r, { results: [gn(73, 'Cô Tô', 'Quang Ninh', 20.97268, 107.76578)] }));
    await typed('cô tô'); assert.deepEqual(await names(), ['Cô Tô']);
  });

  await test('S14 R09 Đổi chữ là bỏ ngay danh sách cũ (không chọn nhầm nơi cũ trong 350 ms chờ); bàn phím trên điện thoại 320 và 390 px: Tab, Shift+Tab, Space ở “Tìm thêm”, Enter, Escape', async () => {
    await reset(); setGeocoding(r => json(r, { results: DONG_HAI })); nominatimSearch(DONG_HAI_OSM);
    await typed('xã đông hải'); assert.ok((await names()).length > 0);
    await page.locator('#location-input').press('End'); await page.keyboard.type('x');
    assert.equal(await page.locator('#search-results .result-button').count(), 0, 'ngay khi gõ thêm chữ, trước khi tìm lại');
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 800 }); await reset(); setGeocoding(r => json(r, { results: DONG_HAI })); nominatimSearch(DONG_HAI_OSM);
      await page.locator('#location-input').focus(); await page.keyboard.type('xã đông hải');
      await page.waitForFunction(() => /Bấm “Tìm thêm”/.test(document.getElementById('search-status').innerText), null, { timeout: 8000 });
      const focusIs = () => page.evaluate(() => { const a = document.activeElement; return a.id || a.className; });
      await page.keyboard.press('Tab'); assert.equal(await focusIs(), 'result-button', `${width}: Tab từ ô nhập tới kết quả đầu`);
      await page.keyboard.press('Shift+Tab'); assert.equal(await focusIs(), 'location-input', `${width}: Shift+Tab về ô nhập`);
      await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
      assert.equal(await focusIs(), 'search-more', `${width}: Tab tới “Tìm thêm”`);
      await page.keyboard.press('Space');
      assert.equal(await focusIs(), 'search-status', `${width}: focus về dòng trạng thái, không rơi về đầu trang`);
      await done(); assert.equal((await names()).length, 4);
      await page.keyboard.press('Tab'); assert.equal(await focusIs(), 'result-button', `${width}: Tab tiếp tới kết quả đầu`);
      assert.equal(await page.evaluate(() => document.activeElement.querySelector('.result-name').textContent), 'Xã Đông Hải');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${width}: không cuộn ngang`);
      await page.keyboard.press('Enter'); await ready();
      assert.equal(await page.locator('#place-name').innerText(), 'Xã Đông Hải');
      await page.locator('#location-drawer > summary').click(); await page.locator('#location-input').focus(); await page.keyboard.press('Escape');
      assert.equal(await page.locator('#location-drawer').evaluate(d => d.open), false, `${width}: Escape đóng bảng chọn`);
      assert.equal(await focusIs(), '', `${width}: focus về nút mở bảng`); // summary không có id/class
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
  });

  await test('S15 R07 Link chia sẻ mà tra ngược chỉ có tên làng trùng tên tỉnh (“Vĩnh Long” ở Hà Tĩnh): không suy ra tỉnh Vĩnh Long, ghi Việt Nam', async () => {
    const link = `${base}/?lat=18.43733&lon=105.78052&place=${encodeURIComponent('Vĩnh Long')}`;
    setNominatim(r => new URL(r.request().url()).searchParams.get('lat') === '18.43733' ? json(r, { lat: '18.43733', lon: '105.78052', address: { village: 'Vĩnh Long', country_code: 'vn' } }) : defaultNominatim(r));
    await page.goto(link); await ready();
    await page.waitForFunction(() => document.getElementById('place-name').textContent === 'Vĩnh Long');
    await page.waitForTimeout(3000); // đủ cho cả hai lượt tra ngược (mức 18 rồi mức 10, cách nhau 1 giây)
    assert.equal(await page.locator('#place-region').innerText(), 'Việt Nam');
    setNominatim(defaultNominatim);
  });

  // ---- Review lần 3 (T01, T04, T09, 31/12/2026) ----
  await test('S16 T01 Mốc Nominatim hỏng trong localStorage (Infinity, chuỗi rác, mốc tương lai) không làm treo hàng đợi', async () => {
    for (const bad of ['Infinity', 'abc', String(Date.now() + 864e5)]) {
      // trang chính đang giả lập trình duyệt chặn ghi lưu trữ (ca trước): ghi mốc hỏng bằng một trang khác cùng nguồn, trang chính vẫn đọc được
      const other = await page.context().newPage(); await other.goto(base); await other.evaluate(v => localStorage.setItem('may.nominatim.last', v), bad); await other.close();
      await reset();
      setGeocoding(r => json(r, {})); nominatimSearch(DONG_HAI_OSM);
      await typed('xã đông hải ' + bad.length); const started = Date.now(); await enter();
      assert.ok(Date.now() - started < 5000, `${bad}: xong sau ${Date.now() - started} ms`);
      assert.deepEqual(await names(), ['Xã Đông Hải', 'Xã Đông Hải'], bad);
    }
    const other = await page.context().newPage(); await other.goto(base); await other.evaluate(() => localStorage.removeItem('may.nominatim.last')); await other.close();
  });

  await test('S17 T04 admin2 là xã/phường hiện hành (GeoNames đã cập nhật, vd "Xã Lai Vung") thì không ghi "cũ"; cấp huyện thì ghi "khu vực … cũ"', async () => {
    await reset();
    // Cấu trúc như phản hồi thật (admin2 "Xã Lai Vung" của "Ấp An Ninh"); hai bản trùng tên, cùng tỉnh là dữ liệu giả lập
    setGeocoding(r => json(r, { results: [gn(81, 'Ấp An Ninh', 'Dong Thap', 10.25, 105.65, 'Xã Lai Vung'), gn(82, 'Ấp An Ninh', 'Dong Thap', 10.6, 105.4, 'Huyện Tam Nông'), gn(83, 'Ấp An Ninh', 'Dong Thap', 10.4, 106.3, 'Gò Công')] }));
    await typed('ấp an ninh');
    const reg = await regions();
    assert.ok(reg.some(r => r.includes('Xã Lai Vung') && !r.includes('cũ')), reg.join(' / '));
    assert.ok(reg.some(r => r.includes('khu vực Tam Nông cũ')), reg.join(' / '));
    assert.ok(reg.some(r => r.includes('khu vực Gò Công') && !r.includes('Gò Công cũ')), 'không rõ cấp: không ghi "cũ"');
  });

  await test('S18 T09 GeoNames lỗi mà vẫn có tỉnh lỵ từ bảng tỉnh trong máy: báo "Tìm thấy 1 địa điểm" kèm nguồn lỗi, không nói "chưa tìm được"', async () => {
    await reset(); setGeocoding(r => json(r, { reason: 'busy' }, 503));
    await typed('tỉnh vĩnh long');
    const status = await page.locator('#search-status').innerText();
    assert.deepEqual(await names(), ['Vĩnh Long']);
    assert.match(status, /^Tìm thấy 1 địa điểm\. Chưa tra được Open-Meteo: .*mã 503/); assert.doesNotMatch(status, /Chưa tìm được/);
  });
};
