"""모델에 실제로 들어가는 그림을 만든다. 다시 그릴 자리에 조금이라도 걸친 픽셀을 모두 지운다. 손과 얼굴(원본 픽셀)은 남긴다.
자리 밖은 합칠 때 그대로 남는 픽셀이라 보여 준다(새 밑단 선이 보여야 길이를 지킬 수 있다). 모델이 새로 그리는 칸(mask)은 자리가 조금이라도 든 16픽셀 칸이다.
GRAY = 회색 한 가지, BLUR = 남은 주변 색을 부드럽게 퍼뜨림(손·얼굴 색은 쓰지 않는다). ref = 같은 자리의 원본 사진.
python blank.py -> ../input/<이름>_{GRAY,BLUR,ref,mask}.png, ../input_check.jpg"""
from concurrent.futures import ProcessPoolExecutor
from region import *
METHODS=('GRAY','BLUR')
def spread(a,ok):
    """가까운 것부터 넓은 것까지 가우스 평균을 겹쳐 채운다"""
    o=np.zeros_like(a); need=np.ones(ok.shape,np.float32); m=ok.astype(np.float32)
    for s in(6,12,24,48,96,192,384):
        z=max(1,s//6); h,w=m.shape; q=lambda x:cv2.resize(cv2.GaussianBlur(cv2.resize(x,(max(1,w//z),max(1,h//z)),interpolation=cv2.INTER_AREA),(0,0),s/z),(w,h),interpolation=cv2.INTER_LINEAR)
        W_=q(m); v=q(a*m[...,None])/np.maximum(W_,1e-6)[...,None]; k=need*np.clip((W_-.02)/.25,0,1); o+=v*k[...,None]; need-=k
    return o+v*need[...,None]
def make(k,cm):
    n=f'{k}_{cm:+d}'; R,d,g,_=region(k,cm); b,size=crop(R,g['pc']); im=np.asarray(Image.open(f'{N}/before/{n}.png').convert('RGB').crop(b).resize(size,Image.LANCZOS),np.float32); ref=Image.fromarray(d['img']).crop(b).resize(size,Image.LANCZOS); M=blocks(R,b,size)>0
    keep=np.asarray(Image.fromarray(np.uint8(d['hands']|d['face'])*255).crop(b).resize(size,Image.BILINEAR))>127; hole=(np.asarray(Image.fromarray(np.uint8(R)*255).crop(b).resize(size,Image.BILINEAR))>0)&~keep; im[keep]=np.asarray(ref,np.float32)[keep]
    fills=dict(GRAY=np.full_like(im,128),BLUR=spread(im,~hole&~keep)); os.makedirs(f'{N}/input',exist_ok=True); out={}
    for q in METHODS: out[q]=Image.fromarray(np.uint8(np.clip(np.where(hole[...,None],fills[q],im),0,255))); out[q].save(f'{N}/input/{n}_{q}.png')
    ref.save(f'{N}/input/{n}_ref.png'); Image.fromarray(np.uint8(M)*255).save(f'{N}/input/{n}_mask.png'); left=np.asarray(Image.open(f'{N}/before/{n}.png').convert('RGB').crop(b).resize(size,Image.LANCZOS))
    v=[i.resize((int(size[0]*560/size[1]),560),Image.LANCZOS) for i in(Image.fromarray(left),out['GRAY'],out['BLUR'],ref)]; r=Image.new('RGB',(sum(i.width+4 for i in v),580)); x=0
    for i,t in zip(v,('before','GRAY','BLUR','ref')): r.paste(i,(x,20)); ImageDraw.Draw(r).text((x+3,4),f'{n} {t} mask {M.mean():.0%}',fill=(255,255,0)); x+=i.width+4
    return r
if __name__=='__main__':
    J=[(k,c) for k in FRONT for c in CMS]
    with ProcessPoolExecutor(3) as e: V=list(e.map(make,*zip(*J)))
    c=max(v.width for v in V)+8; o=Image.new('RGB',(2*c,9*580)); [o.paste(v,((i%2)*c,i//2*580)) for i,v in enumerate(V)]; o.save(f'{N}/input_check.jpg',quality=88); print(o.size)
