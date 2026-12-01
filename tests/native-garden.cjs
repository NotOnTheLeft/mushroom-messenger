// Run with an unpackaged Electron executable: electron tests/native-garden.cjs.
'use strict';
const {app,screen,BrowserWindow}=require('electron');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net'),assert=require('node:assert/strict');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'mushroom-native-garden-'));
const report={errors:[]};let cursor=null,ignored=true,finished=false;
const output=process.env.MUSHROOM_NATIVE_TEST_RESULT||path.resolve(__dirname,'../build/native-garden-result.json');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
app.whenReady().then(()=>{const actualCursor=screen.getCursorScreenPoint.bind(screen);screen.getCursorScreenPoint=()=>cursor||actualCursor();});
async function finish(error){if(finished)return;finished=true;if(error)report.errors.push(error.message);fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(report,null,2));app.quit();}
app.on('browser-window-created',(_,win)=>{win.on('show',()=>win.hide());const setIgnore=win.setIgnoreMouseEvents.bind(win);win.setIgnoreMouseEvents=(value,options)=>{ignored=value;return setIgnore(value,options);};win.webContents.on('preload-error',(_e,_file,error)=>report.errors.push(error.message));win.webContents.once('did-finish-load',async()=>{if(!win.webContents.getURL().endsWith('pet.html'))return;try{
 await wait(400);const bounds=win.getContentBounds();cursor={x:bounds.x+bounds.width*65/520,y:bounds.y+bounds.height*548/600};
 // Reproduce native/renderer desynchronization after a transparent-window reset, without forwarding mousemove.
 await win.webContents.executeJavaScript('ignore=false');win.setIgnoreMouseEvents(true,{forward:true});await wait(350);assert.equal(ignored,false);report.nativePointerRecovery=true;
 win.webContents.sendInputEvent({type:'mouseDown',x:Math.round(bounds.width*65/520),y:Math.round(bounds.height*548/600),button:'left',clickCount:1});win.webContents.sendInputEvent({type:'mouseUp',x:Math.round(bounds.width*65/520),y:Math.round(bounds.height*548/600),button:'left',clickCount:1});await wait(250);assert.equal(await win.webContents.executeJavaScript('garden.active'),true);report.waterDropClick=true;
 win.webContents.send('garden-control',{type:'stop'});await win.webContents.executeJavaScript('window.messenger.inbox()');let inbox;for(let i=0;i<30;i++){inbox=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('inbox.html')&&!w.webContents.isLoadingMainFrame());if(inbox)break;await wait(100);}assert.ok(inbox);await wait(100);const result=await inbox.webContents.executeJavaScript('window.messenger.gardenStart()');assert.equal(result.ok,true);await wait(250);assert.equal(await win.webContents.executeJavaScript('garden.active'),true);report.inboxStartIPC=true;
 await inbox.webContents.executeJavaScript("window.messenger.companionFocus('start',{minutes:1,breakMinutes:1})");const blocked=await inbox.webContents.executeJavaScript('window.messenger.gardenStart()');assert.equal(blocked.ok,false);assert.ok(blocked.message.includes('专注'));report.busyFeedback=true;assert.deepEqual(report.errors,[]);await finish();
 }catch(error){await finish(error);}});});
(async()=>{process.env.MUSHROOM_PROFILE=profile;process.env.MUSHROOM_SETTINGS=path.join(profile,'hooks.json');const socket=net.createServer();await new Promise(r=>socket.listen(0,'127.0.0.1',r));process.env.MUSHROOM_PORT=String(socket.address().port);await new Promise(r=>socket.close(r));fs.mkdirSync(path.join(profile,'empty-codex'));fs.writeFileSync(path.join(profile,'codex-usage-settings.json'),JSON.stringify({mode:'device',root:path.join(profile,'empty-codex')}));fs.writeFileSync(path.join(profile,'postbox.json'),JSON.stringify({sessions:{},letters:[],preferences:{sound:false,voice:false,notifications:false}}));require('../src/main.js');})().catch(finish);
setTimeout(()=>finish(Error('Native garden check timed out')),15000).unref();
