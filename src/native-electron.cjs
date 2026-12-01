 'use strict';
const {EventEmitter}=require('node:events'),path=require('node:path'),os=require('node:os');
function createHost(send,config={}){
 const windows=new Map(),handlers=new Map(),pending=new Map(),notifications=new Map();let nativeId=0,quitting=false,menuCallbacks=new Map(),trayInstance=null;
 const display={primary:config.display||{x:0,y:0,width:1280,height:800},current:config.display||{x:0,y:0,width:1280,height:800},point:{x:0,y:0}};
 const effect=(op,args={},window='pet')=>send({type:'effect',op,args,window});
 const native=(op,args)=>new Promise((resolve,reject)=>{const id=++nativeId,timer=setTimeout(()=>{pending.delete(id);reject(Error('系统操作超时，请重试。'));},120000);pending.set(id,{resolve,reject,timer});send({type:'native-request',id,op,args});});
 const ipcMain=new EventEmitter();ipcMain.handle=(channel,handler)=>handlers.set(channel,handler);
 class BrowserWindow extends EventEmitter{
  constructor(options){super();this.label=options.transparent?'pet':'inbox';this.bounds={x:0,y:0,width:options.width,height:options.height};this.visible=options.show!==false;this.focused=false;this.destroyed=false;this.minimized=false;this.webContents=new EventEmitter();this.webContents.send=(name,value)=>send({type:'event',window:this.label,name,value});this.webContents.isLoadingMainFrame=()=>false;this.webContents.setWindowOpenHandler=()=>{};windows.set(this.label,this);this.options=options;}
  loadFile(file){effect('load',{page:path.basename(file),width:this.bounds.width,height:this.bounds.height},this.label);setImmediate(()=>{this.emit('ready-to-show');if(this.label==='pet')send({type:'ready'});});}
  show(){this.visible=true;effect('show',{focus:true},this.label);}
  showInactive(){this.visible=true;effect('show',{focus:false},this.label);}
  focus(){effect('focus',{},this.label);}
  hide(){this.visible=false;effect('hide',{},this.label);}
  isVisible(){return this.visible;} isFocused(){return this.focused;} isMinimized(){return this.minimized;} isDestroyed(){return this.destroyed;}
  getSize(){return[this.bounds.width,this.bounds.height];} getPosition(){return[this.bounds.x,this.bounds.y];} getBounds(){return{...this.bounds};}getContentBounds(){return this.getBounds();}
  setPosition(x,y){this.bounds.x=x;this.bounds.y=y;effect('position',{x,y},this.label);}
  setContentSize(width,height){this.bounds.width=width;this.bounds.height=height;effect('size',{width,height},this.label);}
  setResizable(value){effect('resizable',{value},this.label);}setMinimumSize(){}setMaximumSize(){}
  setAlwaysOnTop(value){effect('top',{value},this.label);}setVisibleOnAllWorkspaces(value){effect('all-workspaces',{value},this.label);}
  setIgnoreMouseEvents(value){effect('ignore',{value},this.label);}
 }
 const app=new EventEmitter();app.whenReady=()=>Promise.resolve();app.requestSingleInstanceLock=()=>true;app.getPath=name=>name==='userData'?config.profile:os.homedir();app.setPath=(name,value)=>{if(name==='userData')config.profile=value;};app.getVersion=()=>require('./package.json').version;app.setAppUserModelId=()=>{};app.dock={hide:()=>{}};app.quit=()=>{if(quitting)return;quitting=true;app.emit('before-quit');effect('exit');};
 function serialize(items,prefix='menu'){return items.map((item,index)=>{const id=prefix+'.'+index;if(item.click)menuCallbacks.set(id,item.click);return{id,label:item.label||'',type:item.type||'normal',checked:!!item.checked,enabled:item.enabled!==false,...(item.submenu?{submenu:serialize(item.submenu,id)}:{})};});}
 const Menu={buildFromTemplate:items=>{const entries=serialize(items);return{entries,popup:({window})=>effect('popup-menu',{entries},window.label)};}};
 class Tray extends EventEmitter{constructor(){super();this.last='';trayInstance=this;}setToolTip(text){effect('tooltip',{text});}setContextMenu(menu){const key=JSON.stringify(menu.entries);if(key!==this.last){this.last=key;effect('tray-menu',{entries:menu.entries});}}destroy(){this.removeAllListeners();if(trayInstance===this)trayInstance=null;}}
 class Notification extends EventEmitter{constructor(options){super();this.options=options;this.id='notification-'+(++nativeId);notifications.set(this.id,this);}static isSupported(){return true;}show(){effect('notification',{...this.options,id:this.id});}close(){notifications.delete(this.id);}}
 const nativeImage={createFromPath:()=>({crop(){return this;},resize(){return this;}})};
 const dialog={showOpenDialog:(_window,options)=>native('dialog-open',options),showMessageBox:(_window,options)=>native('dialog-confirm',options),showErrorBox:(title,message)=>effect('error-dialog',{title,message})};
 const clipboard={writeText:text=>effect('clipboard',{text})},shell={openPath:value=>native('open-path',{path:value})};
 const screen={getCursorScreenPoint:()=>({...display.point}),getPrimaryDisplay:()=>({workArea:display.primary}),getDisplayMatching:()=>({workArea:display.current}),getDisplayNearestPoint:()=>({workArea:display.current})};
 async function receive(message){
  if(message.type==='request'){const win=windows.get(message.window);if(!win||win.destroyed){send({type:'reply',id:message.id,error:'窗口尚未准备好。'});return;}const event={sender:win.webContents};try{let value;if(message.mode==='send')ipcMain.emit(message.channel,event,...(message.args||[]));else{const fn=handlers.get(message.channel);if(!fn)throw Error('不支持的操作。');value=await fn(event,...(message.args||[]));}send({type:'reply',id:message.id,value:value??null});}catch(e){send({type:'reply',id:message.id,error:e.message});}}
  else if(message.type==='native-reply'){const p=pending.get(message.id);if(p){clearTimeout(p.timer);pending.delete(message.id);message.error?p.reject(Error(message.error)):p.resolve(message.value);}}
  else if(message.type==='native-state'){const win=windows.get(message.window);if(win){if(message.bounds)win.bounds={...win.bounds,...message.bounds};if(typeof message.focused==='boolean')win.focused=message.focused;if(typeof message.visible==='boolean')win.visible=message.visible;}if(message.cursor)display.point=message.cursor;if(message.workArea)display.current=message.workArea;}
  else if(message.type==='menu')menuCallbacks.get(message.id)?.({checked:!!message.checked});
  else if(message.type==='tray-event'&&message.event==='double-click')trayInstance?.emit('double-click');
  else if(message.type==='notification-click')notifications.get(String(message.id))?.emit('click');
  else if(message.type==='closed'){const win=windows.get(message.window);if(win){win.destroyed=true;win.emit('closed');windows.delete(message.window);}}
  else if(message.type==='shutdown')app.quit();
 }
 return{electron:{app,BrowserWindow,Menu,Tray,Notification,nativeImage,screen,shell,clipboard,dialog,ipcMain},receive,windows,close:()=>app.quit()};
}
module.exports={createHost};
