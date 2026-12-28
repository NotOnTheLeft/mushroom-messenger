const {test}=require('node:test'),assert=require('node:assert/strict');
const {CourierMotion}=require('../src/courier');
const {IdleMotion}=require('../src/idle-motion');
test('courier departs once, waits by the right landmark and delivers from that location',()=>{
 for(const mode of [0,1,2]){
  const route=new CourierMotion();
  const working=ms=>route.sample(ms,'working',mode);
  assert.equal(working(0).stage,'depart');
  assert.equal(working(900).stage,'walk');
  const waiting=working(3000);
  assert.equal(waiting.stage,'wait');
  assert.equal(waiting.x,[0,118,72][mode]);
  assert.equal(working(7200).watch,true);
  const arrive=ms=>route.sample(ms,'delivered',mode,'a');
  assert.equal(arrive(8200).x,waiting.x);
  assert.equal(arrive(8400).stage,'collect');
  assert.equal(arrive(9050).stage,'return');
  assert.equal(Math.abs(arrive(9800).x),0);
  assert.equal(arrive(9800).sprite,2);
  assert.equal(arrive(11300).sprite,5);
  assert.equal(route.sample(11500,'delivered',mode,'b').stage,'collect');
  assert.equal(route.sample(11501,'waiting',mode).sprite,3);
  assert.equal(route.sample(11502,'error',mode).sprite,4);
  assert.equal(route.sample(11503,'working',mode,null,true).stage,'focus');
  assert.equal(route.sample(11504,'idle',mode).x,0)
 }
});
test('airplane stays inside the original preview width with spare room',()=>{
 const m=new IdleMotion();m.begin('airplane',0);
 for(let t=0;t<6500;t+=25){
  const pose=m.update(t,true);
  assert.ok(Math.abs(pose.x)+220*(1+Math.abs(pose.rotation)+.03)<260)
 }
});


test('two planted landings, directional hops and a stationary work mode',()=>{
 for(const mode of [0,1,2]){
  const route=new CourierMotion(),go=t=>route.sample(t,'working',mode);
  go(0);
  const dir=1;
  for(const [start,step,move,sign] of [[480,560,go,dir],[2500,525,t=>route.sample(t,'delivered',mode,'letter'),-dir]]){
   if(start===2500){go(1700);move(2000)}
   for(let i=0;i<2;i++){
    const t=start+i*step,a=move(t),bend=move(t+step*.09),air=move(t+step*.5),land=move(t+step*.9);
    assert.equal(a.x,bend.x);
    if(!mode){assert.equal(Math.abs(air.x),0);assert.equal(air.y,0);continue}
    assert.ok(bend.squash<1&&air.y<0&&land.y===0);
    assert.ok((air.x-a.x)*sign>0&&(land.x-air.x)*sign>0&&air.angle*sign>0);
    assert.equal(air.flip,true)
   }
  }
 }
});
test('two knocks, no extra pair at alert expiry, repeat only after 30 seconds',()=>{
 const route=new CourierMotion(),wait=t=>route.sample(t,'waiting',1,t<6000?'approval':null);
 let rings=0,active=false;
 for(let t=0;t<30000;t+=10){
  const hit=wait(t).ripple!=null;
  if(hit&&!active)rings++;
  active=hit
 }
 assert.equal(rings,2);assert.equal(wait(30575).ripple,0);
 assert.equal(route.sample(30580,'idle',1).ripple,undefined);
 assert.equal(route.sample(30600,'waiting',1,'new').t,0)
});
test('long tasks unpack a stool at 90 seconds, sit, and leave immediately on a response',()=>{
 for(const mode of [0,1,2]){
  const route=new CourierMotion(),working=t=>route.sample(t,'working',mode);
  working(0);assert.equal(working(89999).stage,'wait');
  assert.equal(working(90420).sprite,16);
  const seated=working(91000);assert.equal(seated.sprite,17);assert.equal(seated.watch,false);
  const reply=route.sample(92000,'delivered',mode,'reply');
  assert.equal(reply.stage,'collect');assert.equal(reply.x,seated.x);
  assert.equal(route.sample(93000,'working',mode).stage,'depart');
  assert.equal(route.sample(190000,'working',mode,null,true).stage,'focus')
 }
});
test('turn, empty-handed profile, back view and return profile track both destinations',()=>{
 for(const mode of [1,2]){
  const route=new CourierMotion();
  for(const [t,id] of [[0,14],[550,18],[760,19],[980,20],[1700,21],[3000,18],[3400,0]]){
   const v=route.sample(t,'working',mode);assert.equal(v.sprite,id);
   if(id>=18)assert.equal(v.flip,true)
  }
  for(const [t,id] of [[4000,21],[4300,18],[4530,23],[4760,22],[5600,2],[6500,5]]){
   const v=route.sample(t,'delivered',mode,'reply');assert.equal(v.sprite,id);
   if(id>=18)assert.equal(v.flip,true)
  }
 }
});
