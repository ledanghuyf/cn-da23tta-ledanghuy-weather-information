# Đối chiếu website với đề cương — cập nhật 06/12/2026

Đối chiếu nội dung mục 5, 6, 7.2 và 10 trong đề cương chi tiết với website phiên bản 3.1.0. Phạm vi lần rà soát này là website và mã nguồn; ảnh và mô tả trong báo cáo Word cần cập nhật theo giao diện hiện tại.

| Yêu cầu của đề cương | Kết quả trên website |
| --- | --- |
| Web đơn trang HTML5, CSS3, JavaScript, Bootstrap | Có; tài nguyên cục bộ trong `dist`, không cần cài ứng dụng riêng |
| Tìm kiếm và thay đổi địa điểm | Tìm theo tên có dấu, không dấu, viết tắt, tới cấp xã, phường; gợi ý xã, phường gần bạn; địa danh theo 34 tỉnh, thành hiện hành (tên tỉnh cũ vẫn tìm được) |
| Nhiệt độ, tình trạng, độ ẩm, tốc độ gió hiện tại | Có; thêm cảm nhận, lượng mưa, UV, tầm nhìn, mây, áp suất, hướng gió, gió giật, mặt trời mọc, lặn |
| Dự báo theo dữ liệu API hỗ trợ | 24 giờ tới (ô từng giờ và biểu đồ) và 7 ngày; chọn ngày, ngày trước, sau để xem tổng quan ngày đó |
| Gọi REST API, xử lý JSON | Open-Meteo Forecast (ICON làm chính, bổ sung best_match khi báo mưa), Air Quality, Geocoding; Nominatim (OpenStreetMap); kiểm tra cấu trúc, đơn vị, không thay null bằng số 0 |
| Nhập sai, không tìm thấy, mất kết nối và lỗi dịch vụ | Có trạng thái rõ ràng, thử lại, hủy phản hồi cũ khi đổi nơi nhanh; Nominatim lỗi hoặc không có tên xã, phường thì ghi "Gần <tỉnh lỵ gần nhất>" |
| Giao diện máy tính và điện thoại | Kiểm tra 320–1440 px; tìm kiếm thu gọn trên điện thoại, thao tác bằng bàn phím |
| Kiểm thử và sửa lỗi | `npm test`: 27 kiểm thử logic, khởi chạy, tin tức; 57 kiểm thử trình duyệt; 15 kiểm thử bằng API thật. Thêm 81 kiểm tra tình huống lỗi (`npm run audit:errors`), kiểm tra giao diện điện thoại (`npm run test:mobile`) |

## Chức năng mở rộng đã có

- Định vị bắt buộc khi mở trang; gọi tên vị trí như ứng dụng Thời tiết trên iPhone (nhãn "Vị trí của tôi", tên xã, phường, dòng dưới là tỉnh, thành).
- Không khí: US AQI, PM2.5, PM10, NO₂, O₃, mốc thời gian và nguồn riêng.
- Gợi ý theo thời tiết: thang ba mức Lạnh, Bình thường, Nóng theo ngưỡng khí tượng Việt Nam; gợi ý trang phục, vật dụng, hoạt động cho phần còn lại của ngày (nóng lên, mát đi, cường độ mưa, mưa muộn, dông, UV theo giờ, gió giật, US AQI); nhắc mang ô khi khả năng mưa trung bình hai mô hình từ 40% hoặc có giờ được gọi là mưa, chọn bằng đối chiếu METAR (`scripts/so-quy-tac.cjs`).
- Tin thời tiết – thiên tai mới nhất theo vùng (Google News, 7 ngày gần nhất), đọc qua hàm serverless.
- Nền trời và hiệu ứng theo mã thời tiết, ngày, đêm của địa điểm: mây trôi theo gió, mưa theo cường độ, dông có chớp, trăng đúng pha, sao.
- Thông báo khi mốc dữ liệu thời tiết đã quá 90 phút hoặc nằm bất thường trong tương lai so với đồng hồ thiết bị.

## Dữ liệu và giới hạn thực tế

Website lấy dữ liệu từ API thật. Dữ liệu kiểm soát chỉ nằm trong thư mục `tests`, không được phát cùng `dist`. Không dùng khóa API bí mật trong trình duyệt. API thời tiết là dữ liệu mô hình, dự báo; không thể cam kết khớp thực địa 100%. Tên xã, phường lấy từ dữ liệu OpenStreetMap; ở nơi bản đồ chỉ ghi tên không kèm chữ "Phường", "Xã", trang hiển thị đúng tên đó.

Đề cương không yêu cầu tài khoản, cơ sở dữ liệu, máy chủ riêng hoặc tự dự báo khí tượng. Website chưa tích hợp radar mưa, đường đi bão, cảnh báo chính thức, thông báo đẩy, dự báo biển hoặc lịch sử dài hạn; đây là các chức năng cần nguồn dữ liệu, dịch vụ bổ sung, không phải điều kiện bắt buộc của đề tài.

Kiểm tra màn hình nhỏ dùng Chrome mô phỏng kích thước và thao tác cảm ứng trên máy tính. Chưa xác nhận bằng điện thoại vật lý, Safari hoặc Firefox. Định vị còn phụ thuộc quyền trình duyệt và dịch vụ vị trí của thiết bị.

Tài liệu API đã đối chiếu: https://open-meteo.com/en/docs

## Demo nhanh

1. Mở trang, cho phép vị trí: thấy **Vị trí của tôi** và tên xã, phường nơi đang đứng.
2. Bấm mũi tên cạnh ngày để xem ngày mai, ngày kia; chọn lại **Hôm nay** trong danh sách ngày để quay về.
3. **Dự báo**: xem 24 giờ tới và 7 ngày; bấm một giờ để xem số liệu chi tiết.
4. **Chỉ số**: xem ô chỉ số và chất lượng không khí.
5. Gõ tên nơi khác (vd "kien giang", "TP.HCM", "123 Nguyễn Trãi") và chọn kết quả; tên, số liệu, tin tức đổi theo nơi mới.

Chạy cục bộ: mở thư mục dự án, chạy `node scripts/serve.cjs --open`. Máy chủ tự chọn cổng trống; dùng đúng địa chỉ in trong terminal.
