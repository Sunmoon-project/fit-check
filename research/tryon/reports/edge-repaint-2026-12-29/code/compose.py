"""모델 그림을 입력 그림에 합친다. 자리 밖 = 입력 픽셀, 손 안쪽·얼굴 = 원본 사진 픽셀. python compose.py"""
import sys
from region import *
from warp_any import aa
def compose(k,cm,gen):
    n=f'{k}_{cm:+d}'; R,d,g,_=region(k,cm); pc=g['pc']; b,size=crop(R,pc); base=np.asarray(Image.open(f'{N}/before/{n}.png').convert('RGB'),float); orig=d['img'].astype(float)
    assert gen.size==size,(gen.size,size); G=base.copy(); G[b[1]:b[3],b[0]:b[2]]=np.asarray(gen.convert('RGB').resize((b[2]-b[0],b[3]-b[1]),Image.LANCZOS),float)
    # 자리 안쪽 0.2cm 에서 서서히 섞는다. 손·얼굴과 닿는 쪽은 섞지 않는다(그쪽은 원본으로 덮는다)
    Rh=R|d['hands']|d['face']; a=np.clip(cv2.distanceTransform(Rh.astype(np.uint8),cv2.DIST_L2,5)/max(1,.2*pc),0,1)*R; o=base+(G-base)*a[...,None]
    hand=aa((base.shape[1],base.shape[0]),HANDS[k]['h']); 
    if HANDS[k].get('hole'): hand=hand*(1-aa((base.shape[1],base.shape[0]),HANDS[k]['hole']))
    hand=np.maximum(hand,d['hands']); hand[:int(g['oy']+g['y0'])]=np.where(d['hands'],1,0)[:int(g['oy']+g['y0'])]
    o=o+(orig-o)*hand[...,None]; o[d['face']]=orig[d['face']]; return Image.fromarray(np.uint8(np.clip(np.round(o),0,255)))
if __name__=='__main__':
    for s in('S075','S100'):
        os.makedirs(f'{N}/after/{s}',exist_ok=True)
        for k in FRONT:
            for cm in CMS:
                f=f'{N}/raw/{s}/{k}_{cm:+d}.png'
                if os.path.exists(f): compose(k,cm,Image.open(f)).save(f'{N}/after/{s}/{k}_{cm:+d}.png',compress_level=1); print(s,k,cm,flush=True)
