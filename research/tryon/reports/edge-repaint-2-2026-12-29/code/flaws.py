"""1차에서 본 흠의 자리(「전」 그림에서 눈으로 찍은 네모, 사진 픽셀)가 다시 그릴 자리에 얼마나 들어오는지 잰다. 그림을 만드는 데는 쓰지 않는다. python flaws.py"""
import csv
from region import *
# 사진: (잘라 본 그림의 왼쪽 위, cm별 배율, 화면 축소비, +3 그림의 시작 x)
# 실제 값은 저장소에 없다. 아래는 입력 형식을 보여 주는 가짜 예다
V=dict(T00=((100,200),(1.0,1.0),1,1000))
F=[l.split('|') for l in """T00|-3|가짜 예|100,100,200,200""".splitlines()]
if __name__=='__main__':
    R1=os.path.join(os.path.dirname(N),'edge-repaint-2026-12-29','region'); g=lambda p:np.asarray(Image.open(p))>0; H={k:load(k)['hands'] for k in FRONT}; o=[]
    for k,c,t,b in F:
        (bx,by),z,f,off=V[k]; z=z[c=='3']; x0,y0,x1,y1=[float(q) for q in b.split(',')]; s=off if c=='3' else 0; q=[int(bx+(x0-s)*f/z),int(by+y0*f/z),int(np.ceil(bx+(x1-s)*f/z)),int(np.ceil(by+y1*f/z))]; n=f'{k}_{int(c):+d}'; h=~H[k][q[1]:q[3],q[0]:q[2]]; w=lambda m:round(100*m[q[1]:q[3],q[0]:q[2]][h].mean()) if h.any() else "손 안"; o.append([k,c,t,w(g(f'{R1}/{n}.png')),w(g(f'{N}/region/{n}.png')),*q])
    with open(f'{N}/flaws.csv','w',newline='',encoding='utf-8-sig') as f: w=csv.writer(f); w.writerow(['photo','cm','flaw','in_region_round1_%','in_region_round2_%','x0','y0','x1','y1']); w.writerows(o)
    for r in o: print(*r[:5])
