"""판정용 2(실제 생성 그림)의 눈금 그림을 만든다. 파일 이름과 눈금 0 의 자리는 무작위다. 목표 길이와 도구 값은 쓰지 않는다.
python ruler.py coarse 저장폴더 | python ruler.py zoom 저장폴더 대강.json 회차 | python ruler.py user"""
import os, sys, json, random
from PIL import Image, ImageDraw, ImageFont
O=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); R=os.path.dirname(O); F=lambda n:ImageFont.truetype('arial.ttf',n)
L={a['id']:a for a in json.load(open(f'{O}/lists.json',encoding='utf-8'))}; T=[k for k in L if k.startswith('Gt')]
def grid(a,box,z,off,every=1,major=5,x0=None,alpha=90):
    """box(원본 좌표)를 z 배로 키우고 가로 눈금을 긋는다. 눈금 값 = y*cm + off"""
    im=Image.open(f"{R}/{a['file']}").convert('RGB').crop([int(v) for v in box]); im=im.resize((round(im.width*z),round(im.height*z)),Image.LANCZOS); m=58; C=Image.new('RGB',(im.width+2*m,im.height),'white'); C.paste(im,(m,0)); d=ImageDraw.Draw(C,'RGBA'); cm=a['cm_per_px']; f=F(17)
    lo,hi=(int(box[1])*cm+off),(int(box[3])*cm+off); v=int(lo)+1
    while v<hi:
        if v%every==0:
            y=((v-off)/cm-int(box[1]))*z; big=v%major==0
            d.line([(m-(16 if big else 8),y),(C.width-m+(16 if big else 8),y)],fill=(255,0,200,200) if big else (0,255,255,alpha) ,width=1)
            for x in (2,C.width-36): d.text((x,y-9),str(v),fill='black',font=f)
        v+=1
    return C
if __name__=='__main__':
    m=sys.argv[1]; kf=f'{O}/read-key.json'
    if m=='coarse':
        r=random.Random(77001); ids=T[:]; r.shuffle(ids); names=r.sample(range(100,999),40); K={'r1':{},'r2':{}}
        for j,q in enumerate(('r1','r2')):
            if j: r.shuffle(ids)
            for n,k in zip(names[20*j:20*j+20],ids): K[q][f'{n}']=dict(id=k,off=round(r.uniform(3,60),2))
        json.dump(K,open(kf,'w'),indent=0); os.makedirs(sys.argv[2],exist_ok=True); ims=[]
        for n,q in K['r1'].items():
            a=L[q['id']]; W,H=map(int,a['size'].split('x')); g=grid(a,(0,0,W,H),620/H,q['off'],5,5); ImageDraw.Draw(g).text((60,2),n,fill='red',font=F(26)); ims.append(g)
        for s in range(0,20,5):
            q=ims[s:s+5]; C=Image.new('RGB',(sum(i.width for i in q),620),'white'); x=0
            for i in q: C.paste(i,(x,0)); x+=i.width
            C.save(f'{sys.argv[2]}/coarse{s//5}.jpg',quality=90)
    if m=='zoom':
        K=json.load(open(kf)); cs=json.load(open(sys.argv[3])); q=sys.argv[4]; r=random.Random(5+int(q[1])); base={K['r1'][n]['id']:(v[0]-K['r1'][n]['off'],v[1],v[2]) for n,v in cs.items()}; os.makedirs(sys.argv[2],exist_ok=True)
        # v = [대강 읽은 눈금, 몸판 왼쪽 비율, 오른쪽 비율]
        for n,p in K[q].items():
            a=L[p['id']]; c,l,rr=base[p['id']]; W,H=map(int,a['size'].split('x')); cm=a['cm_per_px']; y=(c+r.uniform(-2.5,2.5))/cm; h=7/cm; x0,x1=max(0,l*W-3/cm),min(W,rr*W+3/cm); bx=(x0,max(0,y-h),x1,min(H,y+h)); z=min(900/(x1-x0),760/(bx[3]-bx[1])); grid(a,bx,z,p['off']).save(f'{sys.argv[2]}/{n}.png')
    if m=='user':
        K=json.load(open(kf)); cs=json.load(open(sys.argv[2])); base={K['r1'][n]['id']:(v[0]-K['r1'][n]['off'],v[1],v[2]) for n,v in cs.items()}; r=random.Random(31337); ids=r.sample(T,5); U={}
        for i,k in enumerate(ids):
            a=L[k]; c,l,rr=base[k]; W,H=map(int,a['size'].split('x')); cm=a['cm_per_px']; off=round(r.uniform(3,60),2); y=(c+r.uniform(-4,4))/cm; h=14/cm; x0,x1=max(0,l*W-6/cm),min(W,rr*W+6/cm); bx=(x0,max(0,y-h),x1,min(H,y+h)); grid(a,bx,min(1100/(x1-x0),1000/(bx[3]-bx[1])),off).save(f'{O}/user-check/{chr(65+i)}.png'); U[chr(65+i)]=dict(id=k,off=off)
        json.dump(U,open(f'{O}/user-check-key.json','w'),indent=0)
