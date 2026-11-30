(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else Object.assign(root,api);})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 function nozzle(x,y,angle,localX=-70.5,localY=18.5){return{x:x+localX*Math.cos(angle)-localY*Math.sin(angle),y:y+localX*Math.sin(angle)+localY*Math.cos(angle)};}
 class WaterParticles{
  constructor(random=Math.random){this.random=random;this.reset();}
  reset(){this.particles=[];this.last=null;this.emit=0;this.runoff=0;this.wetness=0;}
  add(p){if(this.particles.length<240)this.particles.push(p);}
  splash(x,y,ground=false){const r=this.random;this.add({kind:'ring',x,y,t:0,life:ground?.55:.3,ground,size:4+r()*6});for(let i=0;i<(ground?2:3);i++)this.add({kind:'splash',x,y,vx:(r()-.5)*(ground?85:115),vy:-40-r()*65,t:0,life:.2+r()*.22,size:1+r()*1.3});}
  update(ms,{flow=0,from={x:330,y:190},to={x:260,y:270},floor=568,cap=true,roof=false}={}){
   if(!Number.isFinite(ms))return;const dt=this.last===null?0:clamp((ms-this.last)/1000,0,.05);this.last=ms;flow=clamp(Number(flow)||0,0,1);const r=this.random;
   this.surface={...to};this.roof=roof;this.wetness=flow>0?Math.min(1,this.wetness+dt*flow*.9):Math.max(0,this.wetness-dt*.6);
   this.emit+=dt*(flow>0?12+flow*100:0);let count=Math.min(8,Math.floor(this.emit));this.emit-=count;
   while(count-->0){const spread=(r()-.5)*(18+flow*58),x=to.x+spread,y=to.y+(cap?spread*spread*.001:0);this.add({kind:'jet',sx:from.x+(r()-.5)*7,sy:from.y+(r()-.5)*3,tx:x,ty:Math.max(from.y+18,y),t:0,life:.28+r()*.24,size:1.35+r()*1.7,alpha:.38+r()*.4,wind:(r()-.5)*12,ground:!cap,floor});}
   if(cap){this.runoff+=dt*this.wetness*6;while(this.runoff>=1){this.runoff--;const side=r()<.5?-1:1,x=roof?(side<0?85:446):260+side*(115+r()*35),y=roof?(side<0?190:155):side<0?320:300;this.add({kind:'runoff',x,y,vx:side*(8+r()*13),vy:20,t:0,life:1.4,size:1.7+r()*1.8,floor});}}
   const next=[];for(const p of this.particles){p.t+=dt;if(p.kind==='jet'){if(p.t>=p.life){this.splash(p.tx,p.ty,p.ground);continue;}}else if(p.kind==='splash'||p.kind==='runoff'){p.x+=p.vx*dt;p.vy+=500*dt;p.y+=p.vy*dt;if(p.kind==='runoff'&&p.y>=p.floor){this.splash(p.x,p.floor,true);continue;}}if(p.t<p.life)next.push(p);}
   // splash() can append children while iterating; each child is retained once.
   this.particles=next.slice(0,240);return this.particles.length;
  }
  draw(g,ms,{cap=true,floor=568}={}){g.save();g.lineCap='round';
   if(cap&&this.wetness>.01){g.save();g.globalAlpha=this.wetness*.22;const cx=this.surface?.x||265,cy=this.surface?.y||270,mist=g.createRadialGradient(cx,cy,0,cx,cy,68);mist.addColorStop(0,'#c5eff4');mist.addColorStop(1,'#c5eff400');g.fillStyle=mist;g.fillRect(cx-68,cy-68,136,136);g.restore();const beads=this.roof?[[85,190],[446,155],[102,187],[430,151]]:[[142,323],[379,304],[163,323],[398,304]];for(const [i,[x,y]]of beads.entries()){const wobble=.5+.5*Math.sin(ms/230+i*1.9);g.globalAlpha=this.wetness*.65;g.fillStyle='#b6dfe7';g.beginPath();g.ellipse(x,y+wobble*4,2.1,3+wobble*2,0,0,Math.PI*2);g.fill();g.fillStyle='#f2ffff';g.beginPath();g.arc(x-.6,y-1,1,0,Math.PI*2);g.fill();}}
   for(const p of this.particles){const u=clamp(p.t/p.life,0,1);if(p.kind==='ring'){g.globalAlpha=(1-u)*(p.ground?.34:.48);g.strokeStyle='#a2d1dc';g.lineWidth=1.3;g.beginPath();g.ellipse(p.x,p.y,p.size+u*(p.ground?20:10),(p.size+u*10)*.24,0,0,Math.PI*2);g.stroke();continue;}
    let x=p.x,y=p.y,angle=.1,length=3,alpha=(1-u)*.75;
    if(p.kind==='jet'){const curve=Math.pow(u,1.65),prev=Math.max(0,u-.06),px=p.sx+(p.tx-p.sx)*prev+Math.sin(prev*Math.PI)*p.wind,py=p.sy+(p.ty-p.sy)*Math.pow(prev,1.65);x=p.sx+(p.tx-p.sx)*u+Math.sin(u*Math.PI)*p.wind;y=p.sy+(p.ty-p.sy)*curve;angle=Math.atan2(y-py,x-px)-Math.PI/2;length=2+u*4;alpha=p.alpha*(.65+.35*Math.sin(u*Math.PI));}
    else{angle=-Math.atan2(p.vx,Math.max(10,p.vy));length=p.kind==='runoff'?6:2.5;}
    g.save();g.translate(x,y);g.rotate(angle);g.globalAlpha=alpha*.34;g.strokeStyle='#8bc4d5';g.lineWidth=p.size*2.3;g.beginPath();g.moveTo(0,-length*1.5);g.lineTo(0,length*.4);g.stroke();g.globalAlpha=alpha;g.fillStyle='#b7e0ec';g.beginPath();g.ellipse(0,0,p.size,length*.65,0,0,Math.PI*2);g.fill();g.fillStyle='#f5ffff';g.globalAlpha=alpha*.85;g.beginPath();g.ellipse(-p.size*.23,-length*.15,Math.max(.5,p.size*.27),Math.max(.8,length*.27),0,0,Math.PI*2);g.fill();g.restore();
   }g.restore();
  }
 }
 return{WaterParticles,waterNozzle:nozzle};
});
