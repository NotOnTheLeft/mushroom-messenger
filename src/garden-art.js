(function(root){'use strict';
 const colors=['#e88b82','#edb276','#eadb88','#a7c89b','#8cc4cd','#a1a9d4','#c7a1c9'];
 function ellipse(g,x,y,rx,ry,color,stroke){g.beginPath();g.ellipse(x,y,rx,ry,0,0,Math.PI*2);g.fillStyle=color;g.fill();if(stroke){g.strokeStyle=stroke;g.lineWidth=3;g.stroke();}}
 function leaf(g,x,y,size,rotation=0){NaturalLeaf.draw(g,x,y,size,rotation);}
 function drop(g,x,y,size,alpha=1){g.save();g.globalAlpha=alpha;g.fillStyle='#86bdcf';g.beginPath();g.moveTo(x,y-size);g.bezierCurveTo(x-size,y,x-size*.5,y+size,x,y+size);g.bezierCurveTo(x+size*.5,y+size,x+size,y,x,y-size);g.fill();g.restore();}
 class GardenArt{
  constructor(motion){this.motion=motion;this.pointer={x:385,y:175};this.last={};this.water=new WaterParticles();this.can=new WateringCan();this.waterSession=null;this.lastFrame=null;this.visualFlow=0;this.canPose={x:385,y:135,angle:-.12,alpha:0};}
  controlAt(x,y){if(Math.hypot(x-65,y-548)<35)return 'water';if(this.motion.active&&Math.hypot(x-457,y-548)<32)return 'stop';if(this.motion.active&&this.last.rainbowReady&&this.motion.phase==='rainbow'){const d=Math.hypot(x-260,y-355);if(y<355&&d>147&&d<232)return 'rainbow';}return null;}
  back(g,ms){const s=this.motion.snapshot(ms);this.last=s;const dt=Math.min(.05,Math.max(0,(ms-(this.lastFrame??ms-16))/1000));this.lastFrame=ms;const phone=this.motion.inputSource==='phone',anchor=phone?{x:Math.max(100,Math.min(420,(this.motion.remotePosition?.x??.5)*520)),y:Math.max(92,Math.min(390,(this.motion.remotePosition?.y??92/600)*600))+40}:this.pointer;
   if(this.waterSession!==this.motion.started){this.waterSession=this.motion.started;this.water.reset();this.visualFlow=0;this.canPose={x:anchor.x+(phone?0:28),y:anchor.y-(phone?40:65),angle:-.06,alpha:0};}
   const retreat=['drink','rainbow','slide','wave'].includes(s.phase)?1:0,follow=1-Math.exp(-dt/.075),soft=1-Math.exp(-dt/.15),pose=this.canPose;
   const previousX=pose.x;pose.x+=(anchor.x+(phone?0:retreat*30)-pose.x)*follow;pose.y+=(anchor.y-40-retreat*18-pose.y)*follow;const inertia=Math.max(-.12,Math.min(.12,(pose.x-previousX)/Math.max(.008,dt)/2200));pose.angle+=(-.12-s.flow*.22+inertia-pose.angle)*soft;pose.alpha+=(1-retreat-pose.alpha)*soft;
   this.visualFlow+=(s.flow-this.visualFlow)*(1-Math.exp(-dt/.085));if(s.flow===0&&this.visualFlow<.01)this.visualFlow=0;
   const tip=this.can.nozzle(pose.x,pose.y,pose.angle,.68);this.water.update(ms,{flow:this.visualFlow*pose.alpha,from:tip,to:{x:Math.max(175,Math.min(350,tip.x-35)),y:270-80*s.umbrellaOpen},floor:568,cap:true,roof:s.umbrellaOpen>.55});
   const shift=s.phase==='slide'&&s.slide!==null?gardenRainbowShift(s.slide):0;
   if(s.rainbow>0){g.save();g.globalAlpha=.86*s.outro*easeGarden(s.rainbow/.2);g.lineCap='round';colors.forEach((c,i)=>{const progress=easeGarden((s.rainbow-i*.035)/(1-i*.035));if(progress<=0)return;g.beginPath();g.strokeStyle=c;g.lineWidth=10;g.arc(260,355+shift,205-i*10,Math.PI,Math.PI+Math.PI*progress);g.stroke();});g.restore();
    for(const [i,x]of [60,460].entries()){const puff=easeGarden((s.rainbow-i*.35)/.4);if(puff<=0)continue;g.save();g.globalAlpha=puff*s.outro;g.translate(x,355+shift);g.scale(.6+.4*puff,.6+.4*puff);ellipse(g,0,0,35,15,'#faf7ed');ellipse(g,-17,-8,20,15,'#faf7ed');ellipse(g,12,-14,23,21,'#faf7ed');g.restore();}}
   if(s.flower>0){for(const [i,x]of [115,405].entries()){const growth=easeGarden((s.flower-i*.18)/(1-i*.18));if(growth<.01)continue;g.save();g.globalAlpha=s.outro;g.translate(x,570);g.scale(growth,growth);g.strokeStyle='#869e6a';g.lineWidth=4;g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(-8,-25,Math.sin(ms/800+i)*3,-48);g.stroke();leaf(g,-11,-17,12,-.6);leaf(g,8,-27,11,.5);const petals=easeGarden((growth-.35)/.65);for(let p=0;p<5;p++){const a=p*Math.PI*2/5+ms/15000;ellipse(g,Math.cos(a)*10*petals,-48+Math.sin(a)*10*petals,8*petals,8*petals,i?'#d9b8cb':'#ebc490');}ellipse(g,0,-48,6,6,'#e7b75e');g.restore();}}
  }
  actor(g,sheet,idleArt,ms){const m=this.motion,s=this.last;let x=260,y=580,scale=1,angle=0;
   if(s.phase==='slide'&&s.slide!==null){({x,y,scale,angle}=gardenSlidePose(s.slide));}
   else if(s.phase==='rain'){const age=ms-(m.pourAt??ms),catchRain=Math.sin(age/70)*Math.exp(-age/260);x+=3*catchRain;angle=catchRain*.018+Math.sin(ms/800)*.006;scale=1+catchRain*.006;y+=Math.sin(ms/800)*.9;}
   else if(s.phase==='wave'){angle=Math.sin((ms-m.waveAt)/280)*.02*easeGarden((ms-m.waveAt)/260)*s.outro;}
   g.save();g.translate(x,y);g.rotate(angle);g.scale(scale,scale);
   if(s.umbrellaOpen>.005){const open=s.umbrellaOpen;g.save();g.translate(8,-393+24*(1-open));g.rotate((1-open)*.35);g.scale(.4+.6*open,open);g.globalAlpha=Math.min(1,open*3);g.strokeStyle='#6e8252';g.lineWidth=6;g.beginPath();g.moveTo(120,170);g.quadraticCurveTo(150,75,120,0);g.stroke();leaf(g,0,-18,195,-.12);g.restore();}
   const drinking=s.phase==='drink',drinkT=drinking?Math.min(1,Math.max(0,(ms-m.drinkAt)/1700)):0,lift=drinking?easeGarden(drinkT/.28)*(1-easeGarden((drinkT-.72)/.28)):0;
   if(typeof Forest!=='undefined'&&Forest.draw(g,0,{kind:s.phase==='rainbow'?'wave':s.phase,progress:(ms%2400)/2400},ms)){g.restore();return}
   if(drinking){if(!this.drinkBody){this.drinkBody=document.createElement('canvas');this.drinkBody.width=this.drinkBody.height=512;const b=this.drinkBody.getContext('2d');b.drawImage(sheet,0,0);/* Remove the complete original arm silhouette, including its outer ink and antialias fringe. */b.globalCompositeOperation='destination-out';b.beginPath();b.moveTo(325,279);b.bezierCurveTo(339,300,348,341,343,372);b.lineTo(512,372);b.lineTo(512,275);b.closePath();b.fill();b.globalCompositeOperation='source-over';/* Restore only the torso edge under the animated shoulder. */b.strokeStyle='#715136';b.lineWidth=5;b.lineCap='round';b.beginPath();b.moveTo(333,308);b.quadraticCurveTo(347,340,343,371);b.stroke();}g.drawImage(this.drinkBody,0,0,512,512,-220,-440,440,440);}

   else if(s.phase==='slide'&&idleArt?.ready)idleArt.draw(g,'swing',(ms/3300)%1,1);else g.drawImage(sheet,0,0,512,512,-220,-440,440,440);
   if(drinking){const shoulder={x:62,y:-195},angle=lift*2.6,sip=lift>.95?Math.sin(drinkT*55)*1.3:0;const hand={x:shoulder.x+24*Math.cos(angle)-47*Math.sin(angle),y:shoulder.y+24*Math.sin(angle)+47*Math.cos(angle)+sip};g.save();g.lineCap='round';g.lineJoin='round';g.beginPath();g.moveTo(shoulder.x,shoulder.y+6);g.quadraticCurveTo(shoulder.x+17*(1-lift),shoulder.y+28*(1-lift)+10,hand.x,hand.y);g.strokeStyle='#775338';g.lineWidth=25;g.stroke();g.strokeStyle='#f7e1b9';g.lineWidth=20;g.stroke();g.restore();g.save();g.translate(hand.x,hand.y-12);g.rotate(-.12-lift*.42);if(this.drinkVessel)this.drinkVessel(g,0,0,lift);else{leaf(g,0,0,29,0);drop(g,-8,-7,5,1-easeGarden((drinkT-.38)/.2));}g.restore();if(lift>.9){g.save();g.strokeStyle='#946843';g.lineWidth=2.4;g.beginPath();g.ellipse(13,-242,3,4,0,0,Math.PI*2);g.stroke();g.restore();}}

   if(s.phase==='wave'||s.phase==='rainbow'&&s.rainbow>.35){const fade=s.phase==='wave'?easeGarden((ms-m.waveAt)/260)*s.outro:easeGarden((s.rainbow-.35)/.25)*s.outro;g.save();g.globalAlpha=fade;g.translate(98,-205);g.rotate(Math.sin(ms/330)*.24-.35);ellipse(g,0,-17,19,37,'#f7e1b9','#7f593d');g.restore();}
   g.restore();
  }
  front(g,ms){const m=this.motion,s=this.last;if(!m.active)return;const p=this.pointer;
   if(this.canPose.alpha>.01){g.save();g.globalAlpha=this.canPose.alpha;this.can.draw(g,this.canPose.x,this.canPose.y,this.canPose.angle,.68);g.restore();}
   this.water.draw(g,ms,{cap:true,floor:568});
   if(s.rainbow>0){for(let i=0;i<13;i++){const a=i*2.399+ms/2000,x=260+Math.cos(a)*(130+i*5),y=220+Math.sin(a)*95;g.save();g.globalAlpha=s.rainbow*s.outro*(.2+.35*Math.sin(ms/650+i)**2);g.fillStyle=colors[i%7];g.translate(x,y);g.rotate(ms/1000+i);g.beginPath();g.moveTo(0,-7);g.lineTo(2,-2);g.lineTo(7,0);g.lineTo(2,2);g.lineTo(0,7);g.lineTo(-2,2);g.lineTo(-7,0);g.lineTo(-2,-2);g.closePath();g.fill();g.restore();}}
   const message=s.phase==='rainbow'?(s.rainbowReady?'彩虹来啦！点一下，让我滑下来':'小雨停啦，等一道彩虹慢慢展开'):s.phase==='slide'?'出发！把好心情送给你！':s.phase==='wave'?'谢谢你，今天也要开心呀！':s.phase==='drink'?'接一口小雨，甜甜的～':s.umbrella&&s.phase==='rain'?'够啦，要长成大蘑菇啦！':s.phase==='rain'?'把邮包藏好，接住你的小雨滴':'移到帽子上方按住洒水 · 双击结束';
   if(m.inputSource!=='phone'||['drink','rainbow','slide','wave'].includes(s.phase))SpeechBubble.draw(g,{text:message,opacity:s.outro});
  }
  controls(g,visible){if(!visible&&!this.motion.active)return;g.save();g.fillStyle=this.motion.active?'#e4eedc':'#fbf6e7';g.strokeStyle='#aebc99';g.lineWidth=2;g.beginPath();g.arc(65,548,32,0,Math.PI*2);g.fill();g.stroke();drop(g,65,547,11);if(this.motion.active){g.beginPath();g.arc(457,548,29,0,Math.PI*2);g.fillStyle='#fff7e9';g.fill();g.stroke();g.font='30px sans-serif';g.fillStyle='#9a927c';g.textAlign='center';g.fillText('×',457,558);}g.restore();}
 }
 root.GardenArt=GardenArt;
})(typeof window==='object'?window:globalThis);
