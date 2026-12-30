"""python spot.py <출력> H16:15:0.12:dx:dy ...  관절 번호 둘레를 크게(반지름은 tl 비율, dx·dy 도 tl 비율). 원본 | 지운 뒤 | 경계선. 흰 자 = 1cm. 판정 뒤 확대용"""
import json,sys,numpy as np
from PIL import Image,ImageDraw
from scipy import ndimage as nd
R=json.load(open('../mask/run.json')); T=[]; S=420
for a in sys.argv[2:]:
    n,j,q,dx,dy=a.split(':'); r=R[n]; t=r['tl']; c=np.array(r['J'][int(j)])+[float(dx)*t,float(dy)*t]; q=float(q)*t; im=Image.open(f'../img/{n}.jpg').convert('RGB'); m=Image.open(f'../mask/{n}.png'); b=[int(c[0]-q),int(c[1]-q),int(c[0]+q),int(c[1]+q)]; o=im.crop(b).resize((S,S),Image.LANCZOS); mm=np.asarray(m.crop(b).resize((S,S)))>127
    x=np.asarray(o).copy(); x[mm]=(255,0,255); y=np.asarray(o).copy(); y[mm^nd.binary_erosion(mm,iterations=2,border_value=1)]=(255,255,0); w=Image.new('RGB',(3*S+8,S+4))
    for k,z in enumerate((o,Image.fromarray(x),Image.fromarray(y))): w.paste(z,(k*(S+4),0))
    d=ImageDraw.Draw(w); d.text((4,2),a,fill=(255,0,0),stroke_width=2,stroke_fill='white',font_size=22); d.rectangle([4,S-12,4+S/(2*q)*t/50,S-5],fill='white',outline='black'); T.append(w)
I=Image.new('RGB',(T[0].width,len(T)*(S+4)))
for i,w in enumerate(T): I.paste(w,(0,i*(S+4)))
I.save(f'../{sys.argv[1]}.jpg',quality=90)
