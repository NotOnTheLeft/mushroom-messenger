'use strict';
const path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('./browser-runtime.cjs');
const Town=require('../src/town');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:760,height:300}});
  const errors=[];
  page.setDefaultTimeout(4000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(town=>{
   const events={},on=type=>fn=>(events[type]??=[]).push(fn);
   window.fire=(type,value)=>(events[type]||[]).forEach(fn=>fn(value));
   window.opened=[];
   const model={companion:{town,focus:{}},pose:'idle',unread:0,letters:[],preferences:{sound:false,idleMotion:false,autoDock:true}};
   window.update=(installed,enabled,total)=>{
    model.preferences.desktopTokens=enabled;
    model.codexHooks={installed};
    const counts={input:1000000,cached:900000,output:20000};
    model.desktopUsage={total,...counts,models:[{name:'gpt-5.4',...counts}]};
    fire('state',structuredClone(model));
   };
   window.messenger={snapshot:async()=>structuredClone(model),townLoad:async()=>({town,leaves:20}),townSave:async()=>20,
    onState:on('state'),onAlert:on('alert'),onTown:on('town'),onEdge:on('edge'),ignore(){},undock(){},inbox:v=>opened.push(v)};
  },{...new Town().s,beds:[0,1,2,3,4]});
  await page.route('http://town.test/**',route=>{
   const name=new URL(route.request().url()).pathname.slice(1);
   return /^[a-z0-9.-]+$/i.test(name)?route.fulfill({path:path.resolve(__dirname,'../src',name)}):route.abort();
  });
  await page.goto('http://town.test/pet.html');
  await page.waitForFunction(()=>window.townMode===1&&state&&sheet.naturalWidth);
  const meter=page.locator('#tokenMeter');
  const set=(...args)=>page.evaluate(args=>update(...args),args);
  const shot=name=>page.screenshot({path:path.resolve(__dirname,'../build/meter-'+name+'.png')});
  const hidden=async()=>{
   assert.equal(await meter.isVisible(),false);
   assert.equal(await meter.getAttribute('aria-label'),null);
  };
  await hidden();
  const endOfTrack=()=>page.evaluate(()=>townPointer({x:1440,y:574,inside:true}));
  await set(false,true,1020000);await hidden();
  assert.ok(await endOfTrack(),'hidden meter restores the growth track');
  await set(true,true,0);await hidden();
  await set(true,true,null);await hidden();
  await set(true,false,1020000);await hidden();
  await set(true,true,1020000);
  await meter.waitFor({state:'visible'});
  assert.match(await meter.innerText(),/102万/);
  for(const [mode,edge,width] of [[1,0,760],[1,0,350],[0,0,480],[2,0,480],[2,-1,480],[2,1,480]]){
   await page.mouse.move(1,1);
   await page.setViewportSize({width,height:Math.round(width*300/760)});
   await page.evaluate(([mode,edge])=>{fire('town',{action:'mode',value:mode});fire('edge',edge)},[mode,edge]);
   await page.waitForTimeout(620);
   const name=[mode,edge,width].join('-');
   await shot(name);
   const box=await meter.boundingBox();
   assert.ok(box&&box.x>=0&&box.x+box.width<=width);
   if(edge)assert.ok(box.width<35);
   const hit=await page.evaluate(()=>{
    const el=document.getElementById('tokenMeter');
    return townPointer({x:el.offsetLeft*2+el.offsetWidth,y:el.offsetTop*2+el.offsetHeight,inside:true})&&!ignore;
   });
   assert.ok(hit);
   await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
   assert.match(await meter.innerText(),/1,020,000 Token.*90\.00%.*\$0\.775/s);
   assert.ok(await meter.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().left>=0));
   await shot(name+'-details');
   await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
   assert.equal(await page.locator('#panel').isVisible(),false);
   assert.equal(await page.evaluate(()=>opened.pop()),'tokens');
   await page.mouse.move(1,1);
  }
  await set(false,true,1020000);await hidden();
  await set(true,true,1020000);
  await set(true,false,1020000);await hidden();
  await set(true,true,1020000);
  await set(true,true,0);await hidden();
  await page.evaluate(()=>fire('edge',0));
  await set(true,true,85237500);
  await page.evaluate(()=>{state.desktopUsage.models[0].name='unknown'});
  await page.mouse.move(425,180);
  assert.match(await meter.innerText(),/85,237,500 Token.*API 估算 —/s);
  await set(false,true,85237500);
  await hidden();
  await page.evaluate(()=>{
   const sources=['claude','opencode','gemini','qwen','kimi','copilot','cline'];
   const tools=sources.map(id=>({id,total:1000000}));
   window.multi=()=>fire('state',{...state,preferences:{...state.preferences,desktopTokens:true},
     hooks:{installed:true},codexHooks:{installed:false},opencodeHooks:{installed:true},
     toolHooks:Object.fromEntries(sources.map(id=>[id,{installed:true}])),
     desktopUsage:{tools,total:7000000,cacheMissingRecords:1,models:[]}});
   multi();
  });
  await page.mouse.move(425,180);
  assert.match(await meter.innerText(),/Claude 100万.*OpenCode 100万.*Cline 100万/s);
  assert.ok(await page.locator('#tokenMeter .toolDetails').evaluate(el=>el.getBoundingClientRect().left>=0));
  await shot('multiple');
  await page.evaluate(()=>fire('state',{...state,hooks:{installed:false}}));
  await hidden();
  assert.deepEqual(errors,[]);
  console.log('Desktop Token meter: binding, toggle, no usage, local pricing, hit testing, navigation, farm, work, town and both edges passed.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
