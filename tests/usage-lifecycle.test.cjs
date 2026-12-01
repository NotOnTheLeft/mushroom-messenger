const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {UsageService}=require('../src/usage-service');
const settle=()=>new Promise(r=>setImmediate(r));
test('closed inbox avoids workers and account requests; reopening refreshes without losing the chosen source',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mushroom-usage-lifecycle-'));let requests=0;
 const service=new UsageService(dir,()=>{}, {readAccount:async()=>{requests++;return {days:[],status:'ready',today:{total:7}};}});
 try{
  service.settings.root=path.join(dir,'empty-codex');service.setActive(false);service.start();
  assert.equal(service.worker,undefined);assert.equal(service.watchers.length,0);
  service.setMode('account');await settle();assert.equal(requests,0);
  service.setActive(true);await settle();assert.equal(requests,1);assert.equal(service.snapshot().today.total,7);
  service.setActive(false);service.refresh(true);await settle();assert.equal(requests,1);
  service.setActive(true);await settle();assert.equal(requests,2);assert.equal(service.snapshot().mode,'account');assert.equal(service.worker,undefined);
 }finally{service.stop();fs.rmSync(dir,{recursive:true,force:true});}
});
