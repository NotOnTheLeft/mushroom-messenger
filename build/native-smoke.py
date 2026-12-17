"""Exercise the packaged desktop using its isolated smoke profile, never user data."""
import json,pathlib,subprocess,sys

exe=pathlib.Path(sys.argv[1]).resolve()
result=pathlib.Path('native-smoke-result.json').resolve()
if result.exists():result.unlink()
process=subprocess.run([str(exe),'--smoke','--smoke-output',str(result)],timeout=65)
if not result.exists():
    progress=result.with_suffix('.progress.json')
    if progress.exists():print(progress.read_text('utf8'),flush=True)
    raise SystemExit('Native smoke result missing')
data=json.loads(result.read_text('utf8'))
print(json.dumps(data,ensure_ascii=True),flush=True)
reports=data.get('reports',{})
if process.returncode or data.get('timeout') or set(reports)!={'pet','inbox'} or not all(r.get('ok') is True for r in reports.values()):
    raise SystemExit('Native smoke failed')
