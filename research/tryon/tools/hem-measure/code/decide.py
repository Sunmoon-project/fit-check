"""후보 자리에서 밑단 높이 하나를 정한다. 정답과 목표 길이는 쓰지 않는다. 믿을 수 없으면 None(모름).
밑단 = 몸 가운데 띠(두 골반 점 사이의 가운데 90%) 세로줄마다 상의 자리의 가장 아래 픽셀을 구한 것의 가운데값."""
import numpy as np
from scipy import ndimage as nd
AGREE=.7      # cm. 서로 다른 방법이 이 안에서 만나야 한다
SPREAD=4.     # cm. 가운데 띠 안에서 25~75% 높이가 이보다 넓게 흩어지면 모름
WIDTH=.45     # 띠의 반폭 = 골반 점 거리 × 0.45
PART=.05      # 전체의 5% 가 안 되는 조각은 버린다(팔짱이 옷을 위아래로 가르므로 가장 큰 덩어리만 쓰지 않는다)
LEFT=.3       # 손에 가린 세로줄을 뺀 뒤 이만큼은 남아야 한다
COLOR=40.     # 아래쪽 천의 색이 위쪽과 이만큼 다르면(RGB 거리) 안에 입은 옷으로 본다
SAME=.05      # 다만 그 색이 위쪽 옷의 5% 이상에도 있으면 같은 옷의 무늬로 본다
def line(m,J,C=None,gap=0,top=False):
    """(가운데값, 25~75% 폭, 쓴 세로줄 비율). C(맨살 2·3)가 밑단 바로 아래에 있는 세로줄은 손에 가린 것으로 보고 뺀다. 단위: 자른 그림의 픽셀"""
    h,w=m.shape; xc=(J[23][0]+J[24][0])/2; hw=WIDTH*abs(J[23][0]-J[24][0]); xs=np.arange(int(xc-hw),int(xc+hw)+1); xs=xs[(xs>=0)&(xs<w)]; lab,n=nd.label(m)
    if not n or not len(xs): return None
    z=np.bincount(lab.ravel()); z[0]=0; c=np.isin(lab,np.where(z>=PART*z.sum())[0])[:,xs]; ok=c.any(0); y=c.argmax(0) if top else h-c[::-1].argmax(0)
    if ok.mean()<LEFT: return None
    a=np.percentile(y[ok],[25,75])                            # 흩어짐은 손에 가린 줄까지 넣어서 본다
    if C is not None: ok&=~np.isin(C[np.clip(y+gap,0,h-1),xs],(2,3))
    if ok.mean()<LEFT: return None
    q=np.percentile(y[ok],[25,50,75]); return float(q[1]),float(a[1]-a[0]),float(ok.mean())
def color(r,y0,y1):
    """가운데 띠의 y0~y1 에서 상의 상자 자리(S) 픽셀의 색 가운데값"""
    J=r['J']; xc=(J[23][0]+J[24][0])/2; hw=WIDTH*abs(J[23][0]-J[24][0]); a,b=max(0,int(xc-hw)),int(xc+hw)+1; y0,y1=max(0,int(y0)),int(y1)+1; m=r['M']['S'][y0:y1,a:b]; return np.median(r['a'][y0:y1,a:b][m],0) if m.any() else None
def decide(r,cm):
    """r = cands 의 결과, cm = 원본 1픽셀의 cm. 돌려주는 값: 원본 그림의 y(픽셀) 또는 None, 이유, 후보들"""
    if r is None: return None,'자세를 못 찾음',{}
    s=cm/r['k']; gap=max(2,int(round(.8/s))); H={n:line(m,r['J'],None if n=='T' else r['C'],gap,n=='T') for n,m in r['M'].items() if n in('S','SP','SN','P','T')}; H={n:v for n,v in H.items() if v}; raw={n:round(float(v[0]/r['k']+r['o'][1])*cm,2) for n,v in H.items()}
    if 'S' not in H: return None,'상의 상자를 못 찾거나 손에 가림',raw
    use='S'; y=H['S'][0]; note=''
    # 안에 입은 옷까지 잡았는지: 가슴 점에서 자란 자리(P)가 옷 전체만 한데 밑단이 더 위이면, 그 사이 천의 색을 본다
    if 'P' in H and r['M']['P'].sum()>=.7*r['M']['S'].sum() and (y-H['P'][0])*s>AGREE:
        p=H['P'][0]; u=color(r,p-3/s,p-.3/s); d=color(r,p+.3*(y-p),y-.1*(y-p))
        if u is None or d is None: return None,'겹친 옷인지 알 수 없음',raw
        px=r['a'][r['M']['P']&(np.arange(r['a'].shape[0])[:,None]<p-.3/s)].astype(float); same=float((np.linalg.norm(px-d,axis=1)<COLOR).mean())   # 아래쪽 천의 색이 위쪽 옷에도 있는 비율
        if same>=SAME: note='아래쪽도 같은 옷 '                # 무늬 옷의 밑단 띠
        elif np.linalg.norm(u-d)>COLOR: use,y,note='P',p,'안에 입은 옷을 뺌 '
        else: return None,'겹친 옷인지 알 수 없음',raw
    if (r['size'][1]-(y/r['k']+r['o'][1]))*cm<.5: return None,'밑단이 그림 밖',raw
    if y>=r['a'].shape[0]-2: return None,'밑단이 살펴본 자리 밖',raw
    if H[use][1]*s>SPREAD: return None,'밑단이 너무 흩어짐',raw
    near=[n for n in('P','T','SP','SN') if n in H and n!=use and abs(H[n][0]-y)*s<=AGREE]
    if not near and use=='S': return None,'다른 방법과 안 맞음',raw
    return float(y/r['k']+r['o'][1]),note+'+'.join(near),raw
