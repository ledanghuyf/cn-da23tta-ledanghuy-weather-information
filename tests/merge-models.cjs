// Gộp phản hồi nhiều mô hình Open-Meteo như trang làm (dist/js/app.js mergeModels): ưu tiên icon_seamless, thiếu thì best_match;
// UV/tầm nhìn hiện tại lấy theo giờ đang diễn ra. Dùng cho các kiểm thử đọc thẳng JSON từ API thật.
module.exports = function merge(d) {
  if (!d?.current && !d?.hourly && !d?.daily) return d;
  for (const g of ['hourly', 'daily']) for (const k of Object.keys(d[g] || {})) {
    const m = k.match(/^(.*)_icon_seamless$/); if (!m) continue;
    const b = d[g][m[1] + '_best_match']; d[g][m[1]] = d[g][k].map((v, i) => v ?? b?.[i] ?? null);
    d[g + '_units'][m[1]] = d[g + '_units'][k] !== 'undefined' ? d[g + '_units'][k] : d[g + '_units'][m[1] + '_best_match'];
  }
  if (d.current && d.hourly?.time) {
    const i = d.hourly.time.filter(t => t <= d.current.time).length - 1;
    for (const k of ['uv_index', 'visibility']) if (d.current[k] == null && d.hourly[k]?.[i] != null) { d.current[k] = d.hourly[k][i]; d.current_units[k] = d.hourly_units[k]; }
  }
  return d;
};
