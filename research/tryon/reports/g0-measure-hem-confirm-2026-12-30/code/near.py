"""거의 같은 그림 찾기. 같은 사람끼리 몸 아래쪽 절반을 256폭으로 줄여 밝기 차이 평균(0~255)을 잰다. 30장끼리와 앞 시험 판정용·연습용 전체를 본다."""
import json,csv,os,numpy as np
from PIL import Image
O=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); R=os.path.dirname(O); L=json.load(open(f'{O}/picked.json',encoding='utf-8'))
def v(f):
    im=Image.open(f'{R}/{f}').convert('RGB').resize((256,341)); return np.asarray(im,float)[110:]
U=[a for a in csv.DictReader(open(f'{R}/g0-measure-hem-2026-12-29/lists.csv',encoding='utf-8-sig')) if a['person'] in {b['person'] for b in L}]
A={a['id']:v(a['file']) for a in L}; B={a['id']:v(a['file']) for a in U}; person={a['id']:a['person'] for a in L+U}; W=csv.writer(open(f'{O}/near.csv','w',newline='',encoding='utf-8-sig')); W.writerow(['id','30장 안에서 가장 비슷한 것','차이','앞 목록에서 가장 비슷한 것','차이'])
for a in A:
    q=sorted((np.abs(A[a]-A[b]).mean(),b) for b in A if b!=a and person[b]==person[a]); p=sorted((np.abs(A[a]-B[b]).mean(),b) for b in B if person[b]==person[a]); row=[a]+([q[0][1],round(q[0][0],1)] if q else ['','']) + ([p[0][1],round(p[0][0],1)] if p else ['','']); W.writerow(row); print(*row)
