(()=>{'use strict';if(!window.messenger.gardenSnapshot)return;const $=id=>document.getElementById(id);let current={enabled:false};
 let expiry,link='';
 function clearCode(){
  clearTimeout(expiry);link='';
  $('gardenQR').width=222;$('gardenQR').hidden=true;
  $('gardenCode').hidden=true;$('gardenAddress').replaceChildren();
  for(const id of ['gardenPin','gardenExpiry','gardenUrl','gardenCert'])$(id).textContent=''
 }
 function expired(){
  clearCode();$('gardenPairing').hidden=true;
  $('gardenPhoneStatus').textContent='配对码已过期。如需重新连接，请点「开启 / 刷新手机配对」。'
 }
 function drawCode(){
  if(!current.enabled||Date.now()>=current.expires)return expired();
  const url=new URL($('gardenAddress').value);
  url.hash=new URLSearchParams({pin:current.pin}).toString();
  link=url.href;$('gardenUrl').textContent=link;$('gardenCopy').textContent='复制链接';
  const canvas=$('gardenQR');
  canvas.hidden=true;
  try{
   const qr=qrcode(0,'M');qr.addData(link,'Byte');qr.make();
   const count=qr.getModuleCount(),cell=10;
   canvas.width=canvas.height=(count+8)*cell;
   const ctx=canvas.getContext('2d');
   ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
   ctx.fillStyle='#17362d';
   for(let y=0;y<count;y++)for(let x=0;x<count;x++){
    if(qr.isDark(y,x))ctx.fillRect((x+4)*cell,(y+4)*cell,cell,cell)
   }
   canvas.hidden=false
  }catch{$('gardenPhoneStatus').textContent='二维码暂时无法显示，请复制下方链接到手机打开。'}
 }
 $('gardenAddress').onchange=drawCode;
 $('gardenCopy').onclick=async()=>{
  if(!link||Date.now()>=current.expires)return expired();
  const copied=link;
  try{
   await navigator.clipboard.writeText(copied);
   if(copied!==link)return;
   $('gardenCopy').textContent='已复制';
   setTimeout(()=>{if(copied===link)$('gardenCopy').textContent='复制链接'},1500)
  }catch{$('gardenPhoneStatus').textContent='请手动选择并复制手机地址。'}
 };
 function render(value,previous=$('gardenAddress').value){
  if(!value)return;
  current=value;clearCode();
  $('gardenPairing').hidden=true;$('gardenPhoneOff').disabled=!value.enabled;
  if(!value.enabled){$('gardenPhoneStatus').textContent='手机连接尚未开启。';return}
  if(Date.now()>=value.expires)return expired();
  const addresses=[...value.httpUrls,...value.httpsUrls];
  if(!addresses.length){$('gardenPhoneStatus').textContent='没有找到局域网地址，请连接 Wi-Fi 后刷新配对。';return}
  $('gardenPhoneStatus').textContent='仅用于洒水和倒咖啡。扫码不通时，请切换到与手机同一网络的地址。';
  $('gardenPin').textContent=value.pin;
  $('gardenExpiry').textContent=' · '+new Date(value.expires).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false})+' 前可配对';
  const list=$('gardenAddress');
  for(const [i,address] of addresses.entries()){
   const url=new URL(address);
   const label=url.protocol==='https:'?'倾斜互动 · HTTPS':i===0?'普通互动 · 推荐':'普通互动';
   list.add(new Option(label+' · '+url.host,address))
  }
  if(addresses.includes(previous))list.value=previous;
  $('gardenCert').textContent='本地证书名称：'+value.certificateName+'。仅在信任这台电脑时安装，普通互动无需证书。';
  $('gardenPairing').hidden=false;$('gardenCode').hidden=false;
  drawCode();expiry=setTimeout(expired,Math.max(0,value.expires-Date.now()))
 }
 $('gardenStart').onclick=async()=>{const target=$('gardenStartStatus')||$('gardenPhoneStatus');try{const result=await window.messenger.gardenStart();if(target)target.textContent=result?.message||'已发送拿起水壶的指令。';}catch{if(target)target.textContent='暂时无法联系桌宠，请重启信使后重试。';}};$('coffeeStart').onclick=async()=>{const result=await window.messenger.gardenStart('coffee');$('gardenStartStatus').textContent=result?.message||'咖啡壶已拿起，点击桌宠开始倒咖啡。';};$('gardenStop').onclick=()=>window.messenger.gardenStop();
 async function phone(enabled){const selected=$('gardenAddress').value;clearCode();$('gardenPhoneOn').disabled=true;$('gardenPhoneOff').disabled=true;try{render(await window.messenger.gardenPhone(enabled),selected);}catch(e){$('gardenPhoneStatus').textContent=e.message;}finally{$('gardenPhoneOn').disabled=false;$('gardenPhoneOff').disabled=!current.enabled;}}
 $('gardenPhoneOn').onclick=()=>phone(true);$('gardenPhoneOff').onclick=()=>phone(false);window.GardenUI={refresh:()=>window.messenger.gardenSnapshot().then(render)};window.GardenUI.refresh();
})();
