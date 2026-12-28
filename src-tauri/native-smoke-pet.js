(async()=>{const wait=ms=>new Promise(r=>setTimeout(r,ms));const until=async fn=>{for(let i=0;i<150;i++){if(fn())return;await wait(100);}throw Error('Renderer readiness timeout');};let report={};const checkpoint=stage=>window.__TAURI__.core.invoke('native_smoke_result',{report:{checkpoint:stage}});try{await checkpoint('renderer-ready');await until(()=>window.messenger&&typeof state!=='undefined'&&state&&sheet.naturalWidth);await until(()=>document.querySelector('.welcome .begin'));
const choices=document.querySelectorAll('.mode-cards button');
if(choices.length!==3||choices[1].getAttribute('aria-pressed')!=='true')throw Error('Companion mode should be selected');
choices[2].click();
if(choices[2].getAttribute('aria-pressed')!=='true'||(await messenger.townLoad()).town)throw Error('First choice saved prematurely');
choices[1].click();
await wait(850);
document.querySelector('.welcome .begin').click();
await until(()=>window.openTown);
if((await messenger.townLoad()).town?.mode!==1||!document.getElementById('panel').hidden)throw Error('First choice was not saved');
report.firstMode=true;
await wait(400);
const initial=state;
state={...initial,mailboxIds:['demo-a','demo-b','demo-c']};
idleMotion.begin('think',performance.now()-2800);
idleMotion.thought='小草摇摇头，是在跟我打招呼吗？';
await wait(450);
await checkpoint('mailbox-visible');
await wait(1650);
if(!document.getElementById('field').getContext('2d').getImageData(298*document.getElementById("field").width/760,217*document.getElementById("field").height/300,1,1).data[3]||window.__nativeErrors.length)throw Error('Mailbox rendering failed '+window.__nativeErrors.join(','));
report.mailbox=true;state=initial;idleMotion.update(performance.now(),false);
const data=await messenger.snapshot();const prior=state;state={...state,pose:"working"};frame(performance.now(),false);if(courier.phase!=="working")throw Error("Courier did not depart");report.workingAnimation=true;state=prior;await checkpoint('working-rendered');await Promise.all(["mail","waiting","error","focus"].map(async kind=>{const src=await localAudioUrl('nature-'+kind+'.wav');return new Promise((resolve,reject)=>{const a=new Audio(src),timer=setTimeout(()=>reject(Error('Sound metadata timeout: '+kind)),7000);(window.__smokeVoiceProbes??=[]).push(a);a.preload='metadata';a.onloadedmetadata=()=>{clearTimeout(timer);if(!Number.isFinite(a.duration)||a.duration<=0)return reject(Error('Invalid voice duration: '+kind));resolve();};a.onerror=()=>{clearTimeout(timer);reject(Error('Sound decode failed: '+kind));};a.load();});}));report.offlineSoundAssets=true;await checkpoint('sounds-decoded');report.version=data.version;await until(()=>window.openTown&&typeof Forest!=='undefined'&&Forest.tile(0));await Forest.ready;report.town=!!Forest.tile(14);if(!report.town)throw Error('Missing atlas');const farm=document.getElementById('field');
for(const index of [0,1,0,2]){
 window.openTown(7);
 document.querySelectorAll('#panel section button')[index].click();
 await wait(550);
 if(!!farm.getClientRects().length!==!!index||!!window.townVisible!==!!index)throw Error('Desktop farm visibility mismatch '+index);
 if(!index&&farm.getContext('2d').getImageData(0,0,farm.width,farm.height).data.some(x=>x))throw Error('Stale farm pixels');
}
report.desktopModes=true;
const testPot=document.createElement('canvas');testPot.width=520;testPot.height=600;
const pot=testPot.getContext('2d',{willReadFrequently:true});
const variants=new Set();
for(const plant of ['daisy','tulip','mushroom']){
 for(let growth=0;growth<=4;growth++){
  pot.clearRect(0,0,520,600);
  companionArt.plant(pot,0,{plant,growth,preferences:{persistentGarden:true}});
  if(growth===2)variants.add(testPot.toDataURL());
 }
}
if(variants.size!==3)throw Error('Plant artwork missing');
report.plants=true;
window.openTown(5);await until(()=>document.querySelector('.wardrobe canvas'));
 const locked=document.querySelector('.wardrobe button.locked[data-id="12"]');
 locked.click();
 if(!document.querySelector('.wardrobe small').textContent.includes('薄荷团')||locked.classList.contains('active'))throw Error('Missing collection hint');
 report.hints=true;document.querySelector('#panel header button').click();await wait(300);const result=await messenger.gardenStart();if(!result.ok)throw Error(result.message);await until(()=>garden.active);report.watering=true;messenger.gardenStop();await until(()=>!garden.active);const coffeeResult=await messenger.gardenStart('coffee');if(!coffeeResult.ok)throw Error(coffeeResult.message);await until(()=>garden.active&&garden.mode==='coffee');const coffeeNow=performance.now();coffeeMotion.water(1,coffeeNow);for(let t=coffeeNow+50;t<=coffeeNow+6100;t+=50)frame(t,false);if(coffeeMotion.phase!=='fetch'||coffeeMotion.flow!==0||coffeeMotion.snapshot().progressVisible)throw Error('Coffee receive flow invalid');frame(coffeeMotion.servedAt+4300,false);if(coffeeMotion.phase!=='coffee-drink')throw Error('Coffee drink animation invalid');report.coffee=true;messenger.gardenStop();await until(()=>!garden.active);idleMotion.begin('think',performance.now()-3500);await wait(100);if(idleMotion.kind!=='think')throw Error('Thinking animation not active');report.thinking=true;if(typeof MailActions==='undefined'||MailActions.at(149,196,true)!=='one')throw Error('Quick read controls unavailable');await messenger.readAll([]);report.quickReadIPC=true;report.nativeIPC=true;report.ok=true;messenger.inbox('unread');}catch(e){report.error=e.message;report.ok=false;report.diagnostics={messenger:!!window.messenger,tauri:!!window.__TAURI__,stateType:typeof state,sheetType:typeof sheet,sheetReady:typeof sheet!=='undefined'?sheet.naturalWidth:null,scriptErrors:window.__nativeErrors||[]};}if(!report.ok)messenger.inbox();await window.__TAURI__.core.invoke('native_smoke_result',{report});})();