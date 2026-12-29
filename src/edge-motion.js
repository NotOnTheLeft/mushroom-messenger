'use strict';
// Time is monotonic. Counts are short-lived and never enter the town save.
class AutoEdge {
 constructor(ms){this.reset(ms)}
 reset(ms,grace=0){
  this.lastTouch=ms;this.allowed=ms+grace;
  this.work=[];this.passes=[];this.entered=null;this.over=false;
 }
 activity(ms){
  if(ms<this.allowed)return;
  this.work=this.work.filter(t=>ms-t<12000);
  this.work.push(ms);
 }
 pointer(ms,over,x,y){
  if(over)this.lastTouch=ms;
  if(over===this.over)return;
  this.over=over;
  const start=this.entered;
  this.entered=over?{ms,x,y}:null;
  if(!start||ms<this.allowed||ms-start.ms>1200)return;
  // Count complete traversals, not repeated samples near the cap boundary.
  if(Math.hypot(x-start.x,y-start.y)<60||ms-this.passes.at(-1)<300)return;
  this.passes=this.passes.filter(t=>ms-t<8000);
  this.passes.push(ms);
 }
 reason(ms){
  if(ms<this.allowed||this.over)return null;
  if(this.passes.length>=3&&ms-this.passes.at(-3)<8000)return 'crossing';
  if(this.work.length>=10&&ms-this.work.at(-10)<12000)return 'work';
  if(ms-this.lastTouch>=300000)return 'idle';
  return null;
 }
}
if(typeof module==='object'&&module.exports)module.exports={AutoEdge};

// Positions here are in town units, measured inward from either screen edge.
// Climbing is local to the canvas. It never changes the saved drop position.
function edgeEase(value){
 const u=Math.max(0,Math.min(1,value));
 return u*u*(3-2*u)
}
class EdgeMotion {
 constructor(){this.reset(0)}
 reset(ms){
  this.intent=0;this.intentUntil=0;this.target=null;this.rest=ms;this.last=null;this.distance=0;this.since=ms;
  this.hideUntil=0;this.letter=-Infinity;this.eyeX=4;this.eyeY=0;
  this.curiosity=0;this.greeting=0;this.steps=0;this.retreat=0;this.rise=0;this.nod=0;this.fast=false;
 }
 point(ms,x,y,protect){
  this.target=x==null?null:{x,y};
  if(protect){
   this.rest=ms;this.hideUntil=0;this.distance=0;this.last=null;
   return
  }
  if(x==null||x>175||y<55||y>282){this.last=null;return}
  const prev=this.last;
  this.last={x,y,ms};
  if(!prev)return;
  const d=Math.hypot(x-prev.x,y-prev.y);
  if(d<1)return;
  this.rest=ms;
  if(ms-this.since>1100){this.since=ms;this.distance=0}
  // x is distance from the dock on both sides. A slow approach invites
  // a peek, a fast crossing or motion away lets the cap withdraw.
  const speed=d/Math.max(1,ms-prev.ms);
  const toward=(prev.x-x)/d;
  this.intent=toward>.5&&speed<.95?1:toward<-.35||speed>1.4?-1:0;
  this.intentUntil=ms+620;
  this.distance+=Math.min(60,d);
  if(this.distance>270){
   this.hideUntil=ms+1800;this.distance=0;this.since=ms;
  }
 }
 arrive(ms){
  this.letter=ms;this.rest=ms;this.hideUntil=0;
 }
 sample(ms,dt,animate,busy,protectedArea,hover,sleeping=false){
  if(!animate||protectedArea){this.letter=-Infinity;this.hideUntil=0}
  const elapsed=ms-this.letter;
  const waveTarget=edgeEase(elapsed/380)*edgeEase((2450-elapsed)/540);
  // Let an interrupted greeting settle instead of snapping back to idle.
  this.greeting=animate?Math.max(waveTarget,this.greeting-dt*3.8):0;
  const wave=this.greeting;
  const target=animate&&this.target;
  const dx=target?target.x-32:55,dy=target?target.y-157:-18;
  // The hit mask moves when the pet leans. A fixed proximity zone avoids a
  // retreat/re-enter feedback loop when the pointer stops on the cap rim.
  const near=target?edgeEase((135-Math.hypot(dx,dy))/90):0;
  if(animate&&!busy&&!protectedArea&&!wave&&near>.07&&this.curiosity>.28&&ms>=this.hideUntil)this.hideUntil=ms+720;
  if(busy||hover||near||protectedArea||wave||!animate)this.rest=ms;
  const idle=(ms-this.rest)%145000;
  const nap=(sleeping&&!busy&&!hover&&!near&&!protectedArea&&!wave)||idle>=90000&&idle<116000;
  const climb=(idle-38000)/6000;
  const moving=!nap&&climb>0&&climb<1;
  const phase=Math.sin(Math.PI*climb);
  const step=moving?Math.sin(climb*Math.PI*8)*phase:0;
  const ease=1-Math.exp(-dt/.14);
  const intent=busy||!target?0:this.intent*edgeEase((this.intentUntil-ms)/300);
  const back=animate&&!protectedArea&&!wave?(ms<this.hideUntil?97:near*(11-40*intent)):0;
  this.retreat+=(back-this.retreat)*(1-Math.exp(-dt/(back>this.retreat ? .16 : .29)));
  const lift=moving?phase*phase*54+step*4:0;
  this.rise+=(lift-this.rise)*(1-Math.exp(-dt/.24));
  this.steps+=(step-this.steps)*ease;
  this.nod+=(Number(nap)-this.nod)*(1-Math.exp(-dt/(nap ? .55 : .19)));
  if(this.nod<.001)this.nod=0;
  const peek=animate&&!nap&&!wave&&!protectedArea&&!busy&&!near?
   Math.pow(Math.max(0,Math.sin((ms-this.rest)*.00032)),18):0;
  this.curiosity+=(peek-this.curiosity)*(1-Math.exp(-dt/.23));
  const k=5/Math.max(40,Math.hypot(dx,dy));
  const eyeX=(dx*.84+dy*.54)*k,eyeY=(dy*.84-dx*.54)*k;
  this.eyeX+=(eyeX-this.eyeX)*ease;
  this.eyeY+=(eyeY-this.eyeY)*ease;
  this.fast=!!(wave||moving||Math.abs(this.retreat-back)>1||
    Math.abs(this.rise-lift)>1||Math.abs(this.nod-Number(nap))>.03||
    Math.abs(this.eyeX-eyeX)+Math.abs(this.eyeY-eyeY)>.5);
  return {wave,swing:wave&&Number.isFinite(elapsed)?Math.sin(elapsed*.009)*wave:0,
   step:this.steps,nap:this.nod,peek:this.curiosity};

 }
}

