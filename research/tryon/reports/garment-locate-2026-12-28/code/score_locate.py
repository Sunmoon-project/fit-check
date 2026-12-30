"""자동 결과를 정답과 비교. 재는 방법은 보고서 0장."""
import numpy as np
from scipy import ndimage as nd
def hemline(h,W):
    y=np.full(W,np.nan)
    for l in h:
        l=np.array(sorted(l)); xs=np.arange(int(np.ceil(l[0,0])),int(l[-1,0])+1); xs=xs[(xs>=0)&(xs<W)]; y[xs]=np.interp(xs,l[:,0],l[:,1])
    return y
def score(g,r):
    W,H=g['size']; pc=g['px_cm']; Z=np.zeros((H,W),bool); r=r or dict(body=Z,sl=Z,sr=Z); iou=lambda a,b:float((a&b).sum()/max(1,(a|b).sum()))
    y=hemline(g['hem'],W); xs=np.where(~np.isnan(y))[0]; B=r['body'][:,xs]; has=B.any(0); bot=H-B[::-1].argmax(0); d=np.where(has,(bot-y[xs])/pc,np.nan)
    e=np.where(has,np.minimum(np.abs(d),10),10.); o=dict(hem_cm=float(e.mean()),hem_med=float(np.nanmedian(d)) if has.any() else 99.,hem_p90=float(np.percentile(e,90)),iou_body=iou(g['body'],r['body']))
    for s in ('sl','sr'): o['iou_'+s]=iou(g[s],r[s]) if g[s] is not None else None
    v=[o['iou_'+s] for s in ('sl','sr') if o['iou_'+s] is not None]; o['iou_sleeve']=float(np.mean(v)); G=r['body']|r['sl']|r['sr']; o['iou_all']=iou(g['body']|(g['sl'] if g['sl'] is not None else Z)|(g['sr'] if g['sr'] is not None else Z),G)
    n=max(1,round(.5*pc)); bad=[]
    for nm,m in [('face',g['face'])]+[('hand%d'%i,q) for i,q in enumerate(g['hands'])]:
        q=nd.distance_transform_edt(np.pad(m,1))[1:-1,1:-1]>n; k=int((q&G).sum()); p=k/max(1,q.sum()); o[nm]=round(100*p,1)
        if k>=20 and p>=.01: bad.append(nm)
    o['skin']='+'.join(bad); 
    for s in ('sl','sr'):                                  # 참고: 소매 끝(정답 끝선의 가운데)과 자동 소매의 끝 차이, 팔 방향
        c=g['cuffs'].get(s)
        if c and r[s].any() and g[s].any():
            c=np.array(c,float); ys,x=np.where(g[s]); ctr=np.array([x.mean(),ys.mean()]); dr=np.array([c[1][1]-c[0][1],-(c[1][0]-c[0][0])]); dr/=np.linalg.norm(dr); dr*=np.sign((c.mean(0)-ctr)@dr) or 1
            f=lambda m:np.percentile(np.stack(np.where(m)[::-1],1)@dr,99); o['cuff_'+s]=float((f(r[s])-f(g[s]))/pc)
    o['ok']=bool(o['hem_cm']<=1 and o['iou_body']>=.9 and o['iou_sleeve']>=.8 and not bad); return o
