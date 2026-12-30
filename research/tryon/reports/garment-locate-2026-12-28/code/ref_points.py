"""참고(판정에 안 넣음): 정답 자리에서 고른 점을 누르면 SAM 2.1 tiny 가 어디까지 되나. 사람이 점을 잘 찍은 경우의 상한."""
import sys,numpy as np,torch
from PIL import Image
from scipy import ndimage as nd
import gt,locate,score_locate as sc
from photos import L
s=locate.Locator(); R=[]
def pts(m,n):                                              # 안쪽 깊은 곳부터 서로 떨어지게 고른다
    m=np.pad(m,1).copy(); P=[]; r=np.sqrt(m.sum())/3
    for _ in range(n):
        d=nd.distance_transform_edt(m); y,x=np.unravel_index(d.argmax(),d.shape)
        if d[y,x]<3: break
        P.append((x-1,y-1)); Y,X=np.ogrid[:m.shape[0],:m.shape[1]]; m&=(X-x)**2+(Y-y)**2>r*r
    return P
for l in L:
    k=l[0]
    if k[0]!='T': continue
    g=gt.load(k); im=Image.open(gt.path(k)).convert('RGB'); q=.5; f=lambda m:np.asarray(Image.fromarray(m).resize((im.width//2,im.height//2),Image.NEAREST)); E=np.zeros(g['size'][::-1],bool)
    B,A,C=[f(g[n] if g[n] is not None else E) for n in ('body','sl','sr')]; H=[f(h) for h in g['hands']]+[f(g['face'])]; U=B|A|C; pc=g['px_cm']*q
    low=np.zeros_like(U); 
    for h in g['hem']: x,y=np.mean(h,0)*q; yy=int(min(U.shape[0]-1,y+6*pc)); low[yy,int(x)]=~U[yy,int(x)]
    neg=[p for h in H for p in pts(h,1)]+[tuple(p[::-1]) for p in np.argwhere(low)]
    a=np.asarray(im.resize((im.width//2,im.height//2),Image.BOX)).copy()
    with torch.inference_mode():
        s.sam.set_image(a)
        def ask(P,N):
            z=dict(point_coords=np.array(P+N,float),point_labels=np.array([1]*len(P)+[0]*len(N)),multimask_output=False); m,_,lo=s.sam.predict(**z); m,_,_=s.sam.predict(mask_input=lo,**z); return m[0]>0
        pb,pa,pc2=pts(B,8),pts(A,4),pts(C,4); G=ask(pb+pa+pc2,neg); sl=ask(pa,pb+pc2) if pa else A&False; sr=ask(pc2,pb+pa) if pc2 else C&False
    up=lambda m:np.asarray(Image.fromarray(m).resize(im.size,Image.NEAREST)); sl&=G; sr&=G&~sl; o=sc.score(g,dict(body=up(G&~sl&~sr),sl=up(sl),sr=up(sr))); perfect=dict(body=up(G&~A&~C),sl=up(G&A),sr=up(G&C)); o2=sc.score(g,perfect); R.append((l[2],o,o2))
    print(k,l[2],'전체 %.3f | 소매도 SAM: 밑단 %.2f 몸판 %.2f 소매 %.2f | 나누기는 정답대로: 밑단 %.2f 몸판 %.2f 소매 %.2f 살 [%s] %s'%(o['iou_all'],o['hem_cm'],o['iou_body'],o['iou_sleeve'],o2['hem_cm'],o2['iou_body'],o2['iou_sleeve'],o2['skin'],o2['ok']),flush=True)
for G in ('정면','비스듬·가림'):
    q=[r for r in R if r[0]==G]
    for i,n in ((1,'소매도 SAM'),(2,'나누기는 정답대로')): print('==',G,n,'밑단 %.2f 몸판 %.3f 소매 %.3f 합격 %d/%d'%(*(np.mean([r[i][c] for r in q]) for c in ('hem_cm','iou_body','iou_sleeve')),sum(r[i]['ok'] for r in q),len(q)))
