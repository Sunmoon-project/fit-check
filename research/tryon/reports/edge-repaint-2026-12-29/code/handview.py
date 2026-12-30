"""손 자리 확인 그림. 빨강 = 새 자리, 노랑 = 이전 자리. python handview.py 저장폴더"""
import sys, os
from annot import *
out=sys.argv[1]; os.makedirs(out,exist_ok=True); T=[]
for k in FRONT:
    im=Image.open(path(k)).convert('RGB')
    for i,p in enumerate(HANDS[k]['h']):
        xs=[q[0] for q in p]; ys=[q[1] for q in p]; m=.18*max(max(xs)-min(xs),max(ys)-min(ys)); b=(int(min(xs)-m),int(min(ys)-m),int(max(xs)+m),int(max(ys)+m)); c=im.crop(b); z=min(640/c.width,640/c.height); c=c.resize((int(c.width*z),int(c.height*z)),Image.LANCZOS).point(lambda v:int(255*(v/255)**.75)); d=ImageDraw.Draw(c); f=lambda P:[((x+.5-b[0])*z,(y+.5-b[1])*z) for x,y in P+[P[0]]]
        for q in OLDHANDS[k]: d.line(f(q),fill=(255,255,0),width=1)
        for q in HANDS[k]['h']+HANDS[k].get('hole',[]): d.line(f(q),fill=(255,0,0),width=2)
        W=Image.new('RGB',(650,665)); W.paste(c,(5,20)); ImageDraw.Draw(W).text((5,4),f'{k} {i+1}  red=new yellow=old',fill=(255,255,255)); T.append(W)
for n in range(0,len(T),6):
    W=Image.new('RGB',(1950,1330)); [W.paste(t,(j%3*650,j//3*665)) for j,t in enumerate(T[n:n+6])]; W.save(f'{out}/hands{n//6+1}.jpg',quality=90)
print(len(T))
