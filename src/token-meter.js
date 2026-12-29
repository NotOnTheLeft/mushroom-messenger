'use strict';
class DesktopTokenMeter {
 constructor(api){
  this.button=document.getElementById('tokenMeter');
  this.amount=this.button.querySelector('.short b');
  this.name=this.button.querySelector('.meterName');
  this.list=this.button.querySelector('.toolDetails');
  this.details=this.button.querySelectorAll('.detail b');
  this.compact=new Intl.NumberFormat('zh-CN',{notation:'compact',maximumFractionDigits:1});
  this.full=new Intl.NumberFormat('zh-CN');
  this.button.onclick=()=>{if(this.visible)api.inbox('tokens')};
  this.button.onmouseleave=()=>this.expand(false);
  addEventListener('storage',e=>{
   if(this.expanded&&(!e.key||e.key===UsagePricing.cacheKey))this.showDetails();
  });
 }
 get visible(){return !this.button.hidden}
 update(snapshot,placement,blocked){
  const today=snapshot?.desktopUsage;
  const linked=today?.tools?.length?today.tools.every(t=>AiTools.bound(snapshot,t.id)):AiTools.bound(snapshot,'codex');
  const show=!blocked&&linked&&snapshot.preferences?.desktopTokens===true&&
   Number.isSafeInteger(today?.total)&&today.total>0;
  if(!show){
   if(this.visible){
    cancelAnimationFrame(this.tween);clearTimeout(this.fade);
    this.button.classList.remove('quiet');
    this.expand(false);
    this.button.hidden=true;
    this.button.removeAttribute('aria-label');
    this.amount.textContent='';
    this.today=null;
   }
   return;
  }
  if(this.button.dataset.place!==placement){
   this.expand(false);
   this.button.dataset.place=placement;
  }
  if(this.today!==today){
   const previous=this.today;
   this.today=today;
   const same=previous&&previous.date===today.date&&
    previous.tools?.map(t=>t.id).join()===today.tools?.map(t=>t.id).join();
   if(!same||previous.total!==today.total){
    clearTimeout(this.fade);cancelAnimationFrame(this.tween);
    this.button.classList.remove('quiet');
    this.fade=setTimeout(()=>this.button.classList.add('quiet'),60000);
    const start=performance.now(),from=this.displayed??previous?.total;
    const paint=v=>{this.displayed=v;this.amount.textContent=this.compact.format(v)};
    if(same&&today.total>previous.total&&snapshot.preferences.idleMotion!==false&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
     const step=ms=>{
      const u=Math.min(1,Math.max(0,(ms-start)/460));
      paint(Math.round(today.total-(today.total-from)*(1-u)**3));
      if(u<1)this.tween=requestAnimationFrame(step)
     };
     this.tween=requestAnimationFrame(step);
    }else paint(today.total)
   }
   const id=today.tools?.length===1?today.tools[0].id:null;
   this.name.textContent=id?AiTools.label(id).replace(/ (Code|CLI)$/,''):'今日 Token';
   this.button.setAttribute('aria-label','本机今日 '+this.full.format(today.total)+' Token，打开 AI 用量');
   if(this.expanded)this.showDetails();
  }
  if(this.button.hidden)this.button.hidden=false;
 }
 showDetails(){
  const {cacheStats,estimateDay,costText,loadPrices}=UsagePricing;
  loadPrices();
  const {rate}=cacheStats(this.today);
  const {amount,priced,models}=estimateDay(this.today);
  this.details[0].textContent=this.full.format(this.today.total)+' Token';
  this.details[1].textContent=Number.isFinite(rate)?rate.toFixed(2)+'%':'—';
  this.details[2].textContent=amount!==null&&priced===models?costText(amount):'—';
  this.list.replaceChildren();
  if(this.today.tools?.length>1)for(const item of this.today.tools){
   const el=document.createElement('span');
   el.textContent=AiTools.label(item.id).replace(/ (Code|CLI)$/,'')+' '+this.compact.format(item.total);
   this.list.append(el);
  }
 }
 expand(open){
  if(!!this.expanded===open)return;
  this.expanded=open;
  this.button.classList.toggle('expanded',open);
  if(open)this.showDetails();
  else {this.list.replaceChildren();for(const el of this.details)el.textContent=''}
 }
 point(x,y,inside){
  // Native pointer events arrive while the window is still click-through.
  const el=this.button;
  const hit=!!(inside&&this.visible&&x>=el.offsetLeft&&x<el.offsetLeft+el.offsetWidth&&
   y>=el.offsetTop&&y<el.offsetTop+el.offsetHeight);
  this.expand(hit);
  return hit;
 }
}
