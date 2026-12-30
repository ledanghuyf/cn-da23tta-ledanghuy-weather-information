# Xây dựng ứng dụng Web hỗ trợ tra cứu và hiển thị thông tin thời tiết

> **Đồ án chuyên ngành** · **Sinh viên:** Lê Đăng Huy · **MSSV:** 110123013 · **Lớp:** DA23TTA

> README mô tả phiên bản ứng dụng 3.1.0 theo mã nguồn và tài liệu hiện có. Đây là phần mềm tra cứu dữ liệu thời tiết từ dịch vụ bên ngoài, không phải hệ thống tự dự báo khí tượng.

## Giới thiệu

Ứng dụng web giúp người dùng tìm địa điểm và xem thời tiết hiện tại, dự báo theo giờ và dự báo bảy ngày trên cùng một giao diện. Dữ liệu được lấy qua REST API, nhận ở định dạng JSON và hiển thị trong một trang web thích ứng trải rộng trên máy tính, máy tính bảng và thu gọn tối ưu trên điện thoại (320 px – 1440 px).

Đề tài tập trung vào việc khảo sát yêu cầu, tích hợp API, xử lý dữ liệu bất đồng bộ, trình bày thông tin thời tiết và xử lý các tình huống như địa điểm không hợp lệ, lỗi kết nối hoặc dữ liệu thiếu. Ngoài thời tiết và dự báo, ứng dụng có chất lượng không khí, gợi ý theo thời tiết (trang phục, vật dụng, hoạt động) và hiệu ứng nền thay đổi theo thời tiết thật.

## Trải nghiệm ứng dụng

