import sys,glob,pickle,json,os
O=os.path.dirname(os.path.dirname(os.path.abspath(__file__))).replace('\\','/'); sys.path.insert(0,O+'/code'); from decide import decide
L={a['id']:a for a in json.load(open(O+'/lists.json',encoding='utf-8'))}
for p in sorted(glob.glob(sys.argv[1]+'/*.pkl')):
    k=os.path.basename(p)[:-4]; a=L[k]; r=pickle.load(open(p,'rb')); y,w,raw=decide(r,a['cm_per_px']); t=a['truth_y']; c=a['cm_per_px']
    print(k,a['group'][:8],a['file'].split('/')[-1][:18],'차이',None if y is None or not t else round((y-t)*c,2),w,{n:round(v-(t*c if t else raw.get('S',0)),1) for n,v in raw.items()})
