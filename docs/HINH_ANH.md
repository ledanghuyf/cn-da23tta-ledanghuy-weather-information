# Logo, biểu tượng và hình ảnh — phiên bản 3.1.0

Tên hiển thị thống nhất: **Thời tiết**.

## Tài nguyên website đang dùng

| Tài nguyên trong `dist` | Vị trí sử dụng |
|---|---|
| `assets/favicon.svg?v=3.1.0` | Logo (nền xanh trời, mặt trời sau đám mây trắng) dùng chung cho tab trình duyệt (`favicon`), thanh đầu trang (`img.brand-logo`, `32×32`) và chân trang (`img.footer-logo`, `24×24`). |
| `index.html` (`<svg class="icon-definitions">`) | 12 biểu tượng thời tiết (`clear`, `moon`, `partly-cloudy`, `night-cloud`, `cloudy`, `rain`, `night-rain`, `showers`, `storm`, `snow`, `fog`, `unknown`) và các biểu tượng giao diện `#i-*`, nhúng sẵn và gọi bằng `<use href="#id">` (không tải tệp ngoài). |
| `assets/clouds/*.webp` | Ảnh mây trắng nhiều tầng (xa, giữa, gần, phủ) trôi theo gió trên nền trời. |
| `assets/cloud-*.svg`, `assets/bolt.svg` | Lớp mây mỏng và tia chớp khi dông (CSS). |
| `assets/moon.webp` | Ảnh Mặt Trăng (NASA LRO, public domain), che theo pha trăng thật của ngày. |

Biểu tượng thời tiết đổi theo dữ liệu API ở khung hiện tại, dự báo theo giờ (`.hour-tile`), dự báo 7 ngày và tổng quan ngày. Logo luôn giữ nguyên. Mọi `<img>` và `<svg>` khai báo `width`, `height` để tránh nhảy bố cục; ảnh trang trí có `alt=""`. CSS, JS và logo dùng chung chuỗi phiên bản `?v=3.1.0` để trình duyệt tải bản mới sau mỗi lần cập nhật.

## Bố cục máy tính và điện thoại

- **Máy tính (`> 760px`)**: thanh đầu trang có logo và ô tìm địa điểm; dưới đó là thanh chọn ngày, các mục Tổng quan / Dự báo / Chỉ số, khối thời tiết hiện tại căn giữa trên nền trời, rồi các khung kính: gợi ý theo thời tiết, dự báo theo giờ, dự báo 7 ngày, ô chỉ số, chất lượng không khí, tin thời tiết – thiên tai.
- **Điện thoại (`<= 760px`)**: bố cục một cột; ô tìm kiếm nằm trong ngăn thu gọn **Chọn địa điểm** (`<details id="location-drawer">`, đóng bằng `Escape`); dải mục dính đầu màn hình khi cuộn; mặt trời, mặt trăng ở khoảng trời trống bên phải ngang tên nơi.

## Kiểm tra

Bộ kiểm thử Playwright (`npm test`, `npm run test:mobile`) kiểm tra ở các độ rộng từ 320 px đến 1440 px: không lỗi console, ảnh tải được, không tràn ngang. Chưa kiểm chứng trên điện thoại vật lý với Safari iOS.
