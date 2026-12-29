'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('./browser-runtime.cjs');
const Town=require('../src/town');
const {AutoEdge}=require('../src/edge-motion');
const auto=new AutoEdge(0);
assert.equal(auto.reason(299999),null);
assert.equal(auto.reason(300000),'idle');
auto.reset(0,60000);
for(let time=0;time<69000;time+=1000)auto.activity(time);
assert.equal(auto.reason(69000),null);
auto.activity(69000);
assert.equal(auto.reason(69000),'work');
assert.equal(auto.reason(83000),null);
auto.reset(0);
for(let i=0;i<5;i++){
 auto.pointer(i*500,true,100,130);
 auto.pointer(i*500+200,false,103,135);
}
assert.equal(auto.reason(3000),null);
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:480,height:190},deviceScaleFactor:2});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  await page.addInitScript(town=>{
   const sample={pose:'idle',preferences:{sound:false,idleMotion:true,autoDock:false},unread:0,letters:[],companion:{town,focus:{phase:'idle'},leaves:40}};
   window.deliver=()=>{
    sample.letters=['fresh','boxed'].map(id=>({id,title:'本轮回复结束',project:'demo',source:'codex',body:id==='fresh'?'更新完成，点击下一封查看更早的回复。':'已进入农场邮箱',read:false}));
    sample.unread=2;sample.mailboxIds=['boxed'];sample.pose='holding';
    state=MailActions.forPet(sample);
    frame(performance.now(),false);
   };
   const raf=window.requestAnimationFrame.bind(window);
   // Hold the shared clock while rendering specific poses at fixed timestamps.
   window.requestAnimationFrame=fn=>raf(function step(ms){
    if(window.freeze&&fn.name==='paint')raf(step);
    else fn(ms)
   });
   const alerts=[];window.alertPet=n=>alerts.forEach(fn=>fn(n));
   window.messenger={snapshot:async()=>structuredClone(sample),readAll:async ids=>{
    sample.letters.forEach(n=>{if(ids.includes(n.id))n.read=true});
    sample.unread=sample.letters.filter(n=>!n.read).length;
   },townLoad:async()=>({town,leaves:40}),townSave:async()=>40,
    onState:()=>{},onTown:fn=>window.mode=v=>fn({action:'mode',value:v}),onAlert:fn=>alerts.push(fn),onEdge:fn=>window.dock=fn,
    onPointer:fn=>window.track=fn,ignore:v=>window.pass=v,inbox:()=>window.opened=true,menu:()=>{},
    autoDock:async()=>{window.requests=(window.requests||0)+1;return true},undock:()=>window.undocks=(window.undocks||0)+1,
    dragStart:x=>window.anchor=x,dragEnd:()=>window.finished=true};
  },{...new Town().s,mode:1,hat:-1});
  await page.route('http://town.test/**',route=>{
   const name=new URL(route.request().url()).pathname.slice(1);
   if(!/^[a-z0-9.-]+$/i.test(name))return route.abort();
   return route.fulfill({path:path.resolve(__dirname,'../src',name)});
  });
  await page.goto('http://town.test/pet.html');
  await page.waitForFunction(()=>window.townMode===1&&state&&sheet.naturalWidth,null,{timeout:5000});
  await page.evaluate(()=>Forest.ready);
  await page.addStyleTag({content:'body{background:#c7d9d2}'});
  for(const side of [-1,1]){
   await page.evaluate(side=>dock(side),side);
   await page.waitForTimeout(800);
   const x=side<0?14:466;
   // Hold the pointer stationary at the cap. Changes to the hit mask must
   // never cause alternating hide/show cycles.
   assert.ok(await page.evaluate(()=>{
    const m=new EdgeMotion();m.point(0,78,144,false);
    const positions=[];
    for(let i=0;i<100;i++){
     m.sample(i*30,.03,true,false,false,i%2===0);
     if(i>80)positions.push(m.retreat);
    }
    return Math.max(...positions)-Math.min(...positions)<.05;
   }));
   assert.equal(await page.evaluate(()=>document.querySelector('#field').hidden),true);
   assert.equal(await page.evaluate(()=>{track({inside:true,x:760,y:520});return pass}),true);
   assert.equal(await page.evaluate(x=>{track({inside:true,x:x*1520/480,y:300});return pass},x),false);
   await page.screenshot({path:path.resolve(__dirname,'../build/peek-'+side+'.png')});
   for(const [unread,pose] of [[3,'holding'],[102,'holding'],[0,'waiting'],[0,'idle']]){
    const visible=await page.evaluate(({side,unread,pose})=>{
     const ms=performance.now();
     const body=()=>g.getImageData(0,370,canvas.width,100).data;
     Object.assign(state,{unread:0,pose:'idle'});
     frame(ms,false);
     const original=body();
     Object.assign(state,{unread,pose});
     frame(ms,false);
     const edge=side<0?-pad:520+pad;
     return [hitPoint(edge-side*70,85),hitPoint(edge,85),body().some((v,i)=>v!==original[i])];
    },{side,unread,pose});
    assert.deepEqual(visible,[!!unread||pose==='waiting',false,false]);
    if(unread===3||unread===102||pose==='waiting')await page.screenshot({
     path:path.resolve(__dirname,'../build/peek-badge-'+side+'-'+unread+'.png'),
     clip:{x:side<0?0:360,y:0,width:120,height:190}});
   }
   await page.evaluate(()=>{deliver();track({inside:true,x:peekBadge.x*2,y:peekBadge.y*2})});
   const preview=page.locator('#mailPreview');
   assert.equal(await preview.isVisible(),true);
   assert.equal(await page.locator('#mailIndex').textContent(),'1 / 2');
   await page.evaluate(side=>track({inside:true,x:side<0?230:1290,y:85}),side);
   await page.waitForTimeout(520);
   assert.equal(await preview.isVisible(),false);
   await page.mouse.move(side<0?25:455,27);
   await page.mouse.move(side<0?120:360,80,{steps:15});
   await page.waitForTimeout(400);
   assert.equal(await preview.isVisible(),true);
   await page.screenshot({path:path.resolve(__dirname,'../build/edge-mail-'+side+'.png')});
   await page.locator('#mailNext').click({timeout:1500});
   assert.equal(await page.locator('#mailBody').textContent(),'已进入农场邮箱');
   await page.locator('#mailRead').click({timeout:1500});
   assert.equal(await page.locator('#mailIndex').textContent(),'1 / 1');
   await page.locator('#mailClear').click({timeout:1500});
   assert.equal(await preview.isVisible(),false);
   assert.equal(await page.evaluate(()=>state.unread),0);
   assert.equal(await page.evaluate(()=>edgeSide),side);
   if(side<0){
    await page.mouse.click(x,95);
    assert.ok(await page.evaluate(()=>canvas.getAnimations().length>0));
    await page.evaluate(()=>Promise.all(canvas.getAnimations().map(a=>a.finished)));
    assert.equal(await page.evaluate(()=>edgeSide===0&&!window.opened&&!document.querySelector('#field').hidden),true);
   }else{
    await page.mouse.move(x,95);await page.mouse.down();await page.mouse.move(310,95,{steps:5});await page.mouse.up();
    assert.equal(await page.evaluate(()=>edgeSide===0&&window.finished&&window.anchor===140/760&&!window.opened),true);
   }
  }
  await page.mouse.move(470,180);
  await page.evaluate(()=>{window.freeze=true;dock(-1);edgeMotion.reset(0);edgeHover=false;edgeSince=0});
  for(const kind of ['climb','nap','working','delivery','hide']){
   const result=await page.evaluate(kind=>{
    const ms=100000;
    Object.assign(state,{pose:kind==='working'?'working':'idle',unread:kind==='delivery'?1:0,mailboxLetters:[]});
    edgeMotion.reset(kind==='climb'?59000:kind==='nap'?0:99000);
    if(kind==='delivery'){
     alertPet({id:'test',kind:'done'});
     if(!Number.isFinite(edgeMotion.letter))throw Error('no arrival');
     edgeMotion.letter=ms-700;
    }
    if(kind==='hide'){
     for(let i=0;i<9;i++)edgeMotion.point(99100+i*70,i%2?120:20,160,false);
    }
    for(let i=15;i>=0;i--)frame(ms-i*40,false);
    return {nap:edgeMotion.nod,rise:edgeMotion.rise,shy:edgeMotion.retreat,badge:!!peekBadge,clock:hitPoint(-pad+63,85)};
   },kind);
   if(kind==='nap')assert.ok(result.nap>.6);
   if(kind==='climb')assert.ok(result.rise>45);
   if(kind==='working')assert.ok(result.clock&&!result.badge);
   if(kind==='delivery')assert.ok(result.badge);
   if(kind==='hide')assert.ok(result.shy>85);
   await page.screenshot({path:path.resolve(__dirname,'../build/edge-'+kind+'.png'),clip:{x:0,y:0,width:145,height:190}});
  }
  await page.evaluate(()=>{window.freeze=false;dock(0);edgeMotion.reset(performance.now());lastRender=0;alert=null});
  for(const m of [0,2,1]){
   await page.evaluate(m=>{mode(m);dock(-1)},m);await page.waitForTimeout(350);
   assert.equal(await page.evaluate(()=>canvas.style.left==='80px'&&document.querySelector('#field').hidden),true);
   await page.evaluate(()=>{deliver();track({inside:true,x:peekBadge.x*2,y:peekBadge.y*2})});
   await page.waitForTimeout(520);
   assert.equal(await page.locator('#mailPreview').isVisible(),true);
   await page.evaluate(()=>dock(0));
   assert.equal(await page.locator('#mailPreview').isVisible(),false);
   assert.equal(await page.evaluate(()=>document.querySelector('#field').hidden),m===0);
  }
  await page.evaluate(async()=>{
   const check=(value,label)=>{if(!value)throw Error(label)};
   const ms=performance.now();
   Object.assign(state,{pose:'idle',unread:0,letters:[],mailboxLetters:[]});
   alert=null;alertUntil=0;companionNoticeUntil=0;
   autoEdge.reset(ms-301000);
   edgeTick(ms);
   check(!window.requests,'disabled');
   state.preferences.autoDock=true;
   autoEdge.reset(ms-300000);
   edgeTick(ms);
   check(window.requests===1,'idle request');
   dock({sliding:1});
   check(slidingSide===1&&canvas.getAnimations().length>0,'slide');
   dock(1);
   check(edgeSide===1&&slidingSide===0,'rest');
   const count=window.undocks;
   alertPet({id:'muted',kind:'done',silenced:true});
   check(edgeSide===1,'quiet mail');
   state.unread=1;
   alertPet({id:'incoming',kind:'done'});
   check(edgeSide===1&&!deliverySide&&window.undocks===count,'ordinary mail stays at edge');
   alertPet({id:'needs-action',kind:'waiting'});
   check(!edgeSide&&deliverySide===1&&window.undocks===count,'confirmation still gets attention');
   edgeTick(ms+4000);
   check(!edgeSide,'stay until read');
   state.unread=0;state.pose='idle';alert=null;alertUntil=0;
   edgeTick(ms+5000);
   check(slidingSide===1,'return slide');
   await new Promise(resolve=>setTimeout(resolve,650));
   check(edgeSide===1&&!deliverySide&&window.undocks===count,'return to same edge');
   alertPet({id:'second',kind:'waiting'});
   check(deliverySide===1,'waiting');
   dock(0);
   edgeTick(ms+8000);
   check(!edgeSide&&!deliverySide,'manual override');
   autoEdge.reset(ms);
   const point=x=>track({inside:true,x:x*2,y:300});
   for(let i=0;i<3;i++){
    point(75);point(230);
    autoEdge.passes=autoEdge.passes.map(t=>t-500);
   }
   check(autoEdge.reason(performance.now())==='crossing','crossing in actual town coordinates');
  });
  assert.deepEqual(errors,[]);console.log('Edge peek, manual controls, auto-dock, quiet delivery and return OK');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
