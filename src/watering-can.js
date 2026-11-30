(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else Object.assign(root,api);})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const TIP={x:-126,y:-16};
 function path(g,draw,fill,stroke='#896f50',width=2.5){g.beginPath();draw(g);if(fill){g.fillStyle=fill;g.fill();}if(stroke){g.strokeStyle=stroke;g.lineWidth=width;g.stroke();}}
 function oval(g,x,y,rx,ry,fill,stroke,width=2){path(g,c=>c.ellipse(x,y,rx,ry,0,0,Math.PI*2),fill,stroke,width);}
 function leaf(g,x,y,angle,size){g.save();g.translate(x,y);g.rotate(angle);path(g,c=>{c.moveTo(-size,0);c.bezierCurveTo(-size*.4,-size*.8,size*.7,-size*.65,size,0);c.bezierCurveTo(size*.4,size*.65,-size*.7,size*.7,-size,0);},'#9cab79','#72855e',1.3);path(g,c=>{c.moveTo(-size,0);c.lineTo(size,0);},null,'#dbe2b9',1);g.restore();}
 function body(g){g.moveTo(-44,-29);g.bezierCurveTo(-50,-15,-48,22,-36,40);g.bezierCurveTo(-23,57,29,58,44,37);g.bezierCurveTo(54,22,53,-13,45,-29);g.closePath();}
 function paint(g){g.save();g.lineCap='round';g.lineJoin='round';
  // Rear loop and bridge handle: light enamel with a small wooden grip.
  path(g,c=>{c.moveTo(39,-20);c.bezierCurveTo(88,-56,108,-23,91,12);c.bezierCurveTo(83,31,63,41,45,32);},null,'#647f6b',9);
  path(g,c=>{c.moveTo(44,-22);c.bezierCurveTo(87,-48,99,-21,85,9);c.bezierCurveTo(76,27,59,34,46,28);},null,'#b5cbb0',3);
  path(g,c=>{c.moveTo(-30,-24);c.bezierCurveTo(-36,-88,39,-92,38,-25);},null,'#6c8570',6.5);
  path(g,c=>{c.moveTo(-28,-28);c.bezierCurveTo(-29,-79,33,-82,35,-29);},null,'#b5cbb0',2);
  g.save();g.translate(3,-72);g.rotate(-.05);path(g,c=>c.roundRect(-19,-5.5,38,11,5),'#cdaa78','#9d8059',1.5);for(let i=0;i<4;i++)path(g,c=>{c.moveTo(-11+i*7,-2);c.lineTo(-11+i*7,2);},null,'#b79565',.8);g.restore();
  // Long tapered spout, a brass collar and a perforated sprinkler rose.
  const spout=g.createLinearGradient(-118,-30,-48,18);spout.addColorStop(0,'#a6bca2');spout.addColorStop(.5,'#dbe6c9');spout.addColorStop(1,'#819c86');
  path(g,c=>{c.moveTo(-41,15);c.bezierCurveTo(-69,17,-85,-5,-110,-9);c.lineTo(-114,-29);c.bezierCurveTo(-86,-32,-66,-7,-43,-8);c.closePath();},spout,'#77896b',2.6);
  path(g,c=>{c.moveTo(-49,-4);c.bezierCurveTo(-74,-1,-89,-24,-108,-24);},null,'#f0f2d7',2.2);
  g.save();g.translate(-105,-20);g.rotate(-.23);path(g,c=>c.roundRect(-5,-11,10,22,3),'#d5b774','#9d8755',1.4);path(g,c=>{c.moveTo(-2,-8);c.lineTo(-2,7);},null,'#f8e7ae',1.1);g.restore();
  g.save();g.translate(-119,-19);g.rotate(-.35);oval(g,0,0,9.5,16,'#829e89','#657d69',2);oval(g,-2,0,5.5,12,'#c8d9bd','#6f866f',1);for(const [x,y]of [[-3,-7],[0,-4],[-4,0],[0,4],[-3,7]])oval(g,x,y,.95,1.25,'#6c856f',null);g.restore();
  const enamel=g.createLinearGradient(-40,-32,45,52);enamel.addColorStop(0,'#fff6dc');enamel.addColorStop(.42,'#f8e9c7');enamel.addColorStop(1,'#d7c59d');
  path(g,body,enamel,'#927952',2.6);
  g.save();g.beginPath();body(g);g.clip();const glow=g.createRadialGradient(-24,-11,0,-24,-11,75);glow.addColorStop(0,'#fffdf1b0');glow.addColorStop(1,'#fffdf100');g.fillStyle=glow;g.fillRect(-55,-40,115,105);g.strokeStyle='#b99d6c';g.lineWidth=.65;g.globalAlpha=.13;for(let i=0;i<85;i++){const x=-50+((i*37.23)%107),y=-35+((i*17.79)%95);g.beginPath();g.moveTo(x,y);g.lineTo(x+1+(i%3),y+.5);g.stroke();}g.restore();
  path(g,c=>{c.moveTo(-39,-12);c.bezierCurveTo(-41,11,-35,31,-29,35);},null,'#fff9e6',3.1);
  path(g,c=>{c.moveTo(-27,43);c.quadraticCurveTo(5,54,31,41);},null,'#b49b72',1.5);
  // Open filling rim and its blue-green water surface.
  oval(g,1,-29,45,10,'#b5b598','#8a815e',2.3);oval(g,1,-30,36,6,'#698e82',null);path(g,c=>{c.moveTo(-25,-31);c.quadraticCurveTo(-4,-35,20,-31);},null,'#d4e6cf',1.5);path(g,c=>{c.moveTo(-36,-25);c.quadraticCurveTo(0,-18,37,-25);},null,'#fff6dd',2);
  // Mushroom medallion and little botanical details match the messenger.
  oval(g,5,14,23,24,'#fff7df','#c5b58c',1.2);oval(g,5,32,10,2,'#dce1be',null);
  path(g,c=>c.roundRect(1,11,8,17,3),'#f5e2b9','#9a7c50',1.3);
  path(g,c=>{c.moveTo(-10,12);c.bezierCurveTo(-12,0,-1,-7,5,-7);c.bezierCurveTo(14,-7,23,3,21,12);c.quadraticCurveTo(6,17,-10,12);},'#d98268','#a96b50',1.5);
  oval(g,-2,3,3.1,3.6,'#fff1d2',null);oval(g,10,-1,3,2.7,'#fff1d2',null);oval(g,15,8,2.3,2.3,'#fff1d2',null);
  leaf(g,-12,32,-.65,6);leaf(g,23,31,.7,5);path(g,c=>{c.moveTo(-13,36);c.quadraticCurveTo(3,42,23,35);},null,'#a2af83',1.2);
  for(let i=0;i<3;i++)path(g,c=>{c.moveTo(-34,5+i*8);c.lineTo(-29+(i%2)*2,5+i*8);},null,'#bfac83',1.5);
  path(g,c=>{c.moveTo(79,13);c.quadraticCurveTo(87,25,78,37);},null,'#b79e66',1.1);leaf(g,78,36,-.9,9);
  g.restore();
 }
 class WateringCan{
  constructor(){this.cache=null;}
  nozzle(x,y,angle=0,scale=1){return{x:x+(TIP.x*Math.cos(angle)-TIP.y*Math.sin(angle))*scale,y:y+(TIP.x*Math.sin(angle)+TIP.y*Math.cos(angle))*scale};}
  draw(g,x,y,angle=0,scale=1){g.save();g.translate(x,y);g.rotate(angle);g.scale(scale,scale);if(!this.cache&&typeof document==='object'){const c=document.createElement('canvas');c.width=520;c.height=340;const ctx=c.getContext('2d');ctx.scale(2,2);ctx.translate(145,95);paint(ctx);this.cache=c;}if(this.cache)g.drawImage(this.cache,-145,-95,260,170);else paint(g);g.restore();}
 }
 return{WateringCan};
});
