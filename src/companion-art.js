(function(root){'use strict';
 const leaf=(g,x,y,size,angle=0)=>NaturalLeaf.draw(g,x,y,size,angle);
 const oval=(g,x,y,rx,ry,color)=>{g.fillStyle=color;g.beginPath();g.ellipse(x,y,rx,ry,0,0,Math.PI*2);g.fill();};
 class CompanionArt{
  constructor(){this.can=typeof WateringCan==='function'?new WateringCan():null;}
  face(g,kind,t){if(!['pat','blink'].includes(kind))return;const close=Math.sin(Math.min(1,t)*Math.PI);if(close<.15)return;g.save();g.globalAlpha=Math.min(1,close*3);for(const [x,y]of [[-25,-256],[47,-258]]){const skin=g.createRadialGradient(x,y,0,x,y,20);skin.addColorStop(0,'#f8e6c6');skin.addColorStop(.7,'#f8e6c6');skin.addColorStop(1,'#f8e6c600');g.fillStyle=skin;g.fillRect(x-20,y-20,40,40);g.strokeStyle='#6f472e';g.lineWidth=4;g.lineCap='round';g.beginPath();g.moveTo(x-7,y+2);g.quadraticCurveTo(x,y+8,x+7,y+2);g.stroke();}g.restore();}
  reaction(g,kind,t,ms){if(kind==='pat'){g.save();g.globalAlpha=Math.sin(t*Math.PI);for(let i=0;i<3;i++){const x=170+i*83,y=155-Math.sin(t*Math.PI)*35-i%2*12;g.fillStyle=i%2?'#e2ac9c':'#d7bb8e';g.beginPath();g.moveTo(x,y+4);g.bezierCurveTo(x-18,y-8,x-9,y-20,x,y-10);g.bezierCurveTo(x+9,y-20,x+18,y-8,x,y+4);g.fill();}g.restore();}if(kind==='nap'){g.save();g.globalAlpha=.9*Math.sin(Math.min(1,t/.1)*Math.PI/2);leaf(g,267,445,85,-.12);g.restore();}if(kind==='care'&&this.can){const a=Math.sin(t*Math.PI);g.save();g.globalAlpha=a;this.can.draw(g,438,465,-.35,.34);for(let i=0;i<4;i++){const u=(ms/650+i*.21)%1;oval(g,395-u*8,485+u*53,2,4,'#9fc8d4');}g.restore();}}
  plant(g,ms,c,care=false){
   if(!c?.preferences?.persistentGarden)return;
   const stage=c.growth||0,ink='#794328',sway=Math.sin(ms/1700)*(care?4:1.5);
   g.save();g.translate(407,582);g.scale(1.22,1.22);g.lineJoin='round';
   function edge(color=ink,width=2.6){g.strokeStyle=color;g.lineWidth=width;g.stroke()}
   function bead(x,y,w,h,color,line=ink){oval(g,x,y,w,h,color);edge(line,2)}
   function stem(x,y){g.beginPath();g.moveTo(0,-31);g.quadraticCurveTo(x*.18,y+11,x,y);edge('#547239',4)}
   function flower(x,y,r){
    g.save();g.translate(x,y);
    for(let i=0;i<6;i++){g.rotate(Math.PI/3);bead(0,-r*.6,r*.39,r*.54,'#fff6d4','#a46430')}
    bead(0,0,r*.42,r*.42,'#ffb72d','#ad6022');g.restore()
   }
   oval(g,0,2,35,5,'#47321736');
   g.beginPath();g.moveTo(-26,-28);g.lineTo(-20,-2);g.quadraticCurveTo(0,6,20,-2);g.lineTo(26,-28);g.closePath();g.fillStyle='#d67a4e';g.fill();edge();
   bead(0,-27,30,9,'#ffc789');oval(g,0,-28,24,5,'#845032');
   oval(g,-12,-12,3,5,'#ffb881');oval(g,0,-10,3,3,'#ffe1a3');
   if(!stage)bead(0,-31,6,4,'#ffdf8c');
   else{
    const y=-43-stage*10;
    if(c.plant!=='mushroom'||stage===1)stem(sway,y);
    leaf(g,-12,-38,16,-.48);leaf(g,12,-39,16,.48);
    if(stage===1)leaf(g,sway,-52,10,-.12);
    if(stage>=2){
     if(c.plant==='mushroom'){
      const x=sway+6,r=14+stage*3;
      bead(x,(y-30)/2,11,(-30-y)/2,'#ffe6bc');
      g.beginPath();g.moveTo(x-r,y+3);g.bezierCurveTo(x-r,y-9,x-9,y-17,x,y-17);
      g.bezierCurveTo(x+10,y-17,x+r,y-8,x+r,y+3);g.quadraticCurveTo(x,y+11,x-r,y+3);
      g.fillStyle='#ef5736';g.fill();edge();
      oval(g,x-6,y-8,5,4,'#fff2ca');oval(g,x+10,y-3,4,3,'#fff2ca');
      stem(-21,-51);flower(-21,-51,11+stage);
     }else if(c.plant==='tulip'){
      g.save();g.translate(sway,y);g.scale(.65+stage*.12,.65+stage*.12);
      g.beginPath();g.moveTo(-18,-16);g.lineTo(-7,-9);g.lineTo(0,-20);g.lineTo(8,-9);g.lineTo(18,-16);
      g.bezierCurveTo(23,24,-23,24,-18,-16);g.fillStyle='#ff8190';g.fill();edge();
      oval(g,-9,-2,3,6,'#ffcfbb');g.restore()
     }else flower(sway,y,9+stage*3.2);
     if(stage>=3){stem(24,-48);flower(24,-48,9)}
     if(stage===4){stem(-26,-67);flower(-26,-67,10)}
    }
   }
   g.restore()
  }
 }
 root.CompanionArt=CompanionArt;
})(typeof window==='object'?window:globalThis);
