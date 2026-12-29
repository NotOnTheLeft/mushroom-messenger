'use strict';
class Town {
 constructor(saved,legacy='',random=Math.random){
  this.r=random;this.delta=0;this.fx=[];this.seed=0;
  this.s=saved||{beds:[0,1,0,-1,-1],level:2,seen:3,growth:0,bloom:0,mode:1,paused:false,stats:[0,0,0,0,0,-1],trip:[-1,0,0,0,0,0,0,0,0,0,-1],mail:'还没有来信',love:0,fishBook:0,weather:0};
  this.s.visitors=this.s.visitors===true;
  if(!saved&&legacy){
   const l=legacy.trim().split(/\r?\n/),a=i=>(l[i]||'').split(',').map(Number),b=a(3);
   if(b.length===5&&b.every(k=>Number.isInteger(k)&&k>=-1&&k<20)&&Number.isSafeInteger(+l[0])&&+l[0]>=0&&+l[1]>=2&&+l[1]<=11){
    Object.assign(this.s,{beds:b,level:+l[1],seen:+l[2],growth:+l[4],paused:l[8]==='True',mail:l[11]||'还没有来信'});
    if(a(9).length===6)this.s.stats=a(9);
    if(a(10).length===11)this.s.trip=a(10);
    this.delta=+l[0];
   }
  }
 }
 get night(){const h=new Date().getHours();return h>=19||h<6}
 get free(){return this.s.beds.indexOf(-1)}
 get left(){return Math.max(0,this.s.trip[1]-62135596800-Math.floor(Date.now()/1000))}
 get full(){return this.free<0}
 get balance(){return this.base+this.delta}
 roll(n){return Math.floor(this.r()*n)}
 say(text){this.message=text;this.until=Date.now()+3000}
 pay(n){this.delta+=n;this.s.stats[1]+=n}
 clear(i){const {beds,trip,stats}=this.s;beds[i]=-1;trip[2]&=~(1<<i);if(stats[5]===i)stats[5]=-1;}
 plant(i,k){
  this.clear(i);const {beds,trip,stats}=this.s;beds[i]=k;this.s.seen|=1<<k;this.s.growth=0;
  this.say(Town.names[k]+' 发芽啦');
  if(!this.roll(36)&&stats[5]<0){stats[5]=i;this.say('巨大变异 · 收获 ×2')}
  if(!this.roll(1000)){trip[2]|=1<<i;trip[3]|=1<<k;this.say('闪光异色 · 收获 ×3')}
  this.bounce(i,8)
 }
 bounce(i,n){this.fx.push({i,n,time:Date.now()});if(this.fx.length>12)this.fx.shift()}
 grow(n,i=this.free){
  const s=this.s;
  if(i<0){
   const slot=this.seed++%5;this.bounce(slot,1);
   const next=s.bloom+n,earned=Math.floor(next/Town.bloomGoal);
   if(Math.floor(next/24)>Math.floor(s.bloom/24)){
    for(let j=0;j<5;j++)this.bounce(j,9)
   }
   s.bloom=next%Town.bloomGoal;
   if(earned){this.pay(earned);this.say('满园花雨  ·  孢子 +'+earned)}
  }else if((s.growth+=n)>=24){
   const k=this.roll(s.level);this.plant(i,this.night&&!this.roll(9)?15:!this.roll(this.rain>Date.now()?6:12)?2:k>=2?k+1:k)
  }else this.bounce(i,2)
 }
 waterFromRain(weather,now=Date.now()){
  const s=this.s,current=weather?.current;
  // Only a fresh city reading can advance the farm. Never catch up for time offline.
  if(!s.mode||s.paused||!weather?.city||current?.kind!==1||!Number.isFinite(current.at)||
     current.at>now||now-current.at>2400000||now-(s.lastRainWater||0)<600000)return false;
  s.lastRainWater=now;
  this.grow(4);
  if(!(this.until>now))this.say('雨水浇灌 · '+(this.full?'花雨':'生长')+' +4');
  return true
 }
 key(){if(this.s.paused||!this.s.mode)return;this.s.stats[2]++;this.grow(1)}
 visit(now=Date.now()){
  if(this.s.visitors===false||!this.s.mode||this.leave>now)return;
  this.rabbit=!!this.roll(2);this.leave=now+20000
 }
 claim(now=Date.now()){
  if(this.s.visitors===false||!this.s.mode||!(this.leave>now))return false;
  this.leave=0;this.pay(Town.gift);this.say('访客礼物 · 孢子 +'+Town.gift);this.bounce(2,8);return true
 }
 click(i){
  const {trip:t,beds:b,stats:a}=this.s,k=b[i];
  if(i===t[0])return this.collect();
  if(k<0)return this.grow(8,i);
  const n=Town.harvest(k,a[5]===i,t[2]>>i&1,!this.roll(25));
  a[0]++;a[3]=k===2?a[3]+1:0;a[4]=Math.max(a[4],a[3]);this.pay(n);this.clear(i);this.say(Town.names[k]+' · 孢子 +'+n);this.bounce(i,6)
 }
 buy(){
  const k=this.s.level+1,n=Town.cost[k];if(!n||this.free<0||this.balance<n)return;
  this.delta-=n;this.s.level=k;this.plant(this.free,k)
 }
 depart(i){const t=this.s.trip;if(t[0]>=0||this.s.beds[i]<0)return;t[0]=i;t[1]=Math.floor(Date.now()/1000)+62135596800+180;this.say('背好邮包，三分钟后见！')}
 collect(){
  const t=this.s.trip,i=t[0];if(i<0)return;
  if(this.left)return this.say('离到家还有 '+this.left+' 秒');
  const k=this.s.beds[i],p=this.roll(6),n=3+this.roll(5)+Math.ceil(Town.reward[k]/3);this.pay(n);t[0]=-1;t[7]|=1<<p;t[8]++;
  const r=this.roll(5);if(!r&&t[10]<0)t[10]=18;else if(r<3)t[4]++;
  this.s.mail=Town.names[k]+' 从'+Town.places[p]+'寄来：'+['大王，今天偷偷去钓鱼了。','给你捎来一口袋晚霞。','蜗牛快车，果然很慢。','下次带上你一起走！'][this.roll(4)];
  this.say('旅行归来 · +'+n+' 孢子，背包里有明信片');this.bounce(i,8)
 }
 fish(){
  const t=this.s.trip,now=Date.now();
  if(!this.bite||now>this.bite+9000){this.bite=now+3000+this.roll(4000);return this.say('抛竿啦 · 浮漂跳起时点池塘')}
  if(now<this.bite)return this.say('嘘，鱼还没咬钩');
  this.bite=0;const r=this.roll(10);
  if(r<2){t[4]++;this.say('捞到珊瑚菇种子')}
  else if(r<4){this.pay(5);this.say('宝箱 · +5 孢子')}
  else{const j=this.roll(3);t[9]++;this.s.fishBook|=1<<j;this.pay(1);this.say('钓到了'+Town.fishes[j]+' · +1 孢子')}
 }
 egg(){
  const t=this.s.trip;if(this.balance<20||t[10]>=0)return;this.delta-=20;const k=this.roll(4);
  if(!k){t[10]=16;this.say('背包里多了一朵布丁菇')}
  else if(k===1&&!t[6]){t[6]=1;this.say('蜜蜂入住啦')}
  else if(k===2&&t[5]<3){t[5]++;this.say('抽到了小屋装修券')}
  else{t[4]+=2;this.say('珊瑚种子 ×2')}
 }
 combine(ids){
  const {beds:b,trip:t}=this.s;if(ids.some(i=>b[i]<0||i===t[0]||(t[2]>>i&1)))return;
  const ks=ids.map(i=>b[i]).sort((a,b)=>a-b),k=ks[0];let next;
  if(ids.length===3){if(k===19||ks[2]!==k)return;next=k<2?3:k===2?7:k===11||k>=14?19:k+1}
  else{next={'0,1':12,'3,5':13,'6,7':14}[ks.join(',')];if(!next)return this.say('这两朵没有共鸣，换个组合吧');if(!this.roll(4))return this.say('配方正确，没发芽，再试一次')}
  ids.forEach(i=>this.clear(i));this.plant(ids[0],next)
 }
}
Town.names='草莓伞 薄荷团 金冠菇 蓝莓星 蜜桃花 夜光菇 烈焰菇 冰晶菇 彩虹菇 幽灵菇 龙王菇 宇宙菇 莓心菇 月兔菇 极光菇 月牙菇 布丁菇 珊瑚菇 旅行菇 星愿菇'.split(' ');
Town.tabs=['农场','旅行','背包','合成','装修','图鉴换肤','成就','模式'];
Town.modes=['工作','陪伴','小镇'];
// Source rectangles in species.png, in collection order. The two legendary
// entries use rare.png instead, including their animated foreground layers.
Town.frames=[
 [61,48,224,262],[326,62,207,246],[575,42,228,266],[835,56,239,252],[1086,62,276,246],
 [50,316,222,234],[303,330,242,220],[571,324,236,226],[823,330,260,220],[1091,316,262,232],
 null,null,[571,562,246,236],[841,568,214,230],[1083,572,284,226],
 [48,821,234,232],[303,807,238,244],[565,815,240,238],[815,825,258,228],[1089,813,270,238]
];
Town.drawSpecies=(ctx,atlas,k,x,base,size,sec,night=false,burst=2)=>{
 if(Town.isRare(k))return Town.drawRare(ctx,k,x,base,size,sec,night,burst);
 const rect=Town.frames[k];
 if(!rect||!atlas.naturalWidth)return false;
 const [sx,sy,sw,sh]=rect,scale=size/Math.max(sw,sh),w=sw*scale,h=sh*scale;
 ctx.save();
 if(night){ctx.shadowColor='#ffe671';ctx.shadowBlur=12}
 ctx.drawImage(atlas,sx,sy,sw,sh,x-w/2,base-h,w,h);
 if(k===8){
  const a=Math.sin(sec*2.2);
  Town.star(ctx,x+a*w*.3,base-h*.78+a*a*h*.18,size*.072,'#fffbd3')
 }
 ctx.restore();return true
};
Town.isRare=k=>k===10||k===11;
Town.star=(g,x,y,r,color)=>{
 g.fillStyle=color;g.beginPath();
 for(let j=0;j<8;j++){
  const a=j*Math.PI/4,d=j%2?r*.32:r;
  g.lineTo(x+Math.cos(a)*d,y+Math.sin(a)*d)
 }
 g.closePath();g.fill()
};
Town.drawRare=(g,k,x,base,size,time,night,burst=2)=>{
 if(!Town.rareAtlas){
  if(typeof Image==='undefined')return false;
  Town.rareAtlas=new Image();Town.rareAtlas.src='rare.png'
 }
 const sheet=Town.rareAtlas;
 if(!sheet.naturalWidth)return false;
 const gold=k===10,sw=sheet.naturalWidth/2,sh=sheet.naturalHeight;
 const sin=Math.sin,cos=Math.cos;
 g.save();g.translate(x,base);g.scale(size/100,size/100);
 const star=Town.star,light=gold?'#ffcd38':'#b68aff';
 const orb=(x,y,r,fill,ry=r)=>{
  g.fillStyle=fill;g.beginPath();g.ellipse(x,y,r,ry,0,0,Math.PI*2);g.fill()
 };
 g.shadowColor=light;
 if(!gold){
  g.shadowBlur=night?9:4;
  orb(0,-4,36,'#b686ff66',5);
  for(let j=0;j<16;j++){
   const a=time*1.8+j*.393;
   orb(34*cos(a),-5+4*sin(a),1.35,j%4?'#d7bcff':'#fff8a5')
  }
 }
 const y=-100+(gold?0:-2+2*sin(time*2));
 g.shadowBlur=night?7:0;
 g.drawImage(sheet,gold?0:sw,0,sw,sh,-50,y,100,100);
 g.shadowBlur=0;
 if(gold){
  const py=-88+3*sin(time*2.4);
  g.shadowBlur=night?12:5;
  const pearl=g.createRadialGradient(-2,py-3,1,0,py,8);
  pearl.addColorStop(0,'#fffdeb');pearl.addColorStop(.42,'#ffdc43');pearl.addColorStop(1,'#ef8316');
  orb(0,py,8.4,'#a55512');orb(0,py,7.1,pearl);
  star(g,-2,py-2,3,'#fff');
  g.shadowBlur=0;
  for(let j=0;j<3;j++){
   const u=(time*.26+j/3)%1;
   g.globalAlpha=.78*sin(Math.PI*u);
   orb(82*u-41,-4-sin(u*6.28)*2,9,'#fff5c8',3);
   orb(82*u-40,-6-sin(u*6.28)*2,4,'#fff9e5')
  }
  g.globalAlpha=1;
  if(night)for(const side of [-1,1])star(g,side*18,-95,3+sin(time*3),'#fffac1')
 }else{
  const a=time*1.45;
  g.shadowBlur=6;
  star(g,43*cos(a),y+37-13*cos(a)+5*sin(a),5,'#fffcd3');
  star(g,1,y+76,4+2*sin(time*3),'#fff');
  star(g,-20,y+17,5+sin(time*4),'#fff8af')
 }
 if(burst>=0&&burst<.65){
  const u=burst/.65;
  g.globalAlpha=1-u;
  for(let j=0;j<7;j++){
   const a=j*2.4;
   star(g,cos(a)*(22+u*28),-5-u*(24+24*Math.abs(sin(a))),5-u*2,j%2?light:'#ffed8b')
  }
 }
 g.restore();return true
};
Town.rareHarvest=(g,k,x,u)=>{
 g.save();g.translate(x,222-110*u);g.globalAlpha=Math.min(1,(1-u)*4);
 if(k===10){
  const point=j=>{const a=u*10-j*.19;return [Math.sin(a)*(27-j*.4),j*1.8+Math.cos(a)*7]};
  for(let j=33;j>=0;j--){
   const [px,py]=point(j),r=5-j*.12;
   g.fillStyle=j%4?'#ffbf2d':'#fff3a1';g.beginPath();g.arc(px,py,r,0,7);g.fill()
  }
  const [px,py]=point(0);g.translate(px,py);
  g.strokeStyle='#ad5e16';g.lineWidth=2;g.fillStyle='#ffcc4e';
  for(const side of [-1,1]){
   g.beginPath();g.moveTo(side*4,-4);g.lineTo(side*10,-15);g.lineTo(side*11,-9);g.stroke();
  }
  g.beginPath();g.ellipse(0,0,10,8,0,0,7);g.fill();g.stroke();
  for(const side of [-1,1]){g.fillStyle='#643515';g.beginPath();g.arc(side*4,-1,1.8,0,7);g.fill()}
  Town.star(g,0,-16,6,'#fff9ae')
 }else{
  for(let j=0;j<22;j++){
   const a=j*2.4+u*5,r=5+u*40;
   Town.star(g,Math.cos(a)*r,Math.sin(a)*r*.55+j*2,3+j%4,['#b699ff','#ffe786','#f8edff'][j%3])
  }
 }
 g.restore()
};
Town.drawBed=(ctx,atlas,s,i,x,base,sec,night,lift=0,burst=2,sleep=0)=>{
 const k=s.beds[i],trip=s.trip,shiny=!!(trip[2]>>i&1);
 ctx.save();
 function mark(text,px,py,size){
  ctx.font='bold '+size+'px "Microsoft YaHei",sans-serif';ctx.textAlign='center';
  ctx.fillStyle='#56351f';ctx.fillText(text,px,py)
 }
 if(k<0){
  ctx.fillStyle='#987038';ctx.beginPath();ctx.ellipse(x,base-5,18,5,0,0,Math.PI*2);ctx.fill();
  mark('🌱',x,base-8-lift,26)
 }else{
  const size=s.stats[5]===i?73:Town.isRare(k)?55:49;
  Town.drawSpecies(ctx,atlas,k,x,base-lift,size,sec,night||shiny,burst);
  // Eyelids use the atlas coordinates for mint and blueberry. Other sleepy caps already have closed eyes.
  if(sleep>.3&&(k===1||k===3)&&atlas.naturalWidth){
   const [sx,sy,sw,sh]=Town.frames[k],scale=size/Math.max(sw,sh);
   ctx.save();ctx.translate(x,base-lift);ctx.scale(scale,scale);
   ctx.translate(-sx-sw/2,-sy-sh);ctx.globalAlpha*=Math.min(1,(sleep-.3)*4);
   for(const eye of k===1?[410,457]:[934,986]){
    ctx.fillStyle='#ffe3b6';ctx.beginPath();ctx.ellipse(eye,225,10,10,0,0,Math.PI*2);ctx.fill();
    ctx.beginPath();ctx.moveTo(eye-8,224);ctx.quadraticCurveTo(eye,233,eye+8,224);
    ctx.strokeStyle='#653517';ctx.lineWidth=4.5;ctx.lineCap='round';ctx.stroke()
   }
   ctx.restore()
  }
  if(trip[0]===i)mark('🎒',x+size*.28,base-lift-size*.65,16);
  if(shiny)mark('✨',x-size*.33,base-lift-size*.38,15)
 }
 ctx.restore()
};
Town.hint=i=>{
 if(i<2)return '空地生长满 24 点时有机会长出';
 if(i===2)return '让空地自然长满，有机会出现稀有金冠菇';
 if(i<12)return '在农场按顺序解锁，留出一块空地，需 '+Town.cost[i]+' 孢子';
 return ['合成草莓伞和薄荷团','合成蓝莓星和夜光菇','合成烈焰菇和冰晶菇',
  '在 19:00 至次日 06:00 让空地长满，有机会出现','在装修页抽扭蛋，再到背包安置伙伴',
  '收取 Codex 完成来信或旅行礼物，再从背包播种','旅行归来有机会带回伙伴，在背包安置',
  '用三朵宇宙菇或三朵极光菇进化'][i-12]
};
Town.cost=[0,0,0,5,12,20,50,100,200,500,1000,2000];
Town.bloomGoal=96;
Town.gift=3;
Town.reward=[1,1,3,1,1,1,2,3,4,5,8,12,4,7,14,5,6,6,9,20];
// Bonuses add to the base so rare combinations cannot multiply each other.
Town.harvest=(k,giant,shiny,lucky=false)=>Town.reward[k]*(1+Number(giant)+2*Number(shiny)+Number(lucky));
Town.places='风车镇 星沙海岸 云顶邮局 蜂蜜谷 萤火森林 月亮湖'.split(' ');
Town.fishes=['锦鲤','银鱼','小河豚'];
if(typeof module!=='undefined')module.exports=Town;
