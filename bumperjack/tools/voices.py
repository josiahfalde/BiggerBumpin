# Makes the two announcers' lines from tools/lines.txt. Both are made-up people: stock Kokoro-82M speakers (Apache 2.0) mixed together, then shaped here. No recording of anyone was used.
# pip install kokoro-onnx soundfile scipy ; python tools/voices.py <folder with kokoro-v1.0.onnx and voices-v1.0.bin> [part/parts]     Finished lines are kept, so only new or changed ones are made.
import sys,os,re,json,hashlib,numpy as np
from scipy.signal import resample_poly,butter,sosfilt,sosfiltfilt,lfilter
HERE=os.path.dirname(os.path.abspath(__file__)); OUT=os.path.join(HERE,'..','public','voice'); SR=24000
def parse():
    sets={}; key=None; ex=None
    for l in open(os.path.join(HERE,'lines.txt'),encoding='utf-8'):
        l=l.strip()
        if l.startswith('#'): continue
        if l.startswith('['): key=l[1:-1]; sets.setdefault(key,[]); ex=None
        elif not l: ex=None
        else:
            if ex is None: ex=[]; sets[key].append(ex)
            ex.append((l[0],l[2:].strip()))
    return sets
def name(w,t): return w.lower()+hashlib.md5((w+t+VER[w]).encode()).hexdigest()[:9]
VER={'C':'3','P':'3'}
def canadian(p): # raised diphthongs before voiceless sounds, "sorry" with an o, cot and caught alike
    q='[ˈˌ]?'; v='(?=[ptkfsθʃɾ])'
    p=re.sub('aʊ'+v,'ʌʊ',p); p=re.sub('aɪ'+v,'ʌɪ',p); p=p.replace('sˈɑːɹi','sˈɔːɹi').replace('təmˈɑːɹoʊ','təmˈɔːɹoʊ').replace('pɹˈɑːsɛs','pɹˈoʊsɛs').replace('bˌɪn','bˌiːn').replace('bˈɪn','bˈiːn'); return re.sub('ɑː(?!ɹ)','ɒː',p)
def bands(x,g): # three-way tone control
    lo=sosfiltfilt(butter(2,g[0],fs=SR,output='sos'),x); hi=sosfiltfilt(butter(2,g[2],'high',fs=SR,output='sos'),x); return x+(10**(g[1]/20)-1)*lo+(10**(g[3]/20)-1)*hi
def squash(x,th,ratio): # evens out loud and soft
    e=np.sqrt(np.maximum(1e-9,sosfilt(butter(1,18,fs=SR,output='sos'),x*x))); return x*np.where(e>th,(e/th)**(1/ratio-1),1)
def pitch(x,sr=SR):
    out=[]
    for i in range(0,len(x)-1200,480):
        f=x[i:i+1200]-x[i:i+1200].mean(); r=np.correlate(f,f,'full')[1199:]
        if r[0]<.05: out.append(0); continue
        a,b=sr//320,sr//55; k=a+int(np.argmax(r[a:b])); out.append(sr/k if r[k]>.42*r[0] else 0)
    return np.array(out)
def gravel(x,amt): # a throat that rattles: every other pulse of the voice is weaker, never quite evenly, plus a little breath riding on it
    f=pitch(x); t=np.arange(len(x)); f0=np.interp(t,np.arange(len(f))*480+600,np.where(f>0,f,np.median(f[f>0]) if (f>0).any() else 90)); rng=np.random.default_rng(7)
    j=np.interp(t,np.arange(0,len(x)+400,400),rng.normal(0,1,len(np.arange(0,len(x)+400,400)))); ph=np.cumsum(f0/2*(1+.05*j))/SR*2*np.pi; m=1-amt*(.5+.5*np.sin(ph))**1.6
    env=np.sqrt(np.maximum(0,sosfilt(butter(1,40,fs=SR,output='sos'),x*x))); n=sosfilt(butter(2,[700,3800],'band',fs=SR,output='sos'),rng.normal(0,1,len(x)))*env*(.5+.5*np.sin(ph)); y=x*m+.16*amt*n; return np.tanh(y*2.6)/np.tanh(2.6)
def shape(w,x):
    x=x/max(.01,np.abs(x).max())
    if w=='C': x=resample_poly(x,108,100); x=gravel(x,.62); x=bands(x,(190,3.5,2600,2.5)); x=squash(x,.12,3)
    else: x=resample_poly(x,95,100); x=bands(x,(170,-3,2500,2)); x=squash(x,.14,2.2)
    x=sosfilt(butter(2,65,'high',fs=SR,output='sos'),x); on=np.where(np.abs(x)>.02*np.abs(x).max())[0]; x=x[max(0,on[0]-500):on[-1]+1800]; n=min(900,len(x)//4); x[-n:]*=np.linspace(1,0,n)
    v=x[np.abs(x)>.02]; x=x*.13/np.sqrt((v*v).mean()); return np.tanh(x*1.05)*.95
def mixer(k):
    s=k.get_voice_style; return {'C':(.68*s('am_onyx')+.32*s('bm_lewis')),'P':(.6*s('am_eric')+.25*s('am_puck')+.15*s('bm_fable'))}
def say(k,mix,w,t):
    p=k.tokenizer.phonemize(t,'en-us'); p=canadian(p) if w=='P' else p; x,_=k.create(p,voice=mix[w],speed=1.04 if w=='C' else 1.0,is_phonemes=True); return shape(w,np.asarray(x,dtype=float))
def load(d):
    from kokoro_onnx import Kokoro
    return Kokoro(os.path.join(d,'kokoro-v1.0.onnx'),os.path.join(d,'voices-v1.0.bin'))
if __name__=='__main__':
    import soundfile as sf
    sets=parse(); all=[l for s in sets.values() for e in s for l in e]; os.makedirs(OUT,exist_ok=True); i,n=map(int,(sys.argv[2] if len(sys.argv)>2 else '0/1').split('/')); k=None
    for q,(w,t) in enumerate(all):
        f=os.path.join(OUT,name(w,t)+'.mp3')
        if q%n!=i or os.path.exists(f): continue
        if k is None: k=load(sys.argv[1]); mix=mixer(k)
        sf.write(f,say(k,mix,w,t),SR,format='MP3',subtype='MPEG_LAYER_III',compression_level=.35)
    if i==0:
        keep={name(*l)+'.mp3' for l in all}; print(len(all),'lines',len(set(all)),'different')
        open(os.path.join(HERE,'..','public','js','lines.js'),'w',encoding='utf-8',newline='\n').write('// Written by tools/voices.py: which recording belongs to which moment. C is the Commander, P the Professor.\nTT.LINES = '+json.dumps({a:[[name(*l) for l in e] for e in s] for a,s in sets.items()},separators=(',',':')).replace('],"','],\n  "')+';\n')
        for f in set(os.listdir(OUT))-keep: os.remove(os.path.join(OUT,f))
