"""python run.py <사진 폴더> <결과 폴더> <방법 A|B|C> [이름 앞글자]"""
import sys,os,glob,json,time,numpy as np
from PIL import Image,ImageOps
import erase
src,out,meth=sys.argv[1:4]; pre=sys.argv[4] if len(sys.argv)>4 else ''
os.makedirs(out,exist_ok=True); E=erase.Eraser(); R={}
for p in sorted(glob.glob(f'{src}/{pre}*')):
    n=os.path.splitext(os.path.basename(p))[0]; im=ImageOps.exif_transpose(Image.open(p)).convert('RGB'); r=E(im); a=np.asarray(im)
    if r is None: print(n,'사람 못 찾음'); R[n]=None; continue
    ms=meth.split(','); pan=[a]
    for m in ms:
        Image.fromarray((r[m]*255).astype('uint8')).save(f'{out}/{n}{"" if len(ms)==1 else "_"+m}.png'); q=a.copy(); q[r[m]]=(255,0,255); pan.append(q)
    for k in ('person','hands'): Image.fromarray((r[k]*255).astype('uint8')).save(f'{out}/{n}_{k}.png')
    H=900; Image.fromarray(np.hstack([np.asarray(Image.fromarray(x).resize((round(x.shape[1]*H/x.shape[0]),H))) for x in pan])).save(f'{out}/{n}_view.jpg',quality=88)
    R[n]={k:v for k,v in r.items() if not isinstance(v,np.ndarray)}; print(n,'%.1f초'%r['sec'],'긴옷' if r['long'] else '',r['lows'],r['hand_src'],flush=True)
json.dump(R,open(f'{out}/run.json','w'),ensure_ascii=False)
