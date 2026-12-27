"""Author bounded FK poses on a licensed continuous hand mesh. No motion capture or AI training."""
from pathlib import Path
import json, struct, math
import numpy as np

HERE=Path(__file__).resolve().parents[2]/'assets-src/webxr-hand'
def read_hand(side):
 b=(HERE/f'hand-{side}.glb').read_bytes();n=struct.unpack_from('<I',b,12)[0];j=json.loads(b[20:20+n]);binary=b[28+n:]
 def arr(i):
  q=j['accessors'][i];v=j['bufferViews'][q['bufferView']];d={5121:'u1',5123:'<u2',5126:'<f4'}[q['componentType']];w={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[q['type']]
  return np.frombuffer(binary,dtype=d,count=q['count']*w,offset=v.get('byteOffset',0)+q.get('byteOffset',0)).reshape(-1,w)
 return j,arr

j,a=read_hand('right');nodes={n['name']:np.array(n['translation']) for n in j['nodes'][:25]};wrist=nodes['wrist'];S=.90
R0=np.array([[0,0,-1],[0,1,0],[1,0,0]])
def rot(x,y,z):
 x,y,z=np.deg2rad([x,y,z]);cx,sx,cy,sy,cz,sz=math.cos(x),math.sin(x),math.cos(y),math.sin(y),math.cos(z),math.sin(z)
 return np.array([[cz,-sz,0],[sz,cz,0],[0,0,1]])@np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]])@np.array([[1,0,0],[0,cx,-sx],[0,sx,cx]])
digits=['index','middle','ring','pinky'];prefix={f:f+'-finger-' for f in digits};prefix['thumb']='thumb-'
rest={};lengths={};caps={}
for f in ['thumb']+digits:
 names=[prefix[f]+n for n in (['metacarpal','phalanx-proximal','phalanx-distal','tip'] if f=='thumb' else ['phalanx-proximal','phalanx-intermediate','phalanx-distal','tip'])]
 rest[f]=np.array([R0@(nodes[n]-wrist)*S for n in names]);lengths[f]=np.linalg.norm(np.diff(rest[f],axis=0),axis=1)
 tip=nodes[names[-1]];direction=tip-nodes[names[-2]];direction/=np.linalg.norm(direction)
 ids=[i for i,n in enumerate(j['nodes'][:25]) if n['name'].startswith(f)];part=a(0)[np.sum(a(4)*np.isin(a(3),ids),axis=1)>.6];caps[f]=float(np.max((part-tip)@direction))*S

targets={'index':np.array([.121,.016,.013]),'middle':np.array([.073,.016,.015]),'ring':np.array([.050,.017,.014]),'pinky':np.array([.027,.044,.001]),'thumb':np.array([.076,.025,-.003])}
initial=np.array([.037,.145,-.039,-35,0,-22]+[0,-8,55,22]*4+[28,-42,30,12,60,5],float)
patch_file=HERE/'right-contact-patches.json';patches=json.loads(patch_file.read_text()) if patch_file.exists() else None
patch_terms={};bone_paths={}
for f in ['thumb']+digits:
 names=[prefix[f]+n for n in (['metacarpal','phalanx-proximal','phalanx-distal','tip'] if f=='thumb' else ['phalanx-proximal','phalanx-intermediate','phalanx-distal','tip'])]
 ids=[next(i for i,q in enumerate(j['nodes'][:25]) if q['name']==name) for name in names]
 for k,i in enumerate(ids):bone_paths[i]=(f,k,ids)
if patches:
 for f,record in patches.items():
  terms={}
  for index,bc in zip(record['vertexIndices'],record['barycentric']):
   for bone,weight in zip(a(3)[index],a(4)[index]):
    weight=float(weight*bc);bone=int(bone)
    if weight<=1e-8:continue
    if bone not in terms:terms[bone]=[0,np.zeros(3)]
    terms[bone][0]+=weight;terms[bone][1]+=weight*(a(0)[index]-np.array(j['nodes'][bone]['translation']))*S
  patch_terms[f]=terms
lo=np.array([.012,.10,-.085,-62,-25,-40]+[-22,-20,8,3]*4+[-60,-75,-60,-50,-75,-60],float)
hi=np.array([.070,.18,.030,-12,25,-5]+[32,60,100,65]*4+[70,65,70,60,70,70],float)
def pose(x):
 R=rot(*x[3:6]);o=x[:3];out={};visible={}
 for n,f in enumerate(digits):
  spread,base,pip,dip=x[6+n*4:10+n*4];p=o+R@rest[f][0];pts=[p];angles=np.cumsum([base,pip,dip]);sp=math.radians(spread)
  for L,angle in zip(lengths[f],angles):
   an=math.radians(angle);d=np.array([math.sin(sp)*math.cos(an),-math.cos(sp)*math.cos(an),-math.sin(an)]);p=p+R@d*L;pts.append(p)
  out[f]=np.array(pts);visible[f]=p+R@d*caps[f]
 # The thumb has its own opposing plane. Segment lengths remain those of the mesh.
 p=o+R@rest['thumb'][0];pts=[p]
 for i,L in enumerate(lengths['thumb']):
  az,el=np.deg2rad(x[22+2*i:24+2*i]);d=np.array([math.cos(el)*math.sin(az),-math.cos(el)*math.cos(az),math.sin(el)]);p=p+R@d*L;pts.append(p)
 out['thumb']=np.array(pts);visible['thumb']=p+R@d*caps['thumb']
 return R,o,out,visible
