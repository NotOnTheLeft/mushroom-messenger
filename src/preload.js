const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('messenger',{
 companionFocus:(action,options)=>ipcRenderer.invoke('companion-focus',action,options),companionBuy:id=>ipcRenderer.invoke('companion-buy',id),companionOptions:options=>ipcRenderer.invoke('companion-options',options),companionAction:kind=>ipcRenderer.send('companion-action',kind),onCompanionCommand:fn=>ipcRenderer.on('companion-command',(_,value)=>fn(value)),codexInstall:()=>ipcRenderer.invoke('codex-install'),codexUninstall:()=>ipcRenderer.invoke('codex-uninstall'),privacyAction:action=>ipcRenderer.invoke('privacy-action',action),
 gardenShareSnapshot:()=>ipcRenderer.invoke('garden-share-snapshot'),gardenShare:enabled=>ipcRenderer.invoke('garden-share',enabled),onGardenShare:fn=>ipcRenderer.on('garden-share-state',(_,value)=>fn(value)),
 gardenSnapshot:()=>ipcRenderer.invoke('garden-snapshot'),gardenPhone:enabled=>ipcRenderer.invoke('garden-phone',enabled),gardenStart:()=>ipcRenderer.invoke('garden-start'),gardenStop:()=>ipcRenderer.send('garden-stop'),gardenState:value=>ipcRenderer.send('garden-state',value),onGardenControl:fn=>ipcRenderer.on('garden-control',(_,value)=>fn(value)),
 usageMode:mode=>ipcRenderer.invoke('usage-mode',mode),usageBinary:()=>ipcRenderer.invoke('usage-binary'),
 usageSnapshot:()=>ipcRenderer.invoke('usage-snapshot'),onUsage:fn=>ipcRenderer.on('usage-update',(_,s)=>fn(s)),refreshUsage:force=>ipcRenderer.invoke('usage-refresh',!!force),usageTimezone:tz=>ipcRenderer.invoke('usage-timezone',tz),usageRoot:()=>ipcRenderer.invoke('usage-root'),
 snapshot:()=>ipcRenderer.invoke('snapshot'),onState:fn=>ipcRenderer.on('state',(_,s)=>fn(s)),onAlert:fn=>ipcRenderer.on('alert',(_,n)=>fn(n)),
 inbox:()=>ipcRenderer.send('inbox'),menu:()=>ipcRenderer.send('menu'),ignore:v=>ipcRenderer.send('ignore',!!v),onPointer:fn=>ipcRenderer.on('pet-pointer',(_,value)=>fn(value)),
 dragStart:()=>ipcRenderer.send('drag-start'),dragEnd:()=>ipcRenderer.send('drag-end'),
 read:id=>ipcRenderer.invoke('read',id),readAll:()=>ipcRenderer.invoke('read-all'),preferences:p=>ipcRenderer.invoke('preferences',p),
 readVisible:ids=>ipcRenderer.invoke('read-visible',ids),
 install:()=>ipcRenderer.invoke('install-hooks'),uninstall:()=>ipcRenderer.invoke('uninstall-hooks'),demo:kind=>ipcRenderer.invoke('demo',kind),
 folder:id=>ipcRenderer.invoke('folder',id),resume:id=>ipcRenderer.invoke('resume',id),
});
