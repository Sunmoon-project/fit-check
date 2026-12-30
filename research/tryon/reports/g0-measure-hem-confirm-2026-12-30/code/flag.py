"""규칙을 적용해 사람이 읽을 그림을 정하고 임시 채점을 한다. python flag.py ../tool.csv... -> ../result.csv, ../flags.json
차이 = 도구 값 - AI 값(cm). 걸림 = |차이| > 1.0, 도구 모름, AI 애매. user = 걸린 그림 모두 + ../extra.json 에 적은 그림(6장을 채우려고 더한 것. 뽑는 코드는 평가가 끝나면 추가)"""
import sys,os,csv,json
import numpy as np
O=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); R=os.path.dirname(O); L=json.load(open(f'{O}/picked.json',encoding='utf-8')); K=json.load(open(f'{O}/read-key.json'))['zoom']; rd=json.load(open(f'{O}/ai-reads.json',encoding='utf-8'))
AI={K[n]['id']:(float(np.median(v['read']))-K[n]['off'],bool(v['ambiguous']),v.get('note','')) for n,v in rd.items()}
T={os.path.relpath(r['id'],R).replace('\\','/'):r for f in sys.argv[1:] for r in csv.DictReader(open(f,encoding='utf-8-sig'))}; rows=[]
for a in L:
    t=T[a['file']]; v=None if t['hem_cm']=='모름' else float(t['hem_y'])*a['cm_per_px']; e,amb,note=AI[a['id']]; d=None if v is None else v-e; why=[w for w,c in (('도구 모름',v is None),('1.0cm 넘게 다름',d is not None and abs(d)>1.0),('AI 애매',amb)) if c]
    rows.append(dict(id=a['id'],kind=a['kind'],person=a['person'],garment=a['garment'],file=a['file'],tool_cm='모름' if v is None else round(v,2),ai_cm=round(e,2),diff_cm='' if d is None else round(d,2),flag=' + '.join(why),ai_note=note,tool_why=t['why'],cands=t['cands']))
with open(f'{O}/result.csv','w',newline='',encoding='utf-8-sig') as f: w=csv.DictWriter(f,rows[0].keys()); w.writeheader(); w.writerows(rows)
fl=[r['id'] for r in rows if r['flag']]; extra=json.load(open(f'{O}/extra.json')); json.dump(dict(flagged=fl,extra=extra,user=fl+extra),open(f'{O}/flags.json','w'))
q=lambda s:np.abs([r['diff_cm'] for r in rows if r['diff_cm']!='' and s(r)]).astype(float)
for n,s in (('30장 전체(모름 뺌)',lambda r:True),('걸린 그림을 뺀 나머지',lambda r:not r['flag'])):
    d=q(s); print(f'{n}: {len(d)}장, 평균 {d.mean():.3f}, 가운데값 {np.median(d):.3f}, 최대 {d.max():.2f}, 1cm 넘음 {(d>1).sum()}, 2cm 넘음 {(d>2).sum()}')
print('사람이 꼭 읽을 그림',len(fl),fl,'/ 더한 그림',extra); [print(*[r[k] for k in ('id','kind','tool_cm','ai_cm','diff_cm','flag','tool_why')]) for r in rows]
