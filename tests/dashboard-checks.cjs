const pick=require('./places.cjs');
const assert=require('node:assert/strict');
const path=require('node:path');
const fixture=require('./weather-fixture.cjs');
module.exports=async({page,test,baseFixture,setForecast,json,ready,evidence})=>{
  const data=()=>{
    const d=fixture(baseFixture);
    Object.assign(d.hourly_units,{temperature_2m:'°C',relative_humidity_2m:'%'});
    d.hourly.temperature_2m=d.hourly.time.map((_,i)=>22+i%12);d.hourly.relative_humidity_2m=Array(168).fill(72);
    Object.assign(d.current_units,{cloud_cover:'%',surface_pressure:'hPa',visibility:'m',wind_direction_10m:'°',wind_gusts_10m:'km/h'});
    Object.assign(d.current,{cloud_cover:62,surface_pressure:1008.2,visibility:18000,wind_direction_10m:90,wind_gusts_10m:16});
    Object.assign(d.daily_units,{sunrise:'iso8601',sunset:'iso8601',daylight_duration:'s'});
    Object.assign(d.daily,{sunrise:d.daily.time.map(day=>day+'T05:42'),sunset:d.daily.time.map(day=>day+'T17:41'),daylight_duration:Array(7).fill(43140)});
    return d;
  };
  const show=async d=>{setForecast(route=>json(route,d));await page.evaluate(()=>{void loadWeather(state.location);});await ready();};
  await test('48 Bảng 24 giờ, biểu đồ nhiệt/mưa/gió và mở chi tiết đúng mốc',async()=>{
    await page.locator('#weather-date').selectOption('');await show(data());
    assert.equal(await page.locator('.hour-tile').count(),24);assert.equal(await page.locator('.hour-time').first().innerText(),'Bây giờ');assert.equal(await page.locator('.hour-time').nth(1).innerText(),'15:00');
    await page.locator('.hour-tile').nth(3).click();assert.match(await page.locator('#hourly-detail').innerText(),/17:00.*09\/10/);assert.match(await page.locator('#hourly-detail').innerText(),/27 °C/);
    for(const mode of ['precipitation_probability','wind_speed_10m','temperature_2m']){await page.locator(`[data-hour-mode="${mode}"]`).click();assert.equal(await page.locator(`[data-hour-mode="${mode}"]`).getAttribute('aria-pressed'),'true');assert.equal(await page.locator('#hourly-chart svg').count(),1);}
    assert.match(await page.locator('#hourly-detail').innerText(),/17:00/);
  });
  await test('48b Nút mũi tên cuộn dải giờ cho người dùng chuột; ở đầu dải thì ẩn nút lùi',async()=>{
    await page.locator('#hourly-list').evaluate(el=>{el.scrollLeft=0;el.dispatchEvent(new Event('scroll'));});
    assert.equal(await page.locator('[data-hour-scroll="-1"]').isDisabled(),true);
    await page.locator('[data-hour-scroll="1"]').click();await page.waitForFunction(()=>document.getElementById('hourly-list').scrollLeft>0);
    await page.waitForFunction(()=>!document.querySelector('[data-hour-scroll="-1"]').disabled);
  });
  await test('49 Xem ngày từ thẻ 7 ngày; mặt trời và các chỉ số bổ sung đúng dữ liệu',async()=>{
    await page.locator('.day-open').nth(3).click();assert.equal(await page.locator('#weather-date').inputValue(),'2026-10-12');
    assert.equal(await page.locator('.hour-time').first().innerText(),'00:00');assert.match(await page.locator('#hourly-caption').innerText(),/12\/10/);
    assert.equal(await page.locator('#sunrise-time').innerText(),'05:42');assert.equal(await page.locator('#sunset-time').innerText(),'17:41');assert.match(await page.locator('#sun-duration').innerText(),/11 giờ 59 phút/);
    assert.match(await page.locator('[data-extra="visibility"]').innerText(),/18 km/);assert.match(await page.locator('[data-extra="wind_direction_10m"]').innerText(),/Đông · 90°/);
    {const cloud=await page.locator('[data-extra="cloud_cover"]').innerText();assert.match(cloud,/62 ?%/);assert.match(cloud,/Số liệu lúc 14:15/);assert.doesNotMatch(cloud,/Trời quang|Ít mây|Mây rải rác|Nhiều mây/,'ô Mây không gọi tên trời thứ hai');}
    assert.equal(await page.locator('#details-period').count(),0);
    await page.locator('#weather-date').selectOption('');
  });
  await test('49b Không còn dải cảnh báo dưới nhiệt độ; ô Cảm nhận nổi khi lệch ≥ 3° rồi trả chữ gốc; giờ dễ mưa tô xanh',async()=>{
    const d=data();d.current.apparent_temperature=29;d.hourly.precipitation_probability[17]=70;await show(d);
    const feels=page.locator('.metric:has(#feels-like)');
    assert.equal(await page.locator('#weather-highlights, .highlight').count(),0);
    assert.equal(await feels.getAttribute('data-alert'),'');assert.match(await feels.innerText(),/Nóng hơn thực tế 4°/);
    assert.equal(await page.locator('.hour-tile[data-rain="high"]').count(),1);
    await show(data());assert.equal(await feels.getAttribute('data-alert'),null);assert.match(await feels.innerText(),/Nhiệt độ cảm nhận ngoài trời/);
  });
  await test('50 Dữ liệu bổ sung thiếu, sai đơn vị, gián đoạn không làm mất thời tiết lõi',async()=>{
    const d=data();d.hourly.temperature_2m[17]=null;d.current.visibility=null;d.daily.sunrise.fill(null);await show(d);
    assert.equal(await page.locator('#hourly-chart .hour-curve').count(),2);assert.equal(await page.locator('.hour-main-value').nth(3).innerText(),'—');assert.match(await page.locator('[data-extra="visibility"]').innerText(),/Chưa có dữ liệu/);assert.equal(await page.locator('#sunrise-time').innerText(),'Chưa có');
    d.current.visibility=800;await show(d);assert.match(await page.locator('[data-extra="visibility"]').innerText(),/Mô hình báo tầm nhìn rất kém, có thể có sương mù/);
    d.current.visibility=960;await show(d);assert.equal(await page.locator('[data-extra="visibility"] .extra-value').innerText(),'960 m','T10: dưới 1 km ghi mét, không làm tròn thành 1 km');
    d.current.visibility=1040;await show(d);assert.equal(await page.locator('[data-extra="visibility"] .extra-value').innerText(),'1 km');
    delete d.hourly;await show(d);assert.equal(await page.locator('.hour-tile').count(),0);assert.match(await page.locator('#hourly-message').innerText(),/Chưa có/);assert.equal(await page.locator('#hourly-detail').isVisible(),false);assert.equal(await page.locator('#current-panel').isVisible(),true);
    await show(data());
  });
  await test('52 Giao diện mới không tràn, điều hướng bàn phím và ảnh desktop/mobile',async()=>{
    await show(data());
    for(const width of [320,390,768,1024,1440]){
      await page.setViewportSize({width,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`dashboard overflow ${width}`);
      if([390,1440].includes(width)){await page.locator('#hourly-section').screenshot({path:path.join(evidence,`dashboard-hourly-${width}.png`)});await page.locator('#conditions-group').screenshot({path:path.join(evidence,`dashboard-details-${width}.png`)});await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:path.join(evidence,`dashboard-preview-${width}.png`)});await page.screenshot({path:path.join(evidence,`dashboard-full-${width}.png`),fullPage:true});}
    }
    await page.locator('.hour-tile').first().focus();await page.keyboard.press('Enter');assert.equal(await page.locator('.hour-tile').first().getAttribute('aria-pressed'),'true');
    await pick(page,0);await ready();
  });
};