def residual(x):
 R,o,p,v=pose(x);r=[]
 for f in digits+['thumb']:r.extend((v[f]-targets[f])*(110 if patches else 1000))
 if patches:
  Rall=R@R0;transforms={}
  for terms in patch_terms.values():
   for bone in terms:
    if bone in transforms:continue
    if bone in bone_paths:
     f,k,ids=bone_paths[bone];seg=min(k,2);before=Rall@(np.array(j['nodes'][ids[seg+1]]['translation'])-np.array(j['nodes'][ids[seg]]['translation']));before/=np.linalg.norm(before);after=p[f][seg+1]-p[f][seg];after/=np.linalg.norm(after);cross=np.cross(before,after);c=np.dot(before,after);K=np.array([[0,-cross[2],cross[1]],[cross[2],0,-cross[0]],[-cross[1],cross[0],0]]);delta=np.eye(3)+K+K@K/(1+c);transforms[bone]=(p[f][k],delta@Rall)
    else:transforms[bone]=(o+Rall@(np.array(j['nodes'][bone]['translation'])-wrist)*S,Rall)
  for f,terms in patch_terms.items():
   point=sum((weight*transforms[bone][0]+transforms[bone][1]@offset for bone,(weight,offset) in terms.items()),np.zeros(3));r.extend((point-np.array(patches[f]['target']))*1000)
 # Index pad beside winding, rather than pinching only with the fingertip.
 r.extend((p['index'][2]-np.array([.119,.035,.013]))*(50 if patches else 280))
 # Moderate curves; the small finger stays rounded rather than lying straight.
 for n,f in enumerate(digits):
  spread,base,pip,dip=x[6+n*4:10+n*4];r.extend([(base+5)*.022,(pip-(75 if f=='pinky' else 55))*.025,(dip-23)*.025,spread*.018])
 r.extend((x[:3]-initial[:3])*30);r.extend((x[3:6]-initial[3:6])*.025)
 # Keep the thumb bent, but do not force one universal angle.
 thumb=p['thumb'];d=np.diff(thumb,axis=0);bend=math.degrees(math.acos(np.clip(np.dot(d[1],d[2])/np.linalg.norm(d[1])/np.linalg.norm(d[2]),-1,1)));r.append((bend-35)*.035)
 return np.array(r)

def solve(x,fixed=0):
 damping=.1;cost=float(np.dot(residual(x),residual(x)))
 for it in range(220):
  r=residual(x);cols=[]
  for k in range(fixed,len(x)):
   step=1e-5 if k<3 else 1e-3;y=x.copy();y[k]+=step;cols.append((residual(y)-r)/step)
  J=np.array(cols).T;A=J.T@J;d=np.linalg.solve(A+damping*np.diag(np.maximum(np.diag(A),1e-5)), -J.T@r);candidate=x.copy();candidate[fixed:]=np.clip(x[fixed:]+d,lo[fixed:],hi[fixed:]);new=float(np.dot(residual(candidate),residual(candidate)))
  if new<cost:x,cost=candidate,new;damping=max(1e-7,damping*.6)
  else:damping=min(1e7,damping*3)
  if np.linalg.norm(d)<1e-7:break
 return x,cost

start=np.array(json.loads((HERE/'right-hold-fit.json').read_text())['parameters']) if patches and (HERE/'right-hold-fit.json').exists() else initial.copy()
best=solve(start);x,cost=best;R,o,p,v=pose(x)
result={'scale':S,'source':'MIT WebXR generic hand','motionCapture':False,'frame':{'origin':o.tolist(),'rotationDegrees':x[3:6].tolist()},'parameters':x.tolist(),'pose':{f:p[f].tolist() for f in p},'visibleTips':{f:v[f].tolist() for f in v},'contactTargets':{f:targets[f].tolist() for f in targets},'lengths':{f:lengths[f].tolist() for f in lengths},'tipCaps':caps,'fitCost':cost,'tipErrorsMillimetres':{f:float(np.linalg.norm(v[f]-targets[f])*1000) for f in targets},'contactPatchesFitted':bool(patches),'precisionMeaning':'Internal geometric constraints only, not measured human or pedagogical accuracy'}
(HERE/'right-hold-fit.json').write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps({'cost':cost,'errorsMm':result['tipErrorsMillimetres'],'frame':result['frame'],'angles':x[6:].tolist()}))

# Small authored wrist follow-through, with the same surface contacts fitted again.
base=x.copy();stroke=[]
for at,rz,rx,dx,dy in [(0,2,1,-.0005,.0007),(.5,0,0,0,0),(1,-2,-1,.0005,-.0007)]:
 candidate=base.copy();candidate[0]+=dx;candidate[1]+=dy;candidate[3]+=rx;candidate[5]+=rz;fitted,score=solve(candidate,6);stroke.append({'at':at,'parameters':fitted.tolist(),'fitCost':score})
(HERE/'right-stroke-fit.json').write_text(json.dumps({'motionCapture':False,'meaning':'Authored small wrist follow-through with retained bow contacts; not measured human motion','poses':stroke},indent=2)+'\n')
print(json.dumps({'wristKeyPoses':len(stroke)}))
