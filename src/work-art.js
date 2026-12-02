(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else Object.assign(root,api);})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const clamp=v=>Math.max(0,Math.min(1,v)),smooth=v=>{v=clamp(v);return v*v*(3-2*v);};
 // A short writing burst, a natural pause, then another burst. This is an
 // illustration loop, never a claim about actual task progress.
 function sampleWork(ms){const t=Math.max(0,ms)/1000,p=t%9.6;const writing=1-smooth((p-5.8)/.45)*(1-smooth((p-7.6)/.5));return{writing,stroke:Math.sin(t*12.5)+.3*Math.sin(t*21),lift:Math.sin(t*12.5+.8),nod:Math.sin(t*2.1),pause:1-writing};}
 function warpWork(x,y,s){if(y>=350||(x>=345&&y>=260))return{x,y};const grounded=1-smooth((y-320)/30),head=(1-smooth((y-210)/108))*grounded;
  const hand=Math.exp(-Math.pow((x-179)/66,2)-Math.pow((y-291)/75,2))*grounded;
  const feather=Math.exp(-Math.pow((x-164)/43,2)-Math.pow((y-269)/59,2))*grounded;
  return{x:x+head*(s.nod*.75+s.pause*1.5)+hand*s.stroke*7*s.writing+feather*s.lift*3.5*s.writing,
   y:y+head*(s.nod*1.9-s.pause*2.6)+hand*s.lift*3.8*s.writing+feather*s.stroke*1.5*s.writing};
 }
 // The texture is deformed as a connected mesh: hand and quill outlines move
 // with the artwork; the table, ink bottle and feet remain anchored.
 const xs=[0,75,120,155,190,225,270,325,390,450,512],ys=[0,90,160,210,245,275,305,330,350,390,450,512];
 function triangle(g,image,a,b,c,A,B,C){const det=(b.x-a.x)*(c.y-a.y)-(c.x-a.x)*(b.y-a.y);if(!det)return;
  const a11=((B.x-A.x)*(c.y-a.y)-(C.x-A.x)*(b.y-a.y))/det,a12=((C.x-A.x)*(b.x-a.x)-(B.x-A.x)*(c.x-a.x))/det;
  const a21=((B.y-A.y)*(c.y-a.y)-(C.y-A.y)*(b.y-a.y))/det,a22=((C.y-A.y)*(b.x-a.x)-(B.y-A.y)*(c.x-a.x))/det;
  g.save();g.beginPath();const cx=(A.x+B.x+C.x)/3,cy=(A.y+B.y+C.y)/3;
  for(const [i,p]of [A,B,C].entries()){const dx=p.x-cx,dy=p.y-cy,len=Math.hypot(dx,dy)||1;g[i?'lineTo':'moveTo'](p.x+dx/len*.35,p.y+dy/len*.35);}g.closePath();g.clip();g.transform(a11,a21,a12,a22,A.x-a11*a.x-a12*a.y,A.y-a21*a.x-a22*a.y);g.drawImage(image,0,0);g.restore();
 }
 class WorkArt{
  constructor(){this.started=null;this.tile=null;this.frame=null;this.last=-Infinity;this.phase=0;}
  update(ms,active){if(!active){this.started=null;this.phase=0;return;}if(this.started===null){this.started=ms;this.last=-Infinity;}this.phase=Math.max(0,ms-this.started);}
  prepare(sheet){if(this.tile)return;this.tile=document.createElement('canvas');this.tile.width=this.tile.height=512;this.tile.getContext('2d').drawImage(sheet,512,0,512,512,0,0,512,512);this.frame=document.createElement('canvas');this.frame.width=this.frame.height=512;}
  draw(g,sheet,ms){this.prepare(sheet);if(ms-this.last>=1000/24){this.last=ms;const b=this.frame.getContext('2d');b.clearRect(0,0,512,512);const s=sampleWork(this.phase),rows=ys.map(y=>xs.map(x=>({x,y}))),warped=rows.map(row=>row.map(p=>warpWork(p.x,p.y,s)));
    for(let j=0;j<ys.length-1;j++)for(let i=0;i<xs.length-1;i++){const a=rows[j][i],c=rows[j+1][i+1],A=warped[j][i],C=warped[j+1][i+1];triangle(b,this.tile,a,rows[j][i+1],c,A,warped[j][i+1],C);triangle(b,this.tile,a,c,rows[j+1][i],A,C,warped[j+1][i]);}
    const ink=(this.phase%9600)/9600,fade=1-smooth((ink-.87)/.13);b.save();b.strokeStyle='#795235';b.lineWidth=1.6;b.lineCap='round';b.globalAlpha=.5*fade;
    for(let line=0;line<3;line++){const reach=clamp((ink-line*.18)/.18);if(!reach)continue;b.beginPath();b.moveTo(235,342+line*6);for(let k=1;k<=Math.ceil(12*reach);k++)b.lineTo(235+k*4,342+line*6+Math.sin(k*2.3)*1.1);b.stroke();}b.restore();
   }
   g.drawImage(this.frame,-220,-440,440,440);
  }
 }
 return{WorkArt,sampleWork,warpWork};
});
