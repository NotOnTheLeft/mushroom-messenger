'use strict';
// Position relative to the messenger's home, in the original 520 x 600 space.
// Both profile pairs face their natural direction in companion mode.
function courierSteps(v,u,from,to,initial,final,returning){
 const dir=Math.sign(to-from),step=u<.5?0:1,local=u*2-step;
 const air=Math.max(0,Math.min(1,(local-.18)/.65));
 const lift=4*air*(1-air),progress=(step+air)*.5;
 const bend=local<.18?Math.sin(Math.PI*local/.18):local>.83?Math.sin(Math.PI*(local-.83)/.17):0;
 v.x=from+(to-from)*progress;
 v.size=initial+(final-initial)*progress;
 v.y=-10*lift;
 v.angle=dir*(.032*lift+.014*bend);
 v.squash=1-.035*bend;
 v.flip=returning?dir<0:dir>0;
 if(returning)v.sprite=u>.92?5:lift>.46?22:23;
 else v.sprite=u<.15?18:u>.91?21:lift>.46?19:20;
 if(v.sprite===5)v.flip=false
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
 reset(){this.phase='';this.at=0;this.x=0;this.from=0;this.size=1;this.fromSize=1;this.id=null}
 sample(ms,pose,mode=1,id=null,focus=false){
  const ease=v=>{v=Math.max(0,Math.min(1,v));return v*v*(3-2*v)};
  const phase=focus?'focus':pose;
  if(phase!==this.phase||this.mode!==mode||(this.id!==id&&(phase!=='waiting'||id!=null))){
   this.at=ms;this.from=this.x;this.fromSize=this.size;this.phase=phase;this.mode=mode;this.id=id;
  }
  const t=Math.max(0,ms-this.at),side=mode===1?-1:1;
  const v={sprite:0,x:0,y:0,angle:0,size:1,flip:false,squash:1,stage:'home',text:'',t};
  if(phase==='working'){
   const f=ease((t-480)/1120),target=side*[0,118,72][mode];
   v.x=this.from+(target-this.from)*f;
   v.size=this.fromSize+((mode ? .86 : .94)-this.fromSize)*f;
   if(t<480){
    v.stage='depart';v.sprite=14;v.angle=.05*Math.sin(t/80)
   }else if(t<1600){
    v.stage='walk';v.sprite=mode?0:7;
    if(mode&&Math.abs(target-this.from)>1) courierSteps(v,(t-480)/1120,this.from,target,this.fromSize,.86,false);
    else v.angle=.035*Math.sin(f*Math.PI*2)
   }else{
    const cycle=(t-1600)%12000;
    v.stage='wait';v.sprite=cycle<5300?0:cycle<8500?3:mode===0?7:0;
    if(mode&&cycle<1250){v.sprite=21;v.flip=side>0}
    else if(mode&&cycle<1560){v.sprite=18;v.flip=side>0}
    v.watch=cycle>=5300&&cycle<8500;
    v.y=-4*Math.sin(cycle/300);v.angle=.045*Math.sin(cycle/410)
   }
   v.text=t<1600?['我看看邮包！','我去取信啦！','去小屋取信啦！'][mode]:
    ['正在等回信','信到了吗？','让我再瞧瞧…'][Math.floor((t-1600)/6000)%3]
   if(t>=stoolAfter)waitOnStool(v,t-stoolAfter)
  }else if(phase==='delivered'){
   const f=ease((t-500)/1050);
   v.x=this.from*(1-f);v.size=this.fromSize*(1-f)+f;
   v.stage=t<500?'collect':t<1550?'return':'present';
   v.sprite=t<500?7:t<2450?2:5;
   if(t<500&&mode&&Math.abs(this.from)>1){
    v.sprite=t<230?21:18;v.flip=side>0
   }
   if(t>=500&&t<1550){
    if(Math.abs(this.from)>1)courierSteps(v,(t-500)/1050,this.from,0,this.fromSize,1,true);
    else v.sprite=5
   }
   else if(t>=1550&&t<2450)v.y=-15*Math.sin((t-1550)*Math.PI/900);
   if(t<540)v.flight=ease(t/540)
  }else if(phase==='focus'){v.sprite=10;v.size=.86;v.stage='focus'}
  else if(phase==='waiting'||phase==='error'){
   v.sprite=phase==='waiting'?3:4;v.stage=phase;v.angle=0;
   if(phase==='waiting')knock(v,t)
  }else if(phase==='holding'){v.sprite=5;v.stage='holding'}
  this.x=v.x;this.size=v.size;return v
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
 const u=v.flight,srcX=preview?52:[169,-56,614][mode],srcY=[495,441,389][mode];
 const hand=260+v.x+(mode===0?0:mode===1?-73:73)*v.size*zoom;
 const x=srcX*(1-u)+hand*u,y=srcY*(1-u)+(580-145*v.size*zoom)*u-Math.sin(u*Math.PI)*32;
 g.save();g.globalAlpha=1-u**4;g.shadowColor='#ffcb45';g.shadowBlur=19;
 drawParcel(g,x,y,(u-.5)*.7);
 g.restore()
}
if(typeof module==='object')module.exports={CourierMotion};

