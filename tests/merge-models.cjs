// Gộp phản hồi nhiều mô hình Open-Meteo đúng như trang làm: dùng chính dist/js/model-merge.js.
// Dùng cho các kiểm thử đọc thẳng JSON từ API thật.
const { merge } = require('../dist/js/model-merge.js');
module.exports = d => (!d?.current && !d?.hourly && !d?.daily ? d : merge(d));
