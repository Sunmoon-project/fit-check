"""python sheet.py 자리폴더 : 판정용 전체를 겹쳐 그린 ../all.jpg (초록 = 도구가 찾은 상의, 노랑 = 도구 값, 분홍 = 정답 또는 눈으로 읽은 값)"""
import os,sys,csv,json,pickle
import numpy as np
from PIL import Image,ImageDraw,ImageFont
O=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); R=os.path.dirname(O); L={a['id']:a for a in json.load(open(f'{O}/lists.json',encoding='utf-8'))}; f=ImageFont.truetype('malgun.ttf',17); T=[]
for q in csv.DictReader(open(f'{O}/result.csv',encoding='utf-8-sig')):
    a=L[q['id']]; im=Image.open(f"{R}/{a['file']}").convert('RGB'); p=f"{sys.argv[1]}/{q['id']}.pkl"
    if os.path.exists(p):
        r=pickle.load(open(p,'rb'))
        if r['m'] is not None:
            m=Image.fromarray(r['m'].astype('uint8')*90); m=m.resize((round(m.width/r['k']),round(m.height/r['k']))); im.paste((0,255,0),(int(r['o'][0]),int(r['o'][1])),m)
    cm=a['cm_per_px']; z=420/im.height; im=im.resize((round(im.width*z),420)); d=ImageDraw.Draw(im); y=float(q['ref_cm'])/cm*z; d.line([(0,y),(im.width*.5,y)],fill=(255,0,200),width=2)
    if q['tool_cm']!='모름': y=float(q['tool_cm'])/cm*z; d.line([(im.width*.5,y),(im.width,y)],fill=(255,230,0),width=2)
    C=Image.new('RGB',(324,470),'white'); im.thumbnail((320,420)); C.paste(im,(2,46)); d=ImageDraw.Draw(C); d.text((3,2),f"{q['id']} {q['group']}",fill='black',font=f); d.text((3,23),'차이 '+(q['diff_cm']+'cm' if q['diff_cm'] else '모름'),fill='red' if not q['diff_cm'] or abs(float(q['diff_cm']))>1 else 'black',font=f); T.append(C)
n=8; A=Image.new('RGB',(324*n,470*-(-len(T)//n)),'white')
for i,c in enumerate(T): A.paste(c,(i%n*324,i//n*470))
A.save(f'{O}/all.jpg',quality=86); print(A.size)
