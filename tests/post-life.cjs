'use strict';
const {chromium}=require('./browser-runtime.cjs');
const assert=require('node:assert/strict'),path=require('node:path');
const Town=require('../src/town');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:760,height:300}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(town=>{
   const listeners={};
   window.send=(event,value)=>(listeners[event]||[]).forEach(f=>f(value));
   const on=event=>f=>(listeners[event]??=[]).push(f);
   window.messenger={onState:on('state'),onEdge:on('edge'),onAlert:on('alert'),onPointer:on('pointer'),onTown:on('town'),
    townLoad:async()=>({town,leaves:100}),townSave:async()=>100,ignore(){},autoDock:async()=>true,undock(){},
    snapshot:async()=>({companion:{town,focus:{}},pose:'idle',preferences:{sound:false,idleMotion:true,autoDock:true},letters:[],unread:0})};
  },{...new Town().s,mode:0,love:30});
  await page.route('http://town.test/**',route=>{
   const name=new URL(route.request().url()).pathname.slice(1);
   return /^[a-z0-9.-]+$/.test(name)?route.fulfill({path:path.resolve(__dirname,'../src',name)}):route.abort()
  });
  await page.goto('http://town.test/pet.html');
  await page.waitForFunction(()=>window.townMode===0&&state&&sheet.naturalWidth);
  await page.evaluate(()=>Forest.ready);
  await page.waitForTimeout(350);
  await page.addStyleTag({content:'body{background:#c7d9d2}'});
  await page.evaluate(()=>{
   const check=(c,label)=>{if(!c)throw Error(label)};
   const ms=performance.now();
   const notice=(id,kind='done',extra={})=>{
    const note={id,kind,title:'回复',source:'codex',project:'test',...extra};
    state.unread++;state.letters.unshift(note);state.pose='holding';send('alert',note);frame(performance.now(),false);
   };
   notice('a');
   check(!edgeSide&&!!peekBadge,'immediate work envelope');
   notice('b','done',{batched:true});
   check(flightId==='a'&&alert.group===2&&courier.id==='a','one trip');
   edgeTick(ms+7990);
   check(!slidingSide&&!edgeSide,'stay for eight seconds');
   workUntil=ms-1;alertUntil=ms-1;deliveryUntil=ms-1;state.preferences.idleMotion=false;
   edgeTick(ms);
   check(edgeRequest&&state.unread===2&&!!peekBadge,'unread return requested');
   send('edge',1);
   notice('boxed');
   check(edgeSide===1&&state.unread===3&&!!peekBadge,'docked delivery without popout');
   notice('c','waiting');
   notice('d');
   edgeTick(ms+20000);
   check(!edgeSide&&alert.kind==='waiting'&&urgent().id==='c','confirmation priority');
   send('edge',0);
   Object.assign(state,{pose:'idle',letters:[],unread:0});
   alert=null;alertUntil=0;state.preferences.idleMotion=true;
   window.townIdleSince=ms-125000;
   frame(ms,false);
   check(window.postSleeping,'idle sleep');
   window.townIdleSince=0;
   for(const value of [5,15,30]){
    send('town',{action:'bond',value});frame(performance.now()+750,false);
    check(PostLife.active(performance.now())&&!window.postSleeping,'affection animation');
    PostLife.stop()
   }
   companionNoticeUntil=0;
   const motion=new EdgeMotion();
   for(let t=0;t<5000;t+=50)motion.sample(t,.05,true,false,false,false);
   check(motion.curiosity>.5,'curious peek');
   motion.point(5000,80,135,false);motion.sample(5000,.05,true,false,false,true);
   check(motion.hideUntil>5000,'caught peeking');
   const feedbackTest=new PetFeedback();
   feedbackTest.point({x:5,y:335});feedbackTest.sample(10,{look:true});
   feedbackTest.point({x:117,y:335});
   check(feedbackTest.sample(90,{look:true}).lean>0,'move away from approaching cursor');
   for(let t=100;t<1400;t+=40)feedbackTest.sample(t,{look:true});
   check(Math.abs(feedbackTest.dodge)<.001,'settle at rest');
  });
  for(const kind of [0,1,2,-1]){
   await page.evaluate(kind=>{
    state.weather={current:{kind}};window.townIdleSince=kind<0?performance.now()-121000:0;
    idleMotion.cancel?.();frame(performance.now(),false)
   },kind);
   await page.waitForTimeout(220);
   await page.screenshot({path:path.resolve(__dirname,'../build/life-'+kind+'.png'),clip:{x:480,y:0,width:280,height:300}});
  }
  assert.deepEqual(errors,[]);
  console.log('Work timeout, unread badge, combined delivery, priority, peek, avoidance, sleep, weather and affection OK');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
