(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else Object.assign(root,api);})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 function forPet(state){
  if(!state?.mailboxIds?.length)return state;
  const boxed=new Set(state.mailboxIds);
  const letters=state.letters.filter(n=>!boxed.has(n.id));
  return {...state,mailboxLetters:state.letters.filter(n=>!n.read&&boxed.has(n.id)),letters,unread:letters.filter(n=>!n.read).length}
 }
 function unreadIds(state){return(state?.letters||[]).filter(n=>!n.read&&typeof n.id==='string').map(n=>n.id).slice(0,200);}
 function currentMail(state,alert,ms,until){const notes=state?.letters||[];return(alert&&ms<until?notes.find(n=>n.id===alert.id&&!n.read):null)||notes.find(n=>!n.read)||null;}
 const buttons=[{kind:'one',x:35,y:182,w:166,h:51,text:'已阅'},{kind:'all',x:214,y:182,w:184,h:51,text:'清空'}];
 function at(x,y,visible){if(!visible)return null;if(Math.hypot(x-445,y-207)<33)return'all';return buttons.find(b=>x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h)?.kind||null;}
 function draw(g,{visible,busy=false,hover=null}){
  if(!visible)return;
  g.save();g.textAlign='center';g.textBaseline='middle';g.font='bold 31px "Microsoft YaHei","PingFang SC",sans-serif';
  for(const b of buttons){
   const main=b.kind==='one',over=hover===b.kind;
   g.fillStyle=main?(over?'#3c632f':'#557948'):(over?'#ffdf9f':'#fff0cc');
   g.strokeStyle=main?'#354927':'#83502f';g.lineWidth=3;
   g.beginPath();g.roundRect(b.x,b.y,b.w,b.h,21);g.fill();g.stroke();
   g.beginPath();g.moveTo(b.x+20,b.y+5);g.lineTo(b.x+b.w-20,b.y+5);
   g.lineWidth=2;g.strokeStyle='#ffffff80';g.stroke();
   g.fillStyle=main?'#fffbe9':'#61391e';g.fillText(busy?'收信中':b.text,b.x+b.w/2,b.y+b.h/2+2);
  }
  g.restore();
 }
 return{MailActions:{forPet,unreadIds,currentMail,at,draw}};
});
