import numpy as np, json
from scipy.io import wavfile
from scipy.signal import stft
from scipy.ndimage import median_filter, uniform_filter1d
exec(open("analyze.py").read().split("def analyze")[0])
res={}
for vid,name in NAMES.items():
    for tag in ("side",):
        sr,x=wavfile.read(f"side_{vid}.wav"); x=x.astype(np.float32)/32768
        n=1024;hop=256;fr=hop/sr
        f,t,Z=stft(x,sr,nperseg=n,noverlap=n-hop);S=np.abs(Z)+1e-9
        H=median_filter(S,size=(1,17));P=median_filter(S,size=(17,1));Sp=S*(P**2/(H**2+P**2))
        band=lambda M,lo,hi:np.sqrt((M[(f>=lo)&(f<hi)]**2).sum(0))
        bl,bm,bh=band(Sp,40,200),band(Sp,200,2500),band(Sp,2500,9000);tot=np.sqrt(bl**2+bm**2+bh**2)
        env=np.log1p(tot*60);flux=uniform_filter1d(np.maximum(0,np.diff(env,prepend=env[0])),2)
        thr=np.median(flux)+5*np.std(flux);ons=[];last=-99
        for i in range(1,len(flux)-1):
            if flux[i]>thr and flux[i]>=flux[i-1] and flux[i]>=flux[i+1] and i-last>int(0.25/fr): ons.append(i);last=i
        ev=[]
        for i in ons:
            a=slice(i,i+int(0.15/fr));l,m,h=bl[a].sum(),bm[a].sum(),bh[a].sum();s=l+m+h+1e-9
            seg=tot[i:i+int(1.0/fr)];pk=seg.max();dec=(np.argmax(seg<pk*0.2)*fr if (seg<pk*0.2).any() else 1.0)
            ev.append((round(float(t[i]),1),f"L{l/s:.1f}/M{m/s:.1f}/H{h/s:.1f}",round(float(dec),2)))
        # long-term: bed spectrum (music) centroid and crest
        lt=np.median(S,axis=1);cen=int((f*lt).sum()/lt.sum())
        # sustained low-band drone presence in side channel
        res[name]=dict(n=len(ev),ev=ev[:40],bed_centroid=cen,side_lufs=None)
        print(name,len(ev),"events | side bed centroid",cen,"Hz |",ev[:14])
json.dump(res,open("side.json","w"),ensure_ascii=False)
