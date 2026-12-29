// A device view can combine compatible counters. Account results never go through this merge.
(()=>{
 const labels={codex:'Codex',claude:'Claude Code',opencode:'OpenCode',qwen:'Qwen Code',gemini:'Gemini CLI',
  kimi:'Kimi CLI',copilot:'Copilot',cursor:'Cursor Agent',aider:'Aider',kiro:'Kiro CLI',cline:'Cline',terminal:'终端'};
 const label=id=>Object.hasOwn(labels,id)?labels[id]:'Claude Code';
 const bound=(state,id)=>({
  codex:state?.codexHooks,claude:state?.hooks,opencode:state?.opencodeHooks
 }[id]||state?.toolHooks?.[id])?.installed===true;
 function sum(rows,keys){
  const total={};
  for(const key of keys)total[key]=rows.reduce((v,row)=>v+(row?.[key]||0),0);
  return total;
 }
 const fields=['total','input','output','cached','cacheWrite','reasoning','records','cacheMissingRecords','sessionCount'];
 function joinDays(rows,date){
  const day={date,...sum(rows,fields),models:[],sessions:[]};
  for(const row of rows){
   for(const model of row.models||[])day.models.push({...model,tool:row.tool});
   for(const session of row.sessions||[])day.sessions.push({...session,tool:row.tool});
  }
  day.models.sort((a,b)=>b.total-a.total);
  return day;
 }
 function select(raw,id){
  if(raw.mode==='account'||!raw.tool)return raw;
  const reports=[raw,...(raw.otherTools||[])];
  const selected=reports.find(item=>item.tool===id);
  if(selected||reports.length===1)return {...(selected||raw),mode:'device',busy:raw.busy};
  const valid=reports.filter(r=>r.status!=='error');
  if(!valid.length)return raw;
  const dates=new Map();
  for(const {tool,days} of valid)for(const day of days||[]){
   if(!dates.has(day.date))dates.set(day.date,[]);
   dates.get(day.date).push({...day,tool});
  }
  const days=[...dates.keys()].sort().reverse().map(date=>joinDays(dates.get(date),date));
  const today=days.find(day=>day.date===raw.todayDate)||joinDays([],raw.todayDate);
  return {...raw,tool:'all',mode:'device',status:days.length?'ready':'empty',today,days,all:sum(days,fields),
   errors:reports.flatMap(item=>item.errors||[]),
   coverage:sum(reports.map(r=>r.coverage),['files','duplicates','partialFiles','gaps','invalid'])};
 }
 const api={label,bound,select};
 if(typeof module==='object')module.exports=api;else window.AiTools=api;
})();
