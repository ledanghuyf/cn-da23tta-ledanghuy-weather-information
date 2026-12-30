"use strict";
// Các ngưỡng dưới đây là tiêu chí tham khảo của ứng dụng.
// Mã WMO: https://open-meteo.com/en/docs#weathervariables
globalThis.MayWeatherConfig = Object.freeze({
  strongWind: 30,
  // Gió giật từ cấp 6 thang Beaufort (39–49 km/h) trở lên thì nhắc người đi xe máy.
  strongGust: 39,
  highUV: 6,
  // Nhắc mang ô khi khả năng mưa (trung bình hai mô hình, xem model-merge.js) ≥ 40% trong giờ này và 3 giờ tới, hoặc có giờ
  // được gọi là mưa: chọn bằng đối chiếu với quan trắc METAR 9 sân bay ở hai giai đoạn (scripts/so-quy-tac.cjs);
  // từ 60% trở lên thì nói "nhiều khả năng mưa".
  rainChance: 40,
  rainLikely: 60,
  rainCodes: Object.freeze([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82]),
  stormCodes: Object.freeze([95, 96, 97, 99]),
  // Ban ngày, trời quang/ít mây/mây rải rác hiển thị như Thời tiết iPhone: "Nhiều nắng", mặt trời, nền xanh.
  sunnyDayCodes: Object.freeze([0, 1, 2]),
});
