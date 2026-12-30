const pick=require('./places.cjs');
// Chạy: npm install, sau đó npm test. Dữ liệu mô phỏng chỉ nằm trong kiểm thử.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const root = path.resolve(__dirname, '..');
const evidence = path.join(root, 'docs', 'evidence-experience');
fs.mkdirSync(evidence, { recursive: true });
const results = [];
const fixture = {
  timezone: 'Asia/Ho_Chi_Minh',
  current: {time:'2026-10-09T14:15',temperature_2m:29.6,relative_humidity_2m:78,wind_speed_10m:12.3,apparent_temperature:33.1,precipitation:0.2,weather_code:61,is_day:1},
  current_units:{temperature_2m:'°C',relative_humidity_2m:'%',wind_speed_10m:'km/h',apparent_temperature:'°C',precipitation:'mm'},
  daily_units:{temperature_2m_max:'°C',temperature_2m_min:'°C',precipitation_probability_max:'%'},
  daily:{time:Array.from({length:7},(_,i)=>`2026-10-${String(9+i).padStart(2,'0')}`),temperature_2m_max:[32,33,31,32,30,32,33],temperature_2m_min:[25,25,24,25,24,25,25],weather_code:[61,3,0,80,95,2,1],precipitation_probability_max:[80,40,0,65,90,20,10]}
};
const locations = [
  {name:'Hà Nội',admin1:'Hà Nội',country:'Việt Nam',country_code:'VN',latitude:21.0245,longitude:105.8412},
  {name:'Đà Lạt',admin1:'Lâm Đồng',country:'Việt Nam',country_code:'VN',latitude:11.9404,longitude:108.4583}
];
const clone = () => structuredClone(fixture);
const server = http.createServer((req,res)=>{
  const route = new URL(req.url,'http://localhost').pathname;
  const file = path.resolve(root,'dist',route === '/' ? 'index.html' : '.'+route);
  if (!file.startsWith(path.join(root,'dist')+path.sep)) {res.writeHead(403).end();return;}
  fs.readFile(file,(err,data)=>{
    if(err){res.writeHead(404).end();return;}
    res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml'})[path.extname(file)]||'application/octet-stream');
    res.end(data);
  });
});
let browser, context, page, base;
let forecast, geocoding, nominatim, photonCalls = 0;
// Nominatim mặc định: tìm kiếm bị chặn (như một số mạng ở Việt Nam) → dùng Open-Meteo; tra ngược vị trí trả về Vĩnh Long.
const HERE = {latitude:10.2537,longitude:105.9722};
const hereOSM = {lat:'10.2537',lon:'105.9722',name:'',address:{suburb:'Phường Thanh Đức',city:'Vĩnh Long',state:'Tỉnh Vĩnh Long',country_code:'vn'}};
const defaultNominatim = r => { const p=new URL(r.request().url()).pathname; return p==='/reverse' ? json(r,hereOSM) : p==='/search' ? json(r,[]) : r.abort(); }; // /search: không có kết quả
nominatim = defaultNominatim;
// Ứng dụng không còn gọi Photon (máy chủ công cộng chỉ dành cho lượt tìm rất thỉnh thoảng): mọi yêu cầu tới Photon bị đếm và chặn.
const errors = [];
const json = (route, value, status=200) => route.fulfill({status,contentType:'application/json',body:JSON.stringify(value)});
async function ready(){await page.waitForFunction(()=>document.getElementById('weather-content').getAttribute('aria-busy')==='false');}
async function statusHas(text){await page.waitForFunction(t=>document.getElementById('weather-status').textContent.includes(t),text);}
async function openDrawer(p=page){
  if(!await p.locator('#location-drawer').evaluate(el=>el.open))await p.locator('#location-drawer>summary').click();
}
async function reset(){
  forecast = route=>json(route,fixture);
  geocoding = route=>json(route,{results:locations});
  await context.setOffline(false);
  nominatim = defaultNominatim;
  await page.goto(base);
  await ready();
  await openDrawer();
}
async function search(value){await page.locator('#location-input').fill(value);await page.locator('#location-input').press('Enter');await page.waitForFunction(()=>!document.getElementById('search-form').hasAttribute('aria-busy'));}
async function test(name,fn){
  try{await fn(); results.push({name,status:'PASS'});console.log('PASS '+name);}
  catch(e){results.push({name,status:'FAIL',error:e.message});console.error('FAIL '+name+' '+e.message);}
}
async function main(){
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch(process.env.BROWSER_PATH ? {executablePath:process.env.BROWSER_PATH,headless:true} : {channel:'chrome',headless:true});
  require('./local-files.cjs')(browser, base, path.join(root, 'dist'));
  context = await browser.newContext({viewport:{width:1440,height:1000},timezoneId:'America/Los_Angeles',geolocation:HERE,permissions:['geolocation']});
  await context.route('https://air-quality-api.open-meteo.com/**', r => r.abort());
  page = await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  await context.route('https://api.open-meteo.com/**',r=>forecast(r));
  await context.route('https://geocoding-api.open-meteo.com/**',r=>geocoding(r));
  await context.route('https://nominatim.openstreetmap.org/**',r=>nominatim(r));
  await context.route('https://photon.komoot.io/**',r=>{photonCalls++;return r.abort();});
  await test('01 Tải mặc định và đối chiếu giá trị JSON',async()=>{
    await reset();assert.equal(await page.locator('#place-name').innerText(),'Phường Thanh Đức');
    assert.equal(await page.locator('#temperature').innerText(),'30');assert.equal(await page.locator('#humidity').innerText(),'78');
    assert.equal(await page.locator('#wind').innerText(),'12,3');assert.equal(await page.locator('#condition').innerText(),'Mưa nhẹ');
    assert.equal(await page.locator('.forecast-day').count(),7);
    assert.match(await page.locator('#data-time').innerText(),/14:15.*09\/10\/2026.*giờ địa phương/);
    assert.equal(await page.locator('.forecast-date').first().innerText(),'09/10');
  });
  await test('02 Tìm và đổi địa điểm bằng bàn phím, giữ focus',async()=>{
    await search('Hà Nội');assert.equal(await page.locator('.result-button').count(),2);
    await page.locator('.result-button').first().focus();await page.keyboard.press('Enter');await statusHas('Đã cập nhật thời tiết Hà Nội');
    assert.equal(await page.locator('#place-name').innerText(),'Hà Nội');
    assert.equal(await page.locator('.result-button').first().getAttribute('aria-pressed'),'true');
    // Chọn xong: bảng kết quả đóng, focus tới tên nơi mới (không rơi về <body>).
    await ready();assert.equal(await page.evaluate(()=>document.activeElement.id),'place-name');
    assert.equal(await page.locator('.search-dropdown').isVisible(),false);
  });
  await test('G1 Mở trang tự định vị: thời tiết nơi đang đứng; không còn Gần tôi, Bản đồ, Đã lưu',async()=>{
    let asked;forecast=r=>{asked=new URL(r.request().url());return json(r,fixture);};
    await page.goto(base);await ready();
    assert.equal(await page.locator('#place-name').innerText(),'Phường Thanh Đức');assert.equal(await page.locator('#place-region').innerText(),'Tỉnh Vĩnh Long');
    assert.equal(asked.searchParams.get('latitude'),String(HERE.latitude));assert.equal(asked.searchParams.get('longitude'),String(HERE.longitude));
    assert.equal(await page.locator('#locate-button, #place-map, .personal-section, #save-location, .location-tools').count(),0);
    assert.equal(await page.locator('#location-input').isEnabled(),true);
    forecast=r=>json(r,fixture);await openDrawer();
  });
  await test('G2 Gợi ý gần bạn: không tự tra trước (chính sách Nominatim); bấm vào ô mới tra 6 điểm, hiện đủ danh sách cùng lúc; nhớ trên máy cho lần sau',async()=>{
    const names=['Xã Tân Hạnh','Phường Long Châu','Xã Tân Hạnh','Vĩnh Long','Xã Thanh Đức','Phường Phước Hậu'];let call=0,zooms=[];
    nominatim=r=>{const u=new URL(r.request().url());if(u.pathname!=='/reverse')return r.abort();
      // gọi tên nơi đang đứng (mức 18) không tính vào 6 điểm lân cận; tên trơn "Vĩnh Long" trong danh sách bị bỏ vì không có chữ Xã/Phường
      if(u.searchParams.get('zoom')==='18'||u.searchParams.get('lat')===String(HERE.latitude))return json(r,hereOSM);zooms.push(u.searchParams.get('zoom'));
      const n=names[call++%names.length];return json(r,{lat:u.searchParams.get('lat'),lon:u.searchParams.get('lon'),address:{county:n,state:'Tỉnh Vĩnh Long',country_code:'vn'}});};
    await page.evaluate(()=>localStorage.removeItem('may.nearby.v1'));await page.goto(base);await ready();await openDrawer();
    await page.waitForTimeout(2500);assert.equal(zooms.filter(z=>z==='10').length,0,'chưa bấm vào ô thì không tra điểm lân cận nào');
    assert.equal(await page.locator('#nearby').isVisible(),false);
    const expected=['Vị trí của tôi · Phường Thanh Đức','Xã Tân Hạnh','Phường Long Châu','Xã Thanh Đức','Phường Phước Hậu'];
    await page.locator('#location-input').click();
    assert.match(await page.locator('#nearby-status').innerText(),/Đang tìm các xã, phường lân cận/);
    await page.waitForFunction(()=>document.querySelectorAll('#nearby-list .result-name').length===5,null,{timeout:15000});
    assert.equal(zooms.filter(z=>z==='10').length,6,'bấm vào ô thì tra 6 điểm');
    assert.deepEqual(await page.locator('#nearby-list .result-name').allInnerTexts(),expected,'hiện đủ danh sách cùng lúc');
    assert.equal(await page.locator('#nearby-status').innerText(),'');
    await page.locator('#location-input').fill('Hu');assert.equal(await page.locator('#nearby').isVisible(),false);
    await page.locator('#location-input').fill('');assert.equal(await page.locator('#nearby').isVisible(),true);
    // Lần mở sau cùng khu vực: lấy từ bộ nhớ, không tra lại
    zooms=[];await page.goto(base);await ready();await openDrawer();await page.locator('#location-input').click();
    assert.deepEqual(await page.locator('#nearby-list .result-name').allInnerTexts(),expected);assert.equal(zooms.filter(z=>z==='10').length,0);
    await page.locator('#nearby-list .result-button',{hasText:'Phường Long Châu'}).click();await ready();
    assert.equal(await page.locator('#place-name').innerText(),'Phường Long Châu');
    await page.evaluate(()=>localStorage.removeItem('may.nearby.v1'));nominatim=defaultNominatim;
  });
  await test('03 Ô trống hoặc 1 ký tự: không báo lỗi, không gọi dịch vụ; ô trống thì hiện gợi ý gần bạn',async()=>{
    let calls=0;geocoding=r=>{calls++;return json(r,{results:locations});};
    for(const value of ['',' ','a']){
      await search(value);assert.equal(await page.locator('#search-status').innerText(),'');assert.equal(await page.locator('#location-input').getAttribute('aria-invalid'),null);
      assert.equal(await page.locator('#nearby').isVisible(),!value.trim(),`gợi ý gần bạn khi ô "${value}"`);
    }
    assert.equal(calls,0);assert.doesNotMatch(await page.content(),/2 đến 120/);geocoding=r=>json(r,{results:locations});
  });
  await test('04 Không tìm thấy địa điểm; tìm qua Open-Meteo, không gọi Photon; Ð (chữ Iceland) đổi thành Đ, bỏ bản trùng',async()=>{await reset();geocoding=r=>json(r,{});await search('khongtontai');await page.waitForFunction(re=>new RegExp(re).test(document.getElementById('search-status').innerText),'Không tìm thấy',{timeout:10000});geocoding=r=>json(r,{results:[{...locations[0],name:'Ðà Lạt'},{...locations[0],name:'Đà Lạt'}]});await search('da lat');assert.deepEqual(await page.locator('.result-name').allInnerTexts(),['Đà Lạt']);assert.equal(photonCalls,0,'không gọi Photon');});
  await test('04c Gõ tên tỉnh dịch vụ không có (Gia Lai, nghe an) vẫn ra tỉnh lỵ',async()=>{
    geocoding=r=>json(r,{});
    for(const [query,town,province] of [['Gia Lai','Pleiku','Gia Lai'],['nghe an','Vinh','Nghệ An']]){
      await search(query);assert.match(await page.locator('#search-status').innerText(),/Tìm thấy 1 địa điểm/);
      assert.match(await page.locator('.result-button').first().innerText(),new RegExp(`${town}[\\s\\S]*${province}`));
    }
  });
  await test('04d Gõ là có kết quả (không cần Enter); "X. đông hải" gửi "đông hải" tới Open-Meteo; chọn thì hiện đúng tên',async()=>{
    await reset();let asked;
    const dh=(admin1,latitude,longitude)=>({name:'Đông Hải',admin1,country:'Việt Nam',country_code:'VN',latitude,longitude});
    geocoding=r=>{asked=new URL(r.request().url());return json(r,{results:[dh('Cà Mau',9.179,105.532),dh('Vĩnh Long',9.565,106.45),dh('Vĩnh Long',9.565,106.45)]});};
    const sent=page.waitForRequest(/geocoding-api.open-meteo.com/,{timeout:5000}); // chỉ gõ, không bấm Enter
    await page.locator('#location-input').fill('X. đông hải');await sent;
    await page.waitForFunction(()=>!document.getElementById('search-form').hasAttribute('aria-busy'));
    assert.equal(asked.searchParams.get('name'),'đông hải','bỏ chữ chỉ cấp vì tên GeoNames không kèm "Xã"');
    assert.deepEqual(await page.locator('.result-name').allInnerTexts(),['Đông Hải','Đông Hải'],'bỏ bản trùng');
    assert.deepEqual(await page.locator('.result-region').allInnerTexts(),['Cà Mau','Vĩnh Long']);
    let lat;forecast=r=>{lat=new URL(r.request().url()).searchParams.get('latitude');return json(r,fixture);};
    await page.locator('.result-button').nth(1).click();await ready();
    assert.equal(await page.locator('#place-name').innerText(),'Đông Hải');assert.equal(await page.locator('#place-region').innerText(),'Vĩnh Long');assert.equal(lat,'9.565');
    assert.equal(photonCalls,0,'không gọi Photon');forecast=r=>json(r,fixture);geocoding=r=>json(r,{results:locations});
  });
  await test('04e GeoNames thiếu xã: gõ thì chỉ hỏi Open-Meteo; bấm Enter thì tra thêm Nominatim, ra Xã Hưng Mỹ ở Vĩnh Long, không trùng',async()=>{
    await reset();let searched=0,q=null;
    geocoding=r=>json(r,{results:[{name:'Hưng Mỹ',admin1:'Ca Mau',country:'Việt Nam',country_code:'VN',latitude:8.9,longitude:104.983}]});
    const hm=(state,lat,lon)=>({lat:String(lat),lon:String(lon),name:'Xã Hưng Mỹ',addresstype:'county',address:{county:'Xã Hưng Mỹ',state,country_code:'vn'}});
    nominatim=r=>{const u=new URL(r.request().url());if(u.pathname==='/search'){searched++;q=u.searchParams.get('q');return json(r,[hm('Tỉnh Cà Mau',9.002,104.999),hm('Tỉnh Vĩnh Long',9.913,106.388),{lat:'9.9',lon:'106.3',name:'Đường Hưng Mỹ',address:{road:'Đường Hưng Mỹ',state:'Tỉnh Vĩnh Long',country_code:'vn'}}]);}return defaultNominatim(r);};
    const sent=page.waitForRequest(/geocoding-api.open-meteo.com/,{timeout:5000});
    await page.locator('#location-input').fill('xã hưng mỹ');await sent;
    await page.waitForFunction(()=>!document.getElementById('search-form').hasAttribute('aria-busy'));
    assert.equal(searched,0,'đang gõ: không gọi Nominatim (chính sách cấm tìm khi gõ)');
    assert.match(await page.locator('#search-status').innerText(),/Bấm “Tìm thêm” hoặc Enter/);
    await page.locator('#location-input').press('Enter');
    await page.waitForFunction(()=>document.querySelectorAll('#search-results .result-button').length===2,null,{timeout:10000});
    assert.equal(searched,1);assert.equal(q,'xã hưng mỹ');
    // gõ "xã …": xã của OSM lên đầu; bản Cà Mau của GeoNames trùng thì thay bằng tên đầy đủ; bỏ tên đường
    assert.deepEqual(await page.locator('.result-name').allInnerTexts(),['Xã Hưng Mỹ','Xã Hưng Mỹ']);
    assert.deepEqual(await page.locator('.result-region').allInnerTexts(),['Tỉnh Cà Mau','Tỉnh Vĩnh Long']);
    assert.equal(await page.locator('.search-more').count(),0,'đã tra thêm thì không còn nút Tìm thêm');
    nominatim=defaultNominatim;geocoding=r=>json(r,{results:locations});
  });
  await test('04g Nút “Tìm thêm” tra Nominatim như Enter; trùng tên thì dùng tên đầy đủ; gõ “ấp …” thì giữ ấp, dòng phụ ghi xã, tỉnh',async()=>{
    await reset();let searched=0;
    geocoding=r=>{const n=new URL(r.request().url()).searchParams.get('name');return json(r,{results:n==='lý sơn'?[{name:'Lý Sơn',admin1:'Quang Ngai',country:'Việt Nam',country_code:'VN',latitude:15.38,longitude:109.12}]:[]});};
    nominatim=r=>{const u=new URL(r.request().url());if(u.pathname!=='/search')return defaultNominatim(r);searched++;const q=u.searchParams.get('q');
      return json(r,q==='lý sơn'?[{lat:'15.384',lon:'109.118',name:'Đặc khu Lý Sơn',address:{county:'Đặc khu Lý Sơn',state:'Tỉnh Quảng Ngãi',country_code:'vn'}}]
        :[{lat:'10.2',lon:'106.0',name:'Ấp Long Bình',address:{village:'Ấp Long Bình',town:'Xã Long Hữu',state:'Tỉnh Vĩnh Long',country_code:'vn'}}]);};
    await page.locator('#location-input').fill('lý sơn');
    await page.waitForFunction(()=>document.querySelector('.search-more'),null,{timeout:8000});assert.equal(searched,0,'chưa bấm thì không tra Nominatim');
    await page.locator('.search-more').click();
    await page.waitForFunction(()=>/Tìm thấy 1 địa điểm\. Chọn nơi bạn muốn xem\.$/.test(document.getElementById('search-status').innerText)&&document.querySelector('.result-name')?.innerText==='Đặc khu Lý Sơn',null,{timeout:10000});
    assert.equal(searched,1);assert.deepEqual(await page.locator('.result-region').allInnerTexts(),['Tỉnh Quảng Ngãi']);
    await page.locator('#location-input').fill('ấp long bình');await page.waitForFunction(()=>document.querySelector('.search-more'),null,{timeout:8000});
    assert.match(await page.locator('#search-status').innerText(),/Chưa thấy địa điểm/);
    await page.locator('#location-input').press('Enter');
    await page.waitForFunction(()=>document.querySelectorAll('#search-results .result-button').length===1,null,{timeout:10000});
    assert.deepEqual(await page.locator('.result-name').allInnerTexts(),['Ấp Long Bình']);assert.deepEqual(await page.locator('.result-region').allInnerTexts(),['Xã Long Hữu, Tỉnh Vĩnh Long']);
    // không gõ "ấp" thì ấp không được giữ (chỉ xã, phường)
    await page.locator('#location-input').fill('long bình');await page.waitForFunction(()=>document.querySelector('.search-more'),null,{timeout:8000});await page.locator('#location-input').press('Enter');
    await page.waitForFunction(()=>/Không tìm thấy/.test(document.getElementById('search-status').innerText),null,{timeout:10000});
    nominatim=defaultNominatim;geocoding=r=>json(r,{results:locations});
  });
  await test('04f Kết quả Nominatim về muộn sau khi đã đổi chữ không chen vào danh sách mới; lỗi Nominatim không báo là "không tìm thấy"',async()=>{
    await reset();let release;const hold=new Promise(r=>release=r);
    geocoding=r=>{const n=new URL(r.request().url()).searchParams.get('name');return json(r,{results:n==='hưng mỹ'?[]:[{name:'Huế',admin1:'Huế',country:'Việt Nam',country_code:'VN',latitude:16.46,longitude:107.59}]});};
    nominatim=async r=>{const u=new URL(r.request().url());if(u.pathname!=='/search')return defaultNominatim(r);await hold;
      return json(r,[{lat:'9.913',lon:'106.388',name:'Xã Hưng Mỹ',address:{county:'Xã Hưng Mỹ',state:'Tỉnh Vĩnh Long',country_code:'vn'}}]);};
    await page.locator('#location-input').fill('xã hưng mỹ');await page.locator('#location-input').press('Enter');
    await page.waitForRequest(/nominatim.openstreetmap.org\/search/,{timeout:8000});
    await page.locator('#location-input').fill('Huế');release();
    await page.waitForFunction(()=>!document.getElementById('search-form').hasAttribute('aria-busy')&&document.querySelectorAll('.result-name').length>0,null,{timeout:8000});
    await page.waitForTimeout(1500);
    assert.deepEqual(await page.locator('.result-name').allInnerTexts(),['Huế'],'không còn Xã Hưng Mỹ của lượt cũ');
    nominatim=r=>{const u=new URL(r.request().url());return u.pathname==='/search'?r.abort():defaultNominatim(r);};
    await page.locator('#location-input').fill('xã hưng mỹ');await page.locator('#location-input').press('Enter');
    await page.waitForFunction(()=>/Chưa tra thêm được/.test(document.getElementById('search-status').innerText),null,{timeout:8000});
    assert.doesNotMatch(await page.locator('#search-status').innerText(),/Không tìm thấy/);
    nominatim=defaultNominatim;geocoding=r=>json(r,{results:locations});
  });
  await test('04b Chỉ hiện địa điểm ở Việt Nam và yêu cầu dịch vụ lọc countryCode=VN',async()=>{
    const tokyo={name:'Tokyo',admin1:'Tokyo',country:'Nhật Bản',country_code:'JP',latitude:35.6895,longitude:139.6917};let asked;
    geocoding=r=>{asked=new URL(r.request().url());return json(r,{results:[locations[0],tokyo]});};
    await search('Ha');assert.equal(asked.searchParams.get('countryCode'),'VN');
    assert.deepEqual(await page.locator('.result-name').allInnerTexts(),['Hà Nội']);
    geocoding=r=>json(r,{results:[tokyo]});await search('Tokyo');
    assert.equal(await page.locator('.result-button').count(),0);await page.waitForFunction(()=>/Không tìm thấy địa điểm ở Việt Nam/.test(document.getElementById('search-status').innerText),null,{timeout:10000}); // câu cuối có sau khi tra thêm Nominatim
    geocoding=r=>json(r,{results:locations});
  });
  await test('05 Kết quả tìm kiếm sai cấu trúc và thiếu tọa độ',async()=>{
    for(const data of [{results:{}},{results:[{name:'abc'}]}]){geocoding=r=>json(r,data);await search('abc');assert.equal(await page.locator('#search-status').getAttribute('data-kind'),'error');}
  });
  await test('06 Chuỗi HTML trong tên chỉ hiển thị như văn bản',async()=>{geocoding=r=>json(r,{results:[{...locations[0],name:'<img src=x onerror=alert(1)>'}]});await search('abc');assert.equal(await page.locator('#search-results img').count(),0);assert.match(await page.locator('.result-name').innerText(),/<img/);});
  await test('07 HTTP 429 giữ dữ liệu cũ và thử lại đúng địa điểm',async()=>{
    await reset();await search('Hà Nội');forecast=r=>json(r,{},429);await page.locator('.result-button').first().click();await statusHas('giới hạn');
    assert.equal(await page.locator('#place-name').innerText(),'Phường Thanh Đức');assert.match(await page.locator('#weather-status').innerText(),/Đang giữ thông tin/);
    await page.screenshot({path:path.join(evidence,'loi-api.png'),fullPage:true});
    forecast=r=>json(r,fixture);await page.locator('#retry-button').click();await statusHas('Đã cập nhật thời tiết Hà Nội');
  });
  await test('08 HTTP 500, JSON hỏng và JSON null',async()=>{
    for(const handler of [r=>json(r,{},500),r=>r.fulfill({body:'{broken',contentType:'application/json'}),r=>json(r,null)]){
      forecast=handler;await page.evaluate(()=>{void loadWeather(state.location);});await ready();assert.equal(await page.locator('#weather-status').getAttribute('data-kind'),'error');
    }
  });
  await test('09 Từ chối dữ liệu thời tiết thiếu hoặc sai',async()=>{
    const variants=[];
    for(const key of ['relative_humidity_2m','wind_speed_10m','weather_code']){const d=clone();d.current[key]=null;variants.push(d);}
    let d=clone();d.current.relative_humidity_2m=150;variants.push(d);
    d=clone();d.current_units.temperature_2m='°F';variants.push(d);
    d=clone();d.daily.temperature_2m_max[2]=null;variants.push(d);
    d=clone();d.daily.time[1]='2026-02-30';variants.push(d);
    d=clone();d.daily.time[1]=d.daily.time[0];variants.push(d);
    d=clone();d.daily.weather_code.pop();variants.push(d);
    d=clone();d.daily.precipitation_probability_max[0]=101;variants.push(d);
    for(const value of variants){forecast=r=>json(r,value);await page.evaluate(()=>{void loadWeather(state.location);});await ready();assert.match(await page.locator('#weather-status').innerText(),/chưa đầy đủ hoặc không hợp lệ/);}
  });
  await test('10 Thiếu xác suất mưa không bị hiển thị thành 0%',async()=>{const d=clone();d.daily.precipitation_probability_max[0]=null;forecast=r=>json(r,d);await page.evaluate(()=>{void loadWeather(state.location);});await ready();assert.equal(await page.locator('.rain-chance').first().innerText(),'Chưa có tỷ lệ mưa');});
  await test('11 Mã thời tiết lạ có mô tả dự phòng',async()=>{const d=clone();d.current.weather_code=100;forecast=r=>json(r,d);await page.evaluate(()=>{void loadWeather(state.location);});await ready();assert.equal(await page.locator('#condition').innerText(),'Chưa có mô tả');});
  await test('12 Ngoại tuyến, lỗi mạng và phục hồi',async()=>{
    await context.setOffline(true);await page.waitForFunction(()=>!document.getElementById('connection-status').hidden);
    forecast=r=>r.abort('internetdisconnected');await page.evaluate(()=>{void loadWeather(state.location);});await ready();assert.match(await page.locator('#weather-status').innerText(),/Kiểm tra Internet/);
    await context.setOffline(false);forecast=r=>json(r,fixture);await page.locator('#retry-button').click();await ready();assert.equal(await page.locator('#connection-status').isVisible(),false);
  });
  await test('13 Lỗi lần tải đầu và thử lại',async()=>{forecast=r=>r.abort('failed');await page.reload();await ready();assert.equal(await page.locator('#empty-view').isVisible(),true);assert.equal(await page.locator('#weather-view').isVisible(),false);forecast=r=>json(r,fixture);await page.locator('#retry-button').click();await ready();assert.equal(await page.locator('#weather-view').isVisible(),true);});
  await test('14 Hết thời gian chờ 15 giây',async()=>{
    await page.clock.install();forecast=()=>{};await page.evaluate(()=>{void loadWeather(state.location);});await page.clock.fastForward(16000);await ready();assert.match(await page.locator('#weather-status').innerText(),/quá nhiều thời gian/);await page.clock.resume();
  });
  await test('15 Đổi địa điểm nhanh, kết quả cuối cùng thắng',async()=>{
    await reset();await search('abc');let old;
    forecast=r=>{if(new URL(r.request().url()).searchParams.get('latitude')==='21.0245')old=r;else return json(r,fixture);};
    await page.locator('.result-button').first().click();await page.waitForFunction(()=>document.getElementById('weather-status').textContent.includes('Đang tải'));
    await page.locator('.result-button').nth(1).click();await statusHas('Đã cập nhật thời tiết Đà Lạt');
    if(old)await json(old,{...clone(),current:{...fixture.current,temperature_2m:-50}}).catch(()=>{});
    assert.equal(await page.locator('#place-name').innerText(),'Đà Lạt');assert.equal(await page.locator('#temperature').innerText(),'30');
  });
  await test('16 Tìm liên tiếp, kết quả cũ không ghi đè',async()=>{
    let old;geocoding=r=>{if(new URL(r.request().url()).searchParams.get('name')==='cu')old=r;else return json(r,{results:[locations[1]]});};
    await page.locator('#location-input').fill('cu');await page.locator('#location-input').press('Enter');
    await page.waitForFunction(()=>document.getElementById('search-form').getAttribute('aria-busy')==='true');
    await page.locator('#location-input').fill('moi');
    // Form có thể được gửi lại khi nút bị vô hiệu hóa (ví dụ công cụ trình duyệt).
    await page.locator('#search-form').evaluate(form=>form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
    await page.waitForFunction(()=>!document.getElementById('search-form').hasAttribute('aria-busy'));
    if(old)await json(old,{results:[locations[0]]}).catch(()=>{});
    assert.equal(await page.locator('.result-name').innerText(),'Đà Lạt');
  });
  await test('17 Màn hình 320, 390, 768, 1024, 1440 px không tràn ngang',async()=>{
    await reset();for(const width of [320,390,768,1024,1366,1440]){await page.setViewportSize({width,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,`Overflow ${width}`);await page.screenshot({path:path.join(evidence,`giaolap-${width}.png`),fullPage:true});}
  });
  await test('18 Không có lỗi JavaScript chưa xử lý',async()=>assert.deepEqual(errors,[]));
  await test('22 Biểu đồ dùng đúng 7 ngày và đổi về thẻ',async()=>{
    await reset();await page.locator('#chart-button').click();
    assert.equal(await page.locator('#forecast-chart').isVisible(),true);
    assert.equal(await page.locator('#forecast-list').isVisible(),false);
    assert.equal(await page.locator('#chart-data tbody tr').count(),7);
    assert.equal(await page.locator('#chart-data tbody tr').first().innerText(),'09/10\t32\t25');
    assert.equal(await page.locator('#chart-graphic circle').count(),14);
    await page.screenshot({path:path.join(evidence,'bieu-do.png'),fullPage:true});
    const warmer=clone();warmer.daily.temperature_2m_max=warmer.daily.temperature_2m_max.map(n=>n+5);
    forecast=r=>json(r,warmer);await page.evaluate(()=>{void loadWeather(state.location);});await ready();
    assert.equal(await page.locator('#forecast-chart').isVisible(),true);
    assert.equal(await page.locator('#chart-data tbody tr').first().innerText(),'09/10\t37\t25');
    await page.setViewportSize({width:320,height:850});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
    await page.locator('#cards-button').click();assert.equal(await page.locator('#forecast-list').isVisible(),true);
  });
  await test('23 Không còn nút địa điểm mẫu, chỉ có ô tìm kiếm; đổi địa điểm cập nhật tên và dữ liệu',async()=>{
    assert.equal(await page.locator('.quick-button, #quick-locations').count(),0);
    await pick(page,3);await statusHas('Đã cập nhật thời tiết Đà Nẵng');assert.equal(await page.locator('#place-name').innerText(),'Đà Nẵng');
    await pick(page,0);await statusHas('Đã cập nhật thời tiết Vĩnh Long');
  });
  await test('24 Biểu tượng và bối cảnh ngày, đêm, mưa đúng dữ liệu',async()=>{
    for(const [code,isDay,symbol,scene] of [[0,1,'clear','day'],[0,0,'moon','night'],[61,1,'rain','rain'],[95,1,'storm','storm']]){
      const d=clone();d.current.weather_code=code;d.current.is_day=isDay;forecast=r=>json(r,d);
      await page.evaluate(()=>{void loadWeather(state.location);});await ready();
      assert.equal(await page.locator('#current-panel').getAttribute('data-scene'),scene);
      assert.equal(await page.locator('#weather-icon use').getAttribute('href'),`#${symbol}`);
      if(scene==='night'){
        await page.setViewportSize({width:1366,height:900});
        await page.screenshot({path:path.join(evidence,'ban-dem.png'),fullPage:true});
      }
    }
    assert.equal(await page.locator('#humidity-fill').evaluate(el=>el.style.width),'78%');
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.notEqual(await page.locator('.weather-icon').evaluate(el=>getComputedStyle(el).animationName),'none','hiệu ứng luôn bật kể cả khi máy giảm chuyển động');
    assert.deepEqual(errors,[]);
  });
  // Chặn lưu trữ từ đây trở đi (các kiểm thử sau, vd. 37b, dựa vào trạng thái này).
  await test('34 Trình duyệt chặn lưu trữ vẫn định vị, xem và tìm thời tiết được',async()=>{
    await page.evaluate(()=>localStorage.clear());
    await page.addInitScript(()=>{Storage.prototype.setItem=function(){throw new DOMException('Blocked','SecurityError');};});
    await reset();assert.equal(await page.locator('#weather-view').isVisible(),true);assert.equal(await page.locator('#place-name').innerText(),'Phường Thanh Đức');
    await pick(page,1);await ready();assert.equal(await page.locator('#place-name').innerText(),'Hà Nội');
  });
  await require('./search-checks.cjs')({page,test,json,reset,ready,base,fixture,defaultNominatim,setGeocoding:h=>{geocoding=h;},setNominatim:h=>{nominatim=h;},setForecast:h=>{forecast=h;}});
  nominatim=defaultNominatim;geocoding=r=>json(r,{results:locations});forecast=r=>json(r,fixture);
  await require('./experience-checks.cjs')({page,test,baseFixture:fixture,setForecast:handler=>{forecast=handler;},json,ready,evidence});
  await require('./dashboard-checks.cjs')({page,test,baseFixture:fixture,setForecast:handler=>{forecast=handler;},json,ready,evidence});
  // Mỗi tình huống định vị cần một lượt mở trang riêng (định vị chạy ngay khi mở): init giả lập navigator.geolocation, before đăng ký route riêng.
  const open=async({init,arg,before,query=''}={})=>{const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));if(before)await before(p);if(init)await p.addInitScript(init,arg);await p.goto(base+'/'+query);return p;};
  await require('./location-checks.cjs')({page,open,test,baseFixture:fixture,setForecast:handler=>{forecast=handler;},json,ready,evidence});
  await test('56 Logo, ảnh minh họa, biểu tượng SVG cục bộ và bố cục máy tính/điện thoại ở 320–1440 px',async()=>{
    await reset();
    for(const width of [320,360,390,430,768,1024,1440]){
      await page.setViewportSize({width,height:900});
      await page.evaluate(()=>{for(const img of document.querySelectorAll('img'))img.scrollIntoView();window.scrollTo(0,0);});
      // Ảnh loading="lazy" tải không đồng bộ: chờ tải xong (ảnh hỏng vẫn "complete" với naturalWidth=0 nên vẫn bị bắt).
      await page.waitForFunction(()=>[...document.images].every(img=>img.complete),null,{timeout:10000});
      const check=await page.evaluate(()=>{
        const imgs=[...document.querySelectorAll('img')].map(img=>{
          const r=img.getBoundingClientRect(),p=img.parentElement.getBoundingClientRect();
          const clipped=r.width===0||r.height===0||r.left<p.left-1||r.right>p.right+1||r.top<p.top-1||r.bottom>p.bottom+1;
          return {src:img.getAttribute('src'),wAttr:img.getAttribute('width'),hAttr:img.getAttribute('height'),nw:img.naturalWidth,clipped};
        });
        const svgsWithoutSize=[...document.querySelectorAll('svg:not(.icon-definitions)')].filter(s=>!s.getAttribute('width')||!s.getAttribute('height')).length;
        const uses=[...document.querySelectorAll('use')].map(u=>{
          const href=u.getAttribute('href')||'';
          const svg=u.closest('svg');
          const hidden=Boolean(u.closest('[hidden]'))||Boolean(u.closest('details:not([open])>:not(summary)'))||(svg&&getComputedStyle(svg).display==='none')||(svg&&!svg.checkVisibility()); // tổ tiên display:none (vd. hình minh họa đã bỏ khỏi khối chính)
          const sr=svg?svg.getBoundingClientRect():{width:0,height:0};
          const ur=u.getBoundingClientRect();
          return {href,local:href.startsWith('#')&&Boolean(document.querySelector(href)),hidden,zero:!hidden&&(sr.width===0||sr.height===0||ur.width===0||ur.height===0)};
        });
        const shell=getComputedStyle(document.querySelector('.app-shell'));
        const sidebar=getComputedStyle(document.querySelector('.sidebar'));
        const summary=getComputedStyle(document.querySelector('#location-drawer>summary'));
        return {
          overflow:document.documentElement.scrollWidth>window.innerWidth,
          imgs,
          svgsWithoutSize,
          externalUses:uses.filter(u=>!u.href.startsWith('#')).length,
          missingSymbols:uses.filter(u=>!u.local).length,
          zeroUses:uses.filter(u=>u.zero).length,
          shellDisplay:shell.display,
          sidebarPosition:sidebar.position,
          summaryDisplay:summary.display
        };
      });
      assert.equal(check.overflow,false,`Overflow at ${width}`);
      assert.equal(check.svgsWithoutSize,0,`SVG missing width/height at ${width}`);
      assert.equal(check.externalUses,0,`External <use> at ${width}`);
      assert.equal(check.missingSymbols,0,`Missing symbol at ${width}`);
      assert.equal(check.zeroUses,0,`Zero-size visible <use> at ${width}`);
      if(width>760){
        assert.equal(check.shellDisplay,'grid',`Desktop shell display at ${width}`);
        assert.equal(check.sidebarPosition,'sticky',`Desktop sidebar position at ${width}`);
        assert.equal(check.summaryDisplay,'none',`Desktop drawer summary display at ${width}`);
      }else{
        assert.equal(check.shellDisplay,'block',`Mobile shell display at ${width}`);
        assert.equal(check.summaryDisplay,'flex',`Mobile drawer summary display at ${width}`);
      }
      for(const img of check.imgs){
        assert.ok(img.nw>0,`Image naturalWidth=0 (${img.src}) at ${width}`);
        assert.ok(img.wAttr&&img.hAttr,`Image missing width/height (${img.src}) at ${width}`);
        assert.ok(img.src.includes('?v=3.1.0'),`Image version query (${img.src}) at ${width}`);
        assert.equal(img.clipped,false,`Image clipped (${img.src}) at ${width}`);
      }
    }
  });
  await test('41 Không có lỗi JavaScript sau toàn bộ tính năng mới',async()=>assert.deepEqual(errors,[]));
  await context.close();
  // API thật: tách riêng để không nhầm kết quả mô phỏng với kết nối Internet.
  const live = await browser.newContext({viewport:{width:1440,height:1050},geolocation:HERE,permissions:['geolocation']});
  const livePage = await live.newPage();
  const liveResponses = [];
  livePage.on('response',async r=>{if(/open-meteo.com\/v1\//.test(r.url())){try{liveResponses.push({url:r.url(),status:r.status(),data:require('./merge-models.cjs')(await r.json())});}catch{}}});
  await test('19 API thật tải Vĩnh Long từ trình duyệt',async()=>{
    await livePage.goto(base);await livePage.waitForFunction(()=>document.getElementById('weather-content').getAttribute('aria-busy')==='false',{},{timeout:25000});
    assert.equal(await livePage.locator('#weather-view').isVisible(),true,await livePage.locator('#weather-status').innerText());
    const response=liveResponses.find(r=>r.url.includes('api.open-meteo.com/v1/forecast'));
    assert.ok(response);assert.equal(await livePage.locator('#humidity').innerText(),new Intl.NumberFormat('vi-VN',{maximumFractionDigits:1}).format(Math.round(response.data.current.relative_humidity_2m)));
    await livePage.screenshot({path:path.join(evidence,'thucte-desktop.png'),fullPage:true});
    await livePage.setViewportSize({width:390,height:844});await livePage.screenshot({path:path.join(evidence,'thucte-mobile.png'),fullPage:true});
    await livePage.locator('#current-panel').scrollIntoViewIfNeeded();
    await livePage.screenshot({path:path.join(evidence,'mobile-current.png')});
    await livePage.locator('#forecast-list').scrollIntoViewIfNeeded();
    await livePage.screenshot({path:path.join(evidence,'mobile-forecast.png')});
    await livePage.setViewportSize({width:1440,height:1050});
  });
  for(const [index,city] of ['Hanoi','Hue'].entries()) await test(`${20+index} API thật tìm và chọn ${city}`,async()=>{
    await openDrawer(livePage);
    await livePage.locator('#location-input').fill(city);await livePage.locator('#location-input').press('Enter');
    await livePage.waitForFunction(()=>!document.getElementById('search-form').hasAttribute('aria-busy'));
    assert.ok(await livePage.locator('.result-button').count(),await livePage.locator('#search-status').innerText());
    const name=await livePage.locator('.result-name').first().innerText();await livePage.locator('.result-button').first().click();
    await livePage.waitForFunction(()=>document.getElementById('weather-content').getAttribute('aria-busy')==='false');
    assert.equal(await livePage.locator('#place-name').innerText(),name);assert.equal(await livePage.locator('#weather-status').getAttribute('data-kind'),'success');
  });
  await test('42 API thật có hourly/UV; chủ đề khớp mã; thẻ trang phục khớp số liệu trả về',async()=>{
    const response=[...liveResponses].reverse().find(r=>new URL(r.url).searchParams.has('hourly'));
    assert.ok(response);assert.equal(response.status,200);assert.ok(response.data.hourly.time.length>=24);
    assert.equal(response.data.hourly_units.uv_index,'');assert.ok('uv_index' in response.data.current);
    await livePage.waitForFunction(()=>document.getElementById('air-section').getAttribute('aria-busy')!=='true');
    const expected=await livePage.evaluate(data=>({theme:MayTheme.select(data.current),outfit:MayAdvice.outfitAdvice(data,{aqi:outfitAQI})}),response.data);
    assert.equal(await livePage.locator('body').getAttribute('data-weather'),expected.theme.weather);
    assert.equal(await livePage.locator('body').getAttribute('data-phase'),expected.theme.phase);
    assert.ok(expected.outfit);assert.equal(await livePage.locator('#outfit-level').innerText(),expected.outfit.title);assert.equal(await livePage.locator('#outfit-card').getAttribute('data-level'),expected.outfit.level);
    assert.deepEqual(await livePage.locator('#outfit-list .outfit-line p').allInnerTexts(),expected.outfit.lines.map(l=>l.text));
    assert.equal(await livePage.locator('#advice-section, #activity-select').count(),0,'đã bỏ phần hoạt động ngoài trời');
    await livePage.locator('#outfit-card').screenshot({path:path.join(evidence,'goi-y-api-that.png')});
  });
  await test('45 Xem ngày API thật khớp nhiệt độ, gió và UV trả về',async()=>{
    const response=[...liveResponses].reverse().find(r=>new URL(r.url).searchParams.has('hourly'));
    const data=response.data,index=3;
    await livePage.locator('#weather-date').selectOption(data.daily.time[index]);
    const f=value=>new Intl.NumberFormat('vi-VN',{maximumFractionDigits:1}).format(value);
    const r=value=>f(Math.round(value));
    assert.equal(await livePage.locator('#daily-high').innerText(),r(data.daily.temperature_2m_max[index])+'°');
    assert.equal(await livePage.locator('#daily-hilo [aria-hidden="true"]').innerText(),`C:${r(data.daily.temperature_2m_max[index])}°  T:${r(data.daily.temperature_2m_min[index])}°`);
    assert.equal(await livePage.locator('[data-metric="wind_speed_10m_max"] .daily-value').innerText(),f(data.daily.wind_speed_10m_max[index])+' km/h');
    assert.equal(await livePage.locator('[data-metric="uv_index_max"] .daily-value').innerText(),f(data.daily.uv_index_max[index]));
    await livePage.locator('#daily-view').screenshot({path:path.join(evidence,'du-bao-ngay-api-that.png')});
    await livePage.locator('#weather-date').selectOption('');assert.equal(await livePage.locator('#current-panel').isVisible(),true);
  });
  await test('47 Dashboard API thật: theo giờ, mặt trời và chỉ số mở rộng khớp JSON',async()=>{
    const response=[...liveResponses].reverse().find(r=>new URL(r.url).searchParams.has('hourly'));const data=response.data;
    assert.ok(data.hourly.temperature_2m.length);assert.equal(data.daily_units.sunrise,'iso8601');assert.equal(data.current_units.visibility,'m');
    const index=data.hourly.time.findLastIndex(time=>time<=data.current.time);const f=n=>new Intl.NumberFormat('vi-VN',{maximumFractionDigits:1}).format(n);
    assert.equal(await livePage.locator('.hour-main-value').first().innerText(),f(data.hourly.temperature_2m[index])+'°');
    assert.equal(await livePage.locator('#sunrise-time').innerText(),data.daily.sunrise[0].slice(11));
    const vis=data.current.visibility;assert.equal(await livePage.locator('[data-extra="visibility"] .extra-value').innerText(),vis<1000?f(Math.round(vis))+' m':f(vis/1000)+' km'); // dưới 1 km ghi mét
    await livePage.locator('#hourly-section').screenshot({path:path.join(evidence,'dashboard-api-that.png')});
  });
  fs.writeFileSync(path.join(evidence,'api-responses.json'),JSON.stringify(liveResponses,null,2));
  fs.writeFileSync(path.join(evidence,'test-results.json'),JSON.stringify({date:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date()),browser:await browser.version(),timezone:'Asia/Saigon',results,limitations:'Viewport mô phỏng trên Chrome desktop; chưa thử điện thoại vật lý, Safari hoặc Firefox.'},null,2));
  await live.close();
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{await browser?.close();server.close();if(results.some(r=>r.status==='FAIL'))process.exitCode=1;});
