(function(root){'use strict';
 const palettes={normal:['#fff6df','#80502c','#57341f','#556f42'],waiting:['#fff0cc','#945326','#683713','#97501c'],error:['#fff0df','#933d2d','#792e22','#a73d30']};
 const font=' "Microsoft YaHei","PingFang SC",sans-serif';
 function fit(g,text,width){let s=String(text||'');if(g.measureText(s).width<=width)return s;while(s&&g.measureText(s+'…').width>width)s=Array.from(s).slice(0,-1).join('');return s+'…';}
 function wrap(g,text,width){const out=[];let row='';for(const c of String(text||'')){if(c==='\n'||g.measureText(row+c).width>width){out.push(row);row=c==='\n'?'':c;if(out.length===1){row=fit(g,String(text||'').slice(out[0].length).trim(),width);break;}}else row+=c;}if(row)out.push(row);return out.slice(0,2);}
 function stamp(g,x,y){
  g.save();g.translate(x,y);g.strokeStyle='#784022';g.lineWidth=2.5;
  g.fillStyle='#ffdf9f';g.beginPath();g.roundRect(-7,-1,14,14,5);g.fill();g.stroke();
  g.fillStyle='#de583c';g.beginPath();g.moveTo(-16,1);g.bezierCurveTo(-15,-20,14,-20,16,1);g.quadraticCurveTo(0,6,-16,1);g.fill();g.stroke();
  g.fillStyle='#fff5d6';for(const [cx,cy,r] of [[-8,-4,2.8],[1,-9,3.4],[9,-3,2.5]]){g.beginPath();g.arc(cx,cy,r,0,7);g.fill()}g.restore();
 }
 function draw(g,{text,label='',kind='normal',opacity=1,actions=false}){
  if(!text)return;
  g.save();g.globalAlpha*=opacity;
  const [paper,border,ink,accent]=palettes[kind]||palettes.normal;
  g.font='bold 37px'+font;
  const rows=wrap(g,String(text).replace(/\s+/g,' '),438);
  if(rows.length===2&&Array.from(rows[1]).length<=3&&!rows[1].endsWith('…')){
   const chars=Array.from(rows.join('')),mid=Math.ceil(chars.length/2);
   const first=chars.slice(0,mid).join(''),second=chars.slice(mid).join('');
   if(g.measureText(first).width<=438&&g.measureText(second).width<=438)rows.splice(0,2,first,second);
  }
  const bodyWidth=Math.max(...rows.map(r=>g.measureText(r).width))+54;
  g.font='bold 30px'+font;
  const tag=fit(g,label,385),tw=label?g.measureText(tag).width+47:0;
  const w=Math.min(498,Math.max(actions?486:320,bodyWidth,tw+54)),h=(label?40:0)+rows.length*40+7+(rows.length===1?10:0);
  const x=(520-w)/2,base=162,y=base-h,r=27;
  const bottom=actions?239:base;
  g.beginPath();g.moveTo(x+r,y);g.lineTo(x+w-31,y);g.lineTo(x+w,y+30);
  g.arcTo(x+w,bottom,x,bottom,r);
  if(!actions){g.lineTo(279,base);g.quadraticCurveTo(275,171,259,175);g.lineTo(248,base)}
  g.arcTo(x,bottom,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath();
  g.shadowColor='rgba(60,30,9,.24)';g.shadowBlur=6;g.shadowOffsetY=4;
  g.fillStyle=paper;g.fill();g.shadowColor='transparent';g.strokeStyle=border;g.lineJoin='round';g.lineWidth=6;g.stroke();
  g.save();g.clip();
  const cream=g.createLinearGradient(0,y,0,bottom);
  cream.addColorStop(0,paper);cream.addColorStop(.45,'#fff9ea');cream.addColorStop(1,actions?'#f8dfab':paper);
  g.fillStyle=cream;g.fill();
  g.shadowColor='transparent';g.fillStyle='#ab63140f';
  for(let i=0;i<100;i++)g.fillRect(x+(i*103)%w,y+(i*71)%(bottom-y),2+i%6,1);
  if(actions){
   g.translate(x+w-34,y+48);g.rotate(-.36);g.strokeStyle='#ad522124';g.lineWidth=3;
   g.beginPath();g.arc(0,0,23,0,7);g.stroke();g.beginPath();g.arc(0,0,17,0,7);g.stroke();
   for(let i=-1;i<=1;i++){
    g.beginPath();g.moveTo(-60,i*7);g.bezierCurveTo(-44,i*7-10,-27,i*7+8,5,i*7);g.stroke()
   }
  }
  g.restore();g.shadowColor='transparent';
  g.beginPath();g.moveTo(x+w-31,y+1);g.quadraticCurveTo(x+w-37,y+35,x+w-1,y+30);
  g.fillStyle='#f3c87f';g.fill();g.lineWidth=2.5;g.stroke();
  if(actions){
   g.beginPath();g.setLineDash([6,6]);g.moveTo(x+17,171);g.lineTo(x+w-17,171);
   g.strokeStyle='#bc8346';g.lineWidth=2;g.stroke();g.setLineDash([]);
  }
  g.textBaseline='middle';
  if(label){
   const start=260-tw/2;
   stamp(g,start+17,y+25);g.fillStyle=accent;g.textAlign='left';g.fillText(tag,start+43,y+26);
  }
  g.textAlign='center';g.fillStyle=ink;g.font='bold 37px'+font;
  rows.forEach((v,i)=>g.fillText(v,260,y+(label?40:0)+(rows.length===1?31:26)+40*i));g.restore();
 }
 function thoughtRows(g,text){
  const chars=Array.from(String(text).replace(/\s+/g,' ').trim());
  const width=s=>g.measureText(s).width,limit=334;
  if(width(chars.join(''))<=limit)return [chars.join('')];
  let best=null,score=Infinity;
  for(let i=1;i<chars.length;i++){
   const left=chars.slice(0,i).join('').trim(),right=chars.slice(i).join('').trim();
   const a=width(left),b=width(right);
   if(a>limit)break;
   if(b>limit||/^[，。？！、；：…）》」,.!?]/.test(right))continue;
   const cost=Math.abs(a-b)-(/[，。？！、；：,!?]$/.test(left)?62:0);
   if(cost<score){score=cost;best=[left,right]}
  }
  return best||wrap(g,chars.join(''),limit)
 }
 function thought(g,{text,opacity=1,ms=0}){if(!text||opacity<=.005)return;g.save();g.globalAlpha*=opacity;const y=68+Math.sin(ms/1300)*2;g.font='bold 29px "Microsoft YaHei","PingFang SC",sans-serif';const rows=thoughtRows(g,text),w=Math.max(280,Math.max(...rows.map(t=>g.measureText(t).width))+110),x=(520-w)/2,h=rows.length===1?90:128;
  g.shadowColor='rgba(91,88,65,.12)';g.shadowBlur=17;g.shadowOffsetY=5;g.fillStyle='#fff6df';g.strokeStyle='#875733';g.lineWidth=4;g.beginPath();g.moveTo(x+34,y+h*.3);g.bezierCurveTo(x+9,y+h*.09,x+58,y-7,x+82,y+10);g.bezierCurveTo(x+w*.37,y-13,x+w*.51,y-9,x+w*.6,y+9);g.bezierCurveTo(x+w*.81,y-4,x+w-9,y+7,x+w-20,y+32);g.bezierCurveTo(x+w+12,y+40,x+w+9,y+h-12,x+w-23,y+h-17);g.bezierCurveTo(x+w-28,y+h+5,x+w*.64,y+h+2,x+w*.59,y+h-9);g.bezierCurveTo(x+w*.43,y+h+10,x+78,y+h+5,x+71,y+h-10);g.bezierCurveTo(x+10,y+h+1,x-11,y+h*.55,x+34,y+h*.3);g.closePath();g.fill();g.shadowColor='transparent';g.stroke();
  for(const [cx,cy,r]of [[294,y+h+22,9],[281,y+h+42,6],[272,y+h+56,3]]){g.beginPath();g.ellipse(cx,cy,r,r*.8,-.3,0,Math.PI*2);g.fillStyle='#fff6df';g.fill();g.stroke();}
  g.textAlign='center';g.textBaseline='middle';g.fillStyle='#65412a';g.font='bold 29px "Microsoft YaHei","PingFang SC",sans-serif';rows.forEach((row,i)=>g.fillText(row,260,y+(h-(rows.length-1)*35)/2+i*35,w-110));g.restore();
 }
 root.SpeechBubble={draw,thought};
})(typeof window==='object'?window:globalThis);

