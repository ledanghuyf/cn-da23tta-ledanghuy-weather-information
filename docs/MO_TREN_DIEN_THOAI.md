# Mở website trên điện thoại

## Website đã xuất bản

Mở trực tiếp [Thời tiết — Dự báo mỗi ngày](https://thoitiet-ledanghuy.netlify.app/dist/) trên điện thoại. Đường dẫn cần có `/dist/` ở cuối. Đây là HTTPS nên trình duyệt có thể dùng GPS sau khi bạn cấp quyền Vị trí.

## Sử dụng

1. Mở địa chỉ trên bằng trình duyệt bạn muốn dùng (Safari, Chrome, Edge hoặc trình duyệt hiện đại khác).
2. Cho phép quyền Vị trí khi trình duyệt hỏi. Trang tự hiện thời tiết nơi bạn đang đứng với nhãn **Vị trí của tôi** và tên xã, phường.
3. Muốn xem nơi khác: mở **Chọn địa điểm** ở đầu trang, gõ tên (có dấu, không dấu hoặc viết tắt) hoặc chọn một xã, phường gần bạn.

Trên iPhone, nếu tên xã, phường lệch sang nơi lân cận, bật **Cài đặt → Quyền riêng tư & Bảo mật → Dịch vụ định vị → (trình duyệt) → Vị trí chính xác**. Khi tắt mục này, iPhone chỉ cho vị trí ước lượng vài km và trang sẽ ghi "ước lượng ±… km".

## Vì sao địa chỉ Wi-Fi không định vị được?

Địa chỉ dạng `http://192.168.x.x:5500` chỉ phục vụ xem website trong mạng nội bộ. Các trình duyệt điện thoại chỉ cho website dùng GPS trong ngữ cảnh an toàn như HTTPS. Đây là quy tắc bảo mật của trình duyệt, không phụ thuộc chọn Safari, Chrome hay Edge. Vì ứng dụng cần vị trí mới hiện thời tiết, hãy mở bản đã xuất bản (HTTPS) ở trên khi dùng điện thoại.

## Xuất bản và cập nhật

Website gồm thư mục `dist` và hàm tin tức `netlify/functions/news.js`, khai báo trong `netlify.toml`. Tại thư mục dự án, dùng Netlify CLI:

```powershell
npx netlify-cli deploy --prod
```

Nếu chỉ kéo riêng thư mục `dist` vào [Netlify Drop](https://app.netlify.com/drop), phần thời tiết vẫn chạy nhưng ô **Tin thời tiết – thiên tai** sẽ không có tin vì thiếu hàm đọc tin. Mã trên máy tính không tự cập nhật website đã xuất bản. Thư mục `docs`, `tests` và các báo cáo không đưa lên website.

Độ chính xác vị trí phụ thuộc GPS, Wi-Fi và thiết bị; không thể bảo đảm tuyệt đối.
