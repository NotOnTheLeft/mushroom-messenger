(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else Object.assign(root,api);})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 function unread(state){
  return (state?.letters||[]).filter(n=>!n.read&&typeof n.id==='string')
 }
 function unreadIds(state){return unread(state).map(n=>n.id)}
 function forPet(state){
  if(!state)return state;
  const mailboxLetters=unread(state);
  return {...state,pose:state.pose==='holding'?'idle':state.pose,
   mailboxLetters,mailboxIds:mailboxLetters.map(n=>n.id),unread:Math.max(state.unread||0,mailboxLetters.length)}
 }
 return {MailActions:{forPet,unread,unreadIds}};
});
