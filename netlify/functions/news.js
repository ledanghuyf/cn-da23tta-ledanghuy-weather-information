"use strict";
// Tin thời tiết – thiên tai mới nhất theo vùng: tổng hợp từ Google News RSS (tiêu đề + liên kết tới bài gốc, 7 ngày gần nhất).
// Trình duyệt không đọc trực tiếp được RSS (chặn CORS) nên hàm này chạy trên Netlify (/api/news) và máy chủ cục bộ (scripts/serve.cjs).
// Lưu đệm 15 phút mỗi vùng để không gọi Google liên tục.

const fold = s => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[đĐ]/g, "d").toLowerCase();
const STORM = { title: "Bão, áp thấp", q: '(bão OR "áp thấp nhiệt đới" OR "áp thấp") (Biển Đông OR đất liền OR "tin bão")', must: /(bão|áp thấp|atnđ)/, accented: true }; // so chữ có dấu: bỏ dấu thì "báo động" trùng "bão"
// Tên vùng/tỉnh (đã bỏ dấu) phải có trong tiêu đề để tin đúng vùng (Google trả cả tin toàn quốc).
const NEAR = {
  nam: /(nam bo|mien tay|dbscl|dong bang song cuu long|tp\.?hcm|ho chi minh|can tho|vinh long|ca mau|an giang|dong thap|tay ninh|dong nai|ben tre|tien giang|long an|soc trang|bac lieu|kien giang|tra vinh|hau giang)/,
  trung: /(mien trung|trung bo|tay nguyen|da nang|hue|quang|nghe an|ha tinh|thanh hoa|khanh hoa|gia lai|dak lak|lam dong|binh dinh|phu yen|kon tum)/,
  bac: /(mien bac|bac bo|ha noi|vung nui|viet bac|tay bac|dong bac|lao cai|ha giang|cao bang|son la|lang son|yen bai|tuyen quang)/,
};
const REGIONS = {
  nam: [
    { title: "Thời tiết Nam Bộ", q: 'thời tiết (Nam Bộ OR "miền Tây" OR ĐBSCL OR "TP.HCM" OR "Cần Thơ")', must: /(thoi tiet|du bao|\bmua\b|\bnang\b)/, near: NEAR.nam },
    STORM,
    { title: "Mặn, triều cường, lũ", q: '("xâm nhập mặn" OR "triều cường" OR "đỉnh lũ" OR "mùa nước nổi") (miền Tây OR ĐBSCL OR Nam Bộ OR TP.HCM)', must: /(\bman\b|trieu cuong|\blu\b|nuoc noi|\bngap\b)/, near: NEAR.nam },
  ],
  trung: [
    { title: "Thời tiết Trung Bộ", q: 'thời tiết ("miền Trung" OR "Trung Bộ" OR "Tây Nguyên" OR "Đà Nẵng" OR Huế)', must: /(thoi tiet|du bao|\bmua\b|\bnang\b|\bret\b)/, near: NEAR.trung },
    STORM,
    { title: "Lũ, sạt lở", q: '(lũ OR "sạt lở" OR "ngập lụt") ("miền Trung" OR "Trung Bộ" OR "Tây Nguyên")', must: /(\blu\b|sat lo|\bngap\b)/, near: NEAR.trung },
  ],
  bac: [
    { title: "Thời tiết Bắc Bộ", q: 'thời tiết ("miền Bắc" OR "Bắc Bộ" OR "Hà Nội")', must: /(thoi tiet|du bao|\bmua\b|\bnang\b|\bret\b|\blanh\b)/, near: NEAR.bac },
    STORM,
    { title: "Rét, mưa đá, lũ quét", q: '("không khí lạnh" OR "rét đậm" OR "mưa đá" OR "lũ quét" OR "sạt lở") ("miền Bắc" OR "Bắc Bộ" OR "vùng núi")', must: /(khong khi lanh|\bret\b|mua da|lu quet|sat lo)/, near: NEAR.bac },
  ],
};
const PER_COLUMN = 4, TTL = 15 * 60 * 1000, cache = new Map();

