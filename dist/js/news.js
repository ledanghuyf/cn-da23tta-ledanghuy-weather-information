"use strict";
// Mục "Tin thời tiết – thiên tai mới nhất": lấy tin theo vùng của nơi đang xem (Nam Bộ / Trung Bộ / Bắc Bộ) từ /api/news
// (hàm Netlify tổng hợp Google News). Mỗi lần đổi địa điểm hoặc cập nhật thì tải lại; tin hiển thị là tiêu đề + liên kết bài gốc.
globalThis.MayNews = (() => {
  const fold = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[đĐ]/g, "d").toLowerCase();
  // Tỉnh/thành (tên mới sau sáp nhập 2025 và tên cũ) theo vùng; không khớp thì xét vĩ độ.
  const SOUTH = /(ho chi minh|tp\.? ?hcm|sai gon|dong nai|tay ninh|vinh long|dong thap|an giang|can tho|ca mau|binh duong|binh phuoc|ba ria|vung tau|long an|tien giang|ben tre|tra vinh|hau giang|soc trang|bac lieu|kien giang)/;
  const CENTRAL = /(thanh hoa|nghe an|ha tinh|quang binh|quang tri|hue|da nang|quang nam|quang ngai|binh dinh|phu yen|khanh hoa|ninh thuan|binh thuan|kon tum|gia lai|dak lak|dak nong|lam dong)/;
  // Tỉnh (phần cuối dòng phụ, đã chuẩn hóa) quyết định vùng trước: "Vĩnh Long — Hà Tĩnh" là Hà Tĩnh, Trung Bộ, dù tên có chữ "Vĩnh Long".
  // Tên địa điểm chỉ xét khi chưa rõ tỉnh; không khớp danh sách nào thì xét vĩ độ.
  function regionOf(location) {
    const byList = text => SOUTH.test(text) ? "nam" : CENTRAL.test(text) ? "trung" : null;
    const province = fold(String(location?.admin1 || "").split(",").pop().trim());
    const found = province ? byList(province) : byList(fold(location?.name));
    if (found) return found;
    const lat = Number(location?.latitude);
    return !Number.isFinite(lat) ? "nam" : lat >= 19.8 ? "bac" : lat >= 11.4 ? "trung" : "nam";
  }
  function ago(iso, now = Date.now()) {
    const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
    return m < 60 ? `${Math.max(1, m)} phút trước` : m < 1440 ? `${Math.floor(m / 60)} giờ trước` : `${Math.floor(m / 1440)} ngày trước`;
  }
  const REGION_NAME = { nam: "Nam Bộ – ĐBSCL", trung: "Trung Bộ – Tây Nguyên", bac: "Bắc Bộ" };
  let serial = 0, last = null;
  async function load(location) {
    if (typeof document === "undefined") return;
    const box = document.getElementById("news-section"); if (!box) return;
    const region = regionOf(location), token = ++serial;
    box.hidden = false; box.setAttribute("aria-busy", "true");
    document.getElementById("news-status").textContent = "Đang lấy tin mới…";
    try {
      const res = await fetch(`api/news?region=${region}`, { signal: AbortSignal.timeout(12000) });
      const data = await res.json();
      if (token !== serial) return;
      if (!res.ok || !Array.isArray(data?.columns)) throw new Error(data?.error || "Máy chủ tin chưa sẵn sàng.");
      last = data; render(data);
    } catch (error) {
      if (token !== serial) return;
      document.getElementById("news-grid").replaceChildren();
      document.getElementById("news-status").textContent = `Chưa tải được tin. ${error.name === "TimeoutError" ? "Mạng chậm, hãy thử lại sau." : ""}`.trim();
    } finally { if (token === serial) box.setAttribute("aria-busy", "false"); }
  }
  function render(data) {
    const grid = document.getElementById("news-grid"), el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
    grid.replaceChildren(...data.columns.map(col => {
      const c = el("div", "news-col"); c.append(el("h4", "news-col-title", col.title));
      if (!col.items.length) c.append(el("p", "news-empty", col.failed ? "Chưa tải được tin mục này, tải lại trang sau ít phút." : "Chưa có tin mới trong 7 ngày."));
      for (const item of col.items) {
        if (!/^https:\/\//.test(item.link)) continue;
        const a = el("a", "news-link", item.title); a.href = item.link; a.target = "_blank"; a.rel = "noopener noreferrer";
        const meta = el("span", "news-meta"); meta.append(el("b", "news-source", item.source || "Nguồn tin"), el("span", "", ago(item.published)));
        const row = el("div", "news-item"); row.append(a, meta); c.append(row);
      }
      return c;
    }));
    const t = new Date(data.updated);
    document.getElementById("news-time").textContent = Number.isNaN(t) ? "" : `cập nhật ${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`;
    document.getElementById("news-status").textContent = `Tin cho vùng ${REGION_NAME[data.region] || ""} và bão, áp thấp trên Biển Đông.`;
  }
  if (typeof document !== "undefined") {
    setInterval(() => { if (last && !document.hidden) render(last); }, 60000); // làm mới "x phút trước"
    setInterval(() => { const loc = typeof state !== "undefined" ? state.location : null; if (loc && !document.hidden) void load(loc); }, 15 * 60000); // tin mới mỗi 15 phút
  }
  return { load, regionOf, ago };
})();
