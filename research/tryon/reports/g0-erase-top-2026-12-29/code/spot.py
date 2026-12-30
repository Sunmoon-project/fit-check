"""python spot.py <출력> G03:x0,y0,x1,y1 ...  (사진 폭·높이의 %) 의심 자리를 크게. 원본 | 지운 뒤"""
import json,sys,numpy as np
from PIL import Image,ImageDraw
R=json.load(open('../mask/run.json')); T=[]
for a in sys.argv[2:]:
    n,b=a.split(':'); b=[float(v)/100 for v in b.split(',')]; im=Image.open(f'../img/{n}.jpg').convert('RGB'); m=np.asarray(Image.open(f'../mask/{n}.png'))>127; x=np.asarray(im).copy(); x[m]=(255,0,255); W,H=im.size; bx=[int(b[0]*W),int(b[1]*H),int(b[2]*W),int(b[3]*H)]; k=min(480/(bx[2]-bx[0]),480/(bx[3]-bx[1])); s=(int((bx[2]-bx[0])*k),int((bx[3]-bx[1])*k)); r=Image.new('RGB',(970,484))
    r.paste(im.crop(bx).resize(s,Image.LANCZOS),(0,0)); r.paste(Image.fromarray(x).crop(bx).resize(s,Image.NEAREST),(485,0)); d=ImageDraw.Draw(r); d.text((4,2),n,fill=(255,0,0),stroke_width=2,stroke_fill='white',font_size=24); d.rectangle([4,468,4+k*R[n]['tl']/50,476],fill='white',outline='black'); T.append(r)
I=Image.new('RGB',(1940,484*(-(-len(T)//2))))
for i,t in enumerate(T): I.paste(t,(i%2*970,i//2*484))
I.save(f'../{sys.argv[1]}.jpg',quality=88)
