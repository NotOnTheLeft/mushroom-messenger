'use strict';
// Idle sequences use the pet's monotonic animation clock. They never write farm state.
const weatherDurations={rain:4800,snow:5700,heat:5800,wind:4900,storm:6800,rainbow:7600};
const weatherClamp=x=>Math.max(0,Math.min(1,x));
const weatherEase=x=>{const u=weatherClamp(x);return u*u*(3-2*u)};
class WeatherMotion{
 constructor(){
  this.scene=null;this.climate='';this.snowStart=null;this.latestRainbow=null;this.next=0;
 }
 preview(effect,ms){
  if(!Object.hasOwn(weatherDurations,effect))return false;
  this.scene={effect,start:ms,preview:true};
  this.next=ms+90000;
  return true
 }
 cancel(){this.scene=null}
 sample(ms,weather,allowed,ready,frequency){
  const current=weather?.current;
  const effect=current?.storm?'storm':current?.kind===2?'snow':current?.kind===1?'rain':
   current?.windy?'wind':current?.hot?'heat':'';
  const climate=(weather?.city||'')+'/'+effect;
  if(this.climate!==climate){
   this.climate=climate;
   if(!this.scene?.preview){this.cancel();this.next=ms+(effect==='snow'?35000:6000)}
   this.snowStart=effect==='snow'?ms:null;
  }
  const rainbow=current?.afterRain&&current.at!==this.latestRainbow&&Date.now()-current.at<180000;
  if(!allowed){this.cancel();return null}
  if(!this.scene&&ready&&(rainbow||effect&&ms>=this.next)){
   if(rainbow)this.latestRainbow=current.at;
   this.scene={effect:rainbow?'rainbow':effect,start:ms,preview:false};
   const rate=frequency==='quiet'?1.8:frequency==='lively'?.7:1;
   this.next=ms+(85000+Math.random()*55000)*rate
  }
  const scene=this.scene;
  if(!scene)return null;
  const age=ms-scene.start;
  if(age>=weatherDurations[scene.effect]){this.cancel();return null}
  scene.u=weatherClamp(age/weatherDurations[scene.effect]);
  scene.t=age/1000;
  if(scene.effect==='snow'&&!scene.preview&&scene.u>.63&&!scene.shaken){
   scene.shaken=true;this.snowStart=ms
  }
  return scene
 }
 snow(ms){
  const s=this.scene;
  if(s?.effect==='snow')return weatherEase(s.u/.42)*(1-weatherEase((s.u-.55)/.1));
  return this.snowStart===null?0:weatherEase((ms-this.snowStart)/32000)
 }
 static sky(scene,live){
  if(!scene)return live;
  return ({rain:1,snow:2,heat:0,storm:1,rainbow:0,wind:4})[scene.effect]
 }
 static pose(s,m,v,house){
  const {effect,u,t}=s,w=Math.sin(Math.PI*u);
  const arc=x=>4*weatherClamp(x)*(1-weatherClamp(x));
  if(effect==='rain'){
   const jump=arc((u-.16)/.2)+.68*arc((u-.47)/.18);
   const squash=arc((u-.36)/.09)+.72*arc((u-.65)/.09);
   m.sy+=jump*.025-.09*squash;m.sx+=.065*squash;
   m.y-=jump*40;m.rotation+=.043*Math.sin(t*5)*w
  }else if(effect==='snow'){
   const shake=arc((u-.42)/.34);
   m.rotation+=shake*.095*Math.sin(t*27);
   m.sy-=.04*shake;m.y-=9*arc((u-.5)/.17)
  }else if(effect==='heat'){
   m.rotation+=w*(.032+.035*Math.sin(t*3));m.sy-=.035*w;
   if(u>.56&&u<.88){v.sprite=26;m.rotation+=.058*Math.sin(t*11)*Math.sin((u-.56)/.32*Math.PI)}
  }else if(effect==='wind'){
   m.rotation+=w*(.105+.044*Math.sin(9*t));m.sy-=.062*w;
   m.x+=9*w*Math.sin(6*t);if(u>.1&&u<.93)v.sprite=26
  }else if(effect==='storm'){
   m.y-=34*arc((u-.08)/.095);
   m.rotation+=.058*Math.sin(t*30)*arc((u-.04)/.22);
   if(house&&u>=.22&&u<.88){
    if(u<.45)courierSteps(v,(u-.22)/.23,0,340,1,.23,false,3);
    else if(u<.64){v.x=340;v.size=.23;v.sprite=21}
    else courierSteps(v,(u-.64)/.24,340,0,.23,1,false,3);
    v.y-=22*weatherClamp(v.x/340);
    v.shelter=weatherEase((u-.422)/.04)*weatherEase((.663-u)/.04);
   }else if(!house){
    m.sy-=.19*w;m.sx+=.055*w;m.rotation-=.065*w
   }
  }else if(effect==='rainbow'){
   m.rotation-=.069*w;m.y-=10*w
  }
 }
}
if(typeof module==='object')module.exports={WeatherMotion};

