const {test}=require('node:test'),assert=require('node:assert/strict');
const {FarmSocial}=require('../src/farm-social');
function setup(mode=1){
 const s={mode,beds:[-1,2,3,4,-1],trip:[1]},f=new FarmSocial(()=>0);
 f.sample(1,s,true,true);
 return {f,s}
}
test('only adjacent living neighbors greet and respond, without changing progress',()=>{
 const {f,s}=setup(),before=structuredClone(s);
 const e=f.sample(9500,s,true,true);
 assert.equal(e.i,2);assert.equal(e.visit,false);
 assert.ok(FarmSocial.bed({...e,age:230},2).jump>10);
 assert.ok(FarmSocial.bed({...e,age:650},3).jump>10);
 assert.deepEqual(before,s);s.beds[3]=-1;
 assert.equal(f.sample(10600,s,true,true),null)
});
test('work mode, dragging and empty beds suppress interaction',()=>{
 for(const mode of [0,1,2]){
  const {f,s}=setup(mode);
  if(!mode)assert.equal(f.sample(25000,s,true,true),null);
  assert.equal(f.sample(25050,s,false,true),null);
  s.beds.fill(-1);f.sample(26000,s,true,true);assert.equal(f.sample(55000,s,true,true),null)
 }
});
test('courier visits only during idle, aborts on harvest or incoming mail',()=>{
 const {f,s}=setup();f.nextPair=Infinity;f.nextVisit=23000;
 assert.equal(f.sample(24000,s,true,false),null);
 const v=f.sample(25000,s,true,true);assert.ok(v.visit);assert.equal(v.i,3);
 assert.equal(f.sample(26000,s,false,true),null);
 f.nextVisit=1;f.sample(27000,s,true,true);s.beds[3]=-1;assert.equal(f.sample(27500,s,true,true),null)
});
test('visit routes stay on screen, clear tall hats and return home',()=>{
 for(const mode of [1,2])for(let i=0;i<5;i++)for(const h of [49,55,73]){
  const home=mode===1?140:395;
  for(let age=0;age<=5400;age+=20){
   const v=FarmSocial.courier({mode,i,age},home,h);
   assert.ok(v.y-210*v.size>=13.99&&v.y<=277);
   assert.ok(v.x-100*v.size>=0&&v.x+100*v.size<=760);
   if(!age||age===5400)assert.equal(v.x,home)
  }
 }
});

test('visits ride the leaf in both directions and land without a jump',()=>{
 for(const mode of [1,2])for(const i of [0,4]){
  const at=age=>FarmSocial.courier({mode,i,age,left:true},mode===1?140:395,55);
  for(const t of [1,800,1599,3800,4600,5399]){
   assert.equal(at(t).sprite,27);
   assert.equal(at(t).run,undefined)
  }
  assert.notEqual(at(800).flip,at(4600).flip);
  for(const edge of [1600,3800]){
   assert.ok(Math.abs(at(edge-1).y-at(edge+1).y)<.1);
   assert.ok(Math.abs(at(edge-1).x-at(edge+1).x)<.1)
  }
 }
});

test('full beds leave feet on the open edge, away from the mailbox',()=>{
 for(const mode of [1,2]){
  const {f,s}=setup(mode);s.beds.fill(2);s.trip[0]=-1;f.nextVisit=23000;
  const e=f.sample(24000,s,true,true);
  assert.equal(e.i,4);assert.equal(e.left,false)
 }
});

test('courier visits are rare and interruptions do not shorten the cooldown',()=>{
 for(const rate of [.65,1,1.8])for(const r of [0,.999]){
  const {s}=setup(), f=new FarmSocial(()=>r);
  f.sample(1,s,true,true,rate);
  const first=1+rate*(90000+r*60000);
  assert.equal(f.nextVisit,first);
  assert.ok(f.sample(first,s,true,true,rate).visit);
  const next=first+rate*(180000+r*120000);
  f.sample(first+1000,s,false,true,rate);
  f.sample(first+2000,s,true,true,rate);
  assert.equal(f.nextVisit,next);
  assert.ok(f.sample(next,s,true,true,rate).visit);
 }
});
