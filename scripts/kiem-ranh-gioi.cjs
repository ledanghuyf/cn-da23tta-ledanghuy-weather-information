// Kiểm hàm ranh giới Việt Nam (dist/js/vietnam-border.js) trên toàn bộ địa danh Việt Nam của GeoNames.
// Dùng: tải https://download.geonames.org/export/dump/VN.zip, giải nén, rồi node scripts/kiem-ranh-gioi.cjs <đường dẫn VN.txt>
// In số địa danh theo nhóm (A hành chính, P dân cư, T địa hình, H thủy văn, U dưới biển…), số bị coi là ngoài Việt Nam và danh sách
// các điểm bị loại, trừ nhóm U (địa hình đáy biển). Kết quả dùng ở mục 4.3 của báo cáo.
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const file = process.argv[2]; if (!file) { console.error("Cần đường dẫn tới VN.txt"); process.exit(1); }
const ctx = vm.createContext({}); ctx.globalThis = ctx;
vm.runInContext(fs.readFileSync(path.join(__dirname, "../dist/js/vietnam-border.js"), "utf8"), ctx);
const rows = fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map(l => l.split("\t"));
const groups = {}, out = [];
for (const [, name, , , lat, lon, cls, code] of rows) {
  const g = groups[cls || "?"] ??= { n: 0, out: 0 }; g.n++;
  if (!ctx.MayVietnam.contains(+lat, +lon)) { g.out++; out.push([cls, code, name, +lat, +lon]); }
}
console.log(`Tổng ${rows.length} địa danh, ${rows.length - out.length} được nhận là trong Việt Nam.`);
for (const [k, v] of Object.entries(groups)) console.log(`  nhóm ${k}: ${v.n} địa danh, ${v.out} bị loại`);
console.log("Các điểm bị loại (trừ nhóm U):");
for (const r of out.filter(r => r[0] !== "U").sort((a, b) => a[3] - b[3])) console.log("  " + r.join(" | "));
