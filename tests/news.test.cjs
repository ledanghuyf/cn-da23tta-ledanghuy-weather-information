const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const news = require('../netlify/functions/news.js');
const ctx = { globalThis: {}, AbortSignal }; ctx.globalThis = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../dist/js/news.js'), 'utf8'), ctx);
const client = ctx.MayNews;

const NOW = Date.parse('2026-11-26T13:00:00Z');
const item = (title, source, hoursAgo, link = 'https://news.google.com/rss/articles/x' + Math.random()) =>
  `<item><title>${title} - ${source}</title><link>${link}</link><pubDate>${new Date(NOW - hoursAgo * 3600e3).toUTCString()}</pubDate><source url="https://x.vn">${source}</source></item>`;
const rss = (...items) => `<?xml version="1.0"?><rss><channel>${items.join('')}</channel></rss>`;

test('Đọc RSS: tách nguồn khỏi tiêu đề, giải mã ký tự, chỉ giữ liên kết https có ngày đăng', () => {
  const xml = rss(item('Mưa &amp; gió ở Cần Thơ', 'VnExpress', 1), item('Tin lỗi', 'X', 1, 'http://khong-an-toan.vn'), '<item><title>Không ngày</title><link>https://a.vn</link></item>');
  const out = news.parseRss(xml);
  assert.equal(out.length, 1); assert.equal(out[0].title, 'Mưa & gió ở Cần Thơ'); assert.equal(out[0].source, 'VnExpress');
  // nguồn chỉ là đường link → giữ tên miền gọn
  assert.equal(news.parseRss(rss(item('Áp thấp nhiệt đới', 'https://www.thuonghieusanpham.vn/', 2)))[0].source, 'thuonghieusanpham.vn');
});

test('Lọc cột: đúng chủ đề, đúng vùng, bỏ "báo động" ở cột bão, bỏ bài cũ đăng lại, bỏ trùng, mới trước, tối đa 4', () => {
  const [weather, storm, salt] = news.REGIONS.nam, seen = new Set();
  const items = news.parseRss(rss(
    item('Mưa lũ ở Quảng Ngãi vượt báo động 3', 'A', 1), item('Tin bão mới nhất: áp thấp trên Biển Đông', 'B', 2),
    item('Thời tiết Nông vụ 5h35 | 7/9/2026 | Dự báo lũ ở ĐBSCL', 'C', 1), item('Triều cường ven biển Nam Bộ tiếp tục dâng', 'D', 3),
    item('Thời tiết TP.HCM có mưa 2-3 ngày tới', 'E', 4), item('Thời tiết Hà Nội rét đậm', 'F', 1), item('Dự báo thời tiết miền Tây ngày 27/11', 'G', 0.5)));
  assert.deepEqual(news.pick(items, storm, seen, NOW).map(n => n.source), ['B']);
  assert.deepEqual(news.pick(items, weather, seen, NOW).map(n => n.source), ['G', 'E'], 'Hà Nội không thuộc Nam Bộ; "2-3 ngày" không phải ngày tháng');
  assert.deepEqual(news.pick(items, salt, seen, NOW).map(n => n.source), ['D'], 'bài "7/9/2026" là bài cũ đăng lại');
  assert.equal(news.pick(items, storm, seen, NOW).length, 0, 'tin đã hiện ở cột trước không lặp lại');
});

test('Hàm tin: lưu đệm 15 phút, một nguồn lỗi vẫn trả các cột còn lại, tất cả lỗi thì báo lỗi', async () => {
  news.cache.clear(); let calls = 0;
  const ok = async () => { calls++; return { ok: true, text: async () => rss(item('Dự báo thời tiết Cần Thơ hôm nay', 'H', 1), item('Bão số 15 vào Biển Đông', 'I', 1)) }; };
  const data = await news.getNews('nam', ok, NOW);
  assert.equal(data.columns.length, 3); assert.equal(data.columns[0].items[0].source, 'H'); assert.equal(data.columns[1].items[0].source, 'I');
  await news.getNews('nam', ok, NOW + 10 * 60e3); assert.equal(calls, 3, 'trong 15 phút dùng lại bộ đệm');
  news.cache.clear();
  await assert.rejects(news.getNews('bac', async () => ({ ok: false, status: 503 }), NOW));
  assert.equal((await news.getNews('vung-la', ok, NOW)).region, 'nam', 'vùng lạ thì dùng Nam Bộ');
});

test('Xác định vùng theo tỉnh (tên mới và cũ) rồi theo vĩ độ; ghi thời gian kiểu "x giờ trước"', () => {
  assert.equal(client.regionOf({ name: 'Xã Song Lộc', admin1: 'Tỉnh Vĩnh Long' }), 'nam');
  assert.equal(client.regionOf({ name: 'Phường 1', admin1: 'Tỉnh Bến Tre' }), 'nam');
  assert.equal(client.regionOf({ name: 'Đà Lạt', admin1: 'Lâm Đồng', latitude: 11.94 }), 'trung');
  assert.equal(client.regionOf({ name: 'Hoàn Kiếm', admin1: 'Hà Nội', latitude: 21.03 }), 'bac');
  assert.equal(client.regionOf({ name: 'Gần đâu đó', latitude: 10.5 }), 'nam');
  assert.equal(client.regionOf({ name: 'Gần đâu đó', latitude: 16 }), 'trung');
  assert.equal(client.ago(new Date(NOW - 5 * 60e3).toISOString(), NOW), '5 phút trước');
  assert.equal(client.ago(new Date(NOW - 3 * 3600e3).toISOString(), NOW), '3 giờ trước');
  assert.equal(client.ago(new Date(NOW - 50 * 3600e3).toISOString(), NOW), '2 ngày trước');
});

test('Tin: một truy vấn lỗi thì thử lại; lỗi hẳn thì cột ghi failed và chỉ lưu đệm 1 phút', async () => {
  news.cache.clear(); let calls = 0;
  const flaky = async url => { calls++; if (calls === 1) throw new Error('timeout'); return { ok: true, text: async () => rss(item('Triều cường Nam Bộ dâng cao', 'J', 1), item('Dự báo thời tiết Cần Thơ', 'K', 1), item('Bão số 15 trên Biển Đông', 'L', 1)) }; };
  const d1 = await news.getNews('nam', flaky, NOW);
  assert.ok(d1.columns.every(c => !c.failed), 'lỗi lần đầu được thử lại thành công'); assert.equal(d1.columns[2].items[0].source, 'J');
  news.cache.clear();
  const saltDown = async url => decodeURIComponent(url).includes('triều') ? { ok: false, status: 503 } : { ok: true, text: async () => rss(item('Dự báo thời tiết Cần Thơ', 'K', 1)) };
  const d2 = await news.getNews('nam', saltDown, NOW);
  assert.equal(d2.columns[2].failed, true); assert.equal(d2.columns[0].failed, undefined);
  let again = 0; await news.getNews('nam', async u => { again++; return saltDown(u); }, NOW + 61e3);
  assert.ok(again > 0, 'có cột lỗi thì sau 1 phút lấy lại, không giữ 15 phút');
});
