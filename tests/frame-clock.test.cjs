'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../src/eco.js'),'utf8');

function clock(hz){
 let now=1000,pending=[],power,alert,delay=null;
 const frames=[],events={};
 const eco=vm.runInNewContext(source+'\nEco',{
  performance:{now:()=>now},
  requestAnimationFrame(fn){return pending.push(fn)},
  setTimeout(fn,ms){delay={fn,at:now+ms};return 1},
  clearTimeout(){delay=null},
  natureAudio:{stopAll(){}},
  document:{hidden:false,addEventListener(){}},
  window:{
   __TAURI__:{event:{listen(name,fn){if(name==='town-power')power=fn}}},
   messenger:{onAlert(fn){alert=fn}},
   addEventListener(name,fn){events[name]=fn}
  }
 });
 function pet(ms){frames.push(['pet',ms]);eco.schedule(pet,60)}
 function farm(ms){frames.push(['farm',ms]);eco.schedule(farm,30,true)}
 eco.schedule(pet,60);
 eco.schedule(farm,30,true);
 return {
  power:(idle,quiet=false)=>power({payload:{idle,quiet}}),
  alert:()=>alert(),
  skip:ms=>{now+=ms},
  sample(count=hz,input=false){
   frames.length=0;
   for(let i=0;i<count;i++){
    if(input)events.pointerdown();
    if(delay&&delay.at<=now){const {fn}=delay;delay=null;fn()}
    assert.ok(pending.length<=1,'multiple display callbacks');
    for(const fn of pending.splice(0))fn(now);
    now+=1000/hz
   }
   return frames.slice()
  }
 }
}

for(const hz of [60,90,120,144]){
 test('shared animation clock at '+hz+' Hz',()=>{
  const sample=clock(hz).sample(2*hz);
  assert.equal(sample.filter(([name])=>name==='pet').length,120);
  assert.equal(sample.filter(([name])=>name==='farm').length,60);
  sample.forEach(([name,ms],i)=>{
   if(name==='farm')assert.deepEqual(sample[i+1],['pet',ms])
  })
 })
}
test('one frame on resume, no catch-up loop or extra renders under repeated input',()=>{
 const c=clock(120);
 c.sample();
 c.skip(920);
 assert.deepEqual(c.sample(1).map(([name])=>name),['farm','pet']);
 assert.equal(c.sample(120,true).filter(([name])=>name==='pet').length,60)
});
test('idle and quiet throttle both layers, then wake immediately',()=>{
 const c=clock(120);
 c.power(true);
 assert.equal(c.sample().length,16);
 c.skip(120000);
 assert.equal(c.sample().length,6);
 c.alert();
 assert.equal(c.sample(1).length,2);
 c.power(true,true);
 c.alert();
 assert.ok(c.sample(120,true).length<=2);
 c.power(false);
 assert.equal(c.sample().length,90)
});