const WeatherArt=(()=>{
 const tau=Math.PI*2;
 function path(g,color,width=4,stroke='#733c24'){
  if(color){g.fillStyle=color;g.fill()}
  if(width){g.lineWidth=width;g.strokeStyle=stroke;g.lineJoin=g.lineCap='round';g.stroke()}
 }
 function oval(g,x,y,rx,ry,fill,angle=0,stroke=0,ink){
  g.beginPath();g.ellipse(x,y,rx,ry,angle,0,tau);path(g,fill,stroke,ink)
 }
 function drop(g,x,y,size,color){
  g.save();g.translate(x,y);g.scale(size,size);g.beginPath();
  g.moveTo(0,-19);g.bezierCurveTo(26,12,2,24,-8,12);g.quadraticCurveTo(-17,3,0,-19);
  path(g,color,2.5,'#527a82');oval(g,-4,5,2.4,4,'#fcffff');g.restore()
 }
 function ground(g,s){
  if(!s||s.effect!=='rain')return;
  g.save();g.translate(260,563);g.globalAlpha=.88*weatherEase(s.u/.12)*weatherEase((1-s.u)/.2);
  oval(g,0,0,147,24,'#86c9ce',0,4,'#537e82');
  oval(g,8,1,119,14,'#96dce4');oval(g,-86,5,30,3,'#e4ffff');oval(g,85,-7,22,3,'#ebfff5');
  for(const time of [.36,.65]){
   const f=(s.u-time)/.21;
   if(f<0||f>1)continue;
   g.save();g.globalAlpha*=1-f;
   oval(g,0,0,70+95*f,12+16*f,null,0,5,'#e3ffff');
   for(const dir of [-1,1])for(let j=0;j<5;j++){
    const h=43+(j*31)%67;
    oval(g,dir*(74+f*(55+j*21)),-4*h*f*(1-f),5,10,'#e2ffff',dir*(1-2*f)*.7,2,'#6aaeb6')
   }
   g.restore()
  }
  g.restore()
 }
 function rainbow(g,s){
  const colors=['#f57565','#f69d49','#ffdc62','#75be82','#66b8cf','#a995d9'];
  g.save();g.translate(260,278);
  g.globalAlpha=.94*weatherEase(s.u/.13)*weatherEase((1-s.u)/.27);
  const end=Math.PI*(1+weatherEase(s.u/.46));
  colors.forEach((color,i)=>{
   g.beginPath();g.arc(0,0,227-i*10,Math.PI,end);
   path(g,null,12,color)
  });
  for(const side of [-1,1]){
   if(side===1&&s.u<.37)continue;
   for(let j=0;j<3;j++)oval(g,side*(196+j*16),-9-(j===1?10:0),22,16,'#fff9e8')
  }
  for(let i=0;i<7;i++){
   const a=(1.12+i*.13)*Math.PI;if(a>end)continue;
   const r=9+6*Math.cos(4*s.t+i);
   g.save();g.translate(244*Math.cos(a),244*Math.sin(a));g.beginPath();
   g.moveTo(-r,0);g.lineTo(r,0);g.moveTo(0,-r);g.lineTo(0,r);path(g,null,5,'#fff3ac');g.restore()
  }
  g.restore()
 }
 function sky(g,s){
  if(!s)return;
  if(s.effect==='rainbow')return rainbow(g,s);
  const wind=s.effect==='wind',storm=s.effect==='storm';
  if(!wind&&!storm&&s.effect!=='rain')return;
  g.save();g.globalAlpha=weatherEase(s.u/.09)*weatherEase((1-s.u)/.19);
  if(storm&&s.u<.23){
   // A small local bolt, with no full-screen flash or sound.
   g.save();g.translate(70,104);g.rotate(-.16);g.globalAlpha*=Math.sin(Math.PI*s.u/.23);
   g.beginPath();g.moveTo(8,-64);g.lineTo(-41,12);g.lineTo(-5,11);g.lineTo(-11,65);
   g.lineTo(43,-18);g.lineTo(10,-18);g.lineTo(33,-64);g.closePath();path(g,'#ffde65',5,'#87532d');g.restore()
  }
  for(let j=0;j<(wind?9:storm?32:16);j++){
   const f=(j*.618+s.t*(wind?.52:storm?1.25:.91))%1;
   const x=wind?-19+f*558:(j*127%476)+76-f*72;
   const y=wind?88+j*44+Math.sin(f*8+j)*35:40+f*498;
   g.save();g.translate(x,y);g.globalAlpha*=Math.sin(f*Math.PI);
   if(wind){
    g.beginPath();g.moveTo(-80,8);g.quadraticCurveTo(-38,-8,-6,1);path(g,null,4,'#e4f6dc');
    g.rotate(j+f*8);g.beginPath();g.moveTo(-16,0);g.quadraticCurveTo(1,-19,16,0);
    g.quadraticCurveTo(0,19,-16,0);path(g,j%2?'#daa64c':'#a7c061',2,'#79612a')
   }else{
    g.beginPath();g.moveTo(0,0);g.lineTo(-4,storm?23:15);path(g,null,4,'#abddea')
   }
   g.restore()
  }
  g.restore()
 }
 function snow(g,depth,s){
  if(depth>.01){
   g.save();g.translate(0,-403);g.scale(.5+.5*depth,depth);
   g.beginPath();g.moveTo(-82,26);g.bezierCurveTo(-49,-25,-15,-40,21,-24);
   g.quadraticCurveTo(54,-26,75,14);g.quadraticCurveTo(72,31,53,19);
   g.quadraticCurveTo(39,38,26,15);g.quadraticCurveTo(14,7,1,18);
   g.quadraticCurveTo(-25,43,-36,20);g.quadraticCurveTo(-70,48,-82,26);
   const frost=g.createLinearGradient(0,-26,0,32);
   frost.addColorStop(0,'#fffef4');frost.addColorStop(.6,'#f7ffff');frost.addColorStop(1,'#acdbe6');
   path(g,frost,3,'#759ca6');oval(g,-26,-8,19,5,'#fffdf6',-.38);g.restore()
  }
  if(s?.effect!=='snow')return;
  for(let i=0;i<20;i++){
   const f=(s.u-.53-i%4*.018)/.37;
   if(f<=0||f>=1)continue;
   g.save();g.globalAlpha=1-f*f;
   oval(g,(i%2?1:-1)*(28+(150+i%5*36)*f),-418-f*(175+i%7*35)+530*f*f,4+i%6,5+i%5,'#f7ffff',0,1.5,'#b6d7e0');
   g.restore()
  }
 }
 function heat(g,s){
  const {u,t}=s;
  if(u>.56&&u<.88){
   const wave=Math.sin(11*t);
   g.save();g.translate(76+wave*6,-231+3*Math.cos(11*t));g.rotate(.3+wave*.075);
   g.beginPath();g.roundRect(-24,-23,53,48,10);path(g,'#fff0c3',3);
   g.beginPath();g.moveTo(-16,-20);g.lineTo(-16,22);g.moveTo(-10,-20);g.lineTo(-10,22);
   path(g,null,3,'#6aab88');
   for(let j=0;j<4;j++)oval(g,14,9*j-13,3,2,'#d9bc82');
   g.restore();return
  }
  const fade=weatherEase(u/.1)*weatherEase((.56-u)/.09);
  if(fade<=0)return;
  g.save();g.globalAlpha*=fade;
  g.save();g.translate(-43,-160);g.rotate(-1.07+Math.sin(t*10)*.28);
  g.beginPath();g.moveTo(0,9);g.lineTo(0,-59);path(g,null,12,'#63351c');path(g,null,6,'#d79840');
  const paper=g.createRadialGradient(0,-21,8,0,-21,102);
  paper.addColorStop(0,'#daa257');paper.addColorStop(.65,'#fff3bf');paper.addColorStop(1,'#f9c56e');
  for(let j=0;j<8;j++){
   const a=-2.54+j*.245;
   g.beginPath();g.moveTo(0,-21);g.arc(0,-21,98,a,a+.25);g.closePath();
   path(g,j%2?paper:'#f4cc84',2,'#ba8041')
  }
  g.beginPath();g.moveTo(0,-21);g.arc(0,-21,98,-2.54,-.575);g.closePath();path(g,null,4);
  g.beginPath();g.arc(0,-21,85,-2.54,-.575);path(g,null,9,'#d47454');g.restore();
  drop(g,96,-272+(t*45)%47,.72,'#a3e3e4');g.restore()
 }
 return {sky,ground,snow,heat}
})();

// Crossfade the previous and new precipitation without changing the live forecast.
class WeatherBlend{
 layers(kind,ms){
  if(this.current!==kind){
   this.previous=this.current;this.current=kind;this.since=ms;
  }
  const u=this.previous==null?1:weatherClamp((ms-this.since)/1400);
  if(u>=1){this.previous=null;return [[kind,1]]}
  const a=u*u*(3-2*u);
  return [[this.previous,1-a],[kind,a]]
 }
}