function drawEdgeClock(g,x,t){
 g.save();g.translate(x,85);
 g.beginPath();g.arc(0,0,36,0,2*Math.PI);
 g.fillStyle='#496952';g.fill();g.lineWidth=5;g.strokeStyle='#fff1cc';g.stroke();
 const phase=t%3.2/3.2,fill=Math.min(1,phase/.8);
 g.rotate(Math.PI*Math.max(0,(phase-.8)*5));
 g.strokeStyle='#fff6dd';g.lineWidth=4;g.lineJoin=g.lineCap='round';
 g.beginPath();g.moveTo(-15,-21);g.lineTo(15,-21);g.lineTo(-15,21);g.lineTo(15,21);g.closePath();g.stroke();
 g.fillStyle='#ffce69';g.beginPath();g.moveTo(0,0);
 g.lineTo(-10*(1-fill),-15*(1-fill));g.lineTo(10*(1-fill),-15*(1-fill));g.fill();
 g.beginPath();g.moveTo(-10,17);g.lineTo(0,17-fill*13);g.lineTo(10,17);g.fill();
 g.restore()
}

// Pivot the sealed letter around the existing mitten on the sprite.
function waveLetter(g,wave,swing){
 g.save();g.translate(40,-179);g.rotate(-.38+.29*swing);g.scale(wave,wave);
 g.strokeStyle='#753c21';g.lineWidth=5;g.lineJoin='round';
 g.translate(43,-12);
 g.fillStyle='#fff4d8';g.beginPath();g.roundRect(-51,-33,102,66,6);g.fill();g.stroke();
 g.lineWidth=3;g.beginPath();g.moveTo(-49,-29);g.lineTo(0,5);g.lineTo(49,-29);g.stroke();
 g.fillStyle='#d75a38';g.beginPath();g.arc(0,4,10,0,2*Math.PI);g.fill();g.stroke();
 g.fillStyle='#ffedc5';g.beginPath();g.ellipse(-43,12,17,14,-.3,0,Math.PI*2);g.fill();g.stroke();
 g.restore()
}
