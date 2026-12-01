(function(root){'use strict';
 const leaf=(g,x,y,size,angle=0)=>NaturalLeaf.draw(g,x,y,size,angle);
 const oval=(g,x,y,rx,ry,color)=>{g.fillStyle=color;g.beginPath();g.ellipse(x,y,rx,ry,0,0,Math.PI*2);g.fill();};
 class CompanionArt{
  constructor(){this.can=typeof WateringCan==='function'?new WateringCan():null;}
  face(g,kind,t){if(!['pat','blink'].includes(kind))return;const close=Math.sin(Math.min(1,t)*Math.PI);if(close<.15)return;g.save();g.globalAlpha=Math.min(1,close*3);for(const [x,y]of [[-25,-256],[47,-258]]){const skin=g.createRadialGradient(x,y,0,x,y,20);skin.addColorStop(0,'#f8e6c6');skin.addColorStop(.7,'#f8e6c6');skin.addColorStop(1,'#f8e6c600');g.fillStyle=skin;g.fillRect(x-20,y-20,40,40);g.strokeStyle='#6f472e';g.lineWidth=4;g.lineCap='round';g.beginPath();g.moveTo(x-7,y+2);g.quadraticCurveTo(x,y+8,x+7,y+2);g.stroke();}g.restore();}
  reaction(g,kind,t,ms){if(kind==='pat'){g.save();g.globalAlpha=Math.sin(t*Math.PI);for(let i=0;i<3;i++){const x=170+i*83,y=155-Math.sin(t*Math.PI)*35-i%2*12;g.fillStyle=i%2?'#e2ac9c':'#d7bb8e';g.beginPath();g.moveTo(x,y+4);g.bezierCurveTo(x-18,y-8,x-9,y-20,x,y-10);g.bezierCurveTo(x+9,y-20,x+18,y-8,x,y+4);g.fill();}g.restore();}if(kind==='nap'){g.save();g.globalAlpha=.9*Math.sin(Math.min(1,t/.1)*Math.PI/2);leaf(g,267,445,85,-.12);g.restore();}if(kind==='care'&&this.can){const a=Math.sin(t*Math.PI);g.save();g.globalAlpha=a;this.can.draw(g,438,465,-.35,.34);for(let i=0;i<4;i++){const u=(ms/650+i*.21)%1;oval(g,395-u*8,485+u*53,2,4,'#9fc8d4');}g.restore();}}
  plant(g,ms,c,care=false){if(!c?.preferences?.persistentGarden)return;const growth=c.growth||0,x=390,y=583,sway=Math.sin(ms/1700)*(care?4:1.4),droop=c.lastWatered&&Date.now()-c.lastWatered>3*86400000?.25:0;
   g.save();g.translate(x,y);oval(g,0,1,34,6,'#b6aa8a33');g.fillStyle='#d3ac83';g.strokeStyle='#9c825e';g.lineWidth=2;g.beginPath();g.moveTo(-25,-27);g.lineTo(-19,0);g.quadraticCurveTo(0,8,19,0);g.lineTo(25,-27);g.closePath();g.fill();g.stroke();oval(g,0,-27,27,7,'#e9c69b');oval(g,0,-28,22,4,'#a3906f');if(!growth){oval(g,0,-30,5,3,'#d4c794');g.restore();return;}
   const h=15+growth*11;g.strokeStyle='#829a65';g.lineWidth=3;g.beginPath();g.moveTo(0,-30);g.quadraticCurveTo(-5,-30-h/2,sway,-30-h);g.stroke();leaf(g,-9,-37-h*.2,11,-.6+droop);leaf(g,8,-34-h*.5,10,.55-droop);
   if(growth>=3){const fy=-30-h;if(c.plant==='mushroom'){g.fillStyle='#d88872';g.beginPath();g.ellipse(sway,fy,19,12,0,Math.PI,Math.PI*2);g.quadraticCurveTo(sway,fy+6,sway-19,fy);g.fill();oval(g,sway-5,fy-5,3,3,'#fff0d1');oval(g,sway+7,fy-5,3,2,'#fff0d1');}else if(c.plant==='tulip'){for(const offset of [-7,0,7])oval(g,sway+offset,fy-4,7,12,'#d5a49b');}else{for(let i=0;i<6;i++){const a=i*Math.PI/3;oval(g,sway+Math.cos(a)*10,fy+Math.sin(a)*10,7,7,'#f4e8bd');}oval(g,sway,fy,6,6,'#dcb867');}}g.restore();
  }
 }
 root.CompanionArt=CompanionArt;
})(typeof window==='object'?window:globalThis);
