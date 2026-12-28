const test=require('node:test'),assert=require('node:assert/strict'),{IdleMotion,durations}=require('../src/idle-motion');
test('idle actions wait first, then play with quiet gaps',()=>{const m=new IdleMotion(()=>0);assert.equal(m.update(0,true).kind,'idle');assert.equal(m.update(2999,true).kind,'idle');assert.equal(m.update(3000,true).kind,'stamp');m.update(9300,true);assert.equal(m.kind,null);assert.ok(m.nextAt>15000);});
test('any incoming task or drag cancels an idle action immediately',()=>{const m=new IdleMotion(()=>0);m.update(0,true);m.begin('nap',100);assert.ok(m.update(4100,true).restBlend>.9);const stopped=m.update(4101,false);assert.equal(stopped.kind,'idle');assert.equal(stopped.restBlend,0);assert.equal(stopped.rotation,0);assert.equal(m.kind,null);});
test('all animation samples stay finite and inside gentle motion limits',()=>{for(const kind of Object.keys(durations)){const m=new IdleMotion(()=>0);m.update(0,true);m.begin(kind,100);for(let i=0;i<20;i++){const p=m.update(100+durations[kind]*i/20,true);for(const k of ['x','y','rotation','sx','sy','restBlend'])assert.ok(Number.isFinite(p[k]),kind+' '+k);assert.ok(Math.abs(p.x)<=(kind==='airplane'?75:25));assert.ok(p.y>=-40&&p.y<=4);assert.ok(p.sx>(kind==='think'?.75:.85)&&p.sx<1.15);assert.ok(p.sy>(kind==='think'?.75:.85)&&p.sy<1.15);assert.ok(p.restBlend>=0&&p.restBlend<=1);}}});
test('nap is only in the scheduler after prolonged idle',()=>{const m=new IdleMotion(()=>.99);m.update(0,true);assert.notEqual(m.update(6000,true).kind,'nap');m.kind=null;m.nextAt=90000;assert.equal(m.update(90000,true).kind,'nap');assert.ok(m.update(94000,true).sleep>.9);});
test('hover response is rate limited',()=>{const m=new IdleMotion(()=>0);m.update(0,true);m.hover(100,1);assert.equal(m.kind,'nod');m.update(2000,true);m.hover(2500);assert.equal(m.kind,null);m.hover(8000,-1);assert.equal(m.kind,'nod');assert.equal(m.direction,-1);});

test('companion sits after prolonged idle and wakes promptly for a task',()=>{
 const idle=new IdleMotion(()=>0),opts={grass:true};
 idle.update(0,true,opts);
 assert.equal(idle.update(90001,true,opts).kind,'rest');
 assert.equal(idle.update(97500,true,opts).sleep,1);
 assert.equal(idle.update(97501,false,opts).kind,'idle');
 idle.update(97502,true,opts);
 assert.notEqual(idle.update(190000,true,opts).kind,'rest');
 const work=new IdleMotion(()=>0);
 work.update(0,true);
 assert.notEqual(work.update(90001,true).kind,'rest');
});
