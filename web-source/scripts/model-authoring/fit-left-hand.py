"""Fit authored curved left-hand finger chains to the A-string teaching examples."""
from pathlib import Path
import json,struct,math
import numpy as np
HERE=Path(__file__).resolve().parents[2]/'assets-src/webxr-hand';b=(HERE/'hand-left.glb').read_bytes();n=struct.unpack_from('<I',b,12)[0];j=json.loads(b[20:20+n]);binary=b[28+n:]
def arr(i):
 a=j['accessors'][i];q=j['bufferViews'][a['bufferView']];w={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']];return np.frombuffer(binary,dtype={5121:'u1',5123:'<u2',5126:'<f4'}[a['componentType']],count=a['count']*w,offset=q.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,w)
nodes={q['name']:np.array(q['translation']) for q in j['nodes'][:25]};wrist=nodes['wrist'];R0=np.array([[0,0,-1],[0,1,0],[1,0,0]]);S=.90;digits=['index','middle','ring','pinky'];rest={};lengths={};caps={}
for f in ['thumb']+digits:
 prefix='thumb-' if f=='thumb' else f+'-finger-';names=[prefix+k for k in (['metacarpal','phalanx-proximal','phalanx-distal','tip'] if f=='thumb' else ['phalanx-proximal','phalanx-intermediate','phalanx-distal','tip'])];rest[f]=np.array([R0@(nodes[k]-wrist)*S for k in names]);lengths[f]=np.linalg.norm(np.diff(rest[f],axis=0),axis=1)
 d=nodes[names[-1]]-nodes[names[-2]];d/=np.linalg.norm(d);ids=[i for i,q in enumerate(j['nodes'][:25]) if q['name'].startswith(f)];part=arr(0)[np.sum(arr(4)*np.isin(arr(3),ids),axis=1)>.6];caps[f]=float(np.max((part-nodes[names[-1]])@d))*S
def rot(a):
 x,y,z=np.deg2rad(a);cx,sx,cy,sy,cz,sz=np.cos(x),np.sin(x),np.cos(y),np.sin(y),np.cos(z),np.sin(z);return np.array([[cz,-sz,0],[sz,cz,0],[0,0,1]])@np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]])@np.array([[1,0,0],[0,cx,-sx],[0,sx,cx]])
def fk(x):
 R=rot(x[3:6]);out={};tips={}
 for n,f in enumerate(digits):
  spread,base,pip,dip=x[6+n*4:10+n*4];sp=math.radians(spread);p=x[:3]+R@rest[f][0];points=[p]
  for length,angle in zip(lengths[f],np.cumsum([base,pip,dip])):
   an=math.radians(angle);d=np.array([math.sin(sp)*math.cos(an),-math.cos(sp)*math.cos(an),-math.sin(an)]);p=p+R@d*length;points.append(p)
  out[f]=np.array(points);tips[f]=p+R@d*caps[f]
 p=x[:3]+R@rest['thumb'][0];points=[p]
 for i,length in enumerate(lengths['thumb']):
  az,el=np.deg2rad(x[22+2*i:24+2*i]);d=np.array([math.cos(el)*math.sin(az),-math.cos(el)*math.cos(az),math.sin(el)]);p=p+R@d*length;points.append(p)
 out['thumb']=np.array(points);tips['thumb']=p+R@d*caps['thumb'];return out,tips
initial=np.array([-.12,.24,-.055,-50,0,90]+[5,10,60,25]*4+[0,10,0,-20,0,-35],float)
lower=np.array([-.17,.19,-.11,-80,-30,60]+[-40,-12,8,3]*4+[-70,-80,-70,-80,-70,-80],float)
upper=np.array([-.06,.30,.02,-12,30,125]+[40,65,105,65]*4+[75,80,75,80,75,80],float)
def targets(position):return {**{f:np.array([.003,.328*(2**(-offset/12)),.026+(1-2**(-offset/12))*.021+.001]) for f,offset in zip(digits,[2,4,5,7] if position==1 else [5,7,9,10])},'thumb':np.array([-.023,.273-(.328*(1-2**(-5/12))-.328*(1-2**(-2/12))) if position==3 else .273,.002])}
def residual(x,t):
 p,v=fk(x);r=[]
 for f in digits+['thumb']:r.extend((v[f]-t[f])*1000)
 for i,f in enumerate(digits):
  spread,base,pip,dip=x[6+4*i:10+4*i];r.extend([(base-12)*.025,(pip-65)*.025,(dip-25)*.03,spread*.015]);r.append(max(0,.052-p[f][1,2])*150);r.append(max(0,p[f][0,0]+.025)*150)
 r.extend((x[:3]-initial[:3])*18);r.extend((x[3:6]-initial[3:6])*.018)
 thumb=p['thumb'];d=np.diff(thumb,axis=0);bend=math.degrees(math.acos(np.clip(np.dot(d[1],d[2])/np.linalg.norm(d[1])/np.linalg.norm(d[2]),-1,1)));r.append((bend-28)*.025);return np.array(r)
def solve(x,t,fixed=0):
 damp=.1;cost=np.dot(residual(x,t),residual(x,t))
 for it in range(260):
  r=residual(x,t);cols=[]
  for k in range(fixed,len(x)):
   step=1e-5 if k<3 else 1e-3;y=x.copy();y[k]+=step;cols.append((residual(y,t)-r)/step)
  J=np.array(cols).T;A=J.T@J;d=np.linalg.solve(A+damp*np.diag(np.maximum(np.diag(A),1e-5)),-J.T@r);candidate=x.copy();candidate[fixed:]=np.clip(x[fixed:]+d,lower[fixed:],upper[fixed:]);new=np.dot(residual(candidate,t),residual(candidate,t))
  if new<cost:x,cost=candidate,new;damp=max(1e-7,damp*.6)
  else:damp=min(1e7,damp*3)
  if np.linalg.norm(d)<1e-7:break
 return x,float(cost)
result={};x,cost=solve(initial.copy(),targets(1))
for position in [1,3]:
 if position==3:x=x.copy();x[1]-=.328*((1-2**(-5/12))-(1-2**(-2/12)));x,cost=solve(x,targets(3),6)
 p,v=fk(x);t=targets(position);result[position]={'parameters':x.tolist(),'frame':{'origin':x[:3].tolist(),'rotationDegrees':x[3:6].tolist()},'pose':{f:p[f].tolist() for f in p},'contactTargets':{f:t[f].tolist() for f in t},'tipErrorsMillimetres':{f:float(np.linalg.norm(v[f]-t[f])*1000) for f in t},'fitCost':cost,'tipCaps':caps}
(HERE/'left-position-fit.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({k:{'frame':v['frame'],'errorsMm':v['tipErrorsMillimetres'],'cost':v['fitCost']} for k,v in result.items()}))
