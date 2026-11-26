"use strict";
// Điều khiển giao diện không thay đổi dữ liệu khí tượng từ API.
(() => {
  const drawer = document.getElementById('location-drawer');
  const small = window.matchMedia('(max-width: 760px)');
  drawer.open = !small.matches;
  small.addEventListener('change', event => { if (!event.matches) drawer.open = true; });
  drawer.addEventListener('keydown', event => {
    if (event.key === 'Escape' && small.matches) { drawer.open = false; drawer.querySelector('summary').focus(); }
  });
  // Máy tính: kết quả tìm và gợi ý "Gần bạn" là bảng thả xuống dưới ô tìm kiếm.
  // Đóng khi bấm/chuyển focus ra ngoài hoặc Esc để không che nội dung. Không dựa vào :focus-within
  // vì danh sách được vẽ lại sẽ tạm mất focus và ẩn bảng trước khi JS kịp trả focus.
  const panels = [document.querySelector('.search-panel')];
  const closeOutside = target => {
    if (small.matches) return;
    for (const panel of panels) if (!panel.contains(target)) panel.dataset.dismissed = '';
  };
  document.addEventListener('pointerdown', event => closeOutside(event.target));
  document.addEventListener('focusin', event => closeOutside(event.target));
  for (const panel of panels) {
    panel.addEventListener('focusin', () => delete panel.dataset.dismissed);
    panel.addEventListener('keydown', event => { if (event.key === 'Escape' && !small.matches) panel.dataset.dismissed = ''; });
  }
  // Chọn một nơi xong (kết quả tìm hoặc gợi ý gần bạn): khi thời tiết tải xong thì đóng bảng thả xuống,
  // cuộn lên đầu để thấy nơi mới và đưa focus tới tên nơi (trình đọc màn hình đọc ngay). Lỗi tải thì giữ nguyên để thử lại.
  let picked = false;
  document.addEventListener('click', event => {
    if (event.target.closest('.result-button')) picked = true;
  });
  new MutationObserver(() => {
    const content = document.getElementById('weather-content');
    if (!picked || content.getAttribute('aria-busy') !== 'false') return;
    picked = false;
    if (document.getElementById('weather-status').dataset.kind !== 'success') return;
    panels[0].dataset.dismissed = '';
    if (small.matches) drawer.open = false;
    window.scrollTo({ top: 0, behavior: 'instant' });
    document.getElementById('place-name').focus({ preventScroll: true });
  }).observe(document.getElementById('weather-content'), { attributes: true, attributeFilter: ['aria-busy'] });
  const date = document.getElementById('weather-date');
  const prev = document.getElementById('date-prev'), next = document.getElementById('date-next'); // về hôm nay: chọn "Hôm nay" trong ô ngày hoặc bấm ‹
  function updateDays() {
    prev.disabled = date.disabled || date.selectedIndex <= 0;
    next.disabled = date.disabled || date.selectedIndex < 0 || date.selectedIndex >= date.options.length - 1;
  }
  function move(step) {
    if (date.disabled) return;
    const index = date.selectedIndex + step;
    if (!date.options[index]) return;
    date.selectedIndex = index; date.dispatchEvent(new Event('change', {bubbles:true}));
  }
  prev.addEventListener('click', () => move(-1));
  next.addEventListener('click', () => move(1));
  date.addEventListener('change', updateDays);
  new MutationObserver(updateDays).observe(date, {childList:true, attributes:true, attributeFilter:['disabled']});
  updateDays();
  // Chiều sâu 3D: ghi vị trí chuột (-0.5..0.5) và độ cuộn (0..1) vào biến CSS; các lớp trời/biểu tượng
  // dịch theo độ sâu riêng (xem app.css). Tối đa một lần mỗi khung hình. Hiệu ứng luôn bật (người dùng yêu cầu, không còn nút tắt).
  const depthTargets = ['.sky', '#current-panel', '#daily-view'].map(selector => document.querySelector(selector));
  let frame = 0; // chỉ chiều sâu khi cuộn trang; không chạy theo chuột (người dùng không muốn)
  const paint = () => {
    frame = 0;
    const sy = Math.min(1, window.scrollY / window.innerHeight);
    for (const el of depthTargets) el.style.setProperty('--sy', sy.toFixed(3));
  };
  const queueDepth = () => { if (!frame) frame = requestAnimationFrame(paint); };
  window.addEventListener('scroll', queueDepth, { passive: true });
  const age = document.getElementById('weather-age');
  function updateAge() {
    const loading = document.getElementById('weather-content').getAttribute('aria-busy') === 'true';
    const data = state.weather;
    if (!data || loading) { age.hidden = true; return; }
    const result = WeatherDataTools.freshness(data);
    age.hidden = result.kind !== 'warning';
    age.textContent = result.kind === 'warning' ? result.text : '';
  }
  new MutationObserver(updateAge).observe(document.getElementById('weather-content'), {attributes:true, attributeFilter:['aria-busy']});
  window.addEventListener('focus', updateAge);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) updateAge(); });
  setInterval(() => { if (!document.hidden) updateAge(); }, 60000);
})();
