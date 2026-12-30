"use strict";
// Ranh giới Việt Nam rút gọn từ Natural Earth 1:50m (public domain, sai số khoảng 2–3 km), kèm vùng đệm 15 km quanh biên giới và bờ biển
// để không từ chối người ở sát biên giới hoặc trên đảo gần bờ; thêm Hoàng Sa, Trường Sa và vài đảo xa bờ bản đồ 1:50m không có.
// Dùng cho tọa độ GPS và link chia sẻ (tên địa điểm thì đã lọc bằng country_code=VN của Geocoding API).
globalThis.MayVietnam = (() => {
  // Mỗi vòng: [kinh độ, vĩ độ, kinh độ, vĩ độ, ...] theo thứ tự đường viền.
  const RINGS = [
    [104.06,10.39,104.08,10.34,104.08,10.22,104.04,10.11,104.05,10.06,104.02,10.03,103.95,10.24,103.87,10.34,103.85,10.37,103.9,10.37,103.99,10.43,104.03,10.43],
    [107.97,21.51,107.81,21.5,107.64,21.37,107.41,21.28,107.35,21.06,107.16,20.95,107.08,21,106.89,20.95,106.68,21,106.75,20.74,106.55,20.53,106.57,20.39,106.52,20.29,106.17,19.99,106.06,19.99,105.98,19.94,105.81,19.59,105.79,19.29,105.72,19.13,105.64,19.06,105.62,18.97,105.89,18.5,106.07,18.32,106.24,18.22,106.5,17.95,106.46,17.87,106.48,17.72,106.37,17.75,106.52,17.66,106.74,17.37,107.12,17.06,107.18,16.9,107.55,16.64,107.54,16.61,107.8,16.4,107.83,16.32,108.03,16.33,108.21,16.09,108.27,16.09,108.29,15.99,108.4,15.87,108.58,15.58,108.82,15.38,108.94,15,109.08,14.72,109.09,14.55,109.3,13.86,109.29,13.77,109.25,13.85,109.25,13.59,109.29,13.45,109.27,13.28,109.42,12.96,109.44,12.6,109.34,12.75,109.22,12.65,109.3,12.39,109.21,12.42,109.22,12.07,109.26,11.95,109.25,11.91,109.2,12,109.16,11.84,109.2,11.72,109.13,11.6,109.04,11.59,108.99,11.34,108.82,11.32,108.7,11.2,108.55,11.16,108.27,10.93,108.09,10.9,108,10.72,107.85,10.7,107.26,10.4,107.19,10.47,107.09,10.5,107.04,10.56,107.01,10.66,106.95,10.4,106.9,10.38,106.81,10.43,106.73,10.54,106.61,10.46,106.74,10.44,106.78,10.38,106.76,10.3,106.46,10.3,106.73,10.19,106.79,10.15,106.79,10.12,106.66,9.99,106.66,9.9,106.6,9.86,106.45,9.94,106.14,10.22,106.51,9.82,106.57,9.64,106.48,9.56,106.38,9.56,106.2,9.68,105.93,9.96,105.83,10,106.16,9.59,106.21,9.5,106.17,9.4,105.5,9.09,105.32,8.8,105.11,8.63,104.89,8.58,104.77,8.6,104.9,8.75,104.82,8.8,104.85,9.61,104.9,9.82,105.09,9.9,105.09,9.95,105.03,10.07,104.87,10.11,104.8,10.2,104.66,10.17,104.43,10.41,104.56,10.52,104.85,10.53,105.05,10.7,105.02,10.89,105.05,10.91,105.31,10.85,105.41,10.95,105.76,10.99,105.85,10.86,105.94,10.89,106.1,10.8,106.16,10.79,106.13,10.92,106.16,11.04,105.86,11.29,105.85,11.64,105.93,11.65,106.01,11.76,106.4,11.69,106.41,11.95,106.7,11.98,106.76,12.05,106.93,12.08,107.21,12.3,107.33,12.32,107.39,12.26,107.51,12.36,107.56,12.54,107.48,13.03,107.61,13.44,107.59,13.52,107.33,14.13,107.36,14.37,107.45,14.45,107.54,14.65,107.52,14.87,107.48,14.98,107.56,15.06,107.65,15.26,107.56,15.39,107.28,15.62,107.17,15.8,107.39,15.95,107.4,16.04,107.22,16.14,107.07,16.28,106.93,16.35,106.85,16.52,106.74,16.45,106.66,16.49,106.55,16.65,106.5,16.95,106.43,17,106.27,17.22,106.01,17.42,105.69,17.74,105.63,17.83,105.59,17.98,105.46,18.15,105.33,18.19,105.11,18.41,105.09,18.5,105.15,18.65,104.99,18.73,104.72,18.8,103.89,19.3,103.9,19.34,104.03,19.42,104.06,19.48,104.01,19.65,104.03,19.68,104.26,19.69,104.59,19.62,104.74,19.75,104.82,19.9,104.93,20.02,104.93,20.08,104.85,20.2,104.7,20.21,104.62,20.37,104.37,20.44,104.53,20.55,104.58,20.65,104.35,20.82,104.1,20.95,103.88,20.86,103.79,20.81,103.71,20.72,103.64,20.7,103.1,20.89,102.85,21.27,102.95,21.57,102.95,21.68,102.85,21.73,102.82,21.81,102.74,21.68,102.66,21.68,102.58,21.9,102.49,21.96,102.13,22.38,102.24,22.47,102.41,22.71,102.47,22.75,102.83,22.59,102.98,22.45,103.14,22.54,103.14,22.59,103.33,22.77,103.49,22.59,103.62,22.78,103.94,22.54,103.99,22.59,104.05,22.75,104.14,22.8,104.21,22.81,104.3,22.71,104.37,22.7,104.53,22.8,104.69,22.82,104.8,22.91,104.83,23.1,104.86,23.14,105.28,23.35,105.44,23.24,105.55,23.07,105.69,23.03,105.84,22.92,105.96,22.94,106,22.97,106.15,22.97,106.28,22.86,106.54,22.91,106.78,22.78,106.7,22.64,106.58,22.57,106.55,22.5,106.55,22.34,106.64,22.29,106.65,22.24,106.66,21.98,106.73,22,106.97,21.92,107.06,21.79,107.18,21.72,107.27,21.71,107.35,21.61,107.43,21.64,107.47,21.6,107.64,21.61,107.76,21.66],
    [106.62,8.68,106.59,8.68,106.57,8.7,106.66,8.77,106.65,8.72,106.65,8.7],
    [107.17,10.4,107.08,10.34,107.08,10.39,107.15,10.42,107.18,10.45,107.19,10.45],
    [106.87,20.82,106.85,20.8,106.8,20.84,106.77,20.86,106.8,20.93,106.86,20.86],
    [107.6,21.22,107.46,21.09,107.4,21.09,107.45,21.24,107.48,21.27,107.56,21.22],
    [107.52,20.93,107.47,20.9,107.4,20.9,107.48,20.95,107.52,21.01,107.55,21.03,107.55,20.98],
    [107.03,20.75,106.99,20.74,106.91,20.82,106.95,20.87,107.04,20.84,107.06,20.82,107.06,20.8,107.04,20.76]
  ];
  // [vĩ độ nam, vĩ độ bắc, kinh độ tây, kinh độ đông]
  const AREAS = [
    [15.7, 17.2, 111.0, 113.0], // quần đảo Hoàng Sa
    [6.5, 11.7, 111.3, 117.9], // quần đảo Trường Sa
    [20.05, 20.2, 107.65, 107.8], // Bạch Long Vĩ
    [9.2, 9.4, 103.4, 103.66], // Thổ Chu, Hòn Cái Bàn
    [15.34, 15.44, 109.06, 109.18], // Lý Sơn
    // Đảo nằm ngoài vùng đệm 15 km: dò toàn bộ 67.173 địa danh Việt Nam của GeoNames (VN.zip, 30/12/2026) qua contains(), mọi đảo,
    // làng, xã bị loại nhầm đều có vùng dưới đây; chỉ còn bãi ngầm, rạn dưới biển và vài bản ghi sai tọa độ (không phải nơi ở).
    [9.9, 10.65, 108.85, 109.45], // Phú Quý, Hòn Hải, Hòn Ro, Hòn Nua
    [20.8, 21.3, 107.55, 108.05], // Cô Tô, Thanh Lân, đảo ngoài Vân Đồn
    [21.3, 21.42, 107.8, 108.0], // đảo Vĩnh Thực (Móng Cái); dưới 21,42° để không lấn bờ Quảng Tây
    [20.58, 20.86, 107.1, 107.5], // Long Châu, Hạ Mai, Thượng Mai
    [18.75, 18.82, 105.9, 106.0], // Hòn Mắt
    [17.88, 17.95, 106.6, 106.7], // Hòn Ông (Quảng Trị)
    [17.12, 17.2, 107.3, 107.38], // Cồn Cỏ
    [15.78, 16.0, 108.4, 108.72], // Cù Lao Chàm (xã Tân Hiệp), Hòn Ông
    [8.38, 8.48, 104.78, 104.88], // Hòn Khoai
    [8.85, 8.98, 104.48, 104.6], // Hòn Chuối, Hòn Buông
    [8.55, 8.63, 106.05, 106.17], // Hòn Trứng
    [9.55, 10.35, 103.95, 104.95], // An Thới, Nam Du, Lại Sơn, Hòn Tre, Bà Lụa (dưới 10,35° để không lấn đảo Campuchia)
  ];
  const BUFFER_KM = 15;
  function inside(ring, x, y) {
    let hit = false;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const xi = ring[i], yi = ring[i + 1], xj = ring[j], yj = ring[j + 1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  }
  // Khoảng cách (km) từ điểm tới đường viền, xấp xỉ phẳng — đủ chính xác ở cự ly vài chục km.
  function distanceKm(ring, x, y) {
    const kx = 111.32 * Math.cos(y * Math.PI / 180), ky = 110.57;
    let best = Infinity;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const ax = (ring[j] - x) * kx, ay = (ring[j + 1] - y) * ky, bx = (ring[i] - x) * kx, by = (ring[i + 1] - y) * ky;
      const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
    }
    return best;
  }
  function contains(latitude, longitude) {
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return false;
    if (AREAS.some(([s, n, w, e]) => latitude >= s && latitude <= n && longitude >= w && longitude <= e)) return true;
    return RINGS.some(ring => inside(ring, longitude, latitude) || distanceKm(ring, longitude, latitude) <= BUFFER_KM);
  }
  // Geocoding API chỉ có thành phố/thị xã/xã, không có tên tỉnh: gõ "Nghệ An", "Gia Lai", "Quảng Nam"… không ra kết quả.
  // Bảng 63 tỉnh, thành (theo ranh giới trước 7/2025) → tỉnh lỵ để vẫn xem được thời tiết khi gõ tên tỉnh.
  const PROVINCES = [["An Giang","Long Xuyên",10.3864,105.4351],["Bà Rịa - Vũng Tàu","Vũng Tàu",10.346,107.0843],["Bắc Giang","Bắc Giang",21.2731,106.1946],["Bắc Kạn","Bắc Kạn",22.147,105.8348],
    ["Bạc Liêu","Bạc Liêu",9.2941,105.7278],["Bắc Ninh","Bắc Ninh",21.1861,106.0763],["Bến Tre","Bến Tre",10.2434,106.3756],["Bình Định","Quy Nhơn",13.7765,109.2237],
    ["Bình Dương","Thủ Dầu Một",10.9804,106.6519],["Bình Phước","Đồng Xoài",11.5349,106.8832],["Bình Thuận","Phan Thiết",10.9333,108.1],["Cà Mau","Cà Mau",9.1769,105.15],
    ["Cần Thơ","Cần Thơ",10.0452,105.7469],["Cao Bằng","Cao Bằng",22.6657,106.2522],["Đà Nẵng","Đà Nẵng",16.0678,108.2208],["Đắk Lắk","Buôn Ma Thuột",12.6667,108.05],
    ["Đắk Nông","Gia Nghĩa",12.0042,107.6907],["Điện Biên","Điện Biên Phủ",21.386,103.023],["Đồng Nai","Biên Hòa",10.9574,106.8427],["Đồng Tháp","Cao Lãnh",10.4602,105.6329],
    ["Gia Lai","Pleiku",13.9833,108],["Hà Giang","Hà Giang",22.8233,104.9836],["Hà Nam","Phủ Lý",20.5411,105.9139],["Hà Nội","Hà Nội",21.0245,105.84117],
    ["Hà Tĩnh","Hà Tĩnh",18.3428,105.9057],["Hải Dương","Hải Dương",20.9373,106.3146],["Hải Phòng","Hải Phòng",20.8449,106.6881],["Hậu Giang","Vị Thanh",9.7845,105.4701],
    ["Hòa Bình","Hòa Bình",20.8171,105.3376],["Hưng Yên","Hưng Yên",20.6464,106.0511],["Khánh Hòa","Nha Trang",12.2388,109.1967],["Kiên Giang","Rạch Giá",10.0125,105.0809],
    ["Kon Tum","Kon Tum",14.3497,108.0005],["Lai Châu","Lai Châu",22.3964,103.4582],["Lâm Đồng","Đà Lạt",11.9404,108.4583],["Lạng Sơn","Lạng Sơn",21.8537,106.7615],
    ["Lào Cai","Lào Cai",22.4856,103.9707],["Long An","Tân An",10.5357,106.4136],["Nam Định","Nam Định",20.4337,106.1771],["Nghệ An","Vinh",18.6733,105.6922],
    ["Ninh Bình","Ninh Bình",20.2506,105.9745],["Ninh Thuận","Phan Rang - Tháp Chàm",11.5643,108.9886],["Phú Thọ","Việt Trì",21.3227,105.4019],["Phú Yên","Tuy Hòa",13.0955,109.3209],
    ["Quảng Bình","Đồng Hới",17.4689,106.6223],["Quảng Nam","Tam Kỳ",15.5736,108.474],["Quảng Ngãi","Quảng Ngãi",15.1214,108.8044],["Quảng Ninh","Hạ Long",20.9517,107.0806],
    ["Quảng Trị","Đông Hà",16.8163,107.1003],["Sóc Trăng","Sóc Trăng",9.6025,105.9739],["Sơn La","Sơn La",21.327,103.9141],["Tây Ninh","Tây Ninh",11.31,106.0983],
    ["Thái Bình","Thái Bình",20.4463,106.3366],["Thái Nguyên","Thái Nguyên",21.5928,105.8442],["Thanh Hóa","Thanh Hóa",19.8075,105.7764],["Thừa Thiên Huế","Huế",16.4637,107.5909],
    ["Tiền Giang","Mỹ Tho",10.36,106.36],["Hồ Chí Minh","TP. Hồ Chí Minh",10.82302,106.62965],["Trà Vinh","Trà Vinh",9.9347,106.3453],["Tuyên Quang","Tuyên Quang",21.8233,105.2142],
    ["Vĩnh Long","Vĩnh Long",10.2537,105.9722],["Vĩnh Phúc","Vĩnh Yên",21.3089,105.6049],["Yên Bái","Yên Bái",21.7051,104.8702]];
  const ALIASES = { "hue": "Thừa Thiên Huế", "tphcm": "Hồ Chí Minh", "tp hcm": "Hồ Chí Minh", "hcm": "Hồ Chí Minh", "sai gon": "Hồ Chí Minh", "brvt": "Bà Rịa - Vũng Tàu", "ba ria": "Bà Rịa - Vũng Tàu" };
  // Không dấu, chữ thường, bỏ dấu câu và tiền tố "tỉnh"/"thành phố"/"tp" để "tinh nghe an" = "Nghệ An".
  const key = text => String(text).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim().replace(/^(tinh|thanh pho|tp)\s+(?=\S)/, "");
  const byKey = new Map(PROVINCES.map(p => [key(p[0]), p]));
  for (const [alias, name] of Object.entries(ALIASES)) byKey.set(alias, byKey.get(key(name)));
  // Tỉnh cũ → tỉnh mới sau sáp nhập 1/7/2025 (34 tỉnh, thành): gõ tên cũ vẫn tìm được, nhưng chỉ hiện tên tỉnh hiện hành.
  const MERGED = { "Hà Giang": "Tuyên Quang", "Yên Bái": "Lào Cai", "Bắc Kạn": "Thái Nguyên", "Vĩnh Phúc": "Phú Thọ", "Hòa Bình": "Phú Thọ",
    "Bắc Giang": "Bắc Ninh", "Thái Bình": "Hưng Yên", "Hải Dương": "Hải Phòng", "Hà Nam": "Ninh Bình", "Nam Định": "Ninh Bình",
    "Quảng Bình": "Quảng Trị", "Quảng Nam": "Đà Nẵng", "Kon Tum": "Quảng Ngãi", "Bình Định": "Gia Lai", "Ninh Thuận": "Khánh Hòa",
    "Đắk Nông": "Lâm Đồng", "Bình Thuận": "Lâm Đồng", "Phú Yên": "Đắk Lắk", "Bình Dương": "Hồ Chí Minh", "Bà Rịa - Vũng Tàu": "Hồ Chí Minh",
    "Bình Phước": "Đồng Nai", "Long An": "Tây Ninh", "Sóc Trăng": "Cần Thơ", "Hậu Giang": "Cần Thơ", "Bến Tre": "Vĩnh Long", "Trà Vinh": "Vĩnh Long",
    "Tiền Giang": "Đồng Tháp", "Bạc Liêu": "Cà Mau", "Kiên Giang": "An Giang", "Thừa Thiên Huế": "Huế" };
  const current = old => MERGED[old] || old;
  function province(query) {
    const p = byKey.get(key(query));
    return p ? { name: p[1], admin1: current(p[0]), country: "", country_code: "VN", latitude: p[2], longitude: p[3] } : null; // dòng phụ chỉ ghi tỉnh
  }
  // Tên tỉnh từ nguồn khác (GeoNames: "Vinh Long", "Hanoi", "Ho Chi Minh City") → tỉnh hiện hành có dấu; không nhận ra thì null.
  const bare = s => key(s).replace(/\s+(city|province)$/, "").replace(/ /g, "");
  const byBare = new Map([...byKey].map(([k, p]) => [k.replace(/ /g, ""), p]));
  const currentProvince = name => { const p = byBare.get(bare(name || "")); return p ? current(p[0]) : null; };
  // Kết quả thiếu tỉnh: tên là tỉnh cũ đã sáp nhập → tỉnh hiện hành ("Hà Giang" → Tuyên Quang); tên chính là tỉnh/thành hiện hành
  // ("Huế", "Thành phố Hồ Chí Minh") → "" (dòng phụ ghi Việt Nam); nơi khác → "" (chưa rõ tỉnh). Không đoán theo tỉnh lỵ gần nhất:
  // sát ranh giới thì tỉnh lỵ gần nhất có thể thuộc tỉnh khác (Phường Long Bình, TP.HCM gần Biên Hòa hơn trung tâm TP.HCM).
  // Tên trơn (không ghi "Tỉnh"/"Thành phố") trùng tỉnh cũ chỉ được coi là tỉnh đó khi nằm gần tỉnh lỵ cũ (≤ 30 km): làng "Hà Giang"
  // ở Hà Tĩnh không phải tỉnh Hà Giang (→ Tuyên Quang).
  const provinceFor = (name, lat, lon) => { const n = String(name).replace(/^(Tỉnh|Thành phố|TP\.) /, ""), own = currentProvince(n), p = byBare.get(bare(n));
    if (!own || bare(own) === bare(n)) return "";
    return n !== String(name) || distanceBetween({ latitude: lat, longitude: lon }, { latitude: p[2], longitude: p[3] }) <= 30 ? own : ""; };
  // Tỉnh lỵ gần nhất: tên dự phòng khi không tra được tên xã/phường (không bao giờ hiện tọa độ thô). admin1 ở đây chỉ là tỉnh của
  // tỉnh lỵ đó, chưa chắc là tỉnh của tọa độ; nơi gọi phải thay bằng tỉnh đã xác minh (tra ngược) hoặc để trống (xem nameCoordinates).
  function nearest(lat, lon) {
    let best = null, bestD = Infinity;
    for (const p of PROVINCES) {
      const d = (p[2] - lat) ** 2 + ((p[3] - lon) * Math.cos(lat * Math.PI / 180)) ** 2;
      if (d < bestD) { bestD = d; best = p; }
    }
    return best && { name: `Gần ${best[1]}`, admin1: current(best[0]), country: "", country_code: "VN", latitude: lat, longitude: lon };
  }
  // "X. đông hải" → "Xã đông hải", "TP.HCM" → "Thành phố HCM": Nominatim cần tên cấp hành chính đầy đủ.
  const ABBR = { tp: "Thành phố", tx: "Thị xã", tt: "Thị trấn", x: "Xã", p: "Phường", h: "Huyện", q: "Quận" };
  const expand = query => String(query).replace(/(^|[\s,(])(tp|tx|tt|x|p|h|q)\.\s*/gi, (_, lead, k) => `${lead}${ABBR[k.toLowerCase()]} `).replace(/\s+/g, " ").trim();
  // Kết quả Nominatim → địa điểm của ứng dụng. Tiêu đề: tên nơi (tìm kiếm) hoặc xã/phường/thị trấn → quận/huyện (định vị);
  // dòng phụ: huyện/thị xã/thành phố, tỉnh. Ngoài Việt Nam hoặc thiếu tọa độ → null.
  const LOCAL = ["village", "suburb", "quarter", "town", "city_district", "county", "municipality", "city", "state"]; // cùng các trường xã/phường với COMMUNE_FIELDS
  const COMMUNE = /^(Xã|Phường|Thị trấn|Đặc khu) /;
  // ấp/khóm/tổ dân phố/khu phố, hoặc tên bắt đầu bằng số; không gồm "Buôn", "Sóc" vì có trong tên phường (Buôn Ma Thuột, Sóc Trăng)
  const SUBUNIT = /^((Ấp|Khóm|Thôn|Xóm|Tổ|Khu phố|Khu|Đội|Cụm) |\d)/;
  // Chính quyền 2 cấp từ 1/7/2025: không còn huyện/quận/thị xã/thành phố thuộc tỉnh. Dữ liệu bản đồ còn giữ các cấp này (vd "Huyện Đầm Dơi",
  // "Thành phố Vĩnh Long") nên bỏ đi; chỉ giữ tỉnh/thành phố trực thuộc trung ương.
  // cấp tỉnh: state; thiếu state thì "Thành phố …" đứng ở vị trí cấp tỉnh (thành phố trực thuộc TW, vd Hồ Chí Minh, Đồng Nai)
  // dữ liệu bản đồ còn sót tên tỉnh cũ (vd "Tiền Giang") → đổi sang tỉnh hiện hành ("Đồng Tháp")
  const provinceOf = (state, ...cities) => { const s = String(state || cities.find(c => /^(Thành phố |Hà Nội$|Hồ Chí Minh$|Hải Phòng$|Đà Nẵng$|Cần Thơ$|Huế$)/.test(String(c || "").trim())) || "").trim();
    return MERGED[s.replace(/^Tỉnh /, "")] || s; };
  // Định vị (reverse) như app Thời tiết iPhone: tên lớn là xã/phường, dòng phụ là tỉnh. Không ghi ấp/khóm/đường: dữ liệu OSM
  // cấp này hay cũ (ấp đã sáp nhập, đổi tên) và thường không có trên Google Maps, người dùng không đối chiếu được.
  // Tọa độ từ API: chỉ nhận số hữu hạn hoặc chuỗi số; null, chuỗi rỗng, khoảng trắng, kiểu khác → NaN (Number(null) = Number("") = 0).
  const coord = v => typeof v === "number" ? v : typeof v === "string" && /^\s*[-+]?(\d+\.?\d*|\.\d+)\s*$/.test(v) ? Number(v) : NaN;
  // Các trường địa chỉ OSM có thể chứa tên xã/phường (vd khóm: { quarter: "Khóm 1", county: "Phường Nguyệt Hóa" }); chỉ nhận giá trị
  // đúng dạng Xã/Phường/Đặc khu còn tồn tại, không coi mọi "county" là xã (có nơi là "Huyện …" đã giải thể).
  const COMMUNE_FIELDS = ["county", "municipality", "city_district", "suburb", "town", "village", "city"];
  // Chuỗi từ API có thể ở dạng NFD (dấu tách rời): chuẩn hóa NFC trước khi so với các mẫu "Xã ", "Phường "…
  const nfc = v => typeof v === "string" ? v.normalize("NFC") : v;
  function fromOSM(item, reverse = false) {
    const a = Object.fromEntries(Object.entries(item?.address || {}).map(([k, v]) => [k, nfc(v)])), latitude = coord(item?.lat), longitude = coord(item?.lon);
    item = { ...item, name: nfc(item?.name), display_name: nfc(item?.display_name) };
    if (String(a.country_code || "").toLowerCase() !== "vn" || !contains(latitude, longitude)) return null; // NaN, ngoài miền, ngoài Việt Nam
    // Định vị: ưu tiên cấp xã/phường/thị trấn/đặc khu (bản đồ hay có thôn/ấp ở cấp thấp hơn, vd "Ấp Lý Lịch" thay cho "Xã Phú Lý").
    const local = LOCAL.map(k => a[k]).filter(Boolean);
    // thiếu xã/phường thì lấy cấp kế tiếp còn tồn tại (bỏ huyện/thị xã đã giải thể, bỏ tổ dân phố/ấp/khóm), thường là tên phường trơn hoặc tỉnh
    // Có hai xã/phường trong địa chỉ thì lấy cấp ngoài (xếp sau trong LOCAL): cấp trong là đơn vị cũ đã nhập, như quy tắc khi tìm kiếm
    // (searchNominatim bỏ xã/phường nằm trong xã/phường khác).
    const name = String((reverse ? local.findLast(v => COMMUNE.test(v) && !dissolved(v)) || local.find(v => !dissolved(v) && !SUBUNIT.test(v)) : item.name || String(item.display_name || "").split(",")[0]) || "").trim();
    if (!name) return null;
    // Dòng phụ: tìm kiếm thì xã/phường chứa nơi đó (ấp, khóm) + tỉnh; định vị thì chỉ tỉnh (tên lớn đã là xã/phường; xã/phường khác trong
    // địa chỉ là đơn vị cũ đã nhập, không đưa lại vào dòng phụ).
    const commune = reverse ? "" : COMMUNE_FIELDS.map(k => a[k]).find(v => v && COMMUNE.test(v) && !dissolved(v) && v !== name);
    const admin1 = [...new Set([commune, provinceOf(a.state, a.city) || provinceFor(name, latitude, longitude)].filter(v => v && v !== name))].join(", ");
    return { name, admin1, country: admin1 ? "" : "Việt Nam", country_code: "VN", latitude, longitude };
  }
  // Tìm theo tên: tách chữ chỉ cấp hành chính ở đầu ("xã", "phường"…) vì tên trong GeoNames không kèm cấp ("Đông Hải", không "Xã Đông Hải").
  const fold = s => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[đĐÐ]/g, "d").toLowerCase().replace(/\s+/g, " ").trim();
  const LEVEL = /^(xa|phuong|thi tran|thi xa|dac khu|tinh|thanh pho|quan|huyen)( |$)/;
  function splitQuery(query) {
    const full = expand(query), level = fold(full).match(LEVEL)?.[1] || "";
    const core = level ? full.split(" ").slice(level.split(" ").length).join(" ") : full;
    return { level, core: core || full };
  }
  // Đơn vị hành chính đã giải thể từ 1/7/2025 nhưng OSM còn giữ (tỉnh cũ, huyện, quận, thị xã, thị trấn, thành phố thuộc tỉnh): không đưa vào kết quả.
  const CENTRAL = /^Thành phố (Hà Nội|Hồ Chí Minh|Hải Phòng|Đà Nẵng|Cần Thơ|Huế|Đồng Nai)$/;
  const dissolved = name => /^(Huyện|Quận|Thị xã|Thị trấn) /.test(name) || (/^Tỉnh /.test(name) && name.slice(5) in MERGED)
    || (/^Thành phố /.test(name) && !CENTRAL.test(name));
  const isCommune = name => { const s = String(name || "").normalize("NFC"); return COMMUNE.test(s) && !dissolved(s); };
  // So khớp tên giữa các nguồn: bỏ dấu (NFC hay NFD đều như nhau), đ/Đ, chữ hoa, dấu câu, viết tắt và tiền tố cấp hành chính
  // ("TP. Hồ Chí Minh" = "Thành phố Hồ Chí Minh" = "ho chi minh"; "Phường Long Bình" = "Long Bình"). Không bỏ "ấp", "khóm"…
  // vì "Ấp Long Bình" là nơi khác với "Long Bình".
  const ADMIN = /^(xa|phuong|thi tran|thi xa|dac khu|tinh|thanh pho|quan|huyen) /;
  const canonical = name => fold(expand(name)).replace(/[^a-z0-9]+/g, " ").trim().replace(ADMIN, "");
  // Bỏ dấu chỉ để tìm; xác nhận hai bản ghi là một nơi thì cần đúng dấu: "Đông Hải" ≠ "Đồng Hai". Dấu thanh tách khỏi chữ và xếp riêng
  // theo từng tiếng để kiểu bỏ dấu cũ/mới vẫn bằng nhau ("Hoà" = "Hòa"). Một bên không dấu (GeoNames có khi ghi "Dong Hai") → 1 (chỉ khớp bỏ dấu).
  const TONE = /[̣̀́̃̉]/g;
  const plain = name => expand(name).normalize("NFC").replace(/Ð/g, "Đ").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()
    .replace(/^(xã|phường|thị trấn|thị xã|đặc khu|tỉnh|thành phố|quận|huyện) /, "");
  const exact = name => plain(name).split(" ").map(w => { const d = w.normalize("NFD"); return d.replace(TONE, "").normalize("NFC") + (d.match(TONE) || []).sort().join(""); }).join(" ");
  const nameMatch = (a, b) => canonical(a) !== canonical(b) ? 0
    : canonical(a) !== plain(a) && canonical(b) !== plain(b) ? (exact(a) === exact(b) ? 2 : 0) : 1; // cả hai có dấu thì phải đúng dấu
  // Cấp người dùng gõ ở đầu truy vấn: hành chính (xã, phường, đặc khu) hoặc dưới xã (ấp, khóm, thôn, xóm, bản, sóc, khu phố, tổ dân phố).
  const SUB = /^(ap|khom|thon|xom|ban|soc|khu pho|to dan pho) /, LEVEL_OF = /^(xa|phuong|dac khu|ap|khom|thon|xom|ban|soc|khu pho|to dan pho) /; // không có thị trấn: đã giải thể từ 1/7/2025, isCommune cũng loại
  const levelOf = text => fold(expand(text)).replace(/[^a-z0-9]+/g, " ").trim().match(LEVEL_OF)?.[1] || "";
  const subunitOf = text => fold(expand(text)).replace(/[^a-z0-9]+/g, " ").trim().match(SUB)?.[1] || "";
  // Tỉnh hiện hành của một địa điểm (phần cuối dòng phụ: "Xã Mỹ Yên, Tỉnh Tây Ninh" → Tây Ninh); không rõ → null.
  const provinceOfPlace = place => { const tail = String(place?.admin1 || "").split(",").pop().trim(); return tail ? currentProvince(tail.replace(/^(Tỉnh|Thành phố|TP\.) /, "")) : null; };
  // Khoảng cách thật trên mặt cầu (km), công thức Haversine.
  function distanceBetween(a, b) {
    const r = Math.PI / 180, dLat = (b.latitude - a.latitude) * r, dLon = (b.longitude - a.longitude) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * r) * Math.cos(b.latitude * r) * Math.sin(dLon / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  return { contains, province, currentProvince, nearest, expand, fromOSM, splitQuery, isCommune, canonical, nameMatch, levelOf, subunitOf, provinceOfPlace, distanceBetween };
})();
