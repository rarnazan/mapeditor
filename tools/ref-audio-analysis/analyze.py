import sys, json, subprocess, re, numpy as np
from scipy.io import wavfile
from scipy.signal import stft
from scipy.ndimage import median_filter, uniform_filter1d
U="./refs/"
NAMES={"08b9ac6f":"Darién","c0f7e538":"İspanya","4b6d81c1":"ABD nüfus","808c0605":"Diomede","f359bc50":"İsviçre","88b866ba":"Boş toprak","14dfcf45":"Konstantinopolis","f392328e":"Türkiye-ABD","b11ba062":"Tristan","b0f6676c":"Osmanlı ülkeler"}
def cuts(vid):
    import glob
    f=glob.glob(U+vid+"-*")[0]
    out=subprocess.run(["ffmpeg","-i",f,"-an","-vf","select='gt(scene,0.22)',showinfo","-f","null","-"],capture_output=True,text=True).stderr
    return [float(m) for m in re.findall(r"pts_time:([0-9.]+)",out)]
def analyze(vid):
    sr,x=wavfile.read(vid+".wav"); x=x.astype(np.float32)/32768
    n=1024; hop=256
    f,t,Z=stft(x,sr,nperseg=n,noverlap=n-hop); S=np.abs(Z)+1e-9
    H=median_filter(S,size=(1,17)); P=median_filter(S,size=(17,1))
    Pm=P**2/(H**2+P**2); Sp=S*Pm
    def band(M,lo,hi): m=(f>=lo)&(f<hi); return np.sqrt((M[m]**2).sum(0))
    bl,bm,bh=band(Sp,40,200),band(Sp,200,2500),band(Sp,2500,9000)
    tot=np.sqrt(bl**2+bm**2+bh**2)
    env=np.log1p(tot*20); flux=np.maximum(0,np.diff(env,prepend=env[0]))
    flux=uniform_filter1d(flux,2)
    thr=np.median(flux)+3.2*np.std(flux)
    fr=hop/sr; mind=int(0.14/fr); ons=[]; last=-999
    for i in range(1,len(flux)-1):
        if flux[i]>thr and flux[i]>=flux[i-1] and flux[i]>=flux[i+1] and i-last>=mind:
            ons.append(i); last=i
    # global reference level for dB
    ref=np.percentile(tot,99.5)
    ev=[]
    for i in ons:
        a=slice(i,min(len(t),i+int(0.12/fr))); 
        l,m,h=bl[a].sum(),bm[a].sum(),bh[a].sum(); s=l+m+h+1e-9
        cen=(f[:,None]*Sp[:,a]).sum()/(Sp[:,a].sum()+1e-9)
        seg=tot[i:i+int(0.8/fr)]; pk=seg.max() if len(seg) else 1
        dec=np.argmax(seg<pk*0.2)*fr if (seg<pk*0.2).any() else 0.8
        # tonality of full spectrum right after onset (peaky => chime/ping)
        sp=S[(f>800)&(f<7000)][:,min(len(t)-1,i+3)]; ton=sp.max()/(sp.mean()+1e-9)
        lvl=20*np.log10(pk/ref+1e-9)
        k=("sub_drop" if (l/s>0.55 and dec>0.25) else "impact" if (l/s>0.4 and dec>0.12) else
           "chime" if (ton>14 and cen>1200 and dec>0.2) else "click" if (dec<0.07 and cen>3000) else
           "pop" if (m/s>0.5 and dec<0.25) else "shutter" if h/s>0.55 else "pop")
        ev.append(dict(t=round(float(t[i]),2),kind=k,lvl=round(float(lvl),1),cen=int(cen),dec=round(float(dec),2),low=round(float(l/s),2),high=round(float(h/s),2)))
    # sweeps (whoosh/riser): sustained broadband high-frequency rise not explained by speech
    hf=band(S,2500,9000); hf=uniform_filter1d(hf,int(0.05/fr)); base=median_filter(hf,size=int(2.0/fr)); on=hf>2.4*base
    sweeps=[];i=0
    while i<len(on):
        if on[i]:
            j=i
            while j<len(on) and on[j]: j+=1
            if (j-i)*fr>=0.3:
                c=[(f[(f>2500)&(f<9000)]*S[(f>2500)&(f<9000)][:,k]).sum()/S[(f>2500)&(f<9000)][:,k].sum() for k in range(i,j,max(1,(j-i)//6))]
                sl=np.polyfit(range(len(c)),c,1)[0]
                sweeps.append(dict(t=round(float(t[i]),2),dur=round((j-i)*fr,2),dir="up" if sl>0 else "down"))
            i=j
        else: i+=1
    # music/bed: stationary harmonic energy share
    bed=float((H**2).sum()/((H**2).sum()+(P**2).sum()))
    dur=len(x)/sr
    c=cuts(vid)
    # lead of audio events vs nearest visual cut
    offs=[]
    for e in ev:
        if c:
            d=[e["t"]-ct for ct in c]; d=min(d,key=abs)
            if abs(d)<0.4: offs.append(d)
    return dict(id=vid,name=NAMES[vid],dur=round(dur,1),events=ev,sweeps=sweeps,cuts=len(c),bed=round(bed,2),lead_med=(round(float(np.median(offs)),3) if offs else None),aligned=len(offs))
if __name__=="__main__":
    out=[]
    for vid in NAMES:
        r=analyze(vid); out.append(r)
        from collections import Counter
        cnt=Counter(e["kind"] for e in r["events"])
        print(r["name"],r["dur"],"s | ev",len(r["events"]),dict(cnt),"| sweeps",len(r["sweeps"]),"| cuts",r["cuts"],"| lead",r["lead_med"],"aligned",r["aligned"],"| bed",r["bed"])
    json.dump(out,open("analysis.json","w"),ensure_ascii=False)
