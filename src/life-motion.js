(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else Object.assign(root,api);})(typeof window==='object'?window:globalThis,function(){
 class LifeMotion{
  constructor(random=Math.random){this.random=random;this.nextBlink=null;this.blinkAt=null;}
  sample(ms,active=true){if(!active){this.nextBlink=null;this.blinkAt=null;return{sx:1,sy:1,blink:0};}if(this.nextBlink===null)this.nextBlink=ms+2600+this.random()*3600;if(ms>=this.nextBlink){this.blinkAt=ms;this.nextBlink=ms+3800+this.random()*4200;}const blink=this.blinkAt!==null?Math.min(1,(ms-this.blinkAt)/190):0;return{sx:1-Math.sin(ms/1080)*.0018,sy:1+Math.sin(ms/1080)*.0035,blink:blink>0&&blink<1?blink:0};}
 }
 return{LifeMotion};
});
