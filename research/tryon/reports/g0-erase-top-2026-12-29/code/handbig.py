"""python handbig.py <출력 앞글자> G06:16 G11:15 ...  손을 크게: 원본 | 지운 자리를 옅게 칠하고 경계를 노란 선으로. 흰 자 = 1cm(어림)"""
import json,sys,numpy as np
from PIL import Image,ImageDraw
from scipy import ndimage as nd
R=json.load(open('../mask/run.json')); T=[]; S=430
for a in sys.argv[2:]:
    n,j=a.split(':'); j=int(j); r=R[n]; im=Image.open(f'../img/{n}.jpg').convert('RGB'); m=np.asarray(Image.open(f'../mask/{n}.png'))>127; J=np.array(r['J']); t=r['tl']; c=(J[j]+J[j+4])/2; q=.21*t
    b=[int(c[0]-q),int(c[1]-q),int(c[0]+q),int(c[1]+q)]; o=im.crop(b).resize((S,S),Image.LANCZOS); mm=np.asarray(Image.fromarray((m*255).astype('uint8')).crop(b).resize((S,S)))>127
    x=np.asarray(o).astype(float); y=x.copy(); y[mm]=y[mm]*.6+np.array([255,0,255])*.4; e=mm^nd.binary_erosion(mm,iterations=2); y[e]=(255,255,0); row=Image.new('RGB',(2*S+6,S+4)); row.paste(o,(0,0)); row.paste(Image.fromarray(y.astype('uint8')),(S+3,0)); d=ImageDraw.Draw(row); d.text((5,3),a,fill=(255,0,0),stroke_width=2,stroke_fill='white',font_size=24); d.rectangle([5,S-14,5+S/(2*q)*t/50,S-8],fill='white',outline='black'); T.append(row)
C=2; H=-(-len(T)//C); I=Image.new('RGB',(C*T[0].width,H*T[0].height))
for i,x in enumerate(T): I.paste(x,(i%C*x.width,i//C*x.height))
I.save(f'../{sys.argv[1]}.jpg',quality=88)
