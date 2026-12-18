const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../src/town-ui.js'),'utf8');

function fixture(hidden){
 const calls=[],panel={hidden},garden={active:false};
 let notify;
 const context={
  panel,garden,ignore:null,
  api:{townPanel:open=>calls.push(['panel',open]),ignore:value=>calls.push(['ignore',value])},
  MutationObserver:class {constructor(fn){notify=fn} observe(){}}
 };
 vm.runInNewContext(source.slice(source.indexOf('let panelWasOpen'),source.indexOf('const data=await api.townLoad')),context);
 return {calls,panel,garden,notify};
}

test('starting garden with an already hidden panel leaves mouse capture intact',()=>{
 const {calls,garden,notify}=fixture(true);
 garden.active=true;
 notify();
 assert.deepEqual(calls,[]);
});

test('closing an open panel preserves garden clicks, otherwise restores click-through',()=>{
 for(const active of [true,false]){
  const {calls,panel,garden,notify}=fixture(false);
  panel.hidden=true;
  garden.active=active;
  notify();
  notify();
  assert.deepEqual(calls,[['panel',false],['ignore',!active]]);
 }
});
