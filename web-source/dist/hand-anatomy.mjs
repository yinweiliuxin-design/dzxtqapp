/* MIT-licensed continuous mesh with authored violin-specific FK poses. No sensor data. */
import * as T from './vendor/three-r180/three.module.min.js';
import {HAND_ASSETS,RIGHT_HOLD_FIT as FIT,RIGHT_STROKE_FIT as STROKE,LEFT_POSITION_FIT as LEFT} from './hand-anatomy-data.mjs?v=20261227-v40-1';
import {smoothHandGeometry} from './hand-subdivision.mjs?v=20261227-v40-1';
const v=a=>new T.Vector3(...a),rad=n=>n*Math.PI/180;
const S=.90,R0=new T.Matrix4().makeRotationY(-Math.PI/2),unit=new T.Vector3(1,1,1),cache=new Map();
const digits=['index','middle','ring','pinky'],prefix=f=>f==='thumb'?'thumb-':f+'-finger-';
function read(side){
 if(cache.has(side))return cache.get(side);
 const raw=Uint8Array.from(atob(HAND_ASSETS[side]),c=>c.charCodeAt(0)),view=new DataView(raw.buffer),len=view.getUint32(12,true),doc=JSON.parse(new TextDecoder().decode(raw.subarray(20,20+len))),start=28+len;
 function accessor(i){const a=doc.accessors[i],b=doc.bufferViews[a.bufferView],width={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}[a.type],Type={5121:Uint8Array,5123:Uint16Array,5126:Float32Array}[a.componentType];return new Type(raw.buffer,start+(b.byteOffset||0)+(a.byteOffset||0),a.count*width).slice();}
 const data={doc,accessor,nodes:doc.nodes.slice(0,25),names:new Map(doc.nodes.slice(0,25).map((n,i)=>[n.name,i]))};cache.set(side,data);return data;
}
function frame(degrees){return new T.Matrix4().makeRotationZ(rad(degrees[2])).multiply(new T.Matrix4().makeRotationY(rad(degrees[1]))).multiply(new T.Matrix4().makeRotationX(rad(degrees[0])));}
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
export function holdStage(progress){const p=Math.max(0,Math.min(1,Number.isFinite(progress)?progress:1));return p<=.12?0:p<=.42?1:p<=.68?2:p<=.92?3:4;}
export function createAnatomicalHand(side='right',options={}){
 const source=read(side),root=new T.Group();root.name=side+'_hand';
 const nodes=source.nodes,original=nodes.map(n=>v(n.translation)),wrist=original[source.names.get('wrist')],bind=source.accessor(6),bones=nodes.map((n,i)=>{const b=new T.Bone();b.name=side+'_'+n.name;b.position.copy(original[i]);b.quaternion.fromArray(n.rotation||[0,0,0,1]);root.add(b);return b;});
 if(!source.baseGeometry){const base=new T.BufferGeometry();for(const [name,index,size]of [['position',0,3],['normal',1,3],['uv',2,2],['skinIndex',3,4],['skinWeight',4,4]])base.setAttribute(name,new T.BufferAttribute(source.accessor(index),size));base.setIndex(new T.BufferAttribute(source.accessor(5),1));source.baseGeometry=base;source.smoothGeometry=smoothHandGeometry(base);}
 const geo=(options.raw?source.baseGeometry:source.smoothGeometry).clone();
 const skin=new T.MeshStandardMaterial({color:'#e1b59e',roughness:.73,metalness:0}),surface=new T.SkinnedMesh(geo,skin);surface.name='continuous_'+side+'_hand';surface.frustumCulled=false;surface.castShadow=true;surface.receiveShadow=true;
 const inverse=Array.from({length:25},(_,i)=>new T.Matrix4().fromArray(bind,i*16)),skeleton=new T.Skeleton(bones,inverse);surface.bind(skeleton,new T.Matrix4());root.add(surface);
 const nailMat=new T.MeshStandardMaterial({color:'#e4b5a4',roughness:.57}),contactMat=new T.MeshStandardMaterial({color:'#b43b53',roughness:.5});
 const fingers={},nails={},attachments={};const restSurface=new T.Mesh(geo,new T.MeshBasicMaterial({side:T.DoubleSide}));restSurface.updateMatrixWorld(true);
 for(const f of ['thumb',...digits]){const g=new T.Group();g.name=side+'_'+f+'_focus';g.userData.finger=f;root.add(g);const mark=new T.Mesh(new T.SphereGeometry(.0021,12,8),contactMat);mark.name=f+'_contact';mark.visible=false;g.add(mark);fingers[f]=g;
  const nail=new T.Mesh(new T.SphereGeometry(1,20,12),nailMat);nail.name=f+'_nail';nail.scale.set(f==='pinky'?.0030:.0037,f==='thumb'?.0051:.0047,.00045);root.add(nail);nails[f]=nail;
  const tip=original[source.names.get(prefix(f)+'tip')],distal=original[source.names.get(prefix(f)+'phalanx-distal')],direction=tip.clone().sub(distal).normalize(),cap=(side==='right'?FIT.tipCaps:LEFT[1].tipCaps)[f]/S,center=tip.clone().addScaledVector(direction,cap*.30),dorsal=new T.Vector3(side==='right'?1:-1,0,0),ray=new T.Raycaster(center.clone().addScaledVector(dorsal,.04),dorsal.clone().negate()),hit=ray.intersectObject(restSurface,false)[0];
  if(hit){const triangle=new T.Triangle(...[hit.face.a,hit.face.b,hit.face.c].map(i=>new T.Vector3().fromBufferAttribute(geo.attributes.position,i))),bc=triangle.getBarycoord(hit.point,new T.Vector3()),weights=new Map();[hit.face.a,hit.face.b,hit.face.c].forEach((index,c)=>{for(let k=0;k<4;k++){const joint=geo.attributes.skinIndex.array[index*4+k],weight=geo.attributes.skinWeight.array[index*4+k]*bc.getComponent(c);weights.set(joint,(weights.get(joint)||0)+weight);}});const normal=hit.face.normal.clone();if(normal.dot(dorsal)<0)normal.negate();attachments[f]={point:hit.point.clone(),normal,dir:direction,weights:[...weights].filter(([,w])=>w>1e-7)};}
 }
 restSurface.material.dispose();
 const clothMat=new T.MeshStandardMaterial({color:'#48494b',roughness:.96}),cuff=new T.Mesh(new T.CylinderGeometry(.023,.022,side==='left'?.14:.047,32,1,false),clothMat);cuff.name=side+'_fabric_cuff';root.add(cuff);let forearmPoint=new T.Vector3();
 let selected='thumb',last=null;
 const rest={},lengths={};
 for(const f of ['thumb',...digits]){const keys=f==='thumb'?['metacarpal','phalanx-proximal','phalanx-distal','tip']:['phalanx-proximal','phalanx-intermediate','phalanx-distal','tip'];const ids=keys.map(k=>source.names.get(prefix(f)+k));rest[f]={ids,points:ids.map(i=>original[i].clone().sub(wrist).applyMatrix4(R0).multiplyScalar(S))};lengths[f]=rest[f].points.slice(1).map((p,i)=>p.distanceTo(rest[f].points[i]));}
 function poseRight(progress=1,wristProgress=null){
  let angles=FIT.parameters;
  if(Number.isFinite(wristProgress)){
   const t=T.MathUtils.clamp(wristProgress,0,1),segment=t<=.5?0:1,a=STROKE.poses[segment],b=STROKE.poses[segment+1],weight=smooth(a.at,b.at,t);
   angles=a.parameters.map((n,i)=>T.MathUtils.lerp(n,b.parameters[i],weight));
  }
  const p=Math.max(0,Math.min(1,Number.isFinite(progress)?progress:1)),rotation=frame(angles.slice(3,6)),origin=v(angles.slice(0,3)),whole=rotation.clone().multiply(R0),wholeQ=new T.Quaternion().setFromRotationMatrix(whole),points={};
  for(let i=0;i<25;i++){bones[i].position.copy(original[i]).sub(wrist).applyMatrix4(whole).multiplyScalar(S).add(origin);bones[i].quaternion.copy(wholeQ).multiply(new T.Quaternion().fromArray(nodes[i].rotation));bones[i].scale.setScalar(S);}
  for(let n=0;n<4;n++){const f=digits[n],activation=f==='middle'?smooth(.12,.42,p):f==='pinky'?smooth(.65,.92,p):smooth(.38,.68,p),a=angles.slice(6+n*4,10+n*4),relax=[a[0]*.5,0,12,5],current=a.map((x,i)=>T.MathUtils.lerp(relax[i],x,activation));let at=rest[f].points[0].clone().applyMatrix4(rotation).add(origin),total=0;const path=[at.clone()];
   for(let i=0;i<3;i++){total+=current[i+1];const sp=rad(current[0]),flex=rad(total),d=new T.Vector3(Math.sin(sp)*Math.cos(flex),-Math.cos(sp)*Math.cos(flex),-Math.sin(flex)).applyMatrix4(rotation);at.addScaledVector(d,lengths[f][i]);path.push(at.clone());}points[f]=path;
  }
  const activation=smooth(.12,.42,p);let at=rest.thumb.points[0].clone().applyMatrix4(rotation).add(origin);points.thumb=[at.clone()];
  for(let i=0;i<3;i++){const az=rad(T.MathUtils.lerp([35,38,40][i],angles[22+i*2],activation)),el=rad(T.MathUtils.lerp([-5,-5,0][i],angles[23+i*2],activation)),d=new T.Vector3(Math.cos(el)*Math.sin(az),-Math.cos(el)*Math.cos(az),Math.sin(el)).applyMatrix4(rotation);at.addScaledVector(d,lengths.thumb[i]);points.thumb.push(at.clone());}
  cloth(origin,whole);applyPaths(points,wholeQ);last={progress:p,stage:holdStage(p),points};return last;
 }
 function cloth(origin,whole){const extended=side==='left'||root.userData.extendedSleeve;cuff.scale.y=side==='right'&&extended?3:1;const axis=new T.Vector3(0,1,0).transformDirection(whole);cuff.position.copy(origin).addScaledVector(axis,extended?.082:.025);cuff.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis);forearmPoint.copy(origin).addScaledVector(axis,.048);}
 function poseLeft(position=1,finger=1,progress=0){
  const fit=LEFT[position===3?3:1],angles=fit.parameters,rotation=frame(fit.frame.rotationDegrees),origin=v(fit.frame.origin),whole=rotation.clone().multiply(R0),wholeQ=new T.Quaternion().setFromRotationMatrix(whole),points={};
  for(let i=0;i<25;i++){bones[i].position.copy(original[i]).sub(wrist).applyMatrix4(whole).multiplyScalar(S).add(origin);bones[i].quaternion.copy(wholeQ).multiply(new T.Quaternion().fromArray(nodes[i].rotation));bones[i].scale.setScalar(S);}
  for(let n=0;n<4;n++){const f=digits[n],pressed=n+1===finger?(.5+.5*Math.cos(progress*Math.PI*2)):0,a=angles.slice(6+n*4,10+n*4);a[1]-=(1-pressed)*9;a[2]-=(1-pressed)*7;let at=rest[f].points[0].clone().applyMatrix4(rotation).add(origin),total=0;const path=[at.clone()];
   for(let i=0;i<3;i++){total+=a[i+1];const sp=rad(a[0]),flex=rad(total),d=new T.Vector3(Math.sin(sp)*Math.cos(flex),-Math.cos(sp)*Math.cos(flex),-Math.sin(flex)).applyMatrix4(rotation);at.addScaledVector(d,lengths[f][i]);path.push(at.clone());}points[f]=path;
  }
  let at=rest.thumb.points[0].clone().applyMatrix4(rotation).add(origin);points.thumb=[at.clone()];for(let i=0;i<3;i++){const az=rad(angles[22+i*2]),el=rad(angles[23+i*2]),d=new T.Vector3(Math.cos(el)*Math.sin(az),-Math.cos(el)*Math.cos(az),Math.sin(el)).applyMatrix4(rotation);at.addScaledVector(d,lengths.thumb[i]);points.thumb.push(at.clone());}
  cloth(origin,whole);applyPaths(points,wholeQ);last={position:position===3?3:1,finger,progress,points};return last;
 }
 function applyPaths(paths,wholeQ){
  for(const f of ['thumb',...digits]){const {ids}=rest[f],path=paths[f];
   for(let k=0;k<4;k++){const seg=Math.min(k,2),before=original[ids[seg+1]].clone().sub(original[ids[seg]]).normalize().applyQuaternion(wholeQ),after=path[seg+1].clone().sub(path[seg]).normalize(),delta=new T.Quaternion().setFromUnitVectors(before,after);bones[ids[k]].position.copy(path[k]);bones[ids[k]].quaternion.copy(delta).multiply(wholeQ).multiply(new T.Quaternion().fromArray(nodes[ids[k]].rotation));}
  }
  root.updateWorldMatrix(true,true);skeleton.update();const inverseRoot=root.matrixWorld.clone().invert(),caps=side==='right'?FIT.tipCaps:LEFT[1].tipCaps;
  for(const f of ['thumb',...digits]){const path=paths[f],dir=path[3].clone().sub(path[2]).normalize(),attachment=attachments[f];
   if(attachment){const point=new T.Vector3(),normal=new T.Vector3(),forward=new T.Vector3();for(const [i,weight]of attachment.weights){const transform=inverseRoot.clone().multiply(bones[i].matrixWorld).multiply(inverse[i]),normalMatrix=new T.Matrix3().getNormalMatrix(transform);point.addScaledVector(attachment.point.clone().applyMatrix4(transform),weight);normal.addScaledVector(attachment.normal.clone().applyMatrix3(normalMatrix),weight);forward.addScaledVector(attachment.dir.clone().transformDirection(transform),weight);}normal.normalize();forward.addScaledVector(normal,-forward.dot(normal)).normalize();const x=forward.clone().cross(normal).normalize(),basis=new T.Matrix4().makeBasis(x,forward,normal);nails[f].position.copy(point).addScaledVector(normal,.0002);nails[f].quaternion.setFromRotationMatrix(basis);}
   const tip=path[3].clone().addScaledVector(dir,caps[f]||.01);fingers[f].getObjectByName(f+'_contact').position.copy(tip);}
  focus(selected);
 }
 function focus(name){selected=name;for(const [f,g]of Object.entries(fingers))g.getObjectByName(f+'_contact').visible=f===name;}
 function dispose(){geo.dispose();skin.dispose();nailMat.dispose();contactMat.dispose();clothMat.dispose();root.traverse(o=>{if(o.geometry&&o.geometry!==geo)o.geometry.dispose();});skeleton.dispose();}
 root.userData={hand:side,fingers:5,continuousMesh:true,skinned:true,joints:25,meshLicense:'MIT',geometrySource:'WebXR Input Profiles generic-hand',poseAuthor:'Silvio',motionCapture:false,style:side==='right'?'adult relaxed bow hold example':'curved left-hand fingering example'};
 if(side==='right')poseRight(1);else poseLeft(1,1,0);return {root,surface,bones,skeleton,fingers,nails,rest,lengths,poseRight,poseLeft,focus,dispose,get pose(){return last;},get forearmPoint(){return forearmPoint.clone();}};
}
