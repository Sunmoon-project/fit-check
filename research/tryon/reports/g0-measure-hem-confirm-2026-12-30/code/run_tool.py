"""tools/hem-measure 의 measure.py 를 30장에 한 번 돌린다. HEM_MODELS, HEM_THREADS 필요. python run_tool.py 출력.csv"""
import json,os,sys,subprocess
O=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); R=os.path.dirname(O); T=f'{os.path.dirname(R)}/tools/hem-measure/code'
a=[f"{R}/{x['file']}:{x['cm_per_px']}" for x in json.load(open(f'{O}/picked.json',encoding='utf-8'))]
sys.exit(subprocess.call([sys.executable,'-B',f'{T}/measure.py',sys.argv[1],*a],cwd=O))
