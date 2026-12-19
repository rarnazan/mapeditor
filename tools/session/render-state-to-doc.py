import json,urllib.request,sys
try:
    d=json.load(urllib.request.urlopen("http://127.0.0.1:8775/state.json",timeout=3))
except Exception as e:
    d=None
if d is None: print("SERVER_CLOSED"); sys.exit()
d.pop('hasPreview',None)
out={k:v for k,v in d.items() if k not in('meta','log','stageAt','stageDone')}
out['meta']=json.dumps(d['meta'],ensure_ascii=False); out['log']=json.dumps(d['log'][-12:],ensure_ascii=False)
out['stageAt']=json.dumps(d['stageAt']); out['stageDone']=json.dumps(d['stageDone'])
print(json.dumps(out,ensure_ascii=False,separators=(',',':')))
