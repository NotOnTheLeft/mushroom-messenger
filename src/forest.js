'use strict';
const Forest=(()=>{
 const files=['forest','forest-extra','forest-plain','forest-extra-plain','forest-route','forest-lift','forest-visit'],imgs=[];
 function load(i){
  if(!imgs[i]){const image=new Image();image.src=files[i]+'.png';imgs[i]=image}
  return imgs[i]
 }
 if(document.getElementById('canvas')){load(4);load(5)}
 const names='草莓 新芽 皇冠 流星 桃花 水滴 火苗 冰晶 彩虹 幽灵 龙角 星环 爱心 兔耳 极光 月牙 布丁 珊瑚 罗盘 星愿'.split(' ');
 const colors=['d83256','52b482','ffa723','7862ce','f3769e','2297c9','fe4414','65c3ed','eb96d2','9983b6','009977','433387','de2164','ad78d4','19bebe','5255c3','ed8934','fa686e','528e54','982ed8'];
 const positions=[[360,85],[337,91],[359,84],[315,76],[315,73],[346,77],[383,78],[360,80],[306,80],[341,85],[354,88],[370,90],[289,87],[362,91],[376,84],
  [359,80],[344,79],[355,80],[332,85],[340,86],[338,86],[148,89],[166,83],[165,83],[358,85],[358,85],[357,89],[299,67],[307,95],[311,110]];
 const actions={stamp:6,sortmail:7,airplane:8,cookie:9,swing:10,nap:11,think:12,drink:13,wave:14,slide:10,pat:14};
 const cache=new Map();
 let current={skin:-1,hat:-2};
 function valid(s,k){return Number.isInteger(k)&&k>=0&&k<20&&!!(s.seen&(1<<k))}
 function select(s={}){
  const skin=valid(s,s.skin)?s.skin:-1;
  current={skin,hat:valid(s,s.hat)||s.hat===-1||s.hat===-3?s.hat:-2};
  return current
 }
 function tile(id,look=current){
  const {skin}=look,hat=look.hat===-2?skin:look.hat,extra=id>=6;
  const lifted=id>=24,route=id>=15&&!lifted,image=load(id>=27?6:lifted?5:route?4:extra?3:2);
  if(!image.complete||!image.naturalWidth)return;
  const key=[id,skin,hat].join(',');
  if(cache.has(key))return cache.get(key);
  const layer=document.createElement('canvas');layer.width=layer.height=512;
  const g=layer.getContext('2d'),n=id>=27?id-27:lifted?id-24:route?id-15:extra?id-6:id,w=image.naturalWidth/3,h=image.naturalHeight/(lifted?1:extra?3:2);
  g.drawImage(image,n%3*w,Math.floor(n/3)*h,w,h,0,0,512,512);
  // The profile cap slopes down towards the scarf. Keep the face and bag untinted.
  if(skin>=0){
   // Tint only the coral pigment on the cap, retaining paper texture and ivory dots.
   const block=g.getImageData(0,0,512,315),v=block.data;
   const tone=colors[skin].match(/../g).map(x=>parseInt(x,16));
   for(let j=0;j<v.length;j+=4){
    const r=v[j],a=v[j+1],b=v[j+2],x=(j/4)%512,y=Math.floor(j/2048);
    if(v[j+3]<10||r<a+18||r<b+26||r<74)continue;
    if(id>=27){
     if(y>310-.35*x+(id-27)*26||r-a<1.25*(a-b))continue
    }else if(route){
     const px=id>=22?512-x:x;
     const limit=id===21?268:id>=19?149+.60*(px-110):id===18?167+.29*(px-170):id===16?206:185;
     if(y>limit+Math.max(0,Math.abs(x-256)-85)*.5||r-a<1.3*(a-b))continue
    }else if(y>186+Math.pow((x-256)/180,2)*108)continue;
    if(id===2&&x<155&&y>105)continue;
    const strength=Math.max(0,Math.min(1,(r-a-14)/42,(r-b-24)/60,(r-a-(a-b)*.8)/30));
    const ramp=skin===8?[0,2,4].map(offset=>145+99*Math.cos(x/69+offset)):tone;
    const shade=Math.min(1,r/231),highlight=Math.max(0,(b-55)/200);
    for(let c=0;c<3;c++)v[j+c]+=strength*((ramp[c]+(255-ramp[c])*highlight)*shade-v[j+c])
   }
   g.putImageData(block,0,0)
  }
  accessory(g,id,hat,0);
  if(cache.size>=14)cache.delete(cache.keys().next().value);
  cache.set(key,layer);return layer
 }
 function accessory(g,id,hat,angle){
  if(hat===-1){
   const [x,y]=positions[id];g.save();g.translate(x,y+30);g.scale(x<256?-1:1,1);
   g.rotate(.6+angle*(x<256?-1:1));g.lineWidth=4;g.strokeStyle='#65421e';
   g.beginPath();g.moveTo(0,9);g.quadraticCurveTo(-8,-45,8,-79);g.stroke();
   for(let j=0;j<6;j++)for(const side of [-1,1]){
    const len=20-2*j;g.beginPath();g.ellipse(side*len*.72+j-3,-j*11-13,len,5,-side*.75,0,Math.PI*2);
    g.fillStyle=j%2?'#959340':'#beb04a';g.fill();g.lineWidth=2;g.stroke()
   }
   g.restore()
  }
  if(hat>=0){
   const [x,y]=positions[id];g.save();g.translate(x,y+30);g.rotate(angle);g.translate(0,-30);g.rotate(x<256?-.24:.24);
   g.shadowColor='#59301391';g.shadowBlur=5;g.shadowOffsetY=4;
   g.drawImage(HatArt.pin(hat),-56,-60,112,112);g.restore()
  }
 }
 function eyes(g,frame,x,y,blink){
  if(!blink&&Math.abs(x)+Math.abs(y)<.12)return;
  for(const cx of [214,293]){
   g.save();g.translate(cx,226);
   const patch=g.createRadialGradient(0,0,11,0,0,19);
   patch.addColorStop(0,'#ffeaca');patch.addColorStop(.57,'#ffeaca');patch.addColorStop(1,'#ffeaca00');
   g.fillStyle=patch;g.fillRect(-20,-20,40,40);
   g.translate(x,y);
   if(blink){
    g.strokeStyle='#663520';g.lineWidth=5;g.lineCap='round';g.beginPath();g.moveTo(-10,0);g.quadraticCurveTo(0,11,10,0);g.stroke()
   }else{
    g.beginPath();g.ellipse(0,0,11.6,13.9,0,0,Math.PI*2);g.clip();
    g.drawImage(frame,cx-13,211,26,30,-13,-15,26,30)
   }
   g.restore()
  }
 }
 function draw(g,pose,m={},ms=0,work,blink=0,feedback){
  const id=pose===0&&Object.hasOwn(actions,m.kind)?actions[m.kind]:pose;
  const bare=feedback?{skin:current.skin,hat:-3}:current;
  const frame=tile(id,bare)||tile(0,bare);if(!frame)return false;
  g.save();
  const phase=m.progress||0;
  if(id===1&&work){
   if(work.tile!==frame){work.tile=frame;work.frame=document.createElement('canvas');work.frame.width=work.frame.height=512;work.last=-Infinity}
   work.draw(g,frame,ms)
  }else{
   if(id>=6){const beat=Math.sin(phase*Math.PI*2*(id===9?5:2));g.rotate(beat*.022);g.translate(0,-Math.abs(beat)*4)}
   g.save();
   if(feedback&&window.postNight){g.shadowColor='#a1d5ff93';g.shadowBlur=14;g.shadowOffsetY=-2}
   g.drawImage(frame,-220,-440,440,440);
   g.restore();
   g.scale(440/512,440/512);g.translate(-256,-512);
   if(feedback)accessory(g,id,current.hat===-2?current.skin:current.hat,feedback.hat);
   if(id===0)eyes(g,frame,feedback?.eyeX||0,feedback?.eyeY||0,blink>.18&&blink<.85)
  }
  g.restore();return true
 }
 if(document.getElementById('studioCanvas')){const sync=v=>select(v?.companion?.town);window.messenger?.onState(sync);window.messenger?.snapshot().then(sync)}
 function previewReady(look){
  return load(2).decode().catch(()=>null)
 }
 return {draw,select,valid,tile,names,previewReady,get ready(){return Promise.all(files.map((_,i)=>load(i).decode())).catch(()=>null)}}
})();


