(()=>{'use strict';
 const $=id=>document.getElementById(id);if(!window.messenger.usageSnapshot)return;
 let data=null,selectedDate=null,renderKey='';
 const known=n=>typeof n==='number'&&Number.isFinite(n),full=n=>known(n)?new Intl.NumberFormat('zh-CN').format(n):'—',compact=n=>known(n)?new Intl.NumberFormat('zh-CN',{notation:'compact',maximumFractionDigits:2}).format(n):'—';
 const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
 const isAccount=()=>data?.mode==='account';
 const dayBefore=(day,n)=>{const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-n);return d.toISOString().slice(0,10);};
 function rangeDays(){if(!data?.todayDate||(isAccount()&&!data.dailyAvailable))return[];const count=$('usageRange').value;if(count==='all')return data.days||[];const map=new Map((data.days||[]).map(d=>[d.date,d]));return Array.from({length:Number(count)},(_,i)=>{const date=dayBefore(data.todayDate,i);return map.get(date)||{date,total:null,models:[]};});}
 function showModels(date){if(isAccount())return;selectedDate=date;const day=(data.days||[]).find(d=>d.date===date);$('usageModelsCard').hidden=false;$('usageModelsTitle').textContent=date+' · 模型明细';const target=$('usageModels');target.replaceChildren();if(!day?.models?.length){target.append(node('p','当天没有保留的用量记录。'));return;}for(const model of day.models){const row=node('div',undefined,'usage-model-row');row.append(node('strong',model.name),node('span',full(model.total)+' token'),node('small','输入 '+full(model.input)+' · 缓存 '+full(model.cached)+' · 输出 '+full(model.output)));target.append(row);}}
 function chart(days){const container=$('usageChart');container.replaceChildren();const series=[...days].reverse(),max=Math.max(1,...series.map(d=>d.total||0));if(!series.some(d=>known(d.total))){container.append(node('p',isAccount()?'所选时段没有每日记录':'暂无历史记录'));return;}
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),width=720,height=165;svg.setAttribute('viewBox',`0 0 ${width} ${height}`);svg.setAttribute('role','img');svg.setAttribute('aria-label','按天 token 用量柱状图');const step=(width-20)/series.length;
  for(let i=0;i<series.length;i++){const day=series[i],bar=document.createElementNS(ns,'rect'),h=day.total?Math.max(2,day.total/max*120):1;bar.setAttribute('x',String(10+i*step+step*.13));bar.setAttribute('y',String(132-h));bar.setAttribute('width',String(Math.max(1,step*.74)));bar.setAttribute('height',String(h));bar.setAttribute('rx',String(Math.min(4,step*.15)));bar.setAttribute('fill',!known(day.total)?'#d9d8cf':day.date===data.todayDate?'#b98557':'#93aa81');const title=document.createElementNS(ns,'title');title.textContent=day.date+'：'+(known(day.total)?full(day.total)+' token':isAccount()?'未提供':'无保留记录');bar.append(title);if(!isAccount()){bar.style.cursor='pointer';bar.onclick=()=>showModels(day.date);}svg.append(bar);}
  for(const index of [...new Set([0,Math.floor((series.length-1)/2),series.length-1])]){const text=document.createElementNS(ns,'text');text.setAttribute('x',String(index===0?10:index===series.length-1?710:10+(index+.5)*step));text.setAttribute('y','156');text.setAttribute('text-anchor',index===0?'start':index===series.length-1?'end':'middle');text.setAttribute('fill','#a39c89');text.setAttribute('font-size','12');text.textContent=series[index].date.slice(5);svg.append(text);}container.append(svg);
 }
 function history(){const days=rangeDays(),account=isAccount(),key=JSON.stringify([account,days,$('usageRange').value]);if(key===renderKey)return;renderKey=key;chart(days);const head=node('tr');for(const label of account?['日期','总量']:['日期','总量','输入','缓存输入','输出','推理*','会话'])head.append(node('th',label));$('usageTableHead').replaceChildren(head);$('usageDays').replaceChildren();$('usageDays').closest('table').classList.toggle('account-table',account);
  for(const day of days){const row=node('tr'),cell=node('td');if(account)cell.textContent=day.date;else{const button=node('button',day.date,'usage-date');button.onclick=()=>showModels(day.date);cell.append(button);}row.append(cell);for(const key of account?['total']:['total','input','cached','output','reasoning','sessionCount']){const td=node('td',full(day[key]));if(key==='total'&&!known(day.total))td.title=account?'服务端未提供该日数据':'本机没有保留的该日用量记录';row.append(td);}$('usageDays').append(row);}
  $('usageEmpty').hidden=(data?.days||[]).length>0;$('usageEmpty').textContent=account?'服务端暂未提供每日历史；已返回的账号汇总仍显示在上方。':'没有发现可统计的 token 记录，可以选择正确的 Codex 数据目录。';if(selectedDate&&!account)showModels(selectedDate);
 }
 function number(id,value){$(id).textContent=compact(value);$(id).title=full(value);}
 let timer,startTime=0;
 const stages=['connect','identity','fetch','verify'],titles=['连接 Codex','核对登录账号','获取全部设备用量','校验返回结果'];
 function progress(v,busy,account){
  const status=$('usageStatus'),failure=v.status==='error',step=stages.indexOf(v.stage);
  clearInterval(timer);status.replaceChildren();
  const date=v.scannedAt?new Date(v.scannedAt).toLocaleTimeString('zh-CN',{hour12:false}):'';
  const summary=account&&Object.values(v.summary||{}).some(known),hist=!!v.days?.length;
  const empty=!busy&&!failure&&(account?!summary&&!hist&&!known(v.localToday?.total):v.status==='empty');
  const partial=!busy&&!failure&&account&&!empty&&(!hist||!known(v.summary?.lifetimeTokens)||!known(v.today?.total));
  status.dataset.phase=busy?'busy':failure?'error':empty||partial?'partial':'ready';
  const header=node('div',undefined,'query-line'),icon=node('i',busy?'':failure?'!':partial||empty?'i':'✓','query-icon');
  const label=node('strong',''),duration=node('span','','elapsed');header.append(icon,label,duration);status.append(header);
  if(busy){
   startTime=v.startedAt||startTime||Date.now();
   label.textContent=account?(step>=0?titles[step]+'…':'正在查询账号用量…'):hist?'正在同步本机记录…':'正在读取本机日志…';
   const tick=()=>{const n=Math.max(0,Math.floor((Date.now()-startTime)/1000));duration.textContent='已等待 '+n+' 秒';if(n>=10)duration.textContent+=' · 仍在查询'};
   tick();timer=setInterval(tick,1000);
   if(account&&step>=0){
    const track=node('ol',undefined,'query-steps');
    titles.forEach((title,i)=>{const li=node('li',title,i===step?'current':i<step?'done':'');if(i===step)li.setAttribute('aria-current','step');track.append(li)});status.append(track)
   }
  }else{
   startTime=0;
   if(failure){
    label.textContent=(account&&step>=0?titles[step]:account?'账号查询':'日志读取')+'失败';
    status.append(node('p',v.error||'未收到结果，请重新查询。'));
    duration.textContent=known(v.elapsedMs)?'耗时 '+(v.elapsedMs/1000).toFixed(1)+' 秒':''
   }else if(empty){
    label.textContent=account?'查询完成，账号暂未返回用量':'没有找到可统计的本机记录';
    status.append(node('p',account?'请确认登录账号，稍后可再试。':'请检查 Codex 数据目录。'))
   }else{
    label.textContent=account&&known(v.localToday?.total)&&!known(v.today?.total)?'今日暂用本机统计，账号数据尚未更新':account?(partial?(!hist?'已获取汇总，暂无每日历史':!known(v.summary?.lifetimeTokens)?'已获取每日记录，暂无累计值':'已获取历史用量，今日数据暂未返回'):'账号用量已更新'):'已读取 '+full(v.coverage?.files||0)+' 份日志';
    duration.textContent=[date&&date+' 更新',account&&known(v.elapsedMs)?'耗时 '+(v.elapsedMs/1000).toFixed(1)+' 秒':'',account?(hist?'账号记录至 '+v.days[0].date:'暂无账号日记录'):'去重 '+full(v.coverage?.duplicates||0)+' 条'].filter(Boolean).join(' · ')
   }
  }
 }
 function render(value){if(!value)return;const changed=(value.mode||'device')!==(data?.mode||'device');data=value;const account=isAccount(),scanning=value.busy||['idle','scanning'].includes(value.status);
  if(changed){selectedDate=null;renderKey='';$('usageModelsCard').hidden=true;}
  for(const b of document.querySelectorAll('[data-usage-mode]')){const active=b.dataset.usageMode===(account?'account':'device');b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));}
  $('usageDeviceCards').hidden=account;$('usageAccountCards').hidden=!account;$('usageTimezoneLabel').hidden=account;$('usageBinary').hidden=!account;$('usageAuto').hidden=!account;$('usageAuto').disabled=scanning;$('usageRebuild').hidden=account;
  $('usageScopeNote').textContent=account?'统计当前登录账号的跨设备用量，按服务端返回的日期展示。':'汇总这台设备保留的全部 Codex 日志，可能包含切换账号之前的记录。';
  $('usageRefresh').disabled=scanning;$('usageRebuild').disabled=scanning;$('usageTimezone').disabled=scanning;
  progress(value,scanning,account);
  const pending=scanning&&!value.scannedAt;
  $('usageHistory').hidden=pending||value.status==='error'||!value.days?.length;
  $('tokensView').classList.toggle('query-failed',value.status==='error');
  $('usageRefresh').setAttribute('aria-label',value.status==='error'?'重新查询':'刷新用量');
  $('usageModelsCard').hidden=account||!selectedDate||pending||value.status==='error';
  $('usageCoverage').hidden=true;
  $('usageSource').hidden=pending;
  $('usageCaveat').hidden=pending;
  $('usageRefresh').textContent=scanning?'查询中…':value.status==='error'?'重新查询':'刷新用量';
  $('tokensView').classList.toggle('pending',pending);
  $('tokensView').setAttribute('aria-busy',String(!!scanning));
  const today=value.today||{};if(account){
   const local=!known(today.total)&&known(value.localToday?.total);
   number('accountToday',local?value.localToday.total:today.total);
   $('accountToday').parentElement.querySelector('small').textContent=local?'今日 Token · 仅本机':'今日 Token · 账号';number('accountLifetime',value.summary?.lifetimeTokens);number('accountPeak',value.summary?.peakDailyTokens);number('accountStreak',value.summary?.currentStreakDays);$('accountTodayDate').textContent=value.todayDate?(value.todayDate+(local?' · '+new Date(value.localToday.at).toLocaleTimeString('zh-CN',{hour12:false})+' 更新':known(today.total)?'':' · 暂未提供')):'';$('accountIdentity').textContent=[value.account?.label,value.account?.plan,value.account?.workspace].filter(Boolean).join(' · ')||'当前 Codex 账号';}
  else{for(const [id,key]of [['usageTotal','total'],['usageInput','input'],['usageOutput','output'],['usageCached','cached']])number(id,today[key]);$('usageTodayDate').textContent=value.todayDate||'';$('usageCacheRate').textContent=today.input&&known(today.cached)?'缓存命中率 '+(today.cached/today.input*100).toFixed(1)+'%':'缓存命中率 —';}
  const coverage=value.coverage||{};$('usageCoverage').hidden=account?!value.invalid:!(coverage.partialFiles||coverage.gaps||coverage.invalid||value.errors?.length);$('usageCoverage').textContent=account?'部分接口记录格式异常，已忽略；可以稍后刷新。':'部分记录包含继承或分页累计基数，或存在不连续用量；不确定部分未摊入某一天。当前显示可核验的本机记录。';
  $('usageSource').textContent=account?'登录来源：'+(value.root||'默认 Codex 用户目录')+(value.binary?' · Codex 程序：'+value.binary:''):'数据目录：'+value.root+' · 按 '+value.timeZone+' 分日 · 历史记录内总量 '+full(value.all?.total)+' token';
  $('usageCaveat').textContent=account?'账号数据每 5 分钟刷新。账号缺少今日记录时，今日卡片单独显示本机统计，每 30 秒更新，可能包含其他登录账号的用量，不计入账号累计和历史。日期沿用服务端返回值，接口未声明分日时区；今日按本机日期匹配。缺失值显示 —，不当作 0。此接口不提供输入、缓存、输出或模型明细，数据可能延迟，不代表费用账单。账号切换后请刷新；若仍显示旧账号，请在 Codex 中确认当前登录身份。':'仅统计本机保留的 Codex 会话与归档日志，不代表账号全部设备的消耗或费用。缓存输入已包含在输入中；推理不额外加总。无保留记录的日期显示 —，无法补全已删除或遗漏的历史，也无法可靠区分旧日志所属账号。';
  if(!account){const current=$('usageTimezone').value;if(!current||current!==value.timeZone){const zones=[...new Set([value.timeZone,Intl.DateTimeFormat().resolvedOptions().timeZone,'Asia/Shanghai','UTC'].filter(Boolean))];$('usageTimezone').replaceChildren(...zones.map(z=>{const o=node('option',z);o.value=z;return o;}));$('usageTimezone').value=value.timeZone;}}
  if(!pending&&value.status!=='error')history();
 }
 let serial=0,updates=0;
 const run=async(fn,mode)=>{
  const id=++serial,received=updates;
  if(mode)render({mode,busy:true,status:'scanning',stage:null,days:[],startedAt:Date.now()});
  try{const v=await fn();if(id===serial&&received===updates)render(v)}
  catch(e){if(id===serial)render({mode:mode||data?.mode,status:'error',days:[],error:e.message})}
 };
 for(const b of document.querySelectorAll('[data-usage-mode]'))b.onclick=()=>{const mode=b.dataset.usageMode;if(mode!==data?.mode)run(()=>window.messenger.usageMode(mode),mode);else if(!data.busy)$('usageRefresh').click()};
 $('usageRefresh').onclick=()=>run(()=>window.messenger.refreshUsage(false),data?.mode);$('usageRebuild').onclick=()=>run(()=>window.messenger.refreshUsage(true));$('usageRoot').onclick=()=>run(()=>window.messenger.usageRoot());$('usageAuto').onclick=()=>run(()=>window.messenger.usageAuto(),'account');$('usageBinary').onclick=()=>run(()=>window.messenger.usageBinary());$('usageTimezone').onchange=e=>run(()=>window.messenger.usageTimezone(e.target.value));$('usageRange').onchange=()=>{renderKey='';history();};
 window.UsageUI={open:()=>run(()=>window.messenger.usageSnapshot())};window.messenger.onUsage(value=>{updates++;render(value)});run(()=>window.messenger.usageSnapshot());
})();
