import json, re, subprocess, glob, numpy as np
from scipy.io import wavfile
from scipy.signal import stft
from scipy.ndimage import median_filter, uniform_filter1d
exec(open("analyze.py").read().split("def analyze")[0])      # NAMES, U
def vcuts(vid,th):
    f=glob.glob(U+vid+"-*")[0]
    out=subprocess.run(["ffmpeg","-i",f,"-an","-vf",f"select='gt(scene,{th})',showinfo","-f","null","-"],capture_output=True,text=True).stderr
    return [float(m) for m in re.findall(r"pts_time:([0-9.]+)",out)]
rep={}
for vid,name in NAMES.items():
    sr,x=wavfile.read(vid+".wav"); x=x.astype(np.float32)/32768
    n=1024;hop=256;fr=hop/sr
    f,t,Z=stft(x,sr,nperseg=n,noverlap=n-hop);S=np.abs(Z)+1e-9
    H=median_filter(S,size=(1,17));P=median_filter(S,size=(17,1));Sp=S*(P**2/(H**2+P**2))
    def band(M,lo,hi): m=(f>=lo)&(f<hi); return np.sqrt((M[m]**2).sum(0))
    bl,bm,bh=band(Sp,40,200),band(Sp,200,2500),band(Sp,2500,9000)
    fullh=band(S,2500,9000); fulll=band(S,30,150)
    ref=np.percentile(np.sqrt(bl**2+bm**2+bh**2),99.5)
    cs=vcuts(vid,0.10)
    rows=[]
    for c in cs:
        a=int((c-0.15)/fr); b=int((c+0.6)/fr); p0=int((c-1.6)/fr); p1=int((c-0.5)/fr)
        if a<0 or p0<0 or b>=len(t): continue
        r=lambda v:float(v[a:b].max()/(np.median(v[p0:p1])+1e-9))
        # time of the strongest percussive burst in the window
        tot=np.sqrt(bl**2+bm**2+bh**2)[a:b]; tp=float(t[a+int(np.argmax(tot))])-c
        rows.append(dict(cut=round(c,2),low=round(r(fulll),1),mid=round(r(bm),1),high=round(r(fullh),1),perc=round(r(np.sqrt(bl**2+bm**2+bh**2)),1),peak_dt=round(tp,2)))
    rep[name]=rows
    if rows:
        print(f"{name}: {len(rows)} cuts | median ratios low {np.median([r['low'] for r in rows]):.1f} mid {np.median([r['mid'] for r in rows]):.1f} high {np.median([r['high'] for r in rows]):.1f} perc {np.median([r['perc'] for r in rows]):.1f} | peak dt median {np.median([r['peak_dt'] for r in rows]):+.2f}s")
json.dump(rep,open("cutwin.json","w"),ensure_ascii=False)
