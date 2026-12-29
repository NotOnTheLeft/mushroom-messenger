// Mushroom Town OpenCode integration v3
import { readFile } from "node:fs/promises";
import { request } from "node:http";

const connectionFile = __CONNECTION__;
async function deliver(payload) {
  const {port,token} = JSON.parse(await readFile(connectionFile,"utf8"));
  if (!Number.isInteger(port) || port < 1024 || port > 65535 || !/^[\w.-]{1,256}$/.test(token)) return;
  await new Promise(resolve => {
    const req = request({host:"127.0.0.1",port,path:"/hook",method:"POST",agent:false,
      headers:{"Content-Type":"application/json",Authorization:"Bearer "+token}
    }, res => { res.resume(); resolve(); });
    const timer = setTimeout(()=>req.destroy(), 1100);
    req.on("error",resolve).on("close",()=>{clearTimeout(timer);resolve()});
    req.end(JSON.stringify(payload));
  });
}

function createReceiver(directory,send=deliver) {
  const active = new Map();
  let queue = Promise.resolve();
  function post(session_id,hook_event_name,extra={}) {
    const data={source:"opencode",session_id,cwd:directory,hook_event_name,...extra};
    const terminal=globalThis.process?.env?.MUSHROOM_TERMINAL_ID;
    if(terminal && /^[a-zA-Z0-9-]{1,80}$/.test(terminal)) data.terminal_id=terminal;
    queue=queue.then(()=>send(data)).catch(()=>{});
    return queue;
  }
  post("plugin","OpenCodeReady");
  return function receive(event) {
    if (!event || (event.location?.directory && directory && event.location.directory!==directory)) return;
    const type=event.type, p=event.properties ?? event.data ?? {};
    const id=p.sessionID || p.form?.sessionID || p.info?.sessionID || p.part?.sessionID ||
      (type==="session.deleted" && p.info?.id);
    if (typeof id!=="string" || !id || id==="global") return;
    let state=active.get(id);
    const status=type==="session.status" && p.status?.type;
    const asking=["permission.asked","question.asked","form.created"].includes(type);
    if (!state && (asking || status==="busy" || status==="retry" || type==="session.execution.started")) {
      state={pending:new Set(),usage:new Map(),text:"",assistant:null};
      active.set(id,state);
      post(id,"UserPromptSubmit");
    }
    if (!state) return queue;
    if (asking) {
      const key=p.id || p.form?.id;
      if (state.pending.has(key)) return queue;
      state.pending.add(key);
      return post(id,"Notification",{notification_type:"agent_needs_input",tool_use_id:key,
        message:type==="permission.asked"?"OpenCode 正在等待授权，请回到会话审核。":"OpenCode 有问题等你回答。"});
    }
    if (["permission.replied","question.replied","question.rejected","form.replied","form.cancelled"].includes(type)) {
      if (state.pending.delete(p.requestID||p.id) && !state.pending.size) return post(id,"PreToolUse");
    }
    if (type==="message.updated" && p.info?.role==="assistant") {
      if(state.assistant!==p.info.id) state.text="";
      state.assistant=p.info.id;
      if(p.info.tokens&&p.info.id) state.usage.set(p.info.id,p.info.tokens);
    }
    if (type==="message.part.updated" && state.assistant && p.part?.messageID===state.assistant &&
        p.part.type==="text" && !p.part.synthetic && !p.part.ignored)
      state.text=String(p.part.text||"").slice(0,2000);
    if (type==="session.text.ended") state.text=String(p.text||"").slice(0,2000);
    if (type==="session.usage.updated" && p.tokens) state.cumulative=p.tokens;
    const aborted=type==="session.execution.interrupted" || (type==="session.error" && p.error?.name==="MessageAbortedError");
    const failed=type==="session.error" || type==="session.execution.failed";
    const ended=type==="session.deleted";
    if (aborted || failed || ended || type==="session.idle" || status==="idle" || type==="session.execution.succeeded") {
      active.delete(id);
      if (ended) return post(id,"SessionEnd");
      if (aborted) return post(id,"Interrupt");
      if (failed) return post(id,"StopFailure",{error:"OpenCode 本轮执行失败，请回到会话查看详情。"});
      // Repeated message updates replace the same record. Never add a cumulative
      // session counter to the individual assistant messages it already covers.
      const counts=t=>t&&["input","output"].every(k=>Number.isSafeInteger(t[k])&&t[k]>=0);
      const cumulative=counts(state.cumulative)?{input:state.cumulative.input,output:state.cumulative.output}:undefined;
      const rounds=[...state.usage.values()].filter(counts);
      let usage;
      if(rounds.length&&rounds.some(t=>t.input||t.output)){
        const sum=k=>rounds.reduce((a,t)=>a+t[k],0);
        usage={input:sum("input"),output:sum("output"),scope:"round"};
      }else if(cumulative)usage={...cumulative,scope:"session"};
      return post(id,"Stop",{last_assistant_message:state.text,usage,cumulative,usageVersion:2});
    }
    return queue;
  };
}

async function server({directory}) {
  const receive=createReceiver(directory);
  return {event:({event})=>{receive(event)}};
}
async function setup(ctx) {
  const receive=createReceiver(ctx.location.directory);
  const controller=new AbortController();
  (async()=>{
    for await(const event of ctx.event.subscribe({signal:controller.signal})) receive(event);
  })().catch(()=>{});
  return ()=>controller.abort();
}
export default __ENTRY__;
