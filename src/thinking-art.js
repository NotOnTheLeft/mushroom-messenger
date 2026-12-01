(function(root){'use strict';
 class ThinkingArt{
  constructor(){this.body=null;}
  draw(g,sheet,blend,ms){if(!this.body){this.body=document.createElement('canvas');this.body.width=this.body.height=512;const b=this.body.getContext('2d');b.drawImage(sheet,0,0);b.globalCompositeOperation='destination-out';b.beginPath();b.moveTo(325,279);b.bezierCurveTo(339,300,348,341,343,372);b.lineTo(512,372);b.lineTo(512,275);b.closePath();b.fill();b.globalCompositeOperation='source-over';b.strokeStyle='#715136';b.lineWidth=5;b.lineCap='round';b.beginPath();b.moveTo(333,308);b.quadraticCurveTo(347,340,343,371);b.stroke();}
   if(blend<.015){g.drawImage(sheet,0,0,512,512,-220,-440,440,440);return;}
   g.drawImage(this.body,0,0,512,512,-220,-440,440,440);const x=86-59*blend,y=-148-78*blend+Math.sin(ms/1100)*blend*.8;g.save();g.lineCap='round';g.lineJoin='round';g.beginPath();g.moveTo(62,-189);g.quadraticCurveTo(82,-160-13*blend,x,y);g.strokeStyle='#775338';g.lineWidth=25;g.stroke();g.strokeStyle='#f7e1b9';g.lineWidth=20;g.stroke();g.globalAlpha*=blend;g.strokeStyle='#a77e56';g.lineWidth=1.5;g.beginPath();g.moveTo(x-5,y-2);g.quadraticCurveTo(x,y+1,x+5,y-3);g.stroke();
   for(const [ex,ey]of [[-25,-256],[47,-258]]){const skin=g.createRadialGradient(ex,ey,3,ex,ey,20);skin.addColorStop(0,'#f8e6c6');skin.addColorStop(.72,'#f8e6c6');skin.addColorStop(1,'#f8e6c600');g.fillStyle=skin;g.fillRect(ex-20,ey-20,40,40);g.fillStyle='#70452e';g.beginPath();g.ellipse(ex-2,ey-3,4.8,7.6,-.1,0,Math.PI*2);g.fill();g.strokeStyle='#956a42';g.lineWidth=2;g.beginPath();g.moveTo(ex-9,ey-17);g.quadraticCurveTo(ex-2,ey-22,ex+5,ey-18);g.stroke();}
   g.restore();
  }
 }
 root.ThinkingArt=ThinkingArt;
})(typeof window==='object'?window:globalThis);
