'use strict';
// All drawing coordinates are relative to the courier's feet, including while docked.
const PostLife=(()=>{
 let level=0,start=-Infinity;
 const phrases={5:'给你一颗小小的心',15:'一起跳个星星舞吧',30:'把彩虹装进你的信里'};
 const active=ms=>ms>=start&&ms-start<3600;
 function play(value,ms,animate){
  level=value;start=animate?ms:-Infinity;return phrases[value]
 }
 function pose(m,ms){
  const u=(ms-start)/3600,weight=Math.sin(Math.PI*u);
  m.kind=level===5?'wave':level===15?'swing':'airplane';m.progress=u;
  m.rotation=weight*Math.sin(6*Math.PI*u)*(level===15?.16:.055);
  m.y=-weight*(level===15?55*Math.abs(Math.sin(4*Math.PI*u)):9)
 }
 function line(g,color,width){
  g.strokeStyle=color;g.lineWidth=width;g.lineCap='round';g.lineJoin='round';g.stroke()
 }
 function fill(g,color,border='#743e24',width=5){
  g.fillStyle=color;g.fill();line(g,border,width)
 }
 function bag(g,alpha){
  g.save();g.globalAlpha*=alpha;g.translate(-101,-85);g.rotate(-.22);
  g.beginPath();g.roundRect(-98,-65,198,118,37);fill(g,'#a26332');
  g.beginPath();g.roundRect(-102,-72,200,73,29);fill(g,'#d89346');
  g.beginPath();g.roundRect(-93,-63,182,54,22);
  g.setLineDash([7,6]);line(g,'#ffe3a6',3);g.setLineDash([]);
  g.beginPath();g.roundRect(-63,-23,42,42,10);fill(g,'#ffd06b');
  g.beginPath();g.moveTo(-55,-2);g.lineTo(-29,-2);line(g,'#91502d',5);
  g.restore()
 }
 function behind(g,sky,ms){
  if(sky===1){
   g.save();g.translate(-6,-159);g.rotate(.014*Math.sin(ms/890));g.scale(.91,1);
   g.beginPath();g.moveTo(0,-360);g.lineTo(155,0);g.quadraticCurveTo(168,32,131,23);
   line(g,'#603721',15);line(g,'#ffc15e',7);
   g.beginPath();g.moveTo(-255,-242);g.bezierCurveTo(-196,-392,167,-391,248,-242);
   for(let i=0;i<5;i++)g.quadraticCurveTo(198-i*100,-277,148-i*100,-242);
   fill(g,'#4d9987');
   for(const side of [-1,1]){
    g.beginPath();g.moveTo(0,-353);g.quadraticCurveTo(side*118,-329,side*150,-243);
    g.quadraticCurveTo(side*95,-278,side*50,-243);g.quadraticCurveTo(side*48,-332,0,-353);
    fill(g,'#ffe0a2','#854b2f',4)
   }
   g.restore()
  }
  if(sky===0){
   g.save();g.translate(-143,-420);
   for(let i=0;i<5;i++){
    const a=i*.85+ms/1050;
    g.globalAlpha=.72+.22*Math.sin(a);
    g.beginPath();g.moveTo(-29,0);g.lineTo(-46-6*Math.cos(a),0);
    line(g,'#a66226',11);line(g,'#ffdc72',6);g.rotate(.56)
   }
   g.restore()
  }
 }
 function front(g,sky,ms,bond){
  if(sky===2){
   g.save();
   for(let i=0;i<8;i++){
    const f=(ms/4700+i*.36)%1;
    g.globalAlpha=.95*Math.sin(Math.PI*f);
    g.beginPath();g.arc((i%2?1:-1)*(165+Math.sin(i+6*f)*37),-492+f*455,5+i%3,0,Math.PI*2);
    fill(g,'#fffdf2','#c8dfeb',1.5)
   }
   g.restore()
  }
  if(!bond)return;
  const u=(ms-start)/3600;
  const colors=['#ef6c59','#ffb648','#f9d467','#79bf76','#77bfdf','#b298da'];
  for(let i=0;i<(level===30?18:8);i++){
   const a=(u*1.6+i*.37)%1,side=i%2?1:-1;
   g.save();g.globalAlpha=Math.sin(Math.PI*u)*Math.sin(a*Math.PI);
   g.translate(side*(141+51*Math.sin(i*3.6+a*4)),-95-342*a);
   g.rotate(.23*Math.sin(9*a+i));g.beginPath();
   if(level===5){
    g.moveTo(0,17);g.bezierCurveTo(-41,-7,-9,-29,0,-11);g.bezierCurveTo(11,-29,39,-7,0,17);
    fill(g,'#f78379','#8c4132',3)
   }else{
    for(let j=0;j<8;j++){
     const r=j%2?6:16;
     g.lineTo(r*Math.cos(j*Math.PI/4),r*Math.sin(j*Math.PI/4))
    }
    g.closePath();fill(g,level===30?colors[Math.floor(i/2)%6]:'#ffdc6f','#995d32',3)
   }
   g.restore()
  }
 }
 return {bag,behind,front,pose,play,active,stop(){start=-Infinity}}
})();
