'use strict';
// Paint each pin once at double resolution. A fixed seed keeps the paper grain still.
const HatArt=(()=>{
 const cache=[];
 let frond=null;
 // The original painted sprig sits on the red and ivory cap in tile 0.
 // Sample only the olive pigment once, so any cap colour can show through.
 function fern(atlas){
  if(frond)return frond;
  if(!atlas.complete||!atlas.naturalWidth)return null;
  const c=document.createElement('canvas');c.width=112;c.height=108;
  const g=c.getContext('2d',{willReadFrequently:true});
  g.drawImage(atlas,326,10,c.width,c.height,0,0,c.width,c.height);
  const pixels=g.getImageData(0,0,c.width,c.height),v=pixels.data;
  for(let i=0;i<v.length;i+=4){
   if(!v[i+3])continue;
   const r=v[i],green=v[i+1],b=v[i+2];
   const coverage=Math.min(1,(62-r+green)/15,(80-b)/16,(green-b-14)/16);
   v[i+3]*=Math.max(0,coverage)
  }
  g.putImageData(pixels,0,0);
  frond=c;return c
 }
 function pin(i){
  if(cache[i])return cache[i];
  const c=document.createElement('canvas');c.width=c.height=240;
  const g=c.getContext('2d',{willReadFrequently:true});g.scale(2,2);g.translate(60,60);
  g.lineJoin=g.lineCap='round';
  const ink='#743d25',cream='#fff1c8',gold='#f6b13f',rose='#f18381',red='#db5040',mint='#69b59c',blue='#79c9df',leaf='#98b348';
  function shape(p,color,w=3.6,edge=ink){
   if(typeof p==='string')p=new Path2D(p);
   if(color){
    g.fillStyle=color;g.fill(p);
    const wash=g.createLinearGradient(-24,-38,15,42);
    wash.addColorStop(0,'#ffedada8');wash.addColorStop(.48,'#fff0b808');
    wash.addColorStop(.68,'#a3451e10');wash.addColorStop(1,'#772e0e74');
    g.fillStyle=wash;g.fill(p);
    if(w){
     g.save();g.clip(p);g.translate(1.1,2.2);
     g.lineWidth=w+1.5;g.strokeStyle='#fff3c68a';g.stroke(p);g.restore()
    }
   }
   if(w){g.lineWidth=w;g.strokeStyle=edge;g.stroke(p)}
  }
  function oval(x,y,r,h,color,w=3,a=0){
   const p=new Path2D();p.ellipse(x,y,r,h,a,0,Math.PI*2);shape(p,color,w)
  }
  function line(d,color=ink,w=3){shape(d,null,w,color)}
  function star(x,y,r,color=gold){
   const p=new Path2D();
   for(let j=0;j<10;j++){const a=j*Math.PI/5,b=r*(j%2?.51:1);p.lineTo(x+b*Math.sin(a),y-b*Math.cos(a))}
   p.closePath();shape(p,color,r>20?4:2.4)
  }
  function repeat(n,paint){g.save();for(let j=0;j<n;j++){paint();g.rotate(Math.PI*2/n)}g.restore()}
  function sprig(){
   shape('M0 35Q-50 39 -48 4Q-16 0 0 35 M0 35Q47 40 49 1Q17 1 0 35',leaf);
   line('M-33 16L0 35 34 15','#765527',2.5)
  }
  switch(i){
   case 0:
    shape('M-36 -6C-37 -41 40 -40 36 -6Q34 24 4 44Q-24 38 -36 -6Z',red);
    shape('M-4 -24Q-16 -48 -33 -34L-19 -24 -40 -12Q-18 -9 -6 -16L2 -3 11 -17 35 -11 21 -26 31 -34Q18 -39 6 -28L9 -45 1 -46Z',leaf);
    for(const [x,y] of [[-20,0],[1,9],[19,0],[-10,20],[10,25]])oval(x,y,2.6,4,cream,0);break;
   case 1:
    line('M-2 40Q3 16 -7 -9',ink,10);line('M-2 40Q3 16 -7 -9',leaf,5);
    shape('M-4 0Q-50 1 -48 -38Q-8 -43 -4 0 M-2 12Q4 -26 48 -21Q48 13 -2 12',leaf);
    line('M-33 -25L-5 0M0 11L31 -11','#785725');break;
   case 2:
    shape('M-33 30L-43 -22 -18 -3 0 -37 19 -3 42 -25 33 30Z',gold);
    for(const x of [-42,0,42])oval(x,x?-25:-38,6,6,gold);
    line('M-30 19Q0 14 32 19');oval(0,4,8,10,red);break;
   case 3:
    shape('M-23 32Q-10 -12 48 -41L29 -10 49 -13Q30 13 -9 26Z',gold);star(-14,10,35,cream);break;
   case 4:
    sprig();repeat(5,()=>shape('M0 4Q-34 -31 -8 -42L0 -36 8 -42Q35 -32 0 4',rose,2.8));oval(0,0,13,13,gold);break;
   case 5:
    sprig();shape('M0 -46C-9 -23 -35 -5 -30 15C-22 49 31 42 31 8Q30 -11 0 -46Z',blue);
    line('M-16 9Q-16 1 -9 -7',cream,6);break;
   case 6:
    shape('M-3 41Q-48 35 -32 -16L-20 -1Q-4 -13 -9 -48Q18 -38 22 -10L32 -21Q53 31 -3 41Z',red);
    shape('M0 39Q-26 30 -4 0L1 11 9 -9Q31 29 0 39',gold,2);break;
   case 7:
    repeat(6,()=>{const d='M0 0V-44 M-12 -32L0 -21 12 -32';line(d,'#674334',10);line(d,'#c6f6ff',5)});
    oval(0,0,11,11,blue);break;
   case 8:
    for(const [j,col] of [ink,red,gold,leaf,blue,ink].entries()){
     const r=42-j*5;line('M-'+r+' 18 A'+r+' '+r+' 0 0 1 '+r+' 18',col,j===5?3:7)
    }
    for(const x of [-32,32])oval(x,18,21,12,cream);break;
   case 9:
    shape('M-37 35Q-29 21 -30 -6C-31 -54 30 -51 31 -8Q31 25 42 32Q34 43 17 31Q5 48 -7 32Q-24 43 -37 35','#f6e6f3');
    for(const x of [-11,11])oval(x,-5,4,6,ink,0);
    line('M-5 7Q0 14 5 7');break;
   case 10:
    for(let j=0;j<2;j++){
     shape('M5 31Q26 5 22 -46Q35 -38 34 -10L48 -25Q50 4 31 11L22 34Z',gold);g.scale(-1,1)
    }
    oval(0,25,17,13,mint);oval(-4,21,5,4,cream,0);break;
   case 11:
    oval(0,0,33,33,'#ad88d0');
    shape('M-33 0C-65 36 17 8 32 -11L31 -18C94 -22 -77 63 -33 0Z',gold,3);star(29,-28,14);break;
   case 12:
    sprig();shape('M0 33C-84 -24 -19 -55 0 -23C26 -62 77 -17 0 33Z',rose);
    line('M-23 -8Q-23 -17 -16 -17',cream,6);break;
   case 13:
    for(let j=0;j<2;j++){
     oval(21,-6,14,42,cream,3.5,.25);oval(21,-6,6,30,rose,0,.25);g.scale(-1,1)
    }
    oval(0,29,24,11,cream);break;
   case 14:
    shape('M-43 21L-31 -31Q-13 3 1 -16L18 -39Q25 0 46 -18L35 23Q10 38 -6 16Q-23 2 -43 21Z',mint);
    line('M-35 10Q-15 -5 -2 8T37 13','#ddf994',6);star(5,-14,20,cream);break;
   case 15:
    shape('M6 -42C-58 -34 -44 54 12 40Q39 35 43 4C14 33 -22 -9 6 -42Z',gold);star(24,-18,16,cream);break;
   case 16:
    oval(0,28,46,12,cream);shape('M-35 23L-25 -21H25L35 23Q0 39 -35 23Z',gold);
    oval(0,-20,26,10,'#ae5330');oval(0,-32,12,12,red);break;
   case 17:
    for(const w of [17,10])line('M-3 36Q-15 8 -7 -36M-9 0Q-35 -2 -36 -23M-6 20Q31 14 26 -29M24 -4Q39 0 43 -11',w===17?ink:rose,w);
    oval(0,33,24,9,gold);break;
   case 18:
    oval(0,-41,9,10,gold);oval(0,4,40,40,gold);oval(0,4,31,31,cream);
    shape('M-16 26L-8 -2 16 -19 9 10Z',red);shape('M-16 26L-8 -2 9 10Z',mint,2);break;
   case 19:
    star(0,1,45);star(0,1,22,cream);star(35,-32,11);star(-37,26,10);break;
  }
  // Group the brush strokes by shade so a wardrobe full of pins paints quickly.
  let seed=73;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  g.globalCompositeOperation='source-atop';
  for(let j=0;j<6;j++){
   g.beginPath();
   for(let k=0;k<112;k++){
    const x=rand()*104-52,y=rand()*104-52;
    g.moveTo(x,y);g.quadraticCurveTo(x+2,y-3,x+3+rand()*5,y-rand()*3)
   }
   g.lineWidth=.5+j*.15;g.strokeStyle=j%3?'#fff6ca31':'#72361625';g.stroke()
  }
  const pixels=g.getImageData(0,0,240,240),v=pixels.data;
  for(let j=0;j<v.length;j+=4)if(v[j+3]){
   const d=32*(rand()-.5);
   for(let k=0;k<3;k++)v[j+k]+=d
  }
  g.putImageData(pixels,0,0);return cache[i]=c
 }
 function icon(i){
  const c=document.createElement('canvas');c.width=c.height=60;
  c.style.cssText='width:19px;height:19px;vertical-align:middle;pointer-events:none';
  c.getContext('2d').drawImage(pin(i),0,0,60,60);return c
 }
 return {pin,icon,fern}
})();
