"""보충 재기(첫 장을 본 뒤에 만듦): 줄인 그림에서 옷이 옛 밑단까지 되돌아갔는지. 합격 기준의 밑단 재기(measure.py)는 그대로 둔다.
세로줄마다 새 밑단 아래 0.4cm ~ 옛 밑단 위 0.3cm 사이의 픽셀이 옷 색(원본 밑단 위 0.3~1.3cm)과 아래쪽 색(원본 옛 밑단 아래 0.5~1.5cm) 중 어디에 가까운지 센다.
옷으로 읽힌 비율 × 3cm = 되돌아간 길이(cm). 전 ≈ 0, 원본 ≈ 3 이어야 믿을 수 있다. python hem2.py 결과.csv"""
import csv, sys
from concurrent.futures import ProcessPoolExecutor
from region import *
def L(a): return cv2.cvtColor(np.asarray(a,np.float32)/255,cv2.COLOR_RGB2LAB)
def one(k):
    d,P,g=geom(k,-3); pc=g['pc']; H=np.array(A[k]['hem'],float); fr=d['front']; o=L(d['img']); n=f'{k}_-3'; ims={'orig':o}
    for s in('before','GRAY','BLUR'):
        f=f'{N}/before/{n}.png' if s=='before' else f'{N}/after/{s}/{n}.png'
        if os.path.exists(f): ims[s]=L(Image.open(f).convert('RGB'))
    v={s:[] for s in ims}; sep=[]
    for x in range(int(H[0,0]+1.5*pc),int(H[-1,0]-1.5*pc),max(1,int(.25*pc))):
        y=np.interp(x,H[:,0],H[:,1]); c=lambda a,b:slice(int(y+a*pc),int(y+b*pc))
        if fr[c(-5,2),x].any() or y+1.5*pc>=fr.shape[0]: continue
        q=slice(x-1,x+2); G=np.median(o[c(-1.3,-.3),q].reshape(-1,3),0); U=np.median(o[c(.5,1.5),q].reshape(-1,3),0); sep.append(np.linalg.norm(G-U))
        for s,i in ims.items(): z=i[c(-2.6,-.3),q].reshape(-1,3); v[s].append((np.linalg.norm(z-G,axis=1)<np.linalg.norm(z-U,axis=1)).mean()*3)
    return dict(photo=k,columns=len(sep),colour_gap=round(float(np.median(sep)),1),**{f'back_cm_{s}':round(float(np.mean(w)),2) for s,w in v.items()})
if __name__=='__main__':
    with ProcessPoolExecutor(3) as e: r=list(e.map(one,FRONT))
    r.sort(key=lambda q:FRONT.index(q['photo'])); h=list(max(r,key=len))
    with open(sys.argv[1],'w',newline='',encoding='utf-8-sig') as f: w=csv.DictWriter(f,h); w.writeheader(); w.writerows(r)
    for q in r: print(q)
