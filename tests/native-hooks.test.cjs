const test=require('node:test'),assert=require('node:assert/strict'),hooks=require('../src/hooks');
test('native hook commands preserve Unicode quoting, event source and removable marker',()=>{
 const options={nativeExe:"/example/a'b/蘑菇信使",connection:"/example/用户's/connection.json",nativeSource:'codex',waitOutput:true};
 const unix=hooks.makeCommand({...options,platform:'darwin'});
 assert.ok(unix.includes("a'\\''b"));assert.ok(unix.includes('--source codex'));assert.ok(unix.includes(hooks.MARKER));assert.ok(!unix.includes('ELECTRON_RUN_AS_NODE'));
 const windows=hooks.makeCommand({...options,nativeExe:"C:\\fixture\\a’b\\信使.exe",platform:'win32'});
 const script=Buffer.from(windows.match(/-EncodedCommand ([A-Za-z0-9+/=]+)/)[1],'base64').toString('utf16le');
 assert.ok(script.includes('a’’b'));assert.ok(script.includes('--hook --source codex --connection'));assert.ok(!script.includes('bridge.cjs'));assert.ok(!script.includes('ELECTRON_RUN_AS_NODE'));
 assert.throws(()=>hooks.makeCommand({...options,nativeSource:'codex; invalid'}));
});
