// Đo thời gian mở trang: từ lệnh mở trang tới khi khối thời tiết hết trạng thái đang tải và đã có tên xã, phường.
// Dùng: node scripts/do-mo-trang.cjs > docs/thuc-nghiem/thoi-gian-mo-trang.txt
// Trang chạy trên máy (thư mục dist), số liệu thật (Open-Meteo, Nominatim), vị trí do Playwright cấp sẵn (Trà Vinh, sai số 15 m).
// Mỗi lần đo dùng một ngữ cảnh trình duyệt mới nên bộ nhớ đệm trống; đo xong đóng ngay để không gọi thêm Nominatim.
"use strict";
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const RUNS = 3, GEO = { latitude: 9.9465, longitude: 106.3679, accuracy: 15 };
const SIZES = [["máy tính", { viewport: { width: 1366, height: 768 } }], ["điện thoại giả lập", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]];

(async () => {
  const root = path.join(__dirname, "..", "dist");
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png" };
  const server = http.createServer((req, res) => {
    const p = path.join(root, new URL(req.url, "http://x").pathname.replace(/^\/$/, "/index.html"));
    if (!p.startsWith(root)) return res.writeHead(403).end();
    fs.readFile(p, (e, body) => e ? res.writeHead(404).end() : res.writeHead(200, { "Content-Type": types[path.extname(p)] || "application/octet-stream" }).end(body));
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  console.log(`Đo thời gian mở trang, Chrome ${browser.version()}, ${new Date().toISOString().slice(0, 16)} UTC, mỗi kích thước ${RUNS} lần`);
  for (const [label, opts] of SIZES) {
    const ms = [];
    for (let i = 0; i < RUNS; i++) {
      const ctx = await browser.newContext({ ...opts, geolocation: GEO, permissions: ["geolocation"], locale: "vi-VN" });
      const page = await ctx.newPage();
      const t0 = Date.now();
      await page.goto(url);
      await page.waitForFunction(() => document.getElementById("weather-content").getAttribute("aria-busy") === "false"
        && !document.getElementById("weather-view").hidden && /^(Xã|Phường|Đặc khu|Thị trấn) /.test(document.getElementById("place-name").textContent), null, { timeout: 60000 });
      ms.push(Date.now() - t0);
      const name = await page.locator("#place-name").innerText();
      await ctx.close();
      console.log(`${label}, lần ${i + 1}: ${ms.at(-1)} ms (${name})`);
      await new Promise(r => setTimeout(r, 4000)); // giãn cách các lần gọi Nominatim
    }
    const mean = ms.reduce((a, b) => a + b, 0) / ms.length;
    console.log(`${label}: ${ms.join(", ")} ms, trung bình ${(mean / 1000).toFixed(2)} giây`);
  }
  await browser.close(); server.close();
})().catch(e => { console.error(e); process.exitCode = 1; });
