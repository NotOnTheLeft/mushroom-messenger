'use strict';
const crypto=require('node:crypto');
const FIELDS=['input_tokens','cached_input_tokens','cache_write_input_tokens','output_tokens','reasoning_output_tokens','total_tokens'];
function counters(raw){if(!raw||typeof raw!=='object')return null;const out={};for(const key of FIELDS){const n=raw[key]??0;if(!Number.isSafeInteger(n)||n<0)return null;out[key]=n;}if(raw.total_tokens==null)out.total_tokens=out.input_tokens+out.output_tokens;return out;}
function newFileState(name){return{session:name,turn:null,model:'未知模型',previous:null,records:[],duplicates:0,resets:0,gaps:0,partialBaseline:false,invalid:0,historyBase:false};}
function consume(state,event){
 const p=event?.payload||{};
 if(event?.type==='session_meta'){state.session=p.session_id||p.id||state.session;state.historyBase=!!p.history_base;return;}
 if(event?.type==='turn_context'){if(p.turn_id)state.turn=p.turn_id;if(typeof p.model==='string'&&p.model)state.model=p.model.slice(0,120);return;}
 if(event?.type!=='event_msg'||p.type!=='token_count')return;
 const info=p.info,usage=counters(info?.last_token_usage),total=counters(info?.total_token_usage);
 if(!usage||!total){state.invalid++;return;}
 const previous=state.previous;state.previous=total;
 if(previous&&total.total_tokens===previous.total_tokens){state.duplicates++;return;}
 if(!previous&&total.total_tokens>usage.total_tokens)state.partialBaseline=true;
 if(previous&&total.total_tokens<previous.total_tokens)state.resets++;
 if(previous&&total.total_tokens>previous.total_tokens&&total.total_tokens-previous.total_tokens!==usage.total_tokens)state.gaps++;
 const at=Date.parse(event.timestamp);if(!Number.isFinite(at)){state.invalid++;return;}
 const origin=state.turn||state.session;
 const key=crypto.createHash('sha256').update(JSON.stringify([origin,at,total,usage])).digest('hex');
 state.records.push({key,at,usage,model:state.model,session:state.session});
}
function dayKey(at,timeZone){const parts=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(at));return ['year','month','day'].map(type=>parts.find(p=>p.type===type).value).join('-');}
function zero(){return{input:0,cached:0,cacheWrite:0,output:0,reasoning:0,total:0,records:0};}
function add(target,usage){target.input+=usage.input_tokens;target.cached+=usage.cached_input_tokens;target.cacheWrite+=usage.cache_write_input_tokens;target.output+=usage.output_tokens;target.reasoning+=usage.reasoning_output_tokens;target.total+=usage.total_tokens;target.records++;}
function aggregate(files,{timeZone='UTC',now=Date.now()}={}){
 const formatter=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}),toDay=at=>{const p=formatter.formatToParts(new Date(at));return ['year','month','day'].map(k=>p.find(x=>x.type===k).value).join('-');};
 const days=new Map(),seen=new Set();let duplicates=0,partialFiles=0,historyBaseFiles=0,resets=0,gaps=0,invalid=0;
 for(const file of files){duplicates+=file.duplicates||0;partialFiles+=file.partialBaseline?1:0;historyBaseFiles+=file.historyBase?1:0;resets+=file.resets||0;gaps+=file.gaps||0;invalid+=file.invalid||0;for(const record of file.records){if(seen.has(record.key)){duplicates++;continue;}seen.add(record.key);const date=toDay(record.at);let day=days.get(date);if(!day){day={date,...zero(),sessions:new Set(),models:new Map()};days.set(date,day);}add(day,record.usage);day.sessions.add(record.session);let model=day.models.get(record.model);if(!model){model={name:record.model,...zero()};day.models.set(record.model,model);}add(model,record.usage);}}
 const result=[...days.values()].sort((a,b)=>b.date.localeCompare(a.date)).map(d=>({...d,sessionCount:d.sessions.size,sessions:undefined,models:[...d.models.values()].sort((a,b)=>b.total-a.total)}));
 const todayDate=toDay(now),today=result.find(d=>d.date===todayDate)||{date:todayDate,...zero(),sessionCount:0,models:[]};
 const all=zero();for(const d of result)for(const key of Object.keys(all))all[key]+=d[key];
 return{today,todayDate,days:result,all,timeZone,coverage:{files:files.length,duplicates,partialFiles,historyBaseFiles,resets,gaps,invalid},method:'last_token_usage_after_cumulative_dedup'};
}
module.exports={FIELDS,counters,newFileState,consume,aggregate,dayKey,zero};
