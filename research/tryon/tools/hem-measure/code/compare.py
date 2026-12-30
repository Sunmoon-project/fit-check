"""도구 값과 정답·읽은 값을 비교한다. python compare.py 도구값.csv... -> ../result.csv 와 요약"""
import sys,os,csv,json
import numpy as np
O=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); L={a['id']:a for a in json.load(open(f'{O}/lists.json',encoding='utf-8'))}; rd=lambda f:list(csv.DictReader(open(f,encoding='utf-8-sig')))
T={r['id']:r for f in sys.argv[1:] for r in rd(f)}; E={r['id']:float(r['read_cm']) for r in rd(f'{O}/reads.csv')}; rows=[]
for k in sorted(T):
    a,t=L[k],T[k]; ref=a['truth_y']*a['cm_per_px'] if k[0]=='K' else E[k]; v=None if t['hem_cm']=='모름' else float(t['hem_y'])*a['cm_per_px']
    rows.append(dict(id=k,set='1 정답을 아는 그림' if k[0]=='K' else '2 실제 생성 그림',group=a['group'],name='/'.join(a['file'].split('/')[-1:]),person=a['person'],garment=a['garment'],ref_cm=round(ref,2),tool_cm='모름' if v is None else round(v,2),diff_cm='' if v is None else round(v-ref,2),why=t['why']))
with open(f'{O}/result.csv','w',newline='',encoding='utf-8-sig') as f: w=csv.DictWriter(f,rows[0].keys()); w.writeheader(); w.writerows(rows)
for s,lim in (('1',.5),('2',1.)):
    q=[r for r in rows if r['set'][0]==s]; d=np.abs([r['diff_cm'] for r in q if r['diff_cm']!='']).astype(float); u=len(q)-len(d); ok=d.mean()<=lim and u/len(q)<=.1 and (s=='1' or (d>2).sum()==0)
    print(f"{s}번 {len(q)}장: 평균 {d.mean():.3f}cm, 가운데값 {np.median(d):.3f}, 최대 {d.max():.2f}, 1cm 넘음 {(d>1).sum()}, 2cm 넘음 {(d>2).sum()}, 모름 {u}장({100*u/len(q):.0f}%) -> {'통과' if ok else '미달'}")
for r in rows: print(r['id'],r['group'],r['name'],r['ref_cm'],r['tool_cm'],r['diff_cm'],r['why'])
