'use strict';
class PetFeedback{
 constructor(){
  this.dodge=0;this.pointer=null;this.eyeX=this.eyeY=this.hat=this.speed=0;
  this.held=false;this.drop=-Infinity;this.last=null
 }
 point(p){this.pointer=p&&p.inside!==false?{x:p.x,y:p.y}:null}
 sample(ms,{enabled=true,allowLift=true,lifted=false,look=false,velocity=0,tilt=0,altitude=0,zoom=1}={}){
  const dt=Math.min(.08,Math.max(.001,(ms-(this.last??ms-16))/1000));this.last=ms;
  if(!enabled){this.dodge=0;this.previous=null;this.held=false;this.drop=-Infinity;this.hat=this.speed=this.eyeX=this.eyeY=0;return {lift:0,lean:0,sx:1,sy:1,hat:0,eyeX:0,eyeY:0}}
  if(!allowLift){this.held=false;this.drop=-Infinity;lifted=false}
  if(lifted&&!this.held){this.start=ms;this.drop=-Infinity}
  if(!lifted&&this.held)this.drop=ms;
  this.held=lifted;
  const t=ms-this.start,d=ms-this.drop,clamp=x=>Math.min(1,Math.max(0,x));
  let sprite,lift=0,lean=0,squash=0;
  if(lifted){
   const up=1-(1-clamp(t/170))**3;
   lift=(44+4*Math.sin(t/90))*up;
   lean=up*(.048*Math.sin(t/140)-.11*Math.tanh(velocity/860));
   sprite=24+Math.floor(t/165)%2
  }else if(d<1050){
   const down=clamp(d/135),land=clamp((d-135)/280);
   lift=(this.height||0)*(1-down*down)+11*Math.sin(Math.PI*land);
   lean=(this.angle||0)*(1-down)+.054*Math.sin(d/105)*Math.sin(Math.PI*d/1050);
   squash=.092*Math.sin(Math.PI*clamp((d-100)/165))-.034*Math.sin(Math.PI*clamp((d-265)/180));
   sprite=d<120?this.boot:26
  }
  if(lifted){this.height=lift;this.angle=lean;this.boot=sprite}
  const p=look&&sprite==null&&this.pointer;
  const dx=p?p.x-260:0,dy=p?p.y-(580-246*zoom):0;
  const dist=Math.hypot(dx,dy),weight=clamp((360-dist)/110)/Math.max(95,dist);
  // A small sidestep only while approaching. Never move the window or chase a resting cursor.
  const previous=this.previous;
  this.previous=p?{dx,dist}:null;
  const approaching=previous&&p&&dx*previous.dx>0&&Math.abs(dx)>64&&dist<285?
   clamp(((previous.dist-dist)/dt-85)/500)*clamp((285-dist)/95):0;
  this.dodge+=(-Math.sign(dx)*approaching*.066-this.dodge)*(1-Math.exp(-dt*(approaching?21:8)));
  if(p)lean+=this.dodge;
  const follow=1-Math.exp(-dt*13);
  this.eyeX+=(dx*weight*8-this.eyeX)*follow;
  this.eyeY+=(dy*weight*5-this.eyeY)*follow;
  // Damped rotation about the clasp, in radians, stepped independently of frame rate.
  const target=-1.55*(tilt+lean)+Math.min(.19,Math.max(0,altitude)*.012)+squash*2.5+(lifted?.11*Math.sin(t/54):0);
  for(let left=dt;left>0;left-=.01){
   const h=Math.min(.01,left);
   this.speed+=((target-this.hat)*310-this.speed*15)*h;
   this.hat=Math.max(-.35,Math.min(.35,this.hat+this.speed*h))
  }
  return {sprite,lift,lean,sx:1+squash*.67,sy:1-squash,eyeX:this.eyeX,eyeY:this.eyeY,hat:this.hat,
   active:Math.abs(this.dodge)>.002||sprite!=null||Math.abs(this.speed)>.05||Math.abs(this.hat-target)>.006||Math.abs(dx*weight*8-this.eyeX)+Math.abs(dy*weight*5-this.eyeY)>.15}
 }
}
if(typeof module==='object')module.exports={PetFeedback};

function landingShadow(g,x,y,size,alpha){
 g.save();g.translate(x,y);g.scale(size,size*.19);g.globalAlpha=alpha;
 const shade=g.createRadialGradient(0,0,8,0,0,127);
 shade.addColorStop(0,'#341d14c9');shade.addColorStop(.68,'#43241993');shade.addColorStop(1,'#40221400');
 g.fillStyle=shade;g.fillRect(-128,-128,256,256);
 g.beginPath();g.arc(0,0,104,0,Math.PI*2);g.lineWidth=8;g.strokeStyle='#ffe8afbf';g.stroke();g.restore()
}
