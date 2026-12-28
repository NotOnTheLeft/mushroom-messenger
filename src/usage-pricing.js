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

 const api={parseDocs,parsePublic,validRate,modelId};
 if(typeof module==='object')module.exports=api;
 else window.UsagePricing=api;
})();
