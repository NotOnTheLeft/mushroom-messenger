const {test}=require('node:test'),assert=require('node:assert/strict');
const {lines,Deck}=require('../src/thoughts'),{IdleMotion,durations}=require('../src/idle-motion');
test('mushroom thoughts have at least twenty unique lines and shuffle without repeats per round',()=>{assert.ok(lines.length>=20);assert.equal(new Set(lines).size,lines.length);const deck=new Deck(()=>.37),first=Array.from({length:lines.length},()=>deck.next()),second=Array.from({length:lines.length},()=>deck.next());assert.equal(new Set(first).size,lines.length);assert.equal(new Set(second).size,lines.length);assert.notEqual(first.at(-1),second[0]);assert.deepEqual([...first].sort(),[...lines].sort());});
test('thinking starts only after idle, keeps one thought throughout and has a cooldown',()=>{const motion=new IdleMotion(()=>.99);motion.update(0,true);motion.nextAt=6000;assert.notEqual(motion.update(6000,true).kind,'think');motion.kind=null;motion.nextAt=12000;motion.lastKind='stamp';const start=motion.update(12000,true);assert.equal(start.kind,'think');const middle=motion.update(16000,true);assert.equal(middle.thought,start.thought);assert.equal(middle.thoughtBlend,1);assert.ok(middle.sx<.8&&middle.sy<.8);motion.update(12000+durations.think,true);motion.kind=null;motion.nextAt=24000;assert.notEqual(motion.update(24000,true).kind,'think');motion.kind=null;motion.nextAt=43000;assert.equal(motion.update(43000,true).kind,'think');assert.notEqual(motion.thought,start.thought);});
test('task or user interaction cancels thought, shrinking and bubble immediately',()=>{const motion=new IdleMotion(()=>0);motion.update(0,true);motion.begin('think',100);assert.equal(motion.update(4100,true).thoughtBlend,1);const stopped=motion.update(4101,false);assert.equal(stopped.kind,'idle');assert.equal(stopped.thoughtBlend,0);assert.equal(stopped.thought,'');assert.equal(stopped.sx,1);assert.equal(stopped.sy,1);assert.equal(motion.kind,null);});
test('thought bubble fits both lines including the grass thought',()=>{
 const vm=require('node:vm'),fs=require('node:fs'),context={};
 vm.runInNewContext(fs.readFileSync(require.resolve('../src/speech-bubble'),'utf8'),context);
 for(const text of lines){
  const rows=[];
  const g=new Proxy({measureText:s=>({width:Array.from(s).length*29}),fillText:(s,x,y,width)=>{assert.ok(g.measureText(s).width<=width);assert.ok(width<=334);assert.equal(x,260);rows.push(s)}},{get:(t,k)=>t[k]??(()=>{})});
  context.SpeechBubble.thought(g,{text});
  assert.equal(rows.join(''),text);
  assert.ok(rows.length<=2);
  if(rows[1])assert.doesNotMatch(rows[1],/^[，。？！]/);
  if(text.startsWith('小草摇摇头'))assert.deepEqual(rows,['小草摇摇头，','是在跟我打招呼吗？'])
 }
});
