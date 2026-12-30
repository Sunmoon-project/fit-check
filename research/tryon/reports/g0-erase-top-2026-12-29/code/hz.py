"""python hz.py <사진 폴더> <출력> <결과 폴더...>  머리·양손 확대 (원본|지운 뒤)"""
import json,numpy as np,glob,sys
from PIL import Image,ImageOps,ImageDraw
T=[]
for d in sys.argv[3:]:
    for n,r in json.load(open(d+'/run.json')).items():
        if not r: continue
        im=ImageOps.exif_transpose(Image.open(glob.glob(f'{sys.argv[1]}/{n}.*')[0])).convert('RGB'); m=np.asarray(Image.open(f'{d}/{n}.png'))>127; a=np.asarray(im).copy(); a[m]=(255,0,255); e=Image.fromarray(a)
        J=np.array(r['J']); t=r['tl']; row=Image.new('RGB',(1320,220))
        for k,(c,R) in enumerate((((J[0]+[0,.12*t]),.36*t),((J[15]+J[19])/2,.27*t),((J[16]+J[20])/2,.27*t))):
            b=[int(c[0]-R),int(c[1]-R),int(c[0]+R),int(c[1]+R)]
            for q,z in enumerate((im,e)): row.paste(z.crop(b).resize((218,218)),((2*k+q)*220,0))
        ImageDraw.Draw(row).text((4,2),n,fill=(255,0,0),stroke_width=2,stroke_fill='white',font_size=24); T.append(row)
P=int(np.ceil(len(T)/8)) if len(T)>12 else 1; per=int(np.ceil(len(T)/P))
for p in range(P):
    S=Image.new('RGB',(1320,220*per)); [S.paste(x,(0,220*i)) for i,x in enumerate(T[p*per:(p+1)*per])]; S.save(f'{sys.argv[2]}{p}.jpg',quality=90)
