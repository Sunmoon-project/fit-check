"""판정 뒤 확인용: 남은 옛 옷 조각·지워진 손 조각의 가장 두꺼운 폭(cm, 안에 들어가는 가장 큰 원의 지름). 두 색(손 / 옷) 중 가까운 쪽으로 나눈다.
표본 점은 spot.py 그림에서 눈으로 고른 자리(관절에서 tl 비율)."""
import json,numpy as np
from PIL import Image
import cv2
rgb2lab=lambda a:cv2.cvtColor(a.astype(np.float32)/255,cv2.COLOR_RGB2LAB)
from scipy import ndimage as nd
R=json.load(open('../mask/run.json'))
def go(n,j,q,dx,dy,skin,cloth,mode):
    r=R[n]; t=r['tl']; c=np.array(r['J'][j])+[dx*t,dy*t]; b=[int(c[0]-q*t),int(c[1]-q*t),int(c[0]+q*t),int(c[1]+q*t)]; S=840
    L=rgb2lab(np.asarray(Image.open(f'../img/{n}.jpg').convert('RGB').crop(b).resize((S,S),Image.BICUBIC))); m=np.asarray(Image.open(f'../mask/{n}.png').crop(b).resize((S,S)))>127
    f=lambda P:np.array([np.median(L[int(y*2)-6:int(y*2)+7,int(x*2)-6:int(x*2)+7].reshape(-1,3),0) for x,y in P]); D=lambda K:np.min(np.linalg.norm(L[:,:,None]-K[None,None],axis=3),2); sk=D(f(skin))<D(f(cloth))
    g=(sk&m) if mode=='손 지워짐' else (~sk&~m); l,k=nd.label(g); e=nd.distance_transform_edt(np.pad(g,1))[1:-1,1:-1]; px=S/(2*q*t)*t/50
    out=sorted(((2*e[l==i].max()/px,)+tuple(int(v[0]//2) for v in np.where((l==i)&(e==e[l==i].max()))[::-1]) for i in range(1,k+1) if (l==i).sum()>60),reverse=True)[:4]; print(n,mode,[f'{a:.1f}cm @{x},{y}' for a,x,y in out])
# 실제 사진의 자리는 저장소에 없다. 아래는 입력 형식을 보여 주는 가짜 예다
go('H00',15,.15,0,0,[(100,100),(200,100)],[(100,300),(200,300)],'손 지워짐')
