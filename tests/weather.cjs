'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('./browser-runtime.cjs');
const Town=require('../src/town');
const {WeatherMotion}=require('../src/weather-motion');
const game=new Town(),now=Date.now(),rain={city:'Example',current:{kind:1,at:now}};
assert.equal(game.waterFromRain(null,now),false);
assert.equal(game.waterFromRain({current:{kind:1,at:now}},now),false);
assert.equal(game.waterFromRain(rain,now),true);
assert.equal(game.s.growth,4);
assert.equal(game.s.stats[2],0);
const resumed=new Town(JSON.parse(JSON.stringify(game.s)));
assert.equal(resumed.waterFromRain(rain,now+599999),false);
assert.equal(resumed.waterFromRain(rain,now+600000),true);
assert.equal(resumed.s.growth,8);
resumed.s.paused=true;
assert.equal(resumed.waterFromRain(rain,now+1300000),false);
resumed.s.paused=false;resumed.s.mode=0;
assert.equal(resumed.waterFromRain(rain,now+1300000),false);
resumed.s.mode=2;
assert.equal(resumed.waterFromRain(rain,now+3000000),false);
resumed.s.beds.fill(0);resumed.s.bloom=Town.bloomGoal-4;
assert.equal(resumed.waterFromRain(rain,now+1300000),true);
assert.equal(resumed.delta,1);
for(const [current,effect] of [[{kind:1},'rain'],[{kind:1,storm:true,windy:true},'storm'],[{kind:2},'snow'],
 [{kind:0,hot:true},'heat'],[{kind:4,windy:true},'wind']]){
 const idle=new WeatherMotion();
 assert.equal(idle.sample(0,{current},true,true),null);
 assert.equal(idle.sample(45000,{current},true,true).effect,effect);
 assert.equal(idle.sample(45001,{current},false,true),null);
 assert.equal(idle.sample(46000,{current},true,true),null)
}
const idle=new WeatherMotion(),clear={current:{kind:0,at:now,afterRain:true}};
assert.equal(idle.sample(100,clear,true,true).effect,'rainbow');
assert.equal(idle.sample(9000,clear,true,true),null);
assert.equal(idle.sample(10000,clear,true,true),null);
console.log('Rain watering, cooldown, full beds, paused growth, stale data and one-off rainbow OK');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:760,height:300}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(town=>{
   const callbacks={},on=name=>fn=>(callbacks[name]??=[]).push(fn);
   window.emit=(name,value)=>(callbacks[name]||[]).forEach(fn=>fn(value));
   const raf=window.requestAnimationFrame.bind(window);
   window.requestAnimationFrame=fn=>fn.name==='frame'?0:raf(fn);
   window.messenger={onState:on('state'),onEdge:on('edge'),onAlert:on('alert'),onTown:on('town'),
    townLoad:async()=>({town,leaves:30}),townSave:async s=>{window.saved=s;return 30},
    ignore(){},autoDock:async()=>true,undock(){},
    snapshot:async()=>({companion:{town,focus:{}},pose:'idle',preferences:{sound:false,idleMotion:true,autoDock:true},letters:[],unread:0})};
  },{...new Town().s,mode:0,trip:[-1,0,0,0,0,1,0,0,0,0,-1]});
  await page.route('http://town.test/**',route=>{
   const name=new URL(route.request().url()).pathname.slice(1);
   return /^[a-z0-9.-]+$/.test(name)?route.fulfill({path:path.resolve(__dirname,'../src',name)}):route.abort()
  });
  await page.goto('http://town.test/pet.html');
  await page.waitForFunction(()=>window.townMode===0&&state&&sheet.naturalWidth,null,{timeout:5000});
  await page.evaluate(()=>Forest.ready);
  await page.addStyleTag({content:'body{background:#c7d9d2}'});
  const render=async(effect,u,mode=0)=>{
   const result=await page.evaluate(({effect,u,mode})=>{
    if(window.townMode!==mode)emit('town',{action:'mode',value:mode});
    emit('town',{action:'weather-preview',value:effect});
    if(!weatherMotion.scene)return null;
    frame(weatherMotion.scene.start+u*weatherDurations[effect],false);
    return weatherMotion.scene?.effect
   },{effect,u,mode});
   assert.equal(result,effect);
   await page.waitForTimeout(mode===2&&u===.38?620:165);
   if(process.env.WEATHER_SHOTS)await page.screenshot({path:path.resolve(__dirname,'../build/weather-'+effect+'-'+u+'.png'),
    clip:mode===0?{x:480,y:0,width:280,height:300}:{x:220,y:0,width:450,height:300}});
  };
  for(const [effect,u] of [['rain',.41],['snow',.47],['snow',.67],['heat',.3],['heat',.7],['wind',.45],['storm',.12],['rainbow',.61]])await render(effect,u);
  await render('storm',.38,2);await render('storm',.55,2);await render('storm',.74,2);
  assert.equal(await page.evaluate(()=>saved.growth),0);
  await page.evaluate(()=>{
   emit('alert',{id:'alert',kind:'waiting'});
   frame(performance.now(),false);
   if(weatherMotion.scene||courier.phase!=='waiting')throw Error('mail priority');
   alert=null;alertUntil=0;state.preferences.idleMotion=false;
   emit('town',{action:'weather-preview',value:'snow'});
   if(weatherMotion.scene)throw Error('disabled motion');
   state.preferences.idleMotion=true;
   emit('edge',-1);emit('town',{action:'weather-preview',value:'wind'});
   if(edgeSide||deliverySide!==-1)throw Error('temporary preview at edge');
   frame(weatherMotion.scene.start+6000,false);
   if(weatherMotion.scene)throw Error('preview should end')
  });
  assert.deepEqual(errors,[]);
  console.log('Six weather scenes, shelter route, priority, idle setting and docked preview OK')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
