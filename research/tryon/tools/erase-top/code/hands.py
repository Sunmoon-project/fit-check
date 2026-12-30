"""python hands.py <사진 폴더> <출력 앞글자> <마스크 끝이름, 예 _C 또는 ''> <결과 폴더...>  양손 크게: 원본 | 지운 자리를 옅게 칠하고 경계는 노란 선. 흰 자 = 1cm(어림)"""
import json,sys,glob,numpy as np
from PIL import Image,ImageDraw,ImageOps
from scipy import ndimage as nd
S=300; T=[]; src,out,suf=sys.argv[1:4]
for d0 in sys.argv[4:]:
    for n,r in json.load(open(d0+'/run.json')).items():
        if not r: continue
        im=ImageOps.exif_transpose(Image.open(glob.glob(f'{src}/{n}.*')[0])).convert('RGB'); m=Image.open(f'{d0}/{n}{suf}.png'); J=np.array(r['J']); t=r['tl']; row=Image.new('RGB',(4*S+12,S+4))
        for k,j in enumerate((15,16)):
            c=(J[j]+J[j+4])/2; q=.24*t; b=[int(c[0]-q),int(c[1]-q),int(c[0]+q),int(c[1]+q)]; o=im.crop(b).resize((S,S),Image.LANCZOS); mm=np.asarray(m.crop(b).resize((S,S)))>127
            y=np.asarray(o).astype(float); y[mm]=y[mm]*.45+np.array([255,0,255])*.55; e=mm^nd.binary_erosion(mm,border_value=1); y[e]=(255,255,0); row.paste(o,(2*k*(S+3),0)); row.paste(Image.fromarray(y.astype('uint8')),((2*k+1)*(S+3),0))
            d=ImageDraw.Draw(row); pass
            from PIL import ImageFont
            d.text((2*k*(S+3)+4,2),n+' '+str(r['hand_src'][k]),fill=(255,0,0),stroke_width=2,stroke_fill='white',font=ImageFont.truetype('C:/Windows/Fonts/malgun.ttf',18)); d.rectangle([2*k*(S+3)+4,S-10,2*k*(S+3)+4+S/(2*q)*t/50,S-5],fill='white',outline='black')
        T.append(row)
for p in range(0,len(T),6):
    g=T[p:p+6]; I=Image.new('RGB',(g[0].width,(S+4)*len(g))); [I.paste(x,(0,i*(S+4))) for i,x in enumerate(g)]; I.save(f'{out}{p//6}.jpg',quality=88)
print(len(T))
