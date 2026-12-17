const {test}=require('node:test'),assert=require('node:assert/strict');
const {PetFeedback}=require('../src/pet-feedback');
test('look follows nearby points, ignores distant points and eases back on exit',()=>{
 const f=new PetFeedback();
 f.point({x:120,y:234});
 let v;
 for(let i=0;i<=400;i+=20)v=f.sample(i,{look:true});
 assert.ok(v.eyeX<-5&&v.eyeX>=-8&&v.eyeY<0);
 f.point({inside:false});
 assert.ok(f.sample(420,{look:true}).eyeX<0);
 for(let i=440;i<=1000;i+=20)v=f.sample(i,{look:true});
 assert.ok(Math.abs(v.eyeX)<.01);
 f.point({x:800,y:320});assert.ok(Math.abs(f.sample(1020,{look:true}).eyeX)<.01)
});
test('kick, drop, compress and straighten then stop, cancel for mail',()=>{
 const f=new PetFeedback(),lift=t=>f.sample(t,{lifted:true});
 assert.equal(lift(0).sprite,24);assert.equal(lift(200).sprite,25);
 assert.ok(f.sample(230).lift>30);assert.ok(f.sample(405).sy<1);
 assert.equal(f.sample(700).sprite,26);assert.equal(f.sample(1400).sprite,undefined);
 lift(1500);assert.equal(f.sample(1750,{allowLift:false,lifted:true}).sprite,undefined);
 assert.equal(f.sample(1810).sprite,undefined)
});
test('pin rotates within bounds then settles at different render rates',()=>{
 for(const dt of [16,33,100]){
  const f=new PetFeedback();let v,peak=0;
  for(let t=0;t<2500;t+=dt){
   v=f.sample(t,{tilt:t<500?-.17:0,altitude:t<500?15:0});
   peak=Math.max(peak,v.hat);assert.ok(Math.abs(v.hat)<=.35)
  }
  assert.ok(peak>.18&&Math.abs(v.hat)<.001);assert.equal(v.active,false)
 }
});
