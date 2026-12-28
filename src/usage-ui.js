(()=>{'use strict';
 const $=id=>document.getElementById(id);if(!window.messenger.usageSnapshot)return;
 let data=null,selectedDate=null,renderKey='';
 const known=n=>typeof n==='number'&&Number.isFinite(n),full=n=>known(n)?new Intl.NumberFormat('zh-CN').format(n):'—',compact=n=>known(n)?new Intl.NumberFormat('zh-CN',{notation:'compact',maximumFractionDigits:2}).format(n):'—';
 const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
 const isAccount=()=>data?.mode==='account';
 const dayBefore=(day,n)=>{const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-n);return d.toISOString().slice(0,10);};
 function rangeDays(){if(!data?.todayDate||(isAccount()&&!data.dailyAvailable))return[];const count=$('usageRange').value;if(count==='all')return data.days||[];const map=new Map((data.days||[]).map(d=>[d.date,d]));return Array.from({length:Number(count)},(_,i)=>{const date=dayBefore(data.todayDate,i);return map.get(date)||{date,total:null,models:[]};});}
 function cacheStats(usage){
  const {input,cached,cacheMissingRecords}=usage;
  if(cacheMissingRecords||!known(input)||!known(cached)||cached<0||cached>input)return {};
  return {hit:cached,miss:input-cached,rate:input>0?cached/input*100:null};
 }
 const percent=value=>known(value)?value.toFixed(2)+'%':'—';

 // OpenAI Standard short-context USD rates per million tokens, checked 2026-12-25.
 // https://developers.openai.com/api/docs/pricing?latest-pricing=standard&latest-pricing-expanded=true
 const apiRates = new Map([
  ['gpt-6.3-astra', {input:8, cached:0.4, output:40}],
  ['gpt-6.2-astra', {input:8, cached:0.4, output:40}],
  ['gpt-6.2-sol', {input:2, cached:0.1, output:10}],
  ['gpt-6.1-sol', {input:2, cached:0.1, output:10}],
  ['gpt-6.1-terra', {input:1, cached:0.05, output:5}],
  ['gpt-6-sol', {input:2, cached:0.2, output:10}],
  ['gpt-6-luna', {input:0.1, cached:0.01, output:0.5}],
  ['gpt-5.6-sol', {input:5, cached:0.5, output:30}],
  ['gpt-5.5', {input:5, cached:0.5, output:30}],
  ['gpt-5.4', {input:2.5, cached:0.25, output:15}],
  ['gpt-5.3-codex', {input:1.75, cached:0.175, output:14}],
  ['gpt-5.2-codex', {input:1.75, cached:0.175, output:14}],
  ['gpt-5.2', {input:1.75, cached:0.175, output:14}]
 ]);
 const usd = new Intl.NumberFormat('en-US', {style:'currency', currency:'USD', maximumFractionDigits:4});
 const pricing=window.UsagePricing;
 const cacheKey='mushroom.apiPricing.v1';
 const fallbackDate='2026-12-25';
 const syncInterval=24*60*60*1000;
 const retryInterval=15*60*1000;
 let prices={},lastSync=null,pricingBusy=false,pricingError=false,lastAttempt=0,exactCounts=false,detailedTable=false;
 try{
  const stored=JSON.parse(localStorage.getItem(cacheKey));
  for(const [model,rate] of Object.entries(stored?.prices||{})){
   if(pricing?.modelId.test(model)&&pricing.validRate(rate)&&known(rate.at)&&rate.at>0&&rate.at<=Date.now()){
    prices[model]=rate;
   }
  }
  if(known(stored?.lastSync?.at)&&stored.lastSync.at>0&&stored.lastSync.at<=Date.now()&&
    Number.isSafeInteger(stored.lastSync.count)&&stored.lastSync.count>0)lastSync=stored.lastSync;
 }catch{}
 const localDate=timestamp=>new Date(timestamp).toLocaleString('zh-CN',{hour12:false});

 function updatePricingStatus(){
  const button=$('usagePricingSync');
  button.hidden=!window.messenger.usagePricing||!pricing;
  button.disabled=pricingBusy;
  const available=lastSync?'上次同步 '+localDate(lastSync.at)+' · '+lastSync.count+' 个模型':'内置价格 · '+fallbackDate;
  $('usagePricingStatus').textContent=pricingBusy?'正在同步官方单价…':(pricingError?'同步失败 · ':'')+available;
 }

 async function syncPricing(force=false){
  if(!pricing||!window.messenger.usagePricing||pricingBusy||isAccount())return;
  const now=Date.now();
  if(!force&&(now-(lastSync?.at||0)<syncInterval||now-lastAttempt<retryInterval))return;
  pricingBusy=true;
  lastAttempt=now;
  updatePricingStatus();
  try{
   let source='docs';
   let incoming={};
   try{incoming=pricing.parseDocs(await window.messenger.usagePricing(source));}catch{}
   if(!Object.keys(incoming).length){
    source='public';
    incoming=pricing.parsePublic(await window.messenger.usagePricing(source));
   }
   const entries=Object.entries(incoming);
   if(!entries.length)throw Error('无法识别官方价目');
   const at=Date.now();
   for(const [model,rate] of entries)prices[model]={...rate,at};
   lastSync={at,count:entries.length};
   try{localStorage.setItem(cacheKey,JSON.stringify({prices,lastSync}));}catch{}
   pricingError=false;
   if(data&&!isAccount()){
    $('usageTodayApi').textContent=dayCost(data.today);
    if(!$('usageHistory').hidden){
     renderKey='';
     history();
    }
   }
  }catch{
   pricingError=true;
  }finally{
   pricingBusy=false;
   updatePricingStatus();
  }
 }

 function priceFor(model){
  // Official alias documented on the GPT-5.6 Sol model page.
  const key=model==='gpt-5.6'?'gpt-5.6-sol':model;
  return Object.hasOwn(prices,key)?prices[key]:apiRates.get(key);
 }

 function modelCost(usage, rates=priceFor(usage.name)){
  const cache=cacheStats(usage);
  if(!rates||!known(cache.miss)||!known(usage.output)||usage.output<0)return null;
  return (cache.miss*rates.input + cache.hit*rates.cached + usage.output*rates.output)/1_000_000;
 }

 function costText(cost){
  if(cost===null)return '—';
  return cost>0&&cost<0.0001?'< '+usd.format(0.0001):usd.format(cost);
 }

 function estimateDay(day){
  const models=day?.models||[];
  const costs=models.map(usage=>modelCost(usage)).filter(known);
  return {
   amount:costs.length?costs.reduce((sum,cost)=>sum+cost,0):null,
   priced:costs.length,
   models:models.length
  };
 }

 function dayCost(day,estimate=estimateDay(day)){
  if(!estimate.models)return '—';
  if(estimate.amount===null)return '暂无可估算记录';
  const total=costText(estimate.amount);
  return estimate.priced===estimate.models?total:total+' · 部分用量（'+estimate.priced+'/'+estimate.models+' 个模型）';
 }

 function rangeTotals(days,estimates){
  const recorded=days.filter(day=>known(day.total));
  const usage={};
  for(const key of ['total','input','cached','output','reasoning']){
   usage[key]=recorded.length&&recorded.every(day=>known(day[key]))?
    recorded.reduce((sum,day)=>sum+day[key],0):null;
  }
  usage.cacheMissingRecords=recorded.some(day=>!known(cacheStats(day).hit));
  const priced=[...estimates.values()].filter(estimate=>estimate.amount!==null);
  const amount=priced.length?priced.reduce((sum,estimate)=>sum+estimate.amount,0):null;
  const partial=amount!==null&&(priced.length<recorded.length||priced.some(day=>day.priced<day.models));
  return {usage,amount,partial};
 }

 function renderRangeSummary(totals,account){
  const {usage,amount,partial}=totals;
  $('usageRangeTotal').textContent=known(usage.total)?displayCount(usage.total,account)+' Token':'—';
  $('usageRangeTotal').title=known(usage.total)?full(usage.total)+' Token':'';
  $('usageRangeApi').parentElement.hidden=account;
  $('usageRangeApi').textContent=costText(amount)+(partial?' · 部分用量':'');
  $('usageRangeApi').title=rangeCostTitle(totals);
 }

 function rangeCostTitle({amount,partial}){
  if(amount===null)return '该范围暂无可估算记录';
  return partial?'合计仅包含有单价和缓存数据的模型用量':'按各模型的标准短上下文单价计算（美元）';
 }

 function appendBreakdowns(target,items,label,showApiPrice=false){
  target.replaceChildren();
  for(const usage of items){
   const cache=cacheStats(usage);
   const row=node('div',undefined,'usage-model-row');
   row.append(
    node('strong',label(usage)),
    node('span',full(usage.total)+' token'),
    node('small','输入 '+full(usage.input)+' · 输出 '+full(usage.output)),
    node('small','命中 '+full(cache.hit)+' · 未命中 '+full(cache.miss)+' · 命中率 '+percent(cache.rate))
   );
   if(showApiPrice){
    const rates=priceFor(usage.name);
    if(rates){
     const cost=modelCost(usage,rates);
     const prices='每百万 Token · 未缓存输入 '+usd.format(rates.input)
      +' · 缓存输入 '+usd.format(rates.cached)+' · 输出 '+usd.format(rates.output);
     const origin=rates.at?((rates.at===lastSync?.at&&!pricingError)?'同步于 ':'沿用缓存 · ')+localDate(rates.at):'内置价目 '+fallbackDate;
     row.append(node('small',prices),node('small','API 估算 '+costText(cost)+' · '+origin,'usage-api-model-cost'));
    }else{
     row.append(node('small','未收录此模型的公开单价'));
    }
   }
   target.append(row);
  }
 }

 function showModels(date){
  if(isAccount())return;
  if(selectedDate!==date)$('usageSessions').open=false;
  selectedDate=date;
  updateChartSelection();
  const day=(data.days||[]).find(d=>d.date===date);
  $('usageModelsCard').hidden=false;
  $('usageModelsTitle').textContent=date+' · 用量明细';
  const target=$('usageModels');
  $('usageDayApi').textContent=day?.models?.length?'当日 API 估算 '+dayCost(day):'';
  appendBreakdowns(target,day?.models||[],model=>model.name,true);
  if(!day?.models?.length)target.append(node('p','当天没有保留的用量记录。'));
  $('usageSessions').hidden=!day?.sessions?.length;
  appendBreakdowns($('usageSessionRows'),day?.sessions||[],session=>session.id);
 }

 function updateChartSelection(){
  const points=[...$('usageChart').querySelectorAll('[data-chart-date]')];
  const active=points.find(point=>point.dataset.chartDate===selectedDate)||
   points.findLast(point=>point.hasAttribute('aria-pressed'))||points.at(-1);
  for(const point of points){
   const selected=point.dataset.chartDate===selectedDate;
   point.classList.toggle('selected',selected);
   if(point.hasAttribute('aria-pressed'))point.setAttribute('aria-pressed',String(selected));
   point.setAttribute('tabindex',point===active?'0':'-1');
  }
 }

 function chartScale(maximum){
  if(maximum<=4)return {limit:4,step:1};
  const base=10**Math.floor(Math.log10(maximum/4));
  const step=[1,2,2.5,5,10].map(multiplier=>multiplier*base).find(value=>value*4>=maximum);
  return {limit:Math.ceil(maximum/step)*step,step};
 }

 function chart(days){
  const container=$('usageChart');
  container.replaceChildren();
  const kind=isAccount()?'total':$('usageMetric').value;
  const rate=kind==='rate';
  const metric=day=>kind==='miss'?cacheStats(day).miss:rate?cacheStats(day).rate:day.total;
  const series=[...days].reverse().map(day=>({day,value:metric(day)}));
  const available=series.filter(point=>known(point.value));
  if(!available.length){
   container.append(node('p',kind!=='total'?'所选时段没有可计算的缓存记录':isAccount()?'所选时段没有每日记录':'暂无历史记录'));
   return;
  }

  const label=rate?'每日缓存命中率':kind==='miss'?'每日未命中 Token':'每日 Token 总量';
  const width=Math.max(260,container.clientWidth),height=196,top=12,bottom=162,left=52,right=width-12;
  const {limit,step}=rate?{limit:100,step:25}:chartScale(available.reduce((max,point)=>Math.max(max,point.value),0));
  const y=value=>bottom-(value/limit)*(bottom-top);
  const stride=(right-left)/series.length;
  function svgNode(tag,attributes,text){
   const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
   for(const [name,value] of Object.entries(attributes))el.setAttribute(name,String(value));
   if(text!==undefined)el.textContent=text;
   return el;
  }

  const svg=svgNode('svg',{viewBox:`0 0 ${width} ${height}`,role:'group','aria-label':label+'柱状图'});
  for(let tick=0;tick<=limit+step/100;tick+=step){
   svg.append(svgNode('line',{x1:left,x2:right,y1:y(tick),y2:y(tick),class:tick===0?'usage-chart-baseline':'usage-chart-grid','aria-hidden':true}));
   svg.append(svgNode('text',{x:left-8,y:y(tick)+4,'text-anchor':'end',class:'usage-chart-tick','aria-hidden':true},rate?tick+'%':compact(tick)));
  }
  const tooltip=node('div',undefined,'usage-chart-tooltip');
  tooltip.hidden=true;
  tooltip.setAttribute('aria-hidden','true');
  const tooltipDate=node('strong'),tooltipValue=node('span');
  tooltip.append(tooltipDate,tooltipValue);
  const points=[];
  for(const [index,{day,value}] of series.entries()){
   const center=left+(index+.5)*stride;
   const valid=known(value);
   const clickable=!isAccount()&&known(day.total);
   const valueText=valid?(rate?percent(value):full(value)+' token'):known(day.total)?'没有可计算的缓存数据':isAccount()?'服务端未提供':'无本机记录';
   const dateText=day.date+(day.date===data.todayDate?' · 今天':'');
   const point=svgNode('g',{
    class:'usage-chart-point'+(day.date===data.todayDate?' today':'')+(valid?'':' missing'),
    'data-chart-date':day.date,role:clickable?'button':'img','aria-label':dateText+' '+valueText
   });
   if(clickable)point.setAttribute('aria-pressed','false');
   const barWidth=Math.min(30,stride*.72);
   const barHeight=valid?Math.max(2,bottom-y(value)):2;
   const bar=svgNode('rect',{
    x:center-barWidth/2,y:bottom-barHeight,width:barWidth,height:barHeight,
    rx:Math.min(3,barWidth/2),class:'usage-chart-bar'
   });
   bar.append(svgNode('title',{},dateText+'：'+valueText));
   point.append(bar);
   // Let the whole day slot respond, including short bars and gaps.
   point.append(svgNode('path',{d:`M${center-stride/2},${top}h${stride}V${bottom}h-${stride}Z`,class:'usage-chart-hit'}));
   function showTooltip(){
    tooltipDate.textContent=dateText;
    tooltipValue.textContent=valueText;
    tooltip.hidden=false;
    const anchor=bar.getBoundingClientRect(),bounds=container.getBoundingClientRect();
    const leftEdge=Math.max(0,Math.min(bounds.width-tooltip.offsetWidth,anchor.left+anchor.width/2-bounds.left-tooltip.offsetWidth/2));
    const anchorY=anchor.top-bounds.top;
    tooltip.style.left=leftEdge+'px';
    tooltip.style.top=(anchorY>tooltip.offsetHeight+8?anchorY-tooltip.offsetHeight-7:anchorY+8)+'px';
   }
   point.addEventListener('pointerenter',showTooltip);
   point.addEventListener('pointerleave',()=>{if(document.activeElement!==point)tooltip.hidden=true;});
   point.addEventListener('focus',showTooltip);
   point.addEventListener('blur',()=>{tooltip.hidden=true;});
   if(clickable)point.addEventListener('click',()=>showModels(day.date));
   point.addEventListener('keydown',event=>{
    if(event.key==='Escape'){tooltip.hidden=true;return;}
    const nextIndex={ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:series.length-1}[event.key];
    if(typeof nextIndex==='number'){
     event.preventDefault();
     const next=points[Math.max(0,Math.min(points.length-1,nextIndex))];
     point.setAttribute('tabindex','-1');
     next.setAttribute('tabindex','0');
     next.focus();
    }else if(clickable&&['Enter',' '].includes(event.key)){
     event.preventDefault();
     showModels(day.date);
    }
   });
   points.push(point);
   svg.append(point);
  }

  const labels=Math.min(series.length,width>=520?5:3);
  for(let i=0;i<labels;i++){
   const index=labels===1?0:Math.round(i*(series.length-1)/(labels-1));
   const x=labels===1?left+stride/2:i===0?left:i===labels-1?right:left+(index+.5)*stride;
   const anchor=labels===1?'middle':i===0?'start':i===labels-1?'end':'middle';
   svg.append(svgNode('text',{x,y:bottom+21,'text-anchor':anchor,class:'usage-chart-tick','aria-hidden':true},series[index].day.date.slice(5)));
  }
  container.append(svg,tooltip);
  updateChartSelection();
 }

 const displayCount=(value,account)=>account||exactCounts?full(value):compact(value);

 function appendUsageCells(row,columns,usage,estimate,account,totals){
  const cache=cacheStats(usage);
  for(const [key] of columns){
   if(key==='cost'){
    const amount=totals?totals.amount:estimate.amount;
    const partial=totals?totals.partial:amount!==null&&estimate.priced<estimate.models;
    const item=node('td',costText(amount)+(partial?' · 部分':''),'usage-day-cost');
    item.title=totals?rangeCostTitle(totals):amount===null?'该日暂无可估算记录':dayCost(usage,estimate);
    row.append(item);
    continue;
   }
   if(key==='inputSummary'||key==='outputSummary'){
    const input=key==='inputSummary';
    const main=input?usage.input:usage.output;
    const detail=input?'缓存 '+percent(cache.rate):'含推理 '+displayCount(usage.reasoning,account);
    const item=node('td',undefined,'usage-grouped');
    item.append(node('span',displayCount(main,account)),node('small',detail));
    item.title=input?'输入 '+full(main)+' · 命中 '+full(cache.hit)+' · 未命中 '+full(cache.miss):
     '输出 '+full(main)+' · 其中推理 '+full(usage.reasoning);
    row.append(item);
    continue;
   }
   const value=['hit','miss','rate'].includes(key)?cache[key]:usage[key];
   const item=node('td',key==='rate'?percent(value):displayCount(value,account),key==='rate'?'usage-rate':'');
   if(!account&&key!=='rate'&&known(value))item.title=full(value);
   if(totals&&key==='sessionCount')item.title=known(value)?'跨日会话只计一次':'缺少明细，无法统计去重后的会话数';
   row.append(item);
  }
 }

 function history(){
  const days=rangeDays(),account=isAccount(),metric=$('usageMetric').value;
  const expanded=!account&&detailedTable;
  const key=JSON.stringify([account,days,$('usageRange').value,metric,exactCounts,expanded]);
  if(key===renderKey)return;
  renderKey=key;
  chart(days);
  const estimates=new Map(account?[]:days.filter(day=>known(day.total)).map(day=>[day.date,estimateDay(day)]));
  const totals=rangeTotals(days,estimates);
  renderRangeSummary(totals,account);
  const columns=[['total','总量']];
  if(!account){
   columns.push(['cost','API 估算']);
   columns.push(...(expanded?[
    ['input','输入'],['hit','命中'],['miss','未命中'],['rate','命中率'],['output','输出'],['reasoning','推理'],['sessionCount','会话']
   ]:[['inputSummary','输入与缓存'],['outputSummary','输出']]));
  }
  const descriptions={hit:'缓存命中 Token',miss:'缓存未命中 Token',reasoning:'推理 Token 已计入输出',cost:'各模型按标准短上下文单价折算（美元）'};
  const head=node('tr');
  for(const [key,label] of [['date','日期'],...columns]){
   const th=node('th',label);
   th.scope='col';
   if(descriptions[key])th.title=descriptions[key];
   head.append(th);
  }
  $('usageTableHead').replaceChildren(head);
  const body=$('usageDays'),table=body.closest('table');
  body.replaceChildren();
  table.classList.toggle('account-table',account);
  table.classList.toggle('details-table',expanded);
  for(const day of days){
   const row=node('tr'),cell=node('td');
   if(account||!known(day.total)){
    cell.textContent=day.date;
   }else{
    const button=node('button',day.date,'usage-date');
    button.onclick=()=>showModels(day.date);
    cell.append(button);
   }
   row.append(cell);
   if(!known(day.total)){
    const empty=node('td',account?'服务端未提供':'无本机记录','usage-no-record');
    empty.colSpan=columns.length;
    row.append(empty);
   }else{
    appendUsageCells(row,columns,day,estimates.get(day.date),account);
   }
   body.append(row);
  }
  const footer=$('usageTotals');
  footer.replaceChildren();
  if(known(totals.usage.total)){
   const row=node('tr'),label=node('th','范围合计');
   label.scope='row';
   row.append(label);
   const recorded=days.filter(day=>known(day.total));
   if(expanded&&recorded.every(day=>Array.isArray(day.sessions)&&day.sessions.length===day.sessionCount)){
    totals.usage.sessionCount=new Set(recorded.flatMap(day=>day.sessions.map(session=>session.id))).size;
   }
   appendUsageCells(row,columns,totals.usage,null,account,totals);
   footer.append(row);
  }
  $('usageEmpty').hidden=(data?.days||[]).length>0;
  $('usageEmpty').textContent=account?'服务端暂未提供每日历史；已返回的账号汇总仍显示在上方。':
   '没有发现可统计的 token 记录，可以选择正确的 Codex 数据目录。';
  if(selectedDate&&!account)showModels(selectedDate);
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
  const updated=$('usageLastUpdated');
  updated.hidden=!date||failure;
  updated.textContent=date?'更新于 '+date:'';
  status.hidden=!(busy||failure||empty||partial);
  if(status.hidden){
   startTime=0;
   return;
  }
  status.dataset.phase=busy?'busy':failure?'error':empty||partial?'partial':'ready';
  const header=node('div',undefined,'query-line'),icon=node('i',busy?'':failure?'!':partial||empty?'i':'✓','query-icon');
  const label=node('strong',''),duration=node('span','','elapsed');header.append(icon,label,duration);status.append(header);
  if(busy){
   startTime=v.startedAt||startTime||Date.now();
   label.textContent=account?(step>=0?titles[step]+'…':'正在查询账号用量…'):hist?'正在同步本机记录…':'正在读取本机日志…';
   const tick=()=>{const n=Math.max(0,Math.floor((Date.now()-startTime)/1000));duration.textContent='已等待 '+n+' 秒';if(n>=10)duration.textContent+=' · 仍在查询'};
   tick();timer=setInterval(tick,1000);
   if(!account){
    const scan=v.scanProgress;
    if(scan&&known(scan.total)){
     const meter=node('progress',undefined,'usage-scan-meter');
     meter.max=Math.max(1,scan.total);
     meter.value=scan.total===0?1:scan.checked;
     meter.setAttribute('aria-label','检查本机日志的进度');
     const label=scan.checked===scan.total?'正在汇总用量':'正在检查日志';
     status.append(meter,node('p',label+' · 已检查 '+full(scan.checked)+' / '+full(scan.total)+' 份 · 实际读取 '+full(scan.read)+' 份'));
    }else{
     status.append(node('p','正在查找会话日志…'));
    }
    if(date)status.append(node('p','当前显示 '+date+' 更新的结果'));
   }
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
 let refreshTimer=null;
 function render(value){
  if(!value)return;
  const changed=(value.mode||'device')!==(data?.mode||'device');
  const scanning=value.busy||['idle','scanning'].includes(value.status);
  $('usageRefresh').disabled=scanning;
  $('usageRebuild').disabled=scanning;
  $('usageTimezone').disabled=scanning;
  $('usageAuto').disabled=scanning;
  $('tokensView').setAttribute('aria-busy',String(!!scanning));
  // Account progress events can contain no results. Keep the last completed view
  // until the next result arrives. Settings changes reset it with an idle event.
  if(value.busy&&!changed&&data?.scannedAt&&!data.busy&&data.status!=='error'
     &&value.root===data.root&&(isAccount()||value.timeZone===data.timeZone)){
   if(refreshTimer===null)refreshTimer=setTimeout(()=>{
    $('usageLastUpdated').textContent='正在更新…';
   },300);
   return;
  }
  clearTimeout(refreshTimer);
  refreshTimer=null;
  data=value;
  const account=isAccount();
  if(changed){selectedDate=null;renderKey='';$('usageModelsCard').hidden=true;$('usageDailyDetails').open=false;}
  for(const b of document.querySelectorAll('[data-usage-mode]')){const active=b.dataset.usageMode===(account?'account':'device');b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));}
  $('usageMetric').hidden=account;$('usageExactToggle').hidden=account;$('usageDetailsToggle').hidden=account;$('usageAccountCards').hidden=!account;$('usageTimezoneLabel').hidden=account;$('usageBinary').hidden=!account;$('usageAuto').hidden=!account;$('usageRebuild').hidden=account;
  $('usageScopeNote').textContent=account?'统计当前登录账号的跨设备用量，按服务端返回的日期展示。':'汇总这台设备保留的全部 Codex 日志，可能包含切换账号之前的记录。';

  progress(value,scanning,account);
  const pending=scanning&&!value.scannedAt;
  $('usageHistory').hidden=pending||value.status==='error'||!value.days?.length;
  $('tokensView').classList.toggle('query-failed',value.status==='error');
  $('usageRefresh').setAttribute('aria-label',value.status==='error'?'重新查询':'刷新用量');
  $('usageModelsCard').hidden=account||!selectedDate||pending||value.status==='error';
  $('usageCoverage').hidden=true;
  $('usageSource').hidden=pending;
  $('usageCaveat').hidden=pending;
  $('usageRefresh').textContent=scanning?'查询中…':value.status==='error'?'重试':'刷新';
  $('tokensView').classList.toggle('pending',pending);

  const today=value.today||{};
  $('usageCacheSummary').hidden=account||pending||value.status==='error';
  if(account){
   const local=!known(today.total)&&known(value.localToday?.total);
   number('accountToday',local?value.localToday.total:today.total);
   $('accountToday').parentElement.querySelector('small').textContent=local?'今日 Token · 仅本机':'今日 Token · 账号';number('accountLifetime',value.summary?.lifetimeTokens);number('accountPeak',value.summary?.peakDailyTokens);number('accountStreak',value.summary?.currentStreakDays);$('accountTodayDate').textContent=value.todayDate?(value.todayDate+(local?' · '+new Date(value.localToday.at).toLocaleTimeString('zh-CN',{hour12:false})+' 更新':known(today.total)?'':' · 暂未提供')):'';$('accountIdentity').textContent=[value.account?.label,value.account?.plan,value.account?.workspace].filter(Boolean).join(' · ')||'当前 Codex 账号';}
  else{
   const cache=cacheStats(today.records?today:{});
   number('usageOverviewTotal',today.total);
   $('usageCacheRate').textContent='缓存命中率 '+percent(cache.rate);
   for(const [id,count] of [['usageHitExact',cache.hit],['usageMissExact',cache.miss]]){
    $(id).textContent=compact(count);
    $(id).title=known(count)?full(count)+' Token':'';
   }
   $('usageTodayApi').textContent=dayCost(today);
   $('usageCacheFill').style.width=(cache.rate||0)+'%';
   $('usageCacheFill').parentElement.classList.toggle('unavailable',!known(cache.rate));
  }
  const coverage=value.coverage||{};$('usageCoverage').hidden=account?!value.invalid:!(coverage.partialFiles||coverage.gaps||coverage.invalid||value.errors?.length);$('usageCoverage').textContent=account?'部分接口记录格式异常，已忽略；可以稍后刷新。':'部分记录包含继承或分页累计基数，或存在不连续用量；不确定部分未摊入某一天。当前显示可核验的本机记录。';
  $('usageSource').textContent=account?'登录来源：'+(value.root||'默认 Codex 用户目录')+(value.binary?' · Codex 程序：'+value.binary:''):'数据目录：'+value.root+' · 按 '+value.timeZone+' 分日 · 历史记录内总量 '+full(value.all?.total)+' token';
  const readSummary=$('usageReadSummary');
  readSummary.hidden=account||!value.scannedAt;
  readSummary.textContent='已读取 '+full(coverage.files||0)+' 份日志 · 去重 '+full(coverage.duplicates||0)+' 条';
  $('usageCaveat').textContent=account?'账号数据每 5 分钟刷新。账号缺少今日记录时，今日卡片单独显示本机统计，每 30 秒更新，可能包含其他登录账号的用量，不计入账号累计和历史。日期沿用服务端返回值，接口未声明分日时区；今日按本机日期匹配。缺失值显示 —，不当作 0。此接口不提供输入、缓存、输出或模型明细，数据可能延迟，不代表费用账单。账号切换后请刷新；若仍显示旧账号，请在 Codex 中确认当前登录身份。':'仅统计本机保留的 Codex 会话与归档日志，不代表账号全部设备的消耗或费用。缓存命中与未命中均计入输入。缓存字段缺失时，对应汇总显示 —。推理 Token 已计入输出。无法补全已删除或遗漏的历史，也无法可靠区分旧日志所属账号。';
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
 for(const b of document.querySelectorAll('[data-usage-mode]'))b.onclick=()=>{const mode=b.dataset.usageMode;if(mode!==data?.mode)run(()=>window.messenger.usageMode(mode),mode).then(()=>{if(mode==='device')syncPricing();});else if(!data.busy)$('usageRefresh').click()};
 $('usageRefresh').onclick=()=>run(()=>window.messenger.refreshUsage(false));$('usageRebuild').onclick=()=>run(()=>window.messenger.refreshUsage(true));$('usageRoot').onclick=()=>run(()=>window.messenger.usageRoot());$('usageAuto').onclick=()=>run(()=>window.messenger.usageAuto(),'account');$('usageBinary').onclick=()=>run(()=>window.messenger.usageBinary());$('usageTimezone').onchange=e=>run(()=>window.messenger.usageTimezone(e.target.value));$('usageRange').onchange=$('usageMetric').onchange=()=>{if(data){renderKey='';history();}};
 $('usageExactToggle').onclick=()=>{
  exactCounts=!exactCounts;
  $('usageExactToggle').setAttribute('aria-pressed',String(exactCounts));
  $('usageExactToggle').textContent=exactCounts?'使用简写':'显示完整数字';
  if(data)history();
 };
 $('usageDetailsToggle').onclick=()=>{
  detailedTable=!detailedTable;
  $('usageDetailsToggle').setAttribute('aria-pressed',String(detailedTable));
  $('usageDetailsToggle').textContent=detailedTable?'收起明细':'展开明细';
  if(data)history();
 };
 $('usageCloseDay').onclick=()=>{
  const active=$('usageChart').querySelector('.usage-chart-point.selected');
  selectedDate=null;
  $('usageModelsCard').hidden=true;
  updateChartSelection();
  active?.focus();
 };
 $('usagePricingSync').onclick=()=>syncPricing(true);
 updatePricingStatus();
 setInterval(()=>{
  if(!document.hidden&&!$('tokensView').hidden)syncPricing();
 },60000);
 let chartWidth=0;
 const chartObserver=new ResizeObserver(()=>{
  const width=$('usageChart').clientWidth;
  if(!data||!width||width===chartWidth||$('usageHistory').hidden)return;
  chartWidth=width;
  chart(rangeDays());
 });
 chartObserver.observe($('usageChart'));
 let active=false;
 function visibility(){
  const visible=!document.hidden&&!$('tokensView').hidden;
  if(visible===active)return;
  active=visible;
  if(!active){
   ++serial;
   window.messenger.usageActive?.(false).catch(()=>{});
   return;
  }
  run(()=>window.messenger.usageActive?.(true)??window.messenger.usageSnapshot()).then(()=>{if(active)syncPricing()});
 }
 window.UsageUI={visibility};
 window.messenger.onUsage(value=>{updates++;render(value)});
 document.addEventListener('visibilitychange',visibility);
 visibility();
})();
