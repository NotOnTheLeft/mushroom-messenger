(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else Object.assign(root,api);})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 function unreadIds(state){return(state?.letters||[]).filter(n=>!n.read&&typeof n.id==='string').map(n=>n.id).slice(0,200);}
 function currentMail(state,alert,ms,until){const notes=state?.letters||[];return(alert&&ms<until?notes.find(n=>n.id===alert.id&&!n.read):null)||notes.find(n=>!n.read)||null;}
 const buttons=[{kind:'one',x:70,y:175,w:158,h:42,text:'收好这封'},{kind:'all',x:246,y:175,w:158,h:42,text:'全部已读'}];
 function at(x,y,visible){if(!visible)return null;if(Math.hypot(x-445,y-200)<31)return'all';return buttons.find(b=>x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h)?.kind||null;}
 function draw(g,{visible,busy=false,hover=null}){if(!visible)return;g.save();for(const b of buttons){g.fillStyle=hover===b.kind?'#e4edda':'#fffdf3';g.strokeStyle='#cbd5b8';g.lineWidth=1.6;g.shadowColor='rgba(74,64,38,.1)';g.shadowBlur=7;g.shadowOffsetY=2;g.beginPath();g.roundRect(b.x,b.y,b.w,b.h,16);g.fill();g.shadowColor='transparent';g.stroke();g.fillStyle=busy?'#a4ac97':'#5e7750';g.font='22px "Microsoft YaHei","PingFang SC",sans-serif';g.textAlign='center';g.fillText(busy?'收信中…':b.text,b.x+b.w/2,b.y+29);}g.restore();}
 return{MailActions:{unreadIds,currentMail,at,draw}};
});
