"""도구 값과 눈 읽기를 사전 규칙대로 합친다. python final.py 결과폴더뿌리"""
import csv,json,sys,statistics as st
O=sys.argv[1]; rd=lambda f:list(csv.DictReader(open(f,encoding='utf-8-sig')))
eye={}
for d in('read','read2'):   # read2: T32 는 반올림 전 원본 오차가 0.5035cm 라 나중에 더 읽었다
  key={r['n']:r for r in json.load(open(f'{O}/{d}/key.json'))}
  for r in rd(f'{O}/{d}/eye.csv'):
    k=key[int(r['n'])]; eye[k['photo'],int(k['cm'])]=[float(r[c])-k['off'] for c in('left','mid','right')],k
M={(r['photo'],int(r['cm'])):r for r in rd(O+'/measure.csv')}
J=json.load(open(O+'/judge/key.json')); V={int(r['n']):r for r in rd(O+'/judge/verdict.csv')}; Z={(p,int(c)):V[i+1] for i,(p,c) in enumerate(J)}
rows=[]
for (p,c),m in M.items():
    a,b=float(m['A']),float(m['B']); need='도구 원본오차' if float(m['orig_tool_err'])>.5 or p=='T32' else('두 방법 차이' if abs(a-b)>1 else '')
    e=eh=''
    if (p,c) in eye and (p,0) in eye:
        y,k=eye[p,c]; y0=eye[p,0][0]; e=round(st.median((u-w)/k['pc'] for u,w in zip(y,y0)),2); eh=round(st.median((u-w)/k['pc'] for u,w in zip(y,k['hem'])),2)
    f=e if need and e!='' else a
    if need and e=='': print('눈 읽기 없음',p,c)
    z=Z[p,c]; rows.append(dict(photo=p,group=m['group'],cm=c,tool_A=a,tool_B=b,tool_orig_err=m['orig_tool_err'],eye_why=need,eye=e,eye_vs_marked_hem=eh,final=f,err=round(abs(f-c),2),tool_err=round(abs(a-c),2),face_px=m['face_changed_px'],hand_px=m['hand_inner_changed_px'],hand_edge_px=m['hand_all_changed_px'],broken=z['broken'],borderline=int('경계' in z['note']),broken_type=z['type'],note=z['note']))
with open(O+'/per-photo.csv','w',newline='',encoding='utf-8-sig') as h: w=csv.DictWriter(h,rows[0].keys()); w.writeheader(); w.writerows(rows)
for r in rows: print(r['photo'],r['cm'],'A',r['tool_A'],'B',r['tool_B'],'눈',r['eye'],r['eye_why'],'최종',r['final'],'오차',r['err'])
for g in sorted({r['group'] for r in rows}):
    G=[r for r in rows if r['group']==g]; P=sorted({r['photo'] for r in G}); print('\n==',g,P)
    for name,cs in(('전체',(-3,3,6)),('줄이기',(-3,)),('늘이기',(3,6)),('+3',(3,)),('+6',(6,)),('원본',(0,))):
        q=[r for r in G if r['cm'] in cs]
        print(name,len(q),'① 평균',round(st.mean(r['err'] for r in q),3),'최대',max(r['err'] for r in q),'(도구만',round(st.mean(r['tool_err'] for r in q),3),') ③',sum(int(r['face_px'])>0 or int(r['hand_px'])>0 for r in q),'④',sum(int(r['broken']) for r in q),'경계도 깨짐으로',sum(int(r['broken']) or r['borderline'] for r in q))
    for lab in('final','tool_A'):
        ok=[p for p in P if (lambda d:d[-3]<d[0]<d[3]<d[6])({r['cm']:r[lab] for r in G if r['photo']==p})]; print('② 순서',lab,len(ok),'/',len(P),'틀림',sorted(set(P)-set(ok)))
