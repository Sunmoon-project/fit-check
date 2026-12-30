"""python dump.py 저장폴더 i n 이름... : 목록의 그림에서 후보 자리를 뽑아 저장(n 개 중 i 번째 몫)"""
import sys, os, json, time, pickle
from cands import *
O=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); R=os.path.dirname(O)
if __name__=='__main__':
    d,i,n=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); os.makedirs(d,exist_ok=True); L={a['id']:a for a in json.load(open(f'{O}/lists.json',encoding='utf-8'))}; ids=sys.argv[4:][i::n]; c=Cands(os.environ.get('HEM_SAM','tiny'))
    for k in ids:
        t=time.time(); r=c(Image.open(f"{R}/{L[k]['file']}")); pickle.dump(r,open(f'{d}/{k}.pkl','wb')); print(k,round(time.time()-t,1),r and (r['sh'] and (round(r['sh'][0],2)),r['pn'] and round(r['pn'][0],2)),flush=True)
