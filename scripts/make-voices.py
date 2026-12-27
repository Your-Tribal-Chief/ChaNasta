"""Renders scripts/voice-lines.txt into public/audio/voices/*.mp3 and src/data/voice-lines.json.

Needs: pip install sherpa-onnx pyworld soundfile numpy, ffmpeg, and the Bangla VITS voice
https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-coqui-bn-custom_female.tar.bz2 (Apache-2.0).
Usage: VOICE_MODEL=/path/to/vits-coqui-bn-custom_female python3 scripts/make-voices.py [category or line id ...]
Every character is the same neutral synthetic voice with its pitch, formants, intonation and speed changed. No real person is imitated.
"""
import sys, json, os, subprocess, tempfile, hashlib, concurrent.futures as cf
import numpy as np, sherpa_onnx as so, pyworld as pw, soundfile as sf
REPO=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); M=os.environ.get('VOICE_MODEL','vits-coqui-bn-custom_female'); TMP=os.path.join(tempfile.gettempdir(),'cn-voices')
# pitch ratio, formant ratio, intonation exaggeration, speed. Fictional characters, all made from one neutral synthetic voice.
CAST={'officer':[(.60,.86,1.45,1.0)],'radio':[(.56,.84,1.2,1.08)],'drivers':[(.68,.90,1.5,1.05),(.56,.83,1.4,.98),(.86,.96,1.6,1.12),(.62,.93,1.7,1.0)],'journalists':[(1.02,1.0,1.3,1.1),(.64,.88,1.25,1.12)],
 'creators':[(1.22,1.06,1.6,1.2),(.80,.95,1.7,1.2)],'criminals':[(.74,.91,1.6,1.2),(.92,.98,1.7,1.25)],'public':[(1.08,1.02,1.6,1.05),(.58,.85,1.4,1.0),(.72,.92,1.5,1.1),(1.3,1.1,1.6,1.1)],'vip':[(.50,.80,1.2,.93)],'gameover':[(.54,.83,1.6,.95)]}
RADIO={'chief','idle','senior','chiefVip'}
def lines():
    out=[];cur=None;n={}
    for l in open(REPO+'/scripts/voice-lines.txt',encoding='utf-8'):
        l=l.strip()
        if not l or l[0]=='#': continue
        if l[0]=='@':
            f,c,p,cd,trig=l[1:].strip().split(' ',4); cur=(f,c,int(p),float(cd),trig); continue
        bn,en=[x.strip() for x in l.split('|')]; k=cur[1]; n[k]=n.get(k,0)+1; out.append(dict(id=f'{k}-{n[k]}',cat=k,folder=cur[0],p=cur[2],cool=cur[3],when=cur[4],bn=bn,en=en))
    return out
def mk():
    return so.OfflineTts(so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(vits=so.OfflineTtsVitsModelConfig(model=M+'/model.onnx',tokens=M+'/tokens.txt',noise_scale=.75,noise_scale_w=.85,length_scale=.92),num_threads=1)))
T=None
def init():
    global T; T=mk()
def warp(sp,r):
    n=sp.shape[1]; src=np.clip(np.arange(n)/r,0,n-1); i=src.astype(int); j=np.minimum(i+1,n-1); w=src-i
    L=np.log(sp+1e-16); return np.exp(L[:,i]*(1-w)+L[:,j]*w)
def one(d):
    seed=int(hashlib.md5(d['id'].encode()).hexdigest(),16); radio=d['cat'] in RADIO; cast=CAST['radio' if radio else d['folder']]; k=int(d['id'].split('-')[1])-1+seed%7; pr,fr,ex,spd=cast[k%len(cast)]
    say=d['bn'].replace('\u09af\u09bc','\u09df').replace('\u09a1\u09bc','\u09dc').replace('\u09a2\u09bc','\u09dd')
    a=T.generate(say,sid=0,speed=spd); x=np.array(a.samples,dtype=np.float64); sr=a.sample_rate
    f0,t=pw.harvest(x,sr); f0=pw.stonemask(x,f0,t,sr); sp=pw.cheaptrick(x,f0,t,sr); ap=pw.d4c(x,f0,t,sr); v=f0>0
    if v.any():
        m=np.exp(np.log(f0[v]).mean()); g=f0.copy(); g[v]=m*pr*(f0[v]/m)**ex
        # comic timing: questions climb at the end, shouts start high
        u=np.linspace(0,1,len(f0)); tail=np.clip((u-.72)/.28,0,1); g*=1+(.22*tail if d['bn'].rstrip().endswith('?') else -.06*tail); g*=1+.10*np.clip(1-u/.25,0,1); g[~v]=0; f0=np.clip(g,0,700)
    y=pw.synthesize(f0,np.ascontiguousarray(warp(sp,fr)),ap,sr)
    e=np.convolve(np.abs(y),np.ones(400)/400,'same'); idx=np.where(e>e.max()*.03)[0]; y=y[max(0,idx[0]-500):idx[-1]+1500]; y=y/np.abs(y).max()*.9
    w=f'{TMP}/{d["id"]}.wav'; sf.write(w,y,sr); dst=f'{REPO}/public/audio/voices/{d["folder"]}/{d["id"]}.mp3'; os.makedirs(os.path.dirname(dst),exist_ok=True)
    fx='highpass=f=90,acompressor=threshold=-20dB:ratio=3:attack=5:release=80,equalizer=f=2800:t=q:w=1:g=3,loudnorm=I=-15:TP=-1.5:LRA=7'
    if radio: fx='highpass=f=420,lowpass=f=2900,acrusher=bits=9:mix=0.35,'+fx
    if d['folder']=='gameover': fx='aecho=0.8:0.5:55:0.18,'+fx
    subprocess.run(['ffmpeg','-y','-loglevel','error','-i',w,'-af',fx,'-ar','22050','-ac','1','-b:a','40k','-map_metadata','-1',dst],check=True)
    p=float(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',dst],capture_output=True,text=True).stdout); return d['id'],round(p,2)
if __name__=='__main__':
    os.makedirs(TMP,exist_ok=True); L=lines(); only=sys.argv[1:]; todo=[d for d in L if not only or d['cat'] in only or d['id'] in only]
    with cf.ProcessPoolExecutor(2,initializer=init) as p: dur=dict(p.map(one,todo))
    f=REPO+'/src/data/voice-lines.json'; old={}
    if os.path.exists(f): old={x['id']:x.get('sec') for x in json.load(open(f))}
    for d in L: d['sec']=dur.get(d['id'],old.get(d['id']))
    open(f,'w',encoding='utf-8').write('[\n'+',\n'.join(json.dumps(d,ensure_ascii=False) for d in L)+'\n]\n'); print(len(todo),'clips',sum(dur.values()),'s')
