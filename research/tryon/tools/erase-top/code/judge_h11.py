"""python judge.py  판정하는 사람에게 줄 그림: 위 = 원본 | 지운 뒤, 아래 = 얼굴·두 손 확대(원본 | 지운 뒤). 흰 자 = 1cm(몸통/50 어림). 판정은 적지 않는다."""
import json,numpy as np
from PIL import Image,ImageDraw
R=json.load(open('../mask/run.json'))
for n,r in R.items():
    im=Image.open(f'../img/{n}.jpg').convert('RGB'); m=np.asarray(Image.open(f'../mask/{n}.png'))>127 if r else np.zeros((im.height,im.width),bool); x=np.asarray(im).copy(); x[m]=(255,0,255); e=Image.fromarray(x); H=1000; w=min(950,round(im.width*H/im.height)); h=round(im.height*w/im.width); I=Image.new('RGB',(1920,h+650)); I.paste(im.resize((w,h),Image.LANCZOS),(0,0)); I.paste(e.resize((w,h),Image.LANCZOS),(w+10,0)); d=ImageDraw.Draw(I); d.text((5,3),n,fill=(255,0,0),stroke_width=2,stroke_fill='white',font_size=30)
    if not r: I.crop((0,0,1920,h)).save(f'../judge/{n}.jpg',quality=92); continue   # 도구가 사람을 못 찾아 아무것도 지우지 않은 사진
    J=np.array(r['J']); t=r['tl']
    for k,(c,q) in enumerate(((J[0]+[0,.12*t],.36*t),((J[15]+J[19])/2,.25*t),((J[16]+J[20])/2,.25*t))):
        b=[int(c[0]-q),int(c[1]-q),int(c[0]+q),int(c[1]+q)]
        for z,(s,f) in enumerate(((im,Image.LANCZOS),(e,Image.LANCZOS))): I.paste(s.crop(b).resize((316,316),f),(k*640+z*318,h+10))
        d.rectangle([k*640+4,h+318,k*640+4+316/(2*q)*t/50,h+324],fill='white',outline='black')
    I.crop((0,0,1920,h+335)).save(f'../judge/{n}.jpg',quality=92)
