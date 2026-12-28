(function(root,factory){const value=factory();if(typeof module==='object'&&module.exports)module.exports=value;else root.IdleMotion=value.IdleMotion;})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const ThoughtDeck=(typeof module==='object'&&module.exports?require('./thoughts'):globalThis.MushroomThoughts).Deck;
 const clamp=v=>Math.max(0,Math.min(1,v)),ease=v=>{v=clamp(v);return v*v*(3-2*v);};
 const neutral=()=>({kind:'idle',progress:0,assetBlend:0,x:0,y:0,rotation:0,sx:1,sy:1,restBlend:0,sparkle:0,sleep:0,thoughtBlend:0,thought:''});
 const durations={sway:3200,look:3600,hop:1600,stretch:2600,nod:1800,nap:8500,rest:15000,stamp:5200,sortmail:6000,swing:8000,airplane:6500,cookie:6500,pat:2200,care:4200,think:11000};
 class IdleMotion{
  constructor(random=Math.random){this.random=random;this.kind=null;this.start=0;this.nextAt=0;this.idleSince=null;this.lastKind=null;this.lastHover=-10000;this.direction=1;this.thoughtDeck=new ThoughtDeck(random);this.thought='';this.lastThoughtAt=-Infinity;}
  begin(kind,ms,direction=1){if(!durations[kind])return;this.kind=kind;this.start=ms;this.duration=durations[kind];this.direction=direction;this.lastKind=kind;if(kind==='think'){this.thought=this.thoughtDeck.next();this.lastThoughtAt=ms;}}
  hover(ms,direction=1){if(this.idleSince===null||this.kind||ms-this.lastHover<7000)return;this.lastHover=ms;this.begin('nod',ms,direction);}
  update(ms,allowed,options={}){
   const rate=options.frequency==='quiet'?1.8:options.frequency==='lively'?.65:1;
   if(!allowed){this.kind=null;this.idleSince=null;this.nextAt=0;return neutral();}
   if(this.idleSince===null){this.idleSince=ms;this.nextAt=ms+(3000+this.random()*3000)*rate;}
   if(this.kind&&ms-this.start>=this.duration){this.kind=null;this.nextAt=ms+(6500+this.random()*7000)*rate;}
   if(!this.kind&&ms>=this.nextAt){let pool=['stamp','sortmail','swing','airplane','cookie'];if(this.lastKind!==null)pool.push('stamp','sortmail','swing','airplane','cookie','sway','look','hop','stretch','nod');if(ms-this.idleSince>=12000&&ms-this.lastThoughtAt>=30000)pool.push('think','think','think');if(ms-this.idleSince>=45000)pool.push('nap');
   if(options.grass&&ms-this.idleSince>=90000&&ms-(this.lastRest??-Infinity)>180000){
    this.lastRest=ms;pool=['rest'];
   }if(options.care)pool.push('care','care');if(pool.length>1)pool=pool.filter(k=>k!==this.lastKind);this.begin(pool[Math.floor(this.random()*pool.length)],ms,this.random()<.5?-1:1);}
   const out=neutral();if(!this.kind)return out;out.kind=this.kind;const t=clamp((ms-this.start)/this.duration),fade=Math.sin(Math.PI*t),dir=this.direction;out.progress=t;
   if(['stamp','sortmail','swing','airplane','cookie'].includes(this.kind)){out.assetBlend=ease(t/.07)*(1-ease((t-.93)/.07));if(this.kind==='airplane')out.x=-6*out.assetBlend;return out;}
   if(this.kind==='sway'){out.x=Math.sin(t*Math.PI*4)*9*fade;out.rotation=Math.sin(t*Math.PI*4)*.065*fade;}
   if(this.kind==='look'){out.x=Math.sin(t*Math.PI*3)*17*fade*dir;out.rotation=Math.sin(t*Math.PI*3)*.055*fade*dir;out.sx=1-.045*fade;}
   if(this.kind==='hop'){
    if(t<.2){const a=Math.sin(t/.2*Math.PI);out.sx=1+a*.1;out.sy=1-a*.08;}
    else if(t<.62){const a=Math.sin((t-.2)/.42*Math.PI);out.y=-36*a;out.sx=1-.035*a;out.sy=1+.035*a;out.rotation=Math.sin((t-.2)/.42*Math.PI*2)*.03;}
    else if(t<.77){const a=Math.sin((t-.62)/.15*Math.PI);out.sx=1+.07*a;out.sy=1-.055*a;}
    else{const a=Math.sin((t-.77)/.23*Math.PI);out.y=-12*a;}
   }
   if(this.kind==='stretch'){out.sx=1-.045*fade;out.sy=1+.075*fade;out.rotation=Math.sin(t*Math.PI*2)*.025;out.sparkle=fade;}
   if(this.kind==='nod'){out.rotation=Math.sin(t*Math.PI*3)*.07*fade*dir;out.sy=1-.035*fade;out.x=dir*5*fade;}
   if(this.kind==='pat'){out.sy=1-.025*fade;out.rotation=Math.sin(t*Math.PI*2)*.018*fade;out.y=fade*2;}
   if(this.kind==='care'){out.rotation=-.03*fade;out.x=8*fade;}
   if(this.kind==='think'){const blend=ease(t/.1)*(1-ease((t-.88)/.12));out.thoughtBlend=blend;out.thought=this.thought;out.sx=out.sy=1-.22*blend;out.rotation=-.025*blend+Math.sin(ms/1300)*.008*blend;}
   if(this.kind==='rest'){
    const snooze=clamp((t-.22)*9)*clamp((.91-t)*9);
    out.sleep=snooze;out.y=Math.sin(ms/700)*1.8;
    out.rotation=-.045*snooze+.014*Math.sin(ms/700);
    out.sy=1-.03*snooze;
   }
   if(this.kind==='nap'){out.restBlend=ease(t/.09)*(1-ease((t-.91)/.09));out.sleep=out.restBlend;out.rotation=Math.sin(ms/750)*.018*out.restBlend;out.y=Math.sin(ms/500)*2*out.restBlend;}
   return out;
  }
 }
 return{IdleMotion,durations,neutral};
});
