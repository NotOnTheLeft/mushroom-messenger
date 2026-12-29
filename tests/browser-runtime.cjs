'use strict';
// Keep browser dependencies configurable instead of recording a developer's machine paths.
const playwright=require(process.env.PLAYWRIGHT_MODULE_PATH||'playwright');
const chromium={...playwright.chromium,
 launch:options=>playwright.chromium.launch({...options,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:process.platform==='win32'?{channel:'msedge'}:{})}),
 connectOverCDP:(...args)=>playwright.chromium.connectOverCDP(...args)
};
module.exports={chromium};
