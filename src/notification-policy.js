'use strict';
const minute=value=>{const m=/^(\d{2}):(\d{2})$/.exec(String(value));return m&&+m[1]<24&&+m[2]<60?+m[1]*60+ +m[2]:null;};
function inQuiet(prefs,date=new Date()){if(!prefs.quietEnabled)return false;const a=minute(prefs.quietStart),b=minute(prefs.quietEnd);if(a===null||b===null)return false;const n=date.getHours()*60+date.getMinutes();return a===b?true:a<b?n>=a&&n<b:n>=a||n<b;}
class NotificationPolicy{
 constructor(now=()=>Date.now()){this.now=now;this.recent=new Map();}
 decide(note,prefs){const now=this.now(),key=(note.source||'claude')+':'+(note.cwd||note.project||note.sessionId),last=this.recent.get(key),urgent=['waiting','error'].includes(note.kind),quiet=inQuiet(prefs,new Date(now))&&!(urgent&&prefs.urgentBypass),merged=!!prefs.groupLetters&&!!last&&now-last.at<4000&&!urgent;this.recent.set(key,{at:now,id:note.id});if(this.recent.size>100)this.recent.delete(this.recent.keys().next().value);return{key,quiet,merged,silent:quiet||merged,system:!quiet,replace:!!prefs.groupLetters&&!!last};}
}
module.exports={NotificationPolicy,inQuiet,minute};
