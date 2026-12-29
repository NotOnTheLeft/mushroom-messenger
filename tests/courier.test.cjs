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


test('one whole-body stride with a single takeoff and a cushioned landing',()=>{
 for(const mode of [1,2]){
  const route=new CourierMotion();
  route.sample(0,'working',mode);
  for(const [start,length,phase,sign] of [[300,780,'working',1],[2500,740,'delivered',-1]]){
   const at=t=>route.sample(t,phase,mode);
   if(sign<0)at(2000);
   let prev=at(start),takeoffs=0,landings=0;
   const poses=[prev.sprite],speeds=[];
   for(let i=1;i<=60;i++){
    const frame=at(start+length*i/60);
    const speed=(frame.x-prev.x)*sign;
    assert.ok(speed>0&&speed<3.1,'continuous travel without a mid-step stop');
    speeds.push(speed);
    assert.equal(frame.run,undefined);
    assert.ok(frame.lift>=0&&frame.lift<=30);
    if(!prev.lift&&frame.lift)takeoffs++;
    if(prev.lift&&!frame.lift)landings++;
    if(frame.sprite!==prev.sprite)poses.push(frame.sprite);
    if(frame.sprite===19||frame.sprite===22)assert.ok(frame.lift>0&&frame.flip);
    if(i===8||i===49)assert.ok(frame.squash<.98);
    if(i===29)assert.ok(frame.lift>20&&frame.angle*sign>0);
    prev=frame
   }
   assert.deepEqual(poses,sign>0?[18,20,19,20,21]:[23,22,23,2]);
   assert.equal(takeoffs,1);assert.equal(landings,1);
   assert.ok(speeds[0]<speeds[10]&&speeds[59]<speeds[50]);
   assert.equal(prev.x,sign>0?(mode===1?118:72):0);
   assert.equal(prev.lift,0)
  }
 }
});
test('no running in work mode, even during delivery',()=>{
 const route=new CourierMotion();
 for(let i=0;i<4000;i+=16){
  const v=route.sample(i,i<2000?'working':'delivered',0);
  assert.equal(Math.abs(v.x),0);assert.equal(v.run,undefined)
 }
});
test('a reply during a run picks up where the messenger is standing',()=>{
 const route=new CourierMotion();
 route.sample(0,'working',1);
 const moving=route.sample(760,'working',1);
 const collecting=route.sample(761,'delivered',1,'quick');
 assert.equal(collecting.x,moving.x);
 assert.equal(collecting.size,moving.size);
 assert.ok(moving.lift>0);
 assert.equal(collecting.y,moving.y);
 assert.equal(route.sample(901,'delivered',1,'quick').lift,0);
 const halfway=route.sample(1631,'delivered',1,'quick');
 assert.ok(halfway.x>0&&halfway.x<moving.x);
 assert.equal(halfway.sprite,22);
 assert.equal(route.sample(2161,'delivered',1,'quick').x,0)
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
  for(const [t,id] of [[0,14],[350,18],[500,20],[650,19],[840,20],[980,21],[1700,21],[2500,18],[3400,0]]){
   const v=route.sample(t,'working',mode);assert.equal(v.sprite,id);
   if(id>=18)assert.equal(v.flip,true)
  }
  for(const [t,id] of [[4000,21],[4300,18],[4530,23],[4820,22],[4990,23],[5600,2],[5800,5]]){
   const v=route.sample(t,'delivered',mode,'reply');assert.equal(v.sprite,id);
   assert.equal(v.flip,id===21||id===22||id===23)
  }
 }
});
