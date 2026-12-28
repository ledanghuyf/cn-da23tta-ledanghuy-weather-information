// Thử gọi tên vị trí tại 28 điểm trên cả nước bằng đúng hàm nameCoordinates của trang (Nominatim thật, mức 18 rồi mức 10).
// Dùng: node scripts/goi-ten.cjs > docs/thuc-nghiem/goi-ten-28-diem.txt
// Trang chạy trên máy (thư mục dist), trình duyệt Chrome qua Playwright, không cấp quyền vị trí nên trang không tự gọi tên nơi đứng.
// Các lần gọi Nominatim đi qua hàng đợi của trang, cách nhau ít nhất 1 giây (chính sách Nominatim).
"use strict";
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");

const POINTS = [
  ["Trung tâm Hà Nội", "thành phố", 21.0285, 105.8542], ["Trung tâm TP. Hồ Chí Minh", "thành phố", 10.7769, 106.7009],
  ["Trung tâm Đà Nẵng", "thành phố", 16.0544, 108.2022], ["Trung tâm Huế", "thành phố", 16.4637, 107.5909],
  ["Trung tâm Hải Phòng", "thành phố", 20.8449, 106.6881], ["Trung tâm Cần Thơ", "thành phố", 10.0341, 105.788],
  ["Trung tâm Vinh", "thành phố", 18.6796, 105.6813], ["Trung tâm Quy Nhơn", "thành phố", 13.782, 109.219],
  ["Trung tâm Nha Trang", "thành phố", 12.2388, 109.1967], ["Trung tâm Buôn Ma Thuột", "thành phố", 12.6667, 108.05],
  ["Trung tâm Đà Lạt", "thành phố", 11.9404, 108.4583], ["Trung tâm Trà Vinh", "thành phố", 9.9347, 106.3453],
  ["Trung tâm TP. Vĩnh Long cũ", "thành phố", 10.2537, 105.9722], ["Mỹ Tho", "thành phố", 10.36, 106.36],
  ["Nông thôn Châu Thành, Trà Vinh cũ", "nông thôn", 9.873, 106.403], ["Ba Vì, Hà Nội", "nông thôn", 21.13, 105.39],
  ["Mù Cang Chải", "nông thôn", 21.853, 104.088], ["Sa Pa", "nông thôn", 22.3364, 103.8438],
  ["Đất Mũi, Cà Mau", "nông thôn", 8.606, 104.727], ["Tam Nông, Đồng Tháp", "nông thôn", 10.73, 105.52],
  ["Lý Sơn", "đảo", 15.3796, 109.1196], ["Phú Quốc", "đảo", 10.227, 103.964],
  ["Côn Đảo", "đảo", 8.6827, 106.607], ["Cát Bà", "đảo", 20.7272, 107.0485],
  ["Lũng Cú", "biên giới", 23.3636, 105.3163], ["Móng Cái", "biên giới", 21.524, 107.966],
  ["Châu Đốc", "biên giới", 10.7, 105.1167], ["Điện Biên Phủ", "biên giới", 21.386, 103.023],
];

(async () => {
  const root = path.join(__dirname, "..", "dist");
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png" };
  const server = http.createServer((req, res) => {
    const p = path.join(root, new URL(req.url, "http://x").pathname.replace(/^\/$/, "/index.html"));
    if (!p.startsWith(root)) return res.writeHead(403).end();
    fs.readFile(p, (e, body) => e ? res.writeHead(404).end() : res.writeHead(200, { "Content-Type": types[path.extname(p)] || "application/octet-stream" }).end(body));
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await (await browser.newContext({ permissions: [] })).newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => typeof nameCoordinates === "function");
  console.log(`Gọi tên vị trí bằng nameCoordinates (Nominatim mức 18, thiếu tên xã thì mức 10), ${new Date().toISOString().slice(0, 16)} UTC`);
  let commune = 0;
  for (const [label, kind, lat, lon] of POINTS) {
    const r = await page.evaluate(async ([a, b]) => { const p = await nameCoordinates(a, b); return { name: p.name, admin1: p.admin1, ok: MayVietnam.isCommune(p.name) }; }, [lat, lon]);
    if (r.ok) commune++;
    console.log(`${r.ok ? "XÃ " : "KHÁC"} | ${label} (${kind}; ${lat}, ${lon}) → ${r.name}${r.admin1 ? " · " + r.admin1 : ""}`);
  }
  console.log(`\nRa tên cấp xã, phường, đặc khu: ${commune}/${POINTS.length}`);
  await browser.close(); server.close();
})().catch(e => { console.error(e); process.exitCode = 1; });
