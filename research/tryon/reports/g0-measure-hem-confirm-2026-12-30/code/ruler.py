"""눈금 그림을 만든다. 이름과 눈금 0 의 자리는 무작위다. 도구 값·목표 길이는 쓰지 않는다(앞 시험 ruler.py 와 같은 모양 + 1/4·가운데·3/4 표시).
python ruler.py coarse 폴더   대강 볼 그림 (../read-key.json)
python ruler.py zoom 폴더     AI 가 읽을 그림. ../coarse.json 필요: {이름: [대강 밑단 눈금, 몸판 왼쪽 %, 오른쪽 %]}
python ruler.py blind         ../blind/ 30장 + ../blind-key.json
python ruler.py user          ../user-check/ + ../user-check-key.json (../flags.json 의 user 목록)"""
import os, sys, json, random
from PIL import Image, ImageDraw, ImageFont
O=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); R=os.path.dirname(O); F=lambda n,b='malgun.ttf':ImageFont.truetype(b,n)
L={a['id']:a for a in json.load(open(f'{O}/picked.json',encoding='utf-8'))}; J=lambda f:json.load(open(f'{O}/{f}',encoding='utf-8')); D=lambda x,f:json.dump(x,open(f'{O}/{f}','w',encoding='utf-8'),ensure_ascii=False,indent=0)
def grid(a,box,z,off,every=1,xs=None,pct=False):
    """box(원본 좌표)를 z 배로 키우고 가로 눈금을 긋는다. 눈금 값 = y*cm + off. xs(원본 x)의 자리는 그림 바깥 위아래 흰 띠에만 표시하므로 옷을 가리지 않는다"""
    box=[int(v) for v in box]; im=Image.open(f"{R}/{a['file']}").convert('RGB').crop(box); im=im.resize((round(im.width*z),round(im.height*z)),Image.LANCZOS); m=58; t=44 if xs else 22 if pct else 0
    C=Image.new('RGB',(im.width+2*m,im.height+2*t),'white'); C.paste(im,(m,t)); d=ImageDraw.Draw(C,'RGBA'); cm=a['cm_per_px']; f=F(17,'arial.ttf'); lo,hi=box[1]*cm+off,box[3]*cm+off
    for v in range(int(lo)+1,int(hi)+1):
        if v%every or v>=hi: continue
        y=t+((v-off)/cm-box[1])*z; big=v%5==0; e=16 if big else 8; d.line([(m-e,y),(C.width-m+e,y)],fill=(255,0,200,200) if big else (0,255,255,90),width=1)
        for x in (2,C.width-36): d.text((x,y-9),str(v),fill='black',font=f)
    if xs:
        for x,n in zip(xs,('1/4','가운데','3/4')):
            X=m+(x-box[0])*z; w=d.textlength(n,font=F(17))
            for y0,y1,ty in ((24,t,0),(C.height-t,C.height-24,C.height-24)): d.line([(X,y0),(X,y1)],fill='red',width=3); d.text((X-w/2,ty),n,fill='red',font=F(17))
    if pct:
        for p in range(0,101,5): X=m+im.width*p/100; d.line([(X,14 if p%10 else 6),(X,t)],fill='red',width=1); p%10 or d.text((X+2,0),str(p),fill='red',font=F(12,'arial.ttf'))
    return C
def base():
    K=J('read-key.json')['coarse']; return {K[n]['id']:(v[0]-K[n]['off'],v[1]/100,v[2]/100) for n,v in J('coarse.json').items()}
def view(k,b,off,r,jit,half,side,mw,mh):
    a=L[k]; c,l,rr=b[k]; W,H=map(int,a['size'].split('x')); cm=a['cm_per_px']; y=(c+r.uniform(-jit,jit))/cm; h=half/cm; x0,x1=max(0,l*W-side/cm),min(W,rr*W+side/cm); bx=(x0,max(0,y-h),x1,min(H,y+h))
    return grid(a,bx,min(mw/(x1-x0),mh/(bx[3]-bx[1])),off,xs=[W*(l+(rr-l)*q) for q in(.25,.5,.75)])
if __name__=='__main__':
    m=sys.argv[1]
    if m=='coarse':
        r=random.Random(int(os.environ['SEED_COARSE'])); ids=list(L); r.shuffle(ids); nm=r.sample(range(100,999),60); K={'coarse':{str(n):dict(id=k,off=round(r.uniform(3,60),2)) for n,k in zip(nm,ids)}}; r.shuffle(ids); K['zoom']={str(n):dict(id=k,off=round(r.uniform(3,60),2)) for n,k in zip(nm[30:],ids)}; D(K,'read-key.json'); os.makedirs(sys.argv[2],exist_ok=True); g=[]
        for n,q in K['coarse'].items():
            a=L[q['id']]; W,H=map(int,a['size'].split('x')); i=grid(a,(0,.42*H,W,H),440/W,q['off'],5,pct=True); ImageDraw.Draw(i).text((62,24),n,fill='red',font=F(28,'arial.ttf')); g.append(i)
        for s in range(0,30,6):
            q=g[s:s+6]; w=max(i.width for i in q); h=max(i.height for i in q); C=Image.new('RGB',(3*w,2*h),'white'); [C.paste(i,(j%3*w,j//3*h)) for j,i in enumerate(q)]; C.save(f'{sys.argv[2]}/coarse{s//6}.png')
    if m=='zoom':
        r=random.Random(int(os.environ['SEED_ZOOM'])); b=base(); os.makedirs(sys.argv[2],exist_ok=True)
        for n,p in J('read-key.json')['zoom'].items(): view(p['id'],b,p['off'],r,2.5,7,3,900,760).save(f'{sys.argv[2]}/{n}.png')
    if m in('blind','user'):
        r=random.Random(int(os.environ['SEED_BLIND' if m=='blind' else 'SEED_USER'])); b=base(); ids=sorted(L) if m=='blind' else sorted(J('flags.json')['user']); r.shuffle(ids); d='blind' if m=='blind' else 'user-check'; os.makedirs(f'{O}/{d}',exist_ok=True); U={}
        for i,k in enumerate(ids):
            n=f'B{i+1:02d}' if m=='blind' else chr(65+i); off=round(r.uniform(3,60),2); view(k,b,off,r,4,14,6,1100,1000).save(f'{O}/{d}/{n}.png'); U[n]=dict(id=k,off=off)
        D(U,f'{d}-key.json')
