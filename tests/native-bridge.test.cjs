const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
test('native renderer preserves the complete existing messenger API and waits for event subscriptions',async()=>{
 let original;vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/preload.js'),'utf8'),{require:()=>({contextBridge:{exposeInMainWorld:(_,v)=>original=v},ipcRenderer:{}})});
 const calls=[],listeners=new Map();let finish;
 const subscribed=new Promise(r=>finish=r);
 const window={addEventListener(){},__TAURI__:{event:{listen:(name,fn)=>{listeners.set(name,fn);return subscribed;}},core:{invoke:async(name,args)=>{calls.push({name,args});return {unread:0};}}}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/native-bridge.js'),'utf8'),{window,dispatchEvent(){},CustomEvent:class{}});
 assert.deepEqual(Object.keys(window.messenger).sort(),Object.keys(original).sort());
 let value;window.messenger.onState(v=>value=v);
 const result=window.messenger.snapshot();assert.equal(calls.length,0);finish();await result;
 assert.equal(calls[0].name,'messenger_request');assert.equal(calls[0].args.channel,'snapshot');
 assert.equal(calls[0].args.mode,'invoke');
 listeners.get('state')({payload:{unread:2}});assert.equal(value.unread,2);
});
