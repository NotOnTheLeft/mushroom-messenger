(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else Object.assign(root,api);})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
 const easeGarden=t=>{t=clamp(t);return t*t*(3-2*t);};
 function gardenRainbowShift(t){return 80*easeGarden(Math.min(t/.18,(1-t)/.18));}
 function gardenSlidePose(t){t=clamp(t);const q=easeGarden((t-.18)/.64),a=Math.PI*(.9-.8*q);let x=260+205*Math.cos(a),y=355-205*Math.sin(a)+10+gardenRainbowShift(t),scale=.3,angle=Math.sin(q*Math.PI*2)*.1;if(t<.18){const u=easeGarden(t/.18);x=260+(x-260)*u;y=580+(y-580)*u-Math.sin(u*Math.PI)*24;scale=1-.7*u;angle=-.12*Math.sin(u*Math.PI);}else if(t>.82){const u=easeGarden((t-.82)/.18);x=x+(260-x)*u;y=y+(580-y)*u-Math.sin(u*Math.PI)*14;scale=.3+.7*u;angle=.08*Math.sin(u*Math.PI);}return{x,y,scale,angle};}
 class GardenMotion{
  constructor(onEvent=()=>{}){this.onEvent=onEvent;this.active=false;this.inputSource='pointer';this.pointer={x:380,y:170};this.phase='off';this.total=0;this.flow=0;}
  start(now){if(this.active)return;this.inputSource='pointer';this.remotePosition=null;this.active=true;this.phase='ready';this.total=0;this.flow=0;this.started=now;this.last=now;this.lastInput=0;this.lastWet=now;this.hold=0;this.drinks=0;this.umbrella=false;this.umbrellaAt=null;this.pourAt=null;this.releasedAt=null;this.rainbowAt=null;this.slideAt=null;this.waveAt=null;this.waveDuration=3300;this.remoteRate=0;this.pointerRate=0;this.onEvent('start');}
  cancel(){if(!this.active)return;this.active=false;this.phase='off';this.flow=0;this.remoteRate=0;this.pointerRate=0;this.onEvent('end');}
  water(rate,now,source='pointer'){if(!this.active&&rate>0)this.start(now);if(!this.active)return;if(source==='phone'){this.inputSource='phone';this.remoteRate=clamp(Number(rate)||0);this.lastInput=now;}else{this.pointerRate=clamp(Number(rate)||0);if(this.pointerRate>0)this.inputSource='pointer';}}
  slide(now){if(!this.active||this.rainbowAt===null||now-this.rainbowAt<1120||this.slideAt!==null)return false;this.slideAt=now;this.phase='slide';this.onEvent('slide');return true;}
  update(now,available=true){if(!available){this.cancel();return this.snapshot(now);}if(!this.active)return this.snapshot(now);const dt=clamp((now-this.last)/1000,0,.1);this.last=now;if(now-this.lastInput>1200)this.remoteRate=0;
   const rate=this.rainbowAt!==null?0:Math.max(this.pointerRate,this.remoteRate);const previous=this.flow;this.flow=rate;
   if(rate>0){if(previous===0){this.pourAt=now;this.releasedAt=null;if(this.umbrella)this.umbrellaAt=now;this.onEvent('pour');}this.total=Math.min(8,this.total+dt*rate);this.hold+=dt;this.lastWet=now;this.phase='rain';if(this.hold>=3&&!this.umbrella){this.umbrella=true;this.umbrellaAt=now;this.onEvent('umbrella');}if(this.total>=4&&this.hold>=7)this.reveal(now);}
   else if(previous>0){this.releasedAt=now;this.onEvent('pour-stop');if(this.total>=4)this.reveal(now);else if(this.hold<2.7&&this.total>.12){this.phase='drink';this.drinkAt=now;this.drinks++;this.onEvent('drink');}else{this.phase='ready';}this.hold=0;}
   if(this.phase==='drink'&&now-this.drinkAt>1700)this.phase='ready';
   if(this.rainbowAt!==null){if(this.slideAt!==null){const t=(now-this.slideAt)/1000;if(t>=3.6&&this.waveAt===null){this.waveAt=now;this.phase='wave';this.waveDuration=Math.max(3300,Math.min(6500,Number(this.onEvent('thanks'))||3300));}if(this.waveAt!==null&&now-this.waveAt>this.waveDuration)this.cancel();}else if(now-this.rainbowAt>10500)this.cancel();}
   else if(now-this.lastWet>20000)this.cancel();return this.snapshot(now);
  }
  reveal(now){if(this.rainbowAt!==null)return;if(this.flow>0)this.onEvent('pour-stop');this.releasedAt=now;this.rainbowAt=now;this.phase='rainbow';this.flow=0;this.pointerRate=0;this.remoteRate=0;this.onEvent('rainbow');}
  snapshot(now=0){const rainbow=this.rainbowAt!=null?clamp((now-this.rainbowAt-220)/900):0,umbrellaOpen=this.umbrellaAt!=null?easeGarden((now-this.umbrellaAt)/420)*(this.flow>0?1:1-easeGarden((now-(this.releasedAt??now))/360)):0,outro=this.phase==='wave'?1-easeGarden((now-this.waveAt-((this.waveDuration||3300)-800))/800):this.phase==='rainbow'&&this.slideAt===null?1-easeGarden((now-this.rainbowAt-9500)/1000):1;return{active:this.active,phase:this.phase,total:this.total,flow:this.flow,umbrella:this.umbrella,umbrellaOpen,flower:clamp((this.total-.6)/2),rainbow,rainbowReady:this.rainbowAt!=null&&now-this.rainbowAt>=1120,slide:this.slideAt!=null?clamp((now-this.slideAt)/3600):null,outro};}
 }
 function tiltRate(beta,gamma,baseline={beta:0,gamma:0}){if(!Number.isFinite(beta)||!Number.isFinite(gamma))return 0;const delta=n=>((n+180)%360+360)%360-180;const angle=Math.hypot(delta(beta-(baseline.beta||0)),delta(gamma-(baseline.gamma||0)));return clamp((angle-18)/48);}
 return{GardenMotion,tiltRate,easeGarden,gardenSlidePose,gardenRainbowShift};
});
