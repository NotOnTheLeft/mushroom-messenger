'use strict';
// All coordinates use the existing farm or pet canvas units.
const PostArt=(()=>{
 const tiles=new Map();
 function stamp(g,key,x,y,w,h,paint){
  if(!tiles.has(key)){
   const tile=document.createElement('canvas');
   tile.width=w*2;tile.height=h*2;
   const brush=tile.getContext('2d',{willReadFrequently:true});
   brush.scale(2,2);brush.translate(-x,-y);
   brush.lineJoin=brush.lineCap='round';
   paint(brush);tiles.set(key,tile);
  }
  g.drawImage(tiles.get(key),x,y,w,h);
 }
 function wash(g,x,y,r,color){
  const light=g.createRadialGradient(x,y,0,x,y,r);
  light.addColorStop(0,color);light.addColorStop(1,color.slice(0,7)+'00');
  g.fillStyle=light;g.fillRect(x-r,y-r,r*2,r*2);
 }
 function tools(g){
  const fill=(color,stroke,width=2)=>{
   if(color){g.fillStyle=color;g.fill()}
   if(stroke){g.strokeStyle=stroke;g.lineWidth=width;g.stroke()}
  };
  const oval=(x,y,w,h,color,stroke,width)=>{
   g.beginPath();g.ellipse(x,y,w,h,0,0,7);fill(color,stroke,width)
  };
  const box=(x,y,w,h,r,color,stroke,width)=>{
   g.beginPath();g.roundRect(x,y,w,h,r);fill(color,stroke,width)
  };
  const line=(path,stroke,width,color)=>{
   const p=new Path2D(path);
   if(color){g.fillStyle=color;g.fill(p)}
   g.strokeStyle=stroke;g.lineWidth=width;g.stroke(p);
  };
  const glaze=(x,w,...colors)=>{
   const color=g.createLinearGradient(x,0,x+w,0);
   colors.forEach((v,i)=>color.addColorStop(i/(colors.length-1),v));return color
  };
  return {oval,box,line,glaze}
 }
 function post(g,lit){
  stamp(g,'post'+lit,-43,-85,88,96,c=>{
   const {box,oval,line,glaze}=tools(c),ink='#683717';
   const wood=glaze(-28,58,'#ae5d29','#ffc576','#ec963a','#9e4d20','#d88b3e');
   box(-8,-37,16,40,3,glaze(-8,16,'#885025','#e79a47','#a95822'),ink,2.6);
   line('M-3 -23 Q0 -16 -4 -5 M4 -13 L3 -1','#80431f',1.4);
   box(-29,-75,60,46,[23,22,6,6],wood,ink,2.8);
   for(let i=0;i<3;i++)line('M13 '+(-57+i*10)+' l17 -3','#784020',1.5);
   box(-30,-75,47,46,[23,23,5,5],wood,ink,2.6);
   box(-26,-71,39,39,[19,19,3,3],'#ffe19c','#ad5824',1.3);
   box(-24,-69,35,37,[17,17,3,3],glaze(-24,35,'#bd6728','#fbc161','#cb7327'),'#88451c',1.3);
   for(let i=-19;i<10;i+=7)line('M'+i+' -33 v-24','#94551c88',1);
   box(-34,-32,69,8,3,glaze(-34,69,'#e79948','#ffda83','#b36122','#f4aa52'),ink,2.5);
   for(const x of [-28,11,29])oval(x,-28,1.5,1.5,'#fff1ad','#97491c',1);
   line('M-14 -61 Q-17 -64 -10 -66 M0 -65 Q5 -64 4 -60 M18 -46 Q26 -51 29 -47','#9c521c99',1.2);
   for(const x of [-27,14])oval(x,-48,2,2,'#ffdb73',ink,1);
   box(-21,-57,29,6,3,'#582d19','#ffcf78',1.5);
   if(lit)wash(c,-7,-43,27,'#fff954');
   box(-18,-50,23,14,2,lit?'#fffbc2':'#f9da94','#a45517',1.5);
   line('M-17 -49 L-7 -41 L4 -49',lit?'#ff9c16':'#a45b2c',1.8);
   line('M-26 -60 Q-21 -74 -8 -73','#fff0b0',2);
  });
 }
 let hover=null,hoverStart=0;
 function point(x,y){
  const next=Math.hypot(x-65,y-548)<35?'water':Math.hypot(x-135,y-548)<31?'coffee':null;
  if(next!==hover){hover=next;hoverStart=performance.now()}
 }
 function prop(g,coffee,selected){
  const x=coffee?135:65;
  g.save();g.translate(x,548);
  const ms=performance.now(),age=(ms-hoverStart)/600;
  const lively=!selected&&window.townVisible&&!window.townQuiet&&window.postMotion;
  if(lively&&hover===(coffee?'coffee':'water')&&age<1){
   g.translate(0,22);g.rotate(Math.sin(age*2*Math.PI)*.18*(1-age));g.translate(0,-22)
  }
  if(selected)wash(g,0,0,39,'#fff29b');
  stamp(g,coffee?'cup':'can',-42,-40,84,80,c=>{
   const {oval,box,line,glaze}=tools(c);
   oval(1,24,31,6,'#4a2d1b55');
   if(coffee){
    const ink='#784022';
    line('M15 -10 C43 -18 38 16 17 13',ink,9);
    line('M15 -10 C43 -18 38 16 17 13','#ffd58e',4);
    box(-25,-17,46,40,[5,5,14,14],glaze(-25,46,'#e9a55e','#fffae0','#fff1c4','#d98b40'),ink,3.5);
    oval(-2,-16,23,7,'#fff8da',ink,3);
    oval(-2,-15,19,4.5,'#773818');
    line('M-16 -15 Q-9 -19 0 -17','#de8a42',2);
    box(-5,5,7,9,3,'#ffe49d',ink,1.6);
    line('M-12 6 Q-2 -12 8 6 Q-2 10 -12 6Z',ink,1.6,'#dd5730');
    oval(-4,3,2,2,'#fff0bc');
   }else{
    const ink='#46542b',mint=glaze(-17,40,'#8ca362','#e3f4b1','#b1cb75','#739053');
    line('M-8 -10 C-13 -42 27 -44 18 -6 M18 -10 C42 -26 36 16 20 12',ink,9);
    line('M-8 -10 C-13 -42 27 -44 18 -6 M18 -10 C42 -26 36 16 20 12','#bfd58c',4);
    line('M-10 7 L-30 -13 L-35 -9 L-14 21Z',ink,3,'#aec979');
    line('M-39 -10 L-31 -19 L-26 -12 L-33 -5Z',ink,3,'#d5e594');
    box(-16,-14,40,38,6,mint,ink,3);
    oval(4,-13,19,5,'#647338',ink,2.3);
    line('M-11 -12 Q0 -6 19 -13 M-11 -4 L-11 12','#f9ffcd',2.5);
    line('M-3 14 Q-7 0 13 -2 Q13 14 -3 14Z','#536832',1.7,'#6d993a');
    line('M-5 17 L8 4','#50642c',1.8);
   }
  });
  if(lively&&coffee){
   for(let i=0;i<2;i++){
    const u=(ms/2350+i*.5)%1,a=Math.sin(ms/470+i)*5;
    g.globalAlpha=.7*Math.sin(u*Math.PI);g.strokeStyle='#fff3d7';g.lineWidth=4;g.lineCap='round';
    g.beginPath();g.moveTo(a,-23-24*u);g.bezierCurveTo(a+10,-30-24*u,a-9,-34-24*u,a,-42-24*u);g.stroke()
   }
  }else if(lively){
   const u=ms%5600/920;
   if(u<1){g.globalAlpha=Math.sin(Math.PI*u);tools(g).oval(-38,-6+u*25,3,5,'#b9edfa','#427388',1.5)}
  }
  g.restore();
 }
 return {post,prop,wash,point}
})();
