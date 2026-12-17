const {test}=require('node:test'),assert=require('node:assert/strict'),Town=require('../src/town');
const sample='35\n9\n414719\n17,1,2,3,4\n0\n0\n0\nTrue\nFalse\n113,832,431,0,3,-1\n-1,0,0,0,0,0,0,9,2,0,-1\n旅行来信';
function garden(){const t=new Town(null,sample,()=>.55);t.base=211;return t}
test('import once and preserve collection, trips and stats',()=>{let g=garden();assert.equal(g.balance,246);const next=new Town(JSON.parse(JSON.stringify(g.s)),sample);assert.equal(next.delta,0);assert.equal(next.s.trip[8],2);assert.equal(next.s.stats[0],113);assert.equal(next.s.seen,414719)});
test('full 96 keys, one reward, no replacement, bounded effects',()=>{const g=garden();for(let i=0;i<240;i++)g.key();assert.deepEqual(g.s.beds,[17,1,2,3,4]);assert.equal(g.balance,248);assert.equal(g.s.bloom,48);assert.ok(g.fx.length<=12)});
test('partial bloom persists after harvest and regrowth',()=>{const g=garden();g.key();g.click(2);for(let i=0;i<24;i++)g.key();assert.equal(g.s.bloom,1);assert.ok(g.full);g.s.paused=true;g.key();assert.equal(g.s.bloom,1);g.s.paused=false;g.s.mode=0;g.key();assert.equal(g.s.bloom,1)});
test('trip survives reload and payout only once',()=>{const g=garden();g.depart(2);const h=new Town(structuredClone(g.s));h.collect();assert.equal(h.delta,0);h.s.trip[1]=0;h.collect();let paid=h.delta;assert.ok(paid>0);h.collect();assert.equal(h.delta,paid)});
test('pair, evolve and fish',()=>{const g=garden();g.s.beds=[0,1,1,1,1];g.combine([0,1]);assert.equal(g.s.beds[0],12);g.combine([2,3,4]);assert.equal(g.s.beds[2],3);g.fish();g.bite=Date.now()-100;g.fish();assert.equal(g.s.trip[9],1)});
const fitTown=require('../src/town-size');
test('automatic desktop size and readable expanded panel',()=>{
 for(const [width,height,w] of [[2560,1392,480],[1920,1032,403],[1366,720,345],[1280,672,322],[1024,720,276]]){
  const a={width,height},size=fitTown(a);assert.equal(size.width,w);assert.ok(size.width<=width*.27);
  assert.equal(fitTown(a,1,true).width,760);assert.ok(fitTown(a,.8).width<w);
 }
});
test('visitor gift is separate from crop, expires and can be disabled',()=>{
 const g=garden(),start=g.balance,beds=[...g.s.beds];g.s.visitors=true;g.visit(1);
 assert.equal(g.claim(20001),false);g.visit(21000);assert.equal(g.claim(21001),true);
 assert.equal(g.claim(21002),false);assert.deepEqual(g.s.beds,beds);assert.equal(g.balance,start+3);
 g.s.visitors=false;g.visit(22000);assert.equal(g.claim(22001),false);
 g.s.visitors=true;g.visit(23000);g.click(0);assert.equal(g.s.beds[0],-1);assert.equal(g.claim(23001),true)
});
test('visitors default off for new and old farms and remember opt-in',()=>{
 const g=garden();assert.equal(new Town().s.visitors,false);assert.equal(g.s.visitors,false);
 delete g.s.visitors;const old=new Town(g.s);old.visit(10);assert.equal(old.claim(11),false);
 old.s.visitors=true;const restored=new Town(structuredClone(old.s));restored.visit(10);assert.equal(restored.claim(11),true);
});
test('new towns default to companion, existing mode survives reload',()=>{
 assert.equal(new Town().s.mode,1);
 for(const mode of [0,1,2]){
  const old=new Town().s;old.mode=mode;
  assert.equal(new Town(old).s.mode,mode)
 }
});
test('desktop and playground bed renderer uses distinct species art and preserves giant, sparkle and travel',()=>{
 const s=new Town().s,labels=[],sizes=[],frames=new Set();
 const ctx={save(){},restore(){},fillText(v){labels.push(v)},drawImage(...args){frames.add(args.slice(1,5).join(','));sizes.push(Math.max(...args.slice(-2)))}};
 const draw=i=>Town.drawBed(ctx,{naturalWidth:1402},s,i,52,85,1,true);
 const star=Town.star;
 try{
  Town.star=()=>{};
  for(let k=0;k<20;k++)if(!Town.isRare(k)){
   s.beds[0]=k;draw(0);
   const [x,y,w,h]=Town.frames[k];
   assert.ok(x+w<=1402&&y+h<=1122);
   assert.ok(Math.abs(sizes.at(-1)-49)<.001)
  }
  assert.equal(frames.size,18);
  assert.deepEqual(labels,[]);
  s.trip[0]=0;s.trip[2]=1;s.stats[5]=0;draw(0);
  assert.ok(Math.abs(sizes.at(-1)-73)<.001);
  assert.deepEqual(labels,['🎒','✨'])
 }finally{Town.star=star}
});

test('bloom every 24, payout at 96 even after reload and regrowth',()=>{
 const g=garden();g.s.bloom=23;g.key();assert.equal(g.balance,246);
 assert.equal(g.fx.filter(f=>f.n===9).length,5);
 g.grow(71);assert.equal(g.balance,246);
 const h=new Town(structuredClone(g.s),'',()=>.55);h.click(1);h.grow(24);
 const before=h.delta;assert.equal(h.s.bloom,95);h.key();h.key();
 assert.equal(h.delta,before+1);assert.equal(h.s.bloom,1)
});
test('spore payouts for rare harvest, lucky bonuses, travel, fishing and chest',()=>{
 const g=garden();g.s.beds[0]=19;g.s.stats[5]=0;g.s.trip[2]=1;g.r=()=>0;
 assert.equal(Town.harvest(19,true,true),80);g.click(0);assert.equal(g.delta,35+100);
 for(const [roll,value] of [[.55,1],[.25,5],[.1,0]]){
  const h=garden();h.r=()=>roll;h.bite=Date.now()-10;h.fish();assert.equal(h.delta,35+value)
 }
 const h=garden();h.depart(0);h.s.trip[1]=0;h.collect();assert.equal(h.delta,35+7)
});
