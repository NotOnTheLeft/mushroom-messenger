(()=>{
 'use strict';
 const modelId=/^gpt-[a-z0-9.-]+$/;
 const priceNumber=/^\$([0-9]+(?:\.[0-9]+)?)$/;
 const validRate=rate=>rate&&Number.isFinite(rate.input)&&rate.input>0
  &&Number.isFinite(rate.output)&&rate.output>0
  &&Number.isFinite(rate.cached)&&rate.cached>=0&&rate.cached<=rate.input;

 function price(value){
  return Number(priceNumber.exec(value)?.[1]);
 }

 function parseDocs(markdown){
  const section=markdown.split(/\r?\n/);
  const start=section.findIndex(line=>line.trim()==='### Standard pricing data');
  if(start<0)return {};
  const result={};
  let columns=[];
  for(const line of section.slice(start+1)){
   if(!line.startsWith('|'))break;
   const cells=line.split('|').slice(1,-1).map(cell=>cell.trim());
   if(cells[0]==='Model'){
    columns=cells.map(cell=>cell.toLowerCase().replace(/^short context /,''));
    continue;
   }
   const name=cells[0].replace(/ \(<272K context length\)$/,'');
   if(!modelId.test(name))continue;
   const rate={input:price(cells[columns.indexOf('input')]),output:price(cells[columns.indexOf('output')]),
    cached:price(cells[columns.indexOf('cached input')])};
   if(validRate(rate))result[name]=rate;
  }
  return result;
 }

 // Read the public pricing card data as JSON. Page scripts are never executed.
 function parsePublic(html){
  const chunks=html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g);
  const records=new Map();
  const stream=[...chunks].map(match=>JSON.parse(match[1])).join('');
  if(!stream.includes('Pricing above reflects standard processing rates for context lengths under 272K.'))return {};
  for(const line of stream.split('\n')){
   const match=/^([a-f0-9]+):(\[.*)$/.exec(line);
   if(!match)continue;
   try{records.set(match[1],JSON.parse(match[2]));}catch{}
  }

  function* elements(node,seen=new Set()){
   if(typeof node==='string'&&/^\$L[a-f0-9]+$/.test(node)){
    if(seen.has(node))return;
    seen.add(node);
    yield* elements(records.get(node.slice(2)),seen);
   }else if(Array.isArray(node)){
    if(node[0]==='$'){
     yield node;
     yield* elements(node[3]?.children,seen);
    }else{
     for(const child of node)yield* elements(child,seen);
    }
   }
  }

  const result={};
  for(const record of records.values()){
   for(const card of elements(record)){
    if(!/^pricing-card-\d+$/.test(card[2]))continue;
    const nodes=[...elements(card)];
    const title=nodes.find(node=>node[1]==='h2')?.[3]?.children;
    if(typeof title!=='string')continue;
    const model=title.toLowerCase().replace(/ /g,'-');
    if(!/^gpt-\d+(?:\.\d+)?-(astra|sol|terra|luna)$/.test(model))continue;
    const group=nodes.find(node=>node[2]==='pricing-group-0');
    const label=group&&[...elements(group)].find(node=>node[1]==='h3');
    if(label?.[3]?.children!=='Price')continue;
    const descriptions=[...elements(group)].find(node=>Array.isArray(node[3]?.descriptions))?.[3].descriptions;
    const standard=descriptions?.[0]?.current;
    const match=typeof standard==='string'&&/^Input:\s*(\$[\d.]+) \/ 1M tokens\s*(?:Cached input|Cache read):\s*(\$[\d.]+) \/ 1M tokens\s*Output:\s*(\$[\d.]+) \/ 1M tokens$/.exec(standard.trim());
    if(!match)continue;
    const rate={input:price(match[1]),cached:price(match[2]),output:price(match[3])};
    if(validRate(rate))result[model]=rate;
   }
  }
  return result;
 }

 // Both windows share the same local price list and calculation rules.
 const known=Number.isFinite,prices={};
 function cacheStats(usage){
  const {input,cached,cacheMissingRecords}=usage;
  if(cacheMissingRecords||!known(input)||!known(cached)||cached<0||cached>input)return {};
  return {hit:cached,miss:input-cached,rate:input>0?cached/input*100:null};
 }
 // OpenAI Standard short-context USD rates per million tokens, checked 2026-12-25.
 // https://developers.openai.com/api/docs/pricing?latest-pricing=standard&latest-pricing-expanded=true
 const apiRates = new Map([
  ['gemini-4-carbon',{input:4,cached:.2,output:20}],
  ['gemini-4-neon',{input:3,cached:.15,output:15}],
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
 const cacheKey='mushroom.apiPricing.v1';
 function priceFor(model){
  // Official alias documented on the GPT-5.6 Sol model page.
  const key=model==='gpt-5.6'?'gpt-5.6-sol':model;
  const claude=/^claude-(sonnet-4(?:-[56])?|opus-4(?:-[15678])?|haiku-4-5)(?:-\d{8})?$/.exec(model);
  if(claude){
   const family=claude[1];
   const input=family.startsWith('sonnet')?3:family.startsWith('haiku')?1:/^opus-4-[5678]$/.test(family)?5:15;
   return {input,cached:input*.1,output:input*5,write:input*1.25};
  }
  return Object.hasOwn(prices,key)?prices[key]:apiRates.get(key);
 }

 function modelCost(usage, rates=priceFor(usage.name)){
  const cache=cacheStats(usage);
  if(!rates||!known(cache.miss)||!known(usage.output)||usage.output<0)return null;
  const write=usage.cacheWrite||0;
  if(write<0||write>cache.miss||write&&!rates.write)return null;
  return ((cache.miss-write)*rates.input+write*(rates.write||0)+cache.hit*rates.cached+usage.output*rates.output)/1_000_000;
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

 function loadPrices(){
  for(const key of Object.keys(prices))delete prices[key];
  let lastSync=null;
  try{
   const stored=JSON.parse(localStorage.getItem(cacheKey));
   for(const [model,rate] of Object.entries(stored?.prices||{})){
    if(modelId.test(model)&&validRate(rate)&&known(rate.at)&&rate.at>0&&rate.at<=Date.now()){
     prices[model]=rate;
    }
   }
   if(known(stored?.lastSync?.at)&&stored.lastSync.at>0&&stored.lastSync.at<=Date.now()&&
     Number.isSafeInteger(stored.lastSync.count)&&stored.lastSync.count>0)lastSync=stored.lastSync;
  }catch{}
  return lastSync;
 }
 const api={parseDocs,parsePublic,validRate,modelId,cacheStats,priceFor,modelCost,estimateDay,costText,usd,cacheKey,prices,loadPrices};
 if(typeof module==='object')module.exports=api;
 else window.UsagePricing=api;
})();
