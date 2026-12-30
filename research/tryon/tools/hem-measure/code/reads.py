"""두 번 읽은 값을 합친다. 한 장의 값 = 세 자리(몸판 폭의 25·50·75%)의 가운데값. python reads.py -> ../reads.csv"""
import json,os,csv
import numpy as np
O=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); K=json.load(open(f'{O}/read-key.json')); V={}
for q,f in (('r1','read1'),('r2','read2')):
    for n,v in json.load(open(f'{O}/{f}.json')).items(): V.setdefault(K[q][n]['id'],{})[q]=float(np.median(v))-K[q][n]['off']
with open(f'{O}/reads.csv','w',newline='',encoding='utf-8-sig') as f:
    w=csv.writer(f); w.writerow(['id','read1_cm','read2_cm','diff_cm','read_cm']); D=[]
    for k in sorted(V): a,b=V[k]['r1'],V[k]['r2']; D.append(abs(a-b)); w.writerow([k,round(a,2),round(b,2),round(abs(a-b),2),round((a+b)/2,2)])
print('두 번 읽은 차이: 평균 %.3f, 최대 %.2f cm'%(np.mean(D),max(D)))
