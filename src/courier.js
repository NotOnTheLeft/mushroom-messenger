'use strict';
// Position relative to the messenger's home, in the original 520 x 600 space.
// The mailbox is less than one body width away. One short bound is enough.
// The longer shelter path can repeat the same contact cycle without stopping.
function courierSteps(v,u,from,to,initial,final,returning,bounds=1){
 const distance=to-from,dir=Math.sign(distance);
 const progress=u*u*(3-2*u);
 v.x=from+distance*progress;
 v.size=initial+(final-initial)*progress;
 const cycle=u*bounds,phase=cycle%1;
 const pulse=(center,width)=>{
  const f=Math.abs(phase-center)/width;
  return f>=1?0:.5+.5*Math.cos(f*Math.PI)
 };
 const push=pulse(.14,.12),land=pulse(.82,.105);
 const air=Math.max(0,Math.min(1,(phase-.22)/.52));
 const strength=Math.min(1,Math.abs(distance)/85);
 const lean=4*progress*(1-progress);
 v.lift=4*air*(1-air)*30*v.size*strength;
 v.y=-v.lift;
 v.angle=dir*strength*(.041*lean+.013*push-.012*land);
 v.squash=1+strength*(-.037*push+.012*pulse(.28,.095)-.032*land+.006*pulse(.94,.06));

 // Body and feet always come from the same drawing. Use the extended
 // pose only in flight, never while the supporting boot is planted.
 const extended=air>.23&&air<.76&&strength>.35;
 v.flip=returning?dir<0:dir>0;
 if(returning){
  v.sprite=extended?22:23;
  if(u>=.7){
   v.sprite=2;v.flip=false;
   // The raised letter pose has its sole 18px higher in the atlas.
   const contact=Math.min(1,(u-.7)/.12);
   v.y+=18*contact*contact*(3-2*contact)
  }
 }else if(cycle<.17||cycle>=bounds-.23){
  const turningFromHome=dir>0?cycle<.17:cycle>=bounds-.23;
  v.sprite=turningFromHome?18:21
 }else v.sprite=extended?19:20
}
const stoolAfter=90000;
function waitOnStool(v,elapsed){
 const p=Math.min(1,elapsed/850);
 v.stage=p<1?'unpack':'seated';v.watch=false;
 v.sprite=p<.18?7:p<1?16:17;
 v.y=p<1?-8*Math.sin(p*Math.PI):0;
 v.angle=p<1?.085*Math.sin(p*2*Math.PI):0;
 v.squash=p<1?1-.06*Math.sin(p*Math.PI):1+.006*Math.sin((elapsed-850)/760);
 v.text=elapsed<4000?'搬个小板凳，慢慢等':elapsed%18000<3400?'我还在等信呢':'坐着等回信'
}
function knock(v,t){
 const cycle=t%30000;
 if(cycle<350||cycle>=1690)return;
 const dt=cycle-350,beat=dt%620;
 v.sprite=15;
 v.tap=dt<1240?Math.max(0,1-Math.abs(beat-225)/210):0;
 v.angle=.028*v.tap;v.size=1+.035*v.tap;
 if(dt<1240&&beat>=225&&beat<590)v.ripple=(beat-225)/365
}
class CourierMotion{
 constructor(){this.reset()}
 reset(){this.phase='';this.at=0;this.x=0;this.from=0;this.size=1;this.fromSize=1;this.lift=0;this.fromLift=0;this.id=null}
 sample(ms,pose,mode=1,id=null,focus=false){
  const ease=v=>{v=Math.max(0,Math.min(1,v));return v*v*(3-2*v)};
  const phase=focus?'focus':pose;
  if(phase!==this.phase||this.mode!==mode||(this.id!==id&&(phase!=='waiting'||id!=null))){
   this.at=ms;this.from=this.x;this.fromSize=this.size;this.fromLift=this.lift;this.phase=phase;this.mode=mode;this.id=id;
  }
  const t=Math.max(0,ms-this.at),side=1;
  const v={sprite:0,x:0,y:0,lift:0,angle:0,size:1,flip:false,squash:1,stage:'home',text:'',t};
  if(phase==='working'){
   const start=mode?300:480,arrive=mode?1080:1600;
   const u=(t-start)/(arrive-start),f=ease(u),target=side*[0,118,72][mode];
   v.x=this.from+(target-this.from)*f;
   v.size=this.fromSize+((mode ? .86 : .94)-this.fromSize)*f;
   if(t<start){
    v.stage='depart';v.sprite=14;v.angle=.038*Math.sin(2*Math.PI*t/start);
   }else if(t<arrive){
    v.stage='walk';v.sprite=mode?0:7;
    if(mode&&Math.abs(target-this.from)>1) courierSteps(v,u,this.from,target,this.fromSize,.86,false);
    else v.angle=.035*Math.sin(f*Math.PI*2)
   }else{
    const cycle=(t-arrive)%12000;
    v.stage='wait';v.sprite=cycle<5300?0:cycle<8500?3:mode===0?7:0;
    if(mode&&cycle<1250){v.sprite=21;v.flip=side>0}
    else if(mode&&cycle<1560){v.sprite=18;v.flip=side>0}
    v.watch=cycle>=5300&&cycle<8500;
    v.y=-4*Math.sin(cycle/300);v.angle=.045*Math.sin(cycle/410)
   }
   v.text=t<arrive?['我看看邮包！','我去取信啦！','去小屋取信啦！'][mode]:
    ['正在等回信','信到了吗？','让我再瞧瞧…'][Math.floor((t-arrive)/6000)%3]
   if(t>=stoolAfter)waitOnStool(v,t-stoolAfter)
  }else if(phase==='delivered'){
   const home=mode?1240:1550,hasRoute=mode&&Math.abs(this.from)>1;
   const u=(t-500)/(home-500),f=ease(u);
   v.x=this.from*(1-f);v.size=this.fromSize*(1-f)+f;
   v.stage=t<500?'collect':t<home?'return':'present';
   v.sprite=t<500?7:t<2450?2:5;
   if(t<500&&hasRoute){
    v.sprite=t<230?21:18;v.flip=t<230
   }
   if(t>=500&&t<home){
    if(hasRoute)courierSteps(v,u,this.from,0,this.fromSize,1,true);
    else v.sprite=5
   }else if(t>=home&&hasRoute){
    // Raise the letter once, then rest on both boots.
    if(t<home+480)v.y=18;
    else{v.sprite=5;v.squash-=.04*(1-ease((t-home-480)/150))}
   }else if(t>=home&&t<2450)v.y=-15*Math.sin((t-home)*Math.PI/(2450-home));
   if(t<540)v.flight=ease(t/540);
   if(t>=3200&&t<4610){v.sprite=14;v.angle=.078*Math.sin((t-3200)*Math.PI/235)}
  }else if(phase==='focus'){v.sprite=10;v.size=.86;v.stage='focus'}
  else if(phase==='waiting'||phase==='error'){
   v.sprite=phase==='waiting'?3:4;v.stage=phase;v.angle=0;
   if(phase==='waiting')knock(v,t);
   else {const worry=Math.max(0,1-t/3000);v.angle=.046*Math.sin(t/66)*worry;v.y=-9*Math.abs(Math.sin(t/180))*worry}
  }else if(phase==='holding'){v.sprite=5;v.stage='holding'}
  if((phase==='waiting'||phase==='error'||phase==='idle')&&t<340){
   const u=ease(t/340);
   v.x=this.from*(1-u);v.size=this.fromSize+(1-this.fromSize)*u;
   v.y-=Math.min(9,Math.abs(this.from)*.1)*Math.sin(Math.PI*u);
  }
  // A short job may finish in mid-air. Let the courier touch down
  // from the current height as the letter flies in.
  if(this.fromLift>0&&t<140){
   const remaining=this.fromLift*(1-ease(t/140));
   v.lift+=remaining;v.y-=remaining
  }
  this.x=v.x;this.size=v.size;this.lift=v.lift;return v
 }
}
function drawParcel(g,x,y,angle,paper='#fff1be',seal='#ce442c'){
 g.save();g.translate(x,y);g.rotate(angle);
 g.lineJoin='round';g.lineWidth=4;g.strokeStyle='#7d421f';g.fillStyle=paper;
 g.beginPath();g.roundRect(-40,-26,80,52,6);g.fill();g.stroke();
 g.beginPath();g.moveTo(-37,-23);g.lineTo(0,5);g.lineTo(37,-23);g.stroke();
 g.fillStyle=seal;g.beginPath();g.arc(0,4,8,0,2*Math.PI);g.fill();g.restore()
}
function courierDetail(g,v){
 if(v.watch){
  g.save();g.translate(-54,-142);g.rotate(Math.sin(v.t/280)*.13);
  g.lineWidth=4;g.strokeStyle='#815037';g.fillStyle='#ffc753';
  g.beginPath();g.arc(0,-33,8,0,7);g.stroke();
  g.beginPath();g.arc(0,0,31,0,7);g.fill();g.stroke();
  g.fillStyle='#fff4cf';g.beginPath();g.arc(0,0,24,0,7);g.fill();
  g.beginPath();g.moveTo(-12,-5);g.lineTo(0,0);g.lineTo(12*Math.sin(v.t/400),-15*Math.cos(v.t/400));g.stroke();g.restore()
 }
 if(v.tap>0){
  // The mitten approaches the glass before the two contact rings appear.
  g.save();g.translate(82+6*v.tap,-207-4*v.tap);g.scale(1+.39*v.tap,1+.39*v.tap);
  g.globalAlpha=Math.min(1,v.tap*2);
  const wash=g.createRadialGradient(-5,-8,3,1,1,26);
  wash.addColorStop(0,'#fff6dc');wash.addColorStop(.74,'#ffe3b9');wash.addColorStop(1,'#d59861');
  g.fillStyle=wash;g.strokeStyle='#884c25';g.lineWidth=2.7;
  g.beginPath();g.ellipse(0,0,23,21,.3,0,Math.PI*2);g.fill();g.stroke();g.restore()
 }
 if(v.ripple!=null){
  g.save();g.translate(88,-211);
  g.globalAlpha=1-v.ripple;g.strokeStyle='#fff6c5';g.shadowColor='#ad6824';g.shadowBlur=5;
  g.beginPath();g.arc(0,0,32+v.ripple*49,0,Math.PI*2);
  g.lineWidth=10;g.strokeStyle='#d58a37';g.stroke();
  g.lineWidth=5;g.strokeStyle='#fff9d7';g.stroke();
  for(let i=0;i<6;i++){g.rotate(Math.PI/3);g.beginPath();g.moveTo(61,0);g.lineTo(79,0);g.stroke()}
  g.restore()
 }
 if(v.stage==='waiting'&&v.sprite!==15)drawParcel(g,-80,-132,-.19+.12*Math.sin(v.t/135),'#ffda59');
 if(v.stage==='error')drawParcel(g,1,-149,-.04,'#ee6449','#ffd685')
}
function courierFlight(g,v,mode,zoom,preview=false){
 if(v.flight==null)return;
 const u=v.flight,srcX=preview?52:[169,576,614][mode],srcY=[495,441,389][mode];
 const hand=260+v.x+(mode===0?0:73)*v.size*zoom;
 const x=srcX*(1-u)+hand*u,y=srcY*(1-u)+(580-145*v.size*zoom)*u-Math.sin(u*Math.PI)*32;
 g.save();g.globalAlpha=1-u**4;g.shadowColor='#ffcb45';g.shadowBlur=19;
 drawParcel(g,x,y,(u-.5)*.7);
 g.restore()
}
if(typeof module==='object')module.exports={CourierMotion};

