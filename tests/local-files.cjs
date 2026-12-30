// shortcut: trên máy phát triển (30/12/2026) Windows từ chối ngẫu nhiên kết nối của trình duyệt tới 127.0.0.1
// (net::ERR_NETWORK_ACCESS_DENIED), trang thiếu file JS nên kiểm thử lỗi ngẫu nhiên. Hàm này cho mọi context mở sau đó
// nhận file trong dist thẳng qua Playwright, không qua kết nối mạng. Gỡ khi máy hết lỗi.
const fs = require('node:fs');
const path = require('node:path');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };
module.exports = function serveLocal(browser, base, dist) {
  const make = browser.newContext.bind(browser);
  browser.newContext = async options => {
    const context = await make(options);
    await context.route(url => url.href.startsWith(base + '/'), route => {
      const pathname = new URL(route.request().url()).pathname;
      const file = path.resolve(dist, pathname === '/' ? 'index.html' : '.' + pathname);
      if (!file.startsWith(dist + path.sep)) return route.fulfill({ status: 403 });
      fs.readFile(file, (err, body) => err ? route.fulfill({ status: 404 })
        : route.fulfill({ status: 200, contentType: types[path.extname(file)] || 'application/octet-stream', body }));
    });
    return context;
  };
};