const decode = s => String(s).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim();
const tag = (xml, name) => { const m = xml.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`)); return m ? decode(m[1]) : ""; };

// RSS → [{title, source, link, published}]; chỉ giữ liên kết https.
function parseRss(xml) {
  return [...String(xml).matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, it]) => {
    const source = tag(it, "source"), raw = tag(it, "title"), link = tag(it, "link"), published = Date.parse(tag(it, "pubDate"));
    const title = source && raw.endsWith(" - " + source) ? raw.slice(0, -(source.length + 3)).trim() : raw;
    // vài báo chỉ ghi tên nguồn là đường link ("https://thuonghieusanpham.vn/") → chỉ giữ tên miền
    return { title, source: source.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, ""), link, published: Number.isFinite(published) ? new Date(published).toISOString() : null };
  }).filter(n => n.title && /^https:\/\//.test(n.link) && n.published);
}
// Tiêu đề ghi ngày (dd/mm) cách hôm nay quá 7 ngày là bài cũ được đăng lại (vd "Thời tiết Nông vụ 7/9/2026" đăng 26/11).
// Chỉ so ngày/tháng, bỏ qua năm vì có báo gõ nhầm năm (VTVgo "26/11/2016" đăng 26/11/2026).
function staleTitle(title, now) {
  // chỉ dd/mm(/yyyy) hoặc dd-mm-yyyy, dd.mm.yyyy: "mưa 2-3 ngày" không phải ngày tháng
  const r = String(title).match(/\b(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?\b/) || String(title).match(/\b(\d{1,2})[.-](\d{1,2})[.-]\d{4}\b/);
  const m = r && [r[0], r[1], r[2]];
  if (!m || +m[2] < 1 || +m[2] > 12 || +m[1] < 1 || +m[1] > 31) return false;
  const today = new Date(now + 7 * 3600e3), y = today.getUTCFullYear(); // giờ Việt Nam
  const gaps = [y - 1, y, y + 1].map(yy => Math.abs(Date.UTC(yy, m[2] - 1, +m[1]) - Date.UTC(y, today.getUTCMonth(), today.getUTCDate())) / 864e5);
  return Math.min(...gaps) > 7;
}
// Lọc tin đúng chủ đề cột, mới trước, bỏ trùng tiêu đề (cũng so với các cột trước).
function pick(items, column, seen, now = Date.now()) {
  const out = [];
  for (const n of [...items].sort((a, b) => b.published.localeCompare(a.published))) {
    const t = fold(n.title), key = t.replace(/[^a-z0-9]/g, "").slice(0, 60);
    if (seen.has(key) || !column.must.test(column.accented ? n.title.toLowerCase() : t) || (column.near && !column.near.test(t))) continue;
    if (now - Date.parse(n.published) > 7 * 864e5 || staleTitle(n.title, now)) continue;
    seen.add(key); out.push(n);
    if (out.length === PER_COLUMN) break;
  }
  return out;
}
async function fetchColumn(column, fetcher) {
  const url = "https://news.google.com/rss/search?" + new URLSearchParams({ q: column.q + " when:7d", hl: "vi", gl: "VN", ceid: "VN:vi" });
  const res = await fetcher(url, { headers: { "User-Agent": "Mozilla/5.0 (thoi-tiet news)" }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error("Google News " + res.status);
  return parseRss(await res.text());
}
async function getNews(region, fetcher = fetch, now = Date.now()) {
  const columns = REGIONS[region] ? region : "nam", hit = cache.get(columns);
  if (hit && now - hit.at < TTL) return hit.data;
  // Google đôi khi chậm/từ chối một truy vấn: thử lại 1 lần trước khi coi cột đó là lỗi
  const raw = await Promise.all(REGIONS[columns].map(c => fetchColumn(c, fetcher).catch(() => fetchColumn(c, fetcher)).catch(() => null)));
  if (raw.every(r => r === null)) throw new Error("Chưa lấy được tin từ Google News.");
  const seen = new Set();
  const data = { region: columns, updated: new Date(now).toISOString(), columns: REGIONS[columns].map((c, i) => ({ title: c.title, items: raw[i] ? pick(raw[i], c, seen, now) : [], ...(raw[i] ? {} : { failed: true }) })) };
  // có cột lỗi: chỉ giữ 1 phút để lần sau lấy lại, không để cột trống suốt 15 phút
  cache.set(columns, { at: data.columns.some(c => c.failed) ? now - TTL + 60000 : now, data });
  return data;
}
async function handler(event) {
  try {
    const data = await getNews(event?.queryStringParameters?.region);
    const partial = data.columns.some(c => c.failed);
    return { statusCode: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": partial ? "public, max-age=30, s-maxage=60" : "public, max-age=300, s-maxage=900" }, body: JSON.stringify(data) };
  } catch (error) {
    return { statusCode: 502, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }, body: JSON.stringify({ error: error.message }) };
  }
}
module.exports = { handler, getNews, parseRss, pick, REGIONS, cache };