- **Website đã triển khai:** [Thời tiết — Dự báo mỗi ngày](https://thoitiet-ledanghuy.netlify.app/dist/)
- **Chạy tại máy:** hướng dẫn ở phần [Chạy ứng dụng](#chạy-ứng-dụng)

## Chức năng

- Khi mở trang, ứng dụng xin quyền vị trí và hiển thị thời tiết nơi người dùng đang đứng, gọi tên như ứng dụng Thời tiết trên iPhone: nhãn "Vị trí của tôi", tên lớn là xã, phường, đặc khu; dòng dưới là tỉnh, thành (không ghi đường, ấp). Tên lấy từ Nominatim (mức chi tiết 18, thiếu tên xã thì hỏi lại ở mức 10; vẫn không có tên xã, phường hoặc Nominatim lỗi thì ghi "Gần <tỉnh lỵ gần nhất>", không dùng tên trơn vì bản đồ còn giữ tên phường cũ); vị trí ước lượng (sai số trên 200 m) ghi kèm sai số. Vị trí là bắt buộc: chưa cho phép, hết thời gian chờ hoặc ở ngoài Việt Nam thì không hiển thị thời tiết, khóa ô tìm kiếm và có nút Thử lại.
- Tìm địa điểm ở Việt Nam theo tên có dấu, không dấu, viết tắt (X., P., TT., H., Q., TP., TX.), tới cấp xã, phường (không tìm theo số nhà, tên đường); bấm Enter thì tra thêm Nominatim cho xã, phường mà Open-Meteo Geocoding không có; bấm vào ô tìm kiếm là hiện ngay các xã, phường gần bạn. Địa danh theo 34 tỉnh, thành sau sắp xếp 1/7/2025: gõ tên tỉnh cũ (vd Kiên Giang) vẫn tìm được nhưng hiển thị tỉnh hiện hành (An Giang); không hiện huyện, quận, thị xã đã giải thể. Có thể mở địa điểm từ đường dẫn chia sẻ (`?lat=&lon=&place=`).
- Thời tiết hiện tại: nhiệt độ, tình trạng trời (ban ngày theo tỉ lệ nắng, ban đêm theo lượng mây che phủ), cao nhất, thấp nhất trong ngày.
- Dự báo 24 giờ tới (ô từng giờ kèm khả năng mưa; biểu đồ nhiệt độ, khả năng mưa, gió, lượng mưa) và dự báo 7 ngày; chọn một ngày để xem tổng quan ngày đó.
- Lưới ô chỉ số: độ ẩm, gió, cảm nhận, lượng mưa, mặt trời mọc, lặn, UV, tầm nhìn, mây, áp suất, hướng gió, gió giật; chất lượng không khí (US AQI, PM2.5, PM10, NO₂, O₃).
- Gợi ý theo thời tiết: thang ba mức Lạnh, Bình thường, Nóng theo ngưỡng khí tượng Việt Nam (nắng nóng khi cao nhất ngày trên 35°C, rét đậm khi trung bình ngày dưới 15°C) và gợi ý trang phục, vật dụng (chỉ hiện khi cần mang), hoạt động cho phần còn lại của ngày, không chỉ lúc này: trưa nóng lên hay tối mát đi, mưa theo mức chắc chắn và cường độ (mm/giờ), mưa muộn hơn trong ngày, dông sắp tới, khung giờ UV cao, gió giật, chất lượng không khí (US AQI). Nhắc mang ô khi khả năng mưa (trung bình hai mô hình) từ 40% hoặc có giờ được gọi là mưa; quy tắc chọn bằng đối chiếu với quan trắc METAR của 9 sân bay (`node scripts/so-quy-tac.cjs`).
- Tin thời tiết – thiên tai mới nhất theo vùng của nơi đang xem (thời tiết vùng; bão, áp thấp; mặn, triều cường, lũ): tiêu đề và liên kết tới bài gốc, tổng hợp từ Google News trong 7 ngày gần nhất.
- Nền trời và hiệu ứng động theo thời tiết thật (nắng, mây trôi theo gió, mưa phùn, mưa, dông có chớp, ban đêm có trăng đúng pha và sao); hiệu ứng luôn bật trên mọi thiết bị.
- Giao diện kiểu ứng dụng Thời tiết trên điện thoại, thích ứng từ 320 px đến 1440 px; thông báo rõ khi lỗi mạng, dịch vụ chậm hoặc dữ liệu thiếu, không tự tạo dữ liệu thay thế.

## Công nghệ và dữ liệu

- HTML5, CSS3, JavaScript thuần và Bootstrap 5.3.3; hiệu ứng mây, trăng, chớp bằng SVG, ảnh và Canvas (mưa).
- Ứng dụng web tĩnh, phiên bản 3.1.0; máy chủ Node.js nhỏ được dùng để phục vụ ứng dụng khi chạy tại máy.
- Dữ liệu OpenStreetMap: Nominatim để gọi tên vị trí theo tọa độ, tối đa 1 yêu cầu mỗi giây. Tìm địa điểm theo tên dùng Open-Meteo Geocoding API (tới cấp xã, phường, không tìm theo số nhà, tên đường). Ứng dụng không dùng máy chủ Photon công cộng vì máy chủ này chỉ dành cho lượt tìm rất thỉnh thoảng.
- Open-Meteo Forecast API cho thời tiết: mô hình ICON của DWD làm chính, bổ sung best_match theo ba quy tắc trong `dist/js/model-merge.js` (giờ có mưa khi best_match báo từ 0,5 mm; khả năng mưa lấy trung bình hai mô hình; ngày có mưa khi một mô hình báo từ 2 mm, ICON báo mưa ít hơn thì gọi "Nhiều mây"), nhiệt độ lấy trung bình hai mô hình (`node scripts/so-nhiet-do.cjs`), thiếu chỉ số thì lấy từ best_match; Open-Meteo Air Quality API cho chất lượng không khí.
- Tin tức: Google News RSS, đọc qua một hàm serverless nhỏ (Netlify Functions, `netlify/functions/news.js`; chạy tại máy thì do `scripts/serve.cjs` phục vụ) vì trình duyệt không đọc trực tiếp được RSS; lưu đệm 15 phút.
- Giao tiếp qua HTTP GET, kiểm tra trạng thái phản hồi và phân tích JSON ở phía trình duyệt.
- Trình duyệt chỉ lưu danh sách gợi ý gần bạn (7 ngày). Ngoài hàm đọc tin, ứng dụng không có backend nghiệp vụ, cơ sở dữ liệu máy chủ hay hệ thống tài khoản.

Giá trị dự báo là dữ liệu mô hình do API cung cấp, không phải phép đo tại từng địa chỉ và không bảo đảm chính xác tuyệt đối. Ứng dụng không xây dựng mô hình dự báo riêng, radar mưa hay hệ thống cảnh báo thiên tai chính thức.

## Chạy ứng dụng

Yêu cầu Node.js. Không cần cài thêm gói để mở website ở chế độ chạy thông thường.

**Windows:** nhấp đúp `CHAY_UNG_DUNG.cmd`.

Hoặc mở terminal tại thư mục dự án và chạy:

```powershell
node scripts/serve.cjs --open
```

Máy chủ in địa chỉ truy cập trong terminal và tự chọn cổng khác nếu cổng mặc định đang bận. Nhấn `Ctrl+C` để dừng. Cần kết nối Internet để truy vấn dữ liệu API; định vị thiết bị yêu cầu trình duyệt cho phép quyền vị trí và thường cần HTTPS hoặc localhost.

## Kiểm thử

Các bài kiểm thử dùng Node.js và Playwright; kiểm thử trình duyệt cần Google Chrome. Cài đặt phụ thuộc phát triển và chạy bộ kiểm thử:

```powershell
npm install
npm test
```

Một số lệnh kiểm thử riêng:

```powershell
npm run test:logic
npm run test:launch
npm run test:mobile
```

So các quy tắc kết hợp hai mô hình (tên trời theo giờ, nhắc mang ô, thẻ theo ngày) với quan trắc METAR của 9 sân bay, chạy riêng hai giai đoạn (cần Internet):

```powershell
node scripts/so-quy-tac.cjs 2026-11-27 2026-12-11
node scripts/so-quy-tac.cjs 2026-12-12 2026-12-28
```

Đối chiếu lời nhắc mang ô theo khả năng mưa của ICON (công cụ cũ):

```powershell
node scripts/backtest-rain.cjs 2026-11-27 2026-12-11
```

Cùng phép đối chiếu nhưng dời dự báo 1 giờ cho khớp khoảng quan trắc (khả năng mưa ở mốc t là của giờ trước mốc đó), và so hai mô hình ICON, best_match với METAR (báo mưa theo giờ, sai số nhiệt độ):

```powershell
node scripts/backtest-rain.cjs 2026-11-27 2026-12-11 --can-chinh
node scripts/so-mo-hinh.cjs 2026-11-27 2026-12-11
```

Kết quả các lần chạy dùng trong báo cáo lưu ở [`docs/thuc-nghiem/`](docs/thuc-nghiem/).

Kiểm thử API thật cần Internet và có thể bị ảnh hưởng bởi tình trạng hoặc giới hạn của nhà cung cấp. Ảnh và dữ liệu mô phỏng trong thư mục kiểm thử chỉ phục vụ kiểm tra giao diện/lỗi, không được ứng dụng dùng làm thời tiết trực tiếp.

## Triển khai website

Website đã triển khai trên Netlify tại liên kết ở trên. Khi cần cập nhật, xuất bản thư mục `dist` cùng hàm tin tức `netlify/functions/news.js` (khai báo trong `netlify.toml`) theo hướng dẫn trong [`docs/MO_TREN_DIEN_THOAI.md`](docs/MO_TREN_DIEN_THOAI.md). Chỉ `dist` và hàm tin tức là phần được phục vụ; tài liệu, báo cáo và bộ kiểm thử không phải nội dung triển khai.

## Tài liệu dự án

- [`thesis/pdf/`](thesis/pdf/) và [`thesis/doc/`](thesis/doc/) — quyển báo cáo đồ án (PDF, Word).
- [`progress-report/`](progress-report/) — báo cáo tiến độ.
- [`poster/`](poster/Poster_DoAnChuyenNganh_LeDangHuy_110123013_60x90cm.jpg) — poster đồ án khổ 60 × 90 cm (ảnh JPG 300 dpi).

- [`docs/DOI_CHIEU_CHUC_NANG.md`](docs/DOI_CHIEU_CHUC_NANG.md) — đối chiếu chức năng website với đề cương.
- [`docs/HINH_ANH.md`](docs/HINH_ANH.md) — logo, biểu tượng và hình minh họa.
- [`docs/MO_TREN_DIEN_THOAI.md`](docs/MO_TREN_DIEN_THOAI.md) — hướng dẫn mở website trên điện thoại.

Ảnh minh chứng kiểm thử (`docs/evidence-*/`) do `npm test` tự tạo lại, không lưu trong repo.

Kết quả kiểm thử và ảnh chụp trong tài liệu phản ánh môi trường, thời điểm kiểm tra được ghi trong từng tài liệu; không thay cho xác nhận trên mọi thiết bị hoặc nghiệm thu của giảng viên. Phần nhận xét, chữ ký và xác nhận theo mẫu của khoa cần được bổ sung theo quy định học vụ.

## Tác giả

**Lê Đăng Huy** — MSSV **110123013**, lớp **DA23TTA**
Email: ledanghuythptdh@gmail.com · Điện thoại: 0769349738
Giảng viên hướng dẫn: ThS. Lê Minh Tự
Đồ án chuyên ngành: *Xây dựng ứng dụng Web hỗ trợ tra cứu và hiển thị thông tin thời tiết*.
