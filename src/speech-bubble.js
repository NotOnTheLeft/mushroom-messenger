(function(root){'use strict';
 const palettes={normal:['#fffdf4','#d9d5bc','#53674f','#e9efdf'],waiting:['#fffaf0','#e2cf9e','#876b37','#f5e9cd'],error:['#fff8f3','#e4c4b4','#98604b','#f7e1d6']};
 function fit(g,text,width){let s=String(text||'');if(g.measureText(s).width<=width)return s;while(s&&g.measureText(s+'…').width>width)s=Array.from(s).slice(0,-1).join('');return s+'…';}
 function wrap(g,text,width){const out=[];let row='';for(const c of String(text||'')){if(c==='\n'||g.measureText(row+c).width>width){out.push(row);row=c==='\n'?'':c;if(out.length===1){row=fit(g,String(text||'').slice(out[0].length).trim(),width);break;}}else row+=c;}if(row)out.push(row);return out.slice(0,2);}
 function draw(g,{text,label='',kind='normal',opacity=1}){if(!text)return;g.save();const [paper,border,ink,tint]=palettes[kind]||palettes.normal;g.globalAlpha*=opacity;g.font='22px "Microsoft YaHei","PingFang SC",sans-serif';const rows=wrap(g,text,390),labelWidth=label?(g.font='600 16px "Microsoft YaHei",sans-serif',g.measureText(label).width+49):0;g.font='22px "Microsoft YaHei","PingFang SC",sans-serif';const w=Math.min(444,Math.max(220,labelWidth+36,...rows.map(t=>g.measureText(t).width+48))),h=(label?38:12)+rows.length*29+17,x=(520-w)/2,y=118-h;
 g.shadowColor='rgba(72,60,35,.13)';g.shadowBlur=13;g.shadowOffsetY=5;g.fillStyle=paper;g.strokeStyle=border;g.lineWidth=1.5;g.beginPath();g.roundRect(x,y,w,h,20);g.fill();g.shadowColor='transparent';g.stroke();
 g.fillStyle=paper;g.beginPath();g.moveTo(282,117);g.quadraticCurveTo(281,128,267,135);g.quadraticCurveTo(269,125,266,117);g.fill();g.strokeStyle=border;g.beginPath();g.moveTo(282,118);g.quadraticCurveTo(281,128,267,135);g.quadraticCurveTo(269,125,266,118);g.stroke();
 if(label){g.fillStyle=tint;g.beginPath();g.roundRect(x+17,y+12,Math.min(w-34,labelWidth),25,9);g.fill();g.strokeStyle=ink;g.lineWidth=1.4;g.beginPath();g.roundRect(x+27,y+19,14,10,2);g.stroke();g.beginPath();g.moveTo(x+27,y+19);g.lineTo(x+34,y+24);g.lineTo(x+41,y+19);g.stroke();g.fillStyle=ink;g.font='600 16px "Microsoft YaHei",sans-serif';g.textAlign='left';g.fillText(fit(g,label,w-93),x+49,y+30);}
 g.fillStyle=ink;g.font='22px "Microsoft YaHei","PingFang SC",sans-serif';g.textAlign='center';rows.forEach((t,i)=>g.fillText(t,260,y+(label?60:34)+i*29));g.restore();
 }
 root.SpeechBubble={draw};
})(typeof window==='object'?window:globalThis);
