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
   const model={companion:{town,focus:{}},pose:'idle',unread:0,letters:[],preferences:{sound:false,idleMotion:true,autoDock:true}};
   function publish(){
    model.unread=model.letters.filter(n=>!n.read).length;
    fire('state',structuredClone(model))
   }
   window.arrive=(id,kind='done')=>{
    const n={id,kind,title:'本轮回复结束',body:'正文 '+id,project:'demo',source:'codex',read:false};
    model.letters.unshift(n);publish();fire('alert',n);
   };
   window.reads=[];window.opened=[];window.bubbles=[];
   window.messenger={snapshot:async()=>structuredClone(model),townLoad:async()=>({town,leaves:20}),townSave:async()=>20,
    onState:on('state'),onAlert:on('alert'),onTown:on('town'),onEdge:on('edge'),ignore(){},undock(){},
    inbox:v=>opened.push(v),openSession:async id=>{window.session=id;return true},
    readAll:async ids=>{reads.push(ids);for(const n of model.letters)if(ids.includes(n.id))n.read=true;publish()}
   };
  },new Town().s);
  await page.route('http://town.test/**',route=>{
   const name=new URL(route.request().url()).pathname.slice(1);
   return /^[a-z0-9.-]+$/i.test(name)?route.fulfill({path:path.resolve(__dirname,'../src',name)}):route.abort()
  });
  await page.goto('http://town.test/pet.html');
  await page.waitForFunction(()=>window.townMode===1&&state&&sheet.naturalWidth);
  await page.evaluate(()=>{SpeechBubble.draw=(_,o)=>bubbles.push(o.text);arrive('one');arrive('two','background')});
  const panel=page.locator('#mailPreview');
  for(const mode of [1,0,2]){
   await page.mouse.move(4,2);
   await page.evaluate(mode=>fire('town',{action:'mode',value:mode}),mode);
   await page.waitForTimeout(450);
   assert.equal(await panel.isVisible(),false);
   assert.deepEqual(await page.evaluate(()=>state.mailboxIds),['two','one']);
   assert.deepEqual(await page.evaluate(()=>bubbles),[]);
   await page.screenshot({path:path.resolve(__dirname,'../build/direct-mail-'+mode+'.png')});
   const {x,y}=await page.evaluate(()=>window.townMode===1?{x:298,y:204}:peekBadge);
   await page.mouse.move(x,y);
   await panel.waitFor({state:'visible'});
   assert.equal(await page.locator('#mailIndex').innerText(),'1 / 2');
   assert.equal(await page.locator('#mailBody').innerText(),'正文 two');
   await page.locator('#mailNext').click();
   await page.locator('#mailResume').click();
   assert.equal(await page.evaluate(()=>window.session),'one');
   await page.mouse.move(x,y);
   await page.mouse.click(x,y);
  }
  assert.deepEqual(await page.evaluate(()=>opened),['unread','unread','unread']);
  await page.locator('#mailRead').click();
  assert.deepEqual(await page.evaluate(()=>reads),[['one']]);
  await page.locator('#mailClear').hover();
  await page.mouse.down();
  await page.evaluate(()=>arrive('late'));
  await page.mouse.up();
  await page.waitForFunction(()=>state.unread===1);
  assert.deepEqual(await page.evaluate(()=>state.mailboxIds),['late']);
  assert.deepEqual(await page.evaluate(()=>reads),[['one'],['two']]);
  await page.locator('#mailClear').click();
  await panel.waitFor({state:'hidden'});
  await page.waitForFunction(()=>!peekBadge);
  await page.mouse.move(2,2);
  await page.evaluate(()=>{arrive('failure','error');arrive('approval','waiting')});
  await page.waitForTimeout(320);
  assert.deepEqual(await page.evaluate(()=>bubbles),[]);
  assert.equal(await panel.isVisible(),false);
  assert.equal(await page.evaluate(()=>state.unread),2);
  assert.deepEqual(errors,[]);
  console.log('Immediate delivery without bubbles, mode switches, preview, navigation and read race OK');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
