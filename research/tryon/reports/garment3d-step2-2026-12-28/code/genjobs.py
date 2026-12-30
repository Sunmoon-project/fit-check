G={'A':dict(length=70,sleeve=22),'B':dict(chest=60,shoulder=52,neck=19.5,armhole=27,bicep=46,cuff=42,length=72,sleeve=24)}
Z={'base':(0,0),'Lm3':(-3,0),'Lp3':(3,0),'Lp6':(6,0),'Sm3':(0,-3),'Sp3':(0,3)}
PA={'A':'p1','B':'p2'};COL={'A':'0.10,0.20,0.42','B':'0.42,0.36,0.27'}
def item(p,g,z):
    n=f'{p}{g}_{z}';o='out\\s2r\\';d=dict(G[g]);d['length']+=Z[z][0];d['sleeve']+=Z[z][1];pt=f'{o}pat_{g}_{z}.npz';b=f'{o}body_{p}.npz';c=f"color={COL[g]}"
    return [f"pat_{g}_{z}|{{R}}\\{pt}|python|code\\pattern.py {pt} "+' '.join(f'{k}={v}' for k,v in d.items()),
     f"r2sim_{n}|{{R}}\\{o}{n}.json|blender|-b -t 7 --python-exit-code 1 -P code\\sim.py -- {b} {PA[g]} {pt} {o}{n}",
     f"r2front_{n}|{{R}}\\{o}{n}_front.png|blender|-b -t 7 --python-exit-code 1 -P code\\render.py -- {b} {PA[g]} {o}{n}.npz {{R}}\\{o}{n}_front.png view=front {c}",
     f"r2mask_{n}|{{R}}\\{o}{n}_truth.json|blender|-b -t 7 --python-exit-code 1 -P code\\render.py -- {b} {PA[g]} {o}{n}.npz {{R}}\\{o}{n}_mask.png view=front mask=1 truth={pt}"]
body={'p1':"body_p1|{R}\\out\\s2r\\body_p1.npz|python|code\\body.py out\\s2r\\body_p1.npz height=174 gender=0",'p2':"body_p2|{R}\\out\\s2r\\body_p2.npz|python|code\\body.py out\\s2r\\body_p2.npz height=160 gender=1 weight=0.4"}
def meas(tag,cs): return f"measure_{tag}|{{R}}\\out\\none|python|code\\measure.py out\\s2r {' '.join(cs)}"
def sheet(tag,ns,cols,sc): return f"sheet_{tag}|{{R}}\\out\\s2r\\sheet_{tag}.jpg|python|code\\sheet.py out\\s2r\\sheet_{tag}.jpg {cols} {sc} "+' '.join(f'out\\s2r\\{n}_front.png' for n in ns)
w=lambda f,L: open('code/'+f,'w').write('\n'.join(L)+'\n')
L=[body['p1']]
for z in('Lm3','base','Lp3','Lp6'): L+=item('p1','A',z)
w('s2_gate.txt',L+[meas('gate',['p1A']),sheet('gate',[f'p1A_{z}' for z in('Lm3','base','Lp3','Lp6')],4,.6)])
L=[body['p2']]
for c in('p2A','p1B','p2B'): L+=item(c[:2],c[2],'base')
w('s2_bases.txt',L+[sheet('bases',['p2A_base','p1B_base','p2B_base'],3,.7),meas('bases',['p1A','p2A','p1B','p2B'])])
L=[];al=[]
for c in('p1A','p2A','p1B','p2B'):
    for z in('Lm3','base','Lp3','Lp6','Sm3','Sp3'): L+=item(c[:2],c[2],z);al.append(f'{c}_{z}')
w('s2_rest.txt',L+[meas('all',['p1A','p2A','p1B','p2B']),sheet('all',al,6,.45)])

L=[body['p1']]
for z in('Sm3','Sp3','base'): L+=item('p1','A',z)
w('r2_sleeve.txt',L+[meas('sleeve',['p1A']),sheet('sleeve',[f'p1A_{z}' for z in('Sm3','base','Sp3')],3,.7)])
Zs=('Lm3','base','Lp3','Lp6','Sm3','Sp3')
L=[body['p1'],body['p2']]
for z in Zs: L+=item('p1','A',z)
L+=[meas('p1A',['p1A']),sheet('p1A',[f'p1A_{z}' for z in Zs],3,.7)]
for z in ('base','Lm3','Lp3','Lp6','Sm3','Sp3'):
    for c in('p2A','p1B','p2B'): L+=item(c[:2],c[2],z)
w('r2_all.txt',L+[meas('all',['p1A','p2A','p1B','p2B']),sheet('all',al,6,.45)])
