'use strict';
// Coordinates here use the 760 x 300 desktop field. Never mutate farm state.
class FarmSocial{
 static bedX(mode,i){return mode===1?206+72*i:34+54*i}
 constructor(random=Math.random){
  this.random=random;this.nextPair=0;this.nextVisit=0;this.event=null
 }
 sample(now,s,allow,free,rate=1){
  const live=i=>i>=0&&i<5&&s.beds[i]>=0&&i!==s.trip[0];
  if(!allow||!s.mode){this.event=null;this.nextPair=0;return null}
  if(!this.nextPair)this.nextPair=now+rate*(9000+this.random()*7000);
  if(!this.nextVisit)this.nextVisit=now+rate*(90000+this.random()*60000);
  const e=this.event;
  if(e){
   const age=now-e.start;
   if(s.mode!==e.mode||!live(e.i)||s.beds[e.i]!==e.kind||
     (e.visit&&s.beds[e.i+(e.left?-1:1)]>=0)||
     (e.visit?!free||age>=5400:!live(e.i+1)||s.beds[e.i+1]!==e.next||age>=2350)){
    this.event=null;return null
   }
   return {...e,age}
  }
  const visit=now>=this.nextVisit&&free;
  if(!visit&&now<this.nextPair)return null;
  const choices=[0,1,2,3,4].filter(i=>live(i)&&(visit||live(i+1)));
  if(visit)this.nextVisit=now+rate*(180000+this.random()*120000);
  else this.nextPair=now+rate*(24000+this.random()*18000);
  if(!choices.length)return null;
  // Approach from a gap or the open edge, never from the mailbox or a neighbor.
  const spots=[];
  for(const i of choices){
   if(!visit){spots.push({i});continue}
   if(s.beds[i-1]===-1)spots.push({i,left:true});
   if(i===4||s.beds[i+1]===-1)spots.push({i,left:false})
  }
  if(!spots.length)return null;
  const {i,left}=spots[Math.floor(this.random()*spots.length)];
  this.event={i,left,visit,start:now,mode:s.mode,kind:s.beds[i],next:s.beds[i+1]};
  return {...this.event,age:0}
 }
 static bed(e,i){
  const pulse=(t,len)=>t>0&&t<len?Math.sin(Math.PI*t/len):0;
  if(!e||i!==e.i&&(e.visit||i!==e.i+1))return {jump:0,lean:0};
  if(e.visit)return {jump:11*pulse(e.age-2920,430),lean:(e.left?-.13:.13)*pulse(e.age-2500,580)};
  const t=e.age-(i===e.i?0:420);
  return {jump:13*pulse(t,470)+6*pulse(e.age-1040,380),lean:(i===e.i?1:-1)*.18*pulse(t,1050)}
 }
 static courier(e,home,height){
  const t=e.age,out=t<1600,back=t>=3800;
  const f=Math.max(0,Math.min(1,(back?5400-t:t)/1600)),u=f*f*(3-2*f);
  const target=(e.mode===1?180:0)+FarmSocial.bedX(e.mode,e.i);
  const left=e.left;
  const dest=target+(left?-1:1)*(e.mode===1?34:46);
  const x=home+(dest-home)*u;
  const size=1-(e.mode===1 && e.i===4 && !left ? .5 : .32)*u;
  const clearance=e.mode===1?Math.max(0,1-Math.abs(x-298)/115):0;
  const feet=277+(265-height+23-277)*u;
  const pace=Math.sin(t*Math.PI/235);
  let sprite,flip;
  if(out||back){
   sprite=f<.11?18:Math.abs(pace)>.69?19:20;flip=back?dest<home:dest>home
  }else{
   sprite=t<2080||t>3450?27:t<2480||t>2920?28:29;flip=left
  }
  const flight=out||back?8*Math.abs(pace)+clearance*65:0;
  const y=feet-flight;
  // Leave room for tall pins while passing the mailbox.
  return {x,y,size:Math.min(size,(y-14)/210),sprite,flip}
 }
 static perch(g,v,age){
  // The courier rides a little leaf above the beds, including at the open edge.
  g.save();g.translate(v.x,v.y-4);
  g.globalAlpha=Math.min(1,age/350,(5400-age)/350);
  g.scale(v.flip?-1:1,1);
  const wash=g.createLinearGradient(0,-7,0,9);
  wash.addColorStop(0,'#dfe986');wash.addColorStop(1,'#79973d');
  g.lineCap='round';g.strokeStyle='#6f602d';g.lineWidth=2.3;g.fillStyle=wash;
  g.beginPath();g.moveTo(-33,1);g.bezierCurveTo(-16,-10,18,-1,37,-9);
  g.bezierCurveTo(29,10,1,15,-33,1);g.fill();g.stroke();
  g.lineWidth=1.6;g.beginPath();g.moveTo(-40,0);g.quadraticCurveTo(5,8,32,-6);g.stroke();
  g.restore()
 }
 static heart(g,e,height){
  const f=(e.age-(e.visit?2780:870))/1300;
  if(f<=0||f>=1)return;
  const x=FarmSocial.bedX(e.mode,e.i)+(e.visit?(e.left?-19:19):e.mode===1?36:27);
  g.save();g.translate(x,256-height-39*f);g.globalAlpha=Math.min(1,f*6,(1-f)*4);
  g.scale(1+.12*Math.sin(f*12),1+.12*Math.sin(f*12));
  g.beginPath();g.moveTo(0,9);g.bezierCurveTo(-24,-6,-7,-17,0,-7);g.bezierCurveTo(7,-17,24,-6,0,9);
  g.fillStyle='#ed7466';g.strokeStyle='#fff4cf';g.lineWidth=2.5;g.fill();g.stroke();g.restore()
 }
}
if(typeof module==='object')module.exports={FarmSocial};
