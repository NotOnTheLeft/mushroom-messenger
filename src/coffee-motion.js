(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else Object.assign(root,api);})(typeof window==='object'?window:globalThis,function(){
 'use strict';const clamp=n=>Math.max(0,Math.min(1,n));
 const lines={30:'先来小半杯，闻着就好香！',60:'半杯多一点，够我开心一阵啦。',90:'快满啦，给奶泡留一点位置！',100:'满杯元气收到，谢谢你！'};
 class CoffeeMotion{
  constructor(onEvent=()=>{}){this.onEvent=onEvent;this.mode='coffee';this.active=false;this.phase='off';this.fill=0;this.flow=0;this.inputSource='pointer';this.receiveEffect=true;}
  start(now){if(this.active)return;this.active=true;this.started=this.last=this.lastInput=this.lastWet=now;this.phase='ready';this.fill=this.flow=this.pointerRate=this.remoteRate=0;this.inputSource='pointer';this.remotePosition=null;this.stops=new Set();this.stopEvent=null;this.servedAt=null;this.drinkPlayed=this.thanksPlayed=false;this.onEvent('start');}
  cancel(){if(!this.active)return;this.active=false;this.phase='off';this.flow=this.pointerRate=this.remoteRate=0;this.onEvent('end');}
  water(rate,now,source='pointer'){if(!this.active&&rate>0)this.start(now);if(!this.active||this.servedAt!==null)return;rate=clamp(Number(rate)||0);if(source==='phone'){this.inputSource='phone';this.remoteRate=rate;this.lastInput=now;}else{this.inputSource='pointer';this.pointerRate=rate;}}
  recordStop(now){const percent=this.fill*100,target=this.fill>=1?100:[30,60,90].find(p=>Math.abs(percent-p)<=3.000001);if(!target||this.stops.has(target))return;this.stops.add(target);this.stopEvent={target,line:lines[target],at:now};}
  finishPour(now){if(this.flow>0)this.onEvent('pour-stop');this.flow=this.pointerRate=this.remoteRate=0;this.recordStop(now);this.phase='ready';}
  update(now,available=true){if(!available){this.cancel();return this.snapshot(now);}if(!this.active)return this.snapshot(now);const dt=Math.max(0,Math.min(.1,(now-this.last)/1000));this.last=now;
   if(this.servedAt!==null){const t=now-this.servedAt;this.phase=t<1800?'fetch':t<3300?'return':t<6500?'coffee-drink':'coffee-thanks';if(t>=3300&&!this.drinkPlayed){this.drinkPlayed=true;this.onEvent('drink');}if(t>=6500&&!this.thanksPlayed){this.thanksPlayed=true;this.onEvent('thanks');}if(t>=10400)this.cancel();return this.snapshot(now);}
   if(now-this.lastInput>1200)this.remoteRate=0;const rate=Math.max(this.pointerRate,this.remoteRate),previous=this.flow;this.flow=rate;
   if(rate>0){if(previous===0)this.onEvent('pour');this.phase='coffee-pour';this.fill=clamp(this.fill+dt*rate/6);this.lastWet=now;if(this.fill>=1){this.finishPour(now);this.servedAt=now;this.phase='fetch';}}
   else if(previous>0)this.finishPour(now);
   if(now-this.lastWet>60000)this.cancel();return this.snapshot(now);
  }
  snapshot(now=0){return{active:this.active,mode:'coffee',phase:this.phase,total:this.fill*8,fill:this.fill,flow:this.flow,receiveEffect:this.receiveEffect,progressVisible:this.servedAt===null,coffeeT:this.servedAt===null?-1:(now-this.servedAt)/1000,stopEvent:this.stopEvent&&now-this.stopEvent.at<4500?this.stopEvent:null};}
 }
 return{CoffeeMotion};
});
