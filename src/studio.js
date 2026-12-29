(()=>{'use strict';const natureAudio=new NatureAudio();const $=id=>document.getElementById(id),canvas=$('studioCanvas'),g=canvas.getContext('2d');let sheet,idle,art,garden,gardenArt,coffee,coffeeArt,decor,thinking,work,mode='idle',started=0,running=false,audio,frameId=null,natureTimer=null;
 const poses={idle:0,lift:24,working:1,stool:17,delivered:2,waiting:3,error:4,holding:5},labels={idle:'站着等你',lift:'追视、蹬腿与扶帽',working:'出发取信与送达',delivered:'送来一封信',waiting:'等待确认 · 轻敲屏幕',stool:'搬小板凳等回信',error:'抱着红信封',holding:'抱信等待',pat:'摸帽子眯眼',stamp:'盖邮戳',sortmail:'整理邮包',swing:'坐着晃脚',airplane:'折纸飞机',cookie:'吃饼干',sway:'轻轻摇摆',look:'左右张望',hop:'小跳一下',stretch:'伸个懒腰',nod:'点头回应',nap:'抱叶打盹',care:'照料盆栽',think:'胡思乱想',garden:'洒水和彩虹完整流程',coffee:'倒咖啡与喝咖啡'};
 for(const [value,text]of Object.entries(labels)){const o=document.createElement('option');o.value=value;o.textContent=text;$('studioAction').append(o);}
 let response=new PetFeedback();
 function initialize(){if(sheet)return;sheet=new Image();sheet.src='mushroom-sprites.webp';idle=new IdleMotion();art=new IdleArt();garden=new GardenMotion();gardenArt=new GardenArt(garden);coffee=new CoffeeMotion();coffeeArt=new CoffeeArt(coffee);decor=new CompanionArt();thinking=new ThinkingArt();work=new CourierMotion();}
 function play(){initialize();mode=$('studioAction').value;started=performance.now();work.reset();response=new PetFeedback();garden.cancel();coffee.cancel();idle.update(started,false);if(mode==='coffee'){coffee.start(started)}else if(mode==='garden'){garden.start(started);gardenArt.pointer={x:380,y:165};}else if(!(mode in poses))idle.begin(mode,started);$('studioStatus').textContent='正在预览：'+labels[mode];open();}
 function frame(ms){if($('studioView').hidden){running=false;return;}g.clearRect(0,0,520,600);const age=ms-started;if(!sheet.complete||!sheet.naturalWidth){g.font='22px sans-serif';g.fillStyle='#899b74';g.fillText('正在准备动作素材…',140,300);frameId=requestAnimationFrame(frame);return;}
  if(mode==='lift'){
   const t=age%5500;
   response.point(t<2000?{x:260-175*Math.sin(t/360),y:320+110*Math.cos(t/350)}:null);
   const r=response.sample(ms,{look:t<2000,lifted:t>=2000&&t<3850,velocity:650*Math.cos(t/250)});
   g.save();g.translate(260,560-r.lift);g.rotate(r.lean);g.scale(.93*r.sx,.93*r.sy);
   Forest.draw(g,r.sprite??0,{},ms,null,0,r);g.restore()
  }else if(mode==='stool'||mode==='waiting'){
   const time=age%(mode==='stool'?6600:3600);
   if(time<work.previewTime)work.reset();
   work.previewTime=time;
   if(!work.phase)work.sample(0,mode==='stool'?'working':'waiting',0);
   const v=mode==='stool'?work.sample(stoolAfter-900+time,'working',0):work.sample(time,'waiting',0);
   g.save();g.translate(260,560+v.y);g.rotate(v.angle);g.scale(v.size*.91,v.size*.91*v.squash);
   Forest.draw(g,v.sprite,{kind:'idle'},ms,null,0,response.sample(ms,{tilt:v.angle,altitude:-v.y}));courierDetail(g,v);g.restore();
  }else if(mode==='working'){
   const time=age%10900;
   if(time<work.previewTime)work.reset();
   work.previewTime=time;
   const phase=time<7000?'working':time<10000?'delivered':'holding';
   const v=work.sample(time,phase,1);
   g.save();g.translate(260+(v.x-48)*.88,561+v.y);g.rotate(v.angle);g.scale(v.size*.88*(v.flip?-1:1),v.size*.88*v.squash);
   Forest.draw(g,v.sprite,{kind:'idle'},ms,null,0,response.sample(ms,{tilt:v.angle,altitude:-v.y}));courierDetail(g,v);g.restore();
   if(v.flight!=null){
    courierFlight(g,{...v,x:(v.x-48)*.88},1,.88,true)
   }
   g.save();g.translate(0,-48);SpeechBubble.draw(g,{text:v.text||'你的信到了！'});g.restore()
  }else if(mode==='coffee'){
   if(coffee.active&&age>600)coffee.water(1,ms);
   coffee.update(ms,true);
   if(coffee.active){coffeeArt.back(g,ms);coffeeArt.actor(g,sheet,art,ms);coffeeArt.front(g,ms);coffeeArt.controls(g,true)}
   else{g.drawImage(Forest.tile(0)||sheet,0,0,512,512,40,140,440,440);$('studioStatus').textContent='咖啡喝完啦，点重播再看一次。'}
  }else if(mode==='garden'){if(age>650&&age<5650)garden.water(1,ms);else garden.water(0,ms);garden.update(ms,true);if(garden.snapshot(ms).rainbowReady&&garden.slideAt===null)garden.slide(ms);if(garden.active){gardenArt.back(g,ms);gardenArt.actor(g,sheet,art,ms);gardenArt.front(g,ms);gardenArt.controls(g,true);}else{g.drawImage(Forest.tile(0)||sheet,0,0,512,512,40,140,440,440);$('studioStatus').textContent='流程预览结束，点重播再看一次。';}}
  else{const pose=poses[mode]??0,isAction=!(mode in poses);if(isAction&&ms-idle.start>(idle.duration||3000)+700)idle.begin(mode,ms);const m=idle.update(ms,isAction);idle.nextAt=Infinity;g.save();g.translate(260+m.x,580+m.y+(mode==='working'?0:Math.sin(ms/700)*1.2));g.rotate(m.rotation);g.scale(m.sx,m.sy);if(!Forest.draw(g,pose,m,ms,work,0,response.sample(ms,{tilt:m.rotation,altitude:-m.y}))){const extra=art.has(m.kind)&&art.ready?m.assetBlend:0;if(extra<1){g.globalAlpha=(1-extra)*(1-m.restBlend);if(m.kind==='think')thinking.draw(g,sheet,m.thoughtBlend,ms);else g.drawImage(sheet,pose%3*512,Math.floor(pose/3)*512,512,512,-220,-440,440,440);}if(m.restBlend>0){g.globalAlpha=m.restBlend;g.drawImage(sheet,1024,512,512,512,-220,-440,440,440);}if(extra>0)art.draw(g,m.kind,m.progress,extra);if(!extra&&m.restBlend<.1){g.globalAlpha=1;decor.face(g,m.kind,m.progress);}}if(mode==='error')courierDetail(g,{stage:mode,t:age});g.restore();const companion=window.CompanionUI?.current()?.companion;if(companion?.town?.mode===0)decor.plant(g,ms,companion,m.kind==='care');decor.reaction(g,m.kind,m.progress,ms);if(m.kind==='think')SpeechBubble.thought(g,{text:m.thought,opacity:m.thoughtBlend,ms});}
  frameId=requestAnimationFrame(frame);
 }
 function open(){initialize();
  const current=window.CompanionUI?.current();
  const canCare=current?.companion?.town?.mode===0&&current.companion.preferences.persistentGarden;
  $('studioAction').querySelector('option[value=care]').hidden=!canCare;
  if(!canCare&&mode==='care'){$('studioAction').value=mode='idle';idle.update(performance.now(),false);$('studioStatus').textContent=''}
  if(!$('studioStatus').textContent)$('studioStatus').textContent='正在预览：'+labels[mode];if(!running){running=true;frameId=requestAnimationFrame(frame);}}
 function close(){clearTimeout(natureTimer);natureAudio.stopAll(true);running=false;if(frameId!==null)cancelAnimationFrame(frameId);frameId=null;if(audio){audio.pause();audio=null;}}
 $('studioPlay').onclick=play;$('studioStop').onclick=()=>{mode='idle';garden?.cancel();coffee?.cancel();idle?.update(performance.now(),false);$('studioStatus').textContent='已停止。';};$('studioAction').onchange=play;
 $('studioScale').onchange=e=>{canvas.style.width=260*Number(e.target.value)+'px';canvas.style.height=300*Number(e.target.value)+'px';};$('studioApplyScale').onclick=async()=>{
  try{await window.messenger.preferences({scale:Number($('studioScale').value)});$('studioStatus').textContent='已应用到整个小镇。'}
  catch{$('studioStatus').textContent='暂时无法更改大小，请重试。'}
 };
 for(const b of document.querySelectorAll('[data-preview-nature]'))b.onclick=()=>{clearTimeout(natureTimer);audio?.pause();natureAudio.stopAll();if(b.dataset.previewNature==='water'){natureAudio.water(.7);natureTimer=setTimeout(()=>natureAudio.water(0),3000);}else natureAudio.play(b.dataset.previewNature);};$('studioSoundStop').onclick=()=>{clearTimeout(natureTimer);natureAudio.stopAll();audio?.pause();audio=null;};
 window.Studio={open,close,play};
})();
