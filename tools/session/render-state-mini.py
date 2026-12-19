import json,subprocess
d=json.loads(subprocess.check_output(["python3","/tmp/claude-0/s/132061416876/scratchpad/mkdoc.py"]))
d.pop('meta',None)
for k in ("target","aspect","fps","outMp4","startedAt","renderStartedAt","totalFrames"): d.pop(k,None)
d["fpsNow"]=round(d.get("fpsNow") or 0,2); d["etaMs"]=round(d.get("etaMs") or 0)
print(json.dumps(d,ensure_ascii=False,separators=(',',':')))
