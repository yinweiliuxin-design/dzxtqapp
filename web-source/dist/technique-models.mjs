/* Original parametric teaching geometry. Metres are approximate; not a scan or a manufacturing drawing. */
import * as T from './vendor/three-r180/three.module.min.js';
import {createAnatomicalHand} from './hand-anatomy.mjs?v=20261227-v40-1';
export const VERSION='v35-anatomical-technique-1';
export const TOPICS=['bow','hold','stroke','positions','shoulder','rosin'];
export const FINGER_OFFSETS=Object.freeze({1:[2,4,5,7],3:[5,7,9,10]});
export function fingerDistance(semitones,length=.328){if(!Number.isFinite(semitones)||semitones<0||!Number.isFinite(length)||length<=0)throw Error('Invalid string distance');return length*(1-2**(-semitones/12));}
export function samplePose(topic,progress=0,position=1,finger=1){
 const p=Math.max(0,Math.min(1,Number.isFinite(progress)?progress:0)),down=p<=.5,u=down?p*2:2-p*2;
 const shift=topic==='positions'?(.5-.5*Math.cos(p*Math.PI*2)):0;
 finger=Number.isFinite(finger)?Math.max(1,Math.min(4,Math.round(finger))):1;const frame=FINGER_OFFSETS[position===3?3:1],offset=frame[finger-1];
 return {progress:p,down,stroke:u,contact:.10+.50*u,bowX:-.10-.50*u,shift,position:position===3?3:1,finger:Math.max(1,Math.min(4,finger)),semitones:offset,midi:69+offset,distance:fingerDistance(offset)};
}
const v=a=>new T.Vector3(...a),m=(color,roughness=.5,metalness=0)=>new T.MeshStandardMaterial({color,roughness,metalness});
function group(name,parent){const g=new T.Group();g.name=name;parent?.add(g);return g;}
function mesh(name,geometry,material,parent,pos){const o=new T.Mesh(geometry,material);o.name=name;if(pos)o.position.set(...pos);o.castShadow=true;o.receiveShadow=true;parent?.add(o);return o;}
function ellipsoid(name,point,radii,mat,parent){const o=mesh(name,new T.SphereGeometry(1,20,12),mat,parent,point);o.scale.set(...radii);return o;}
function segment(name,a,b,radius,mat,parent,endRadius=radius){const d=v(b).sub(v(a)),o=mesh(name,new T.CylinderGeometry(endRadius,radius,d.length(),12),mat,parent);o.position.copy(v(a).add(v(b)).multiplyScalar(.5));o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());return o;}
function tube(name,points,radius,mat,parent){return mesh(name,new T.TubeGeometry(new T.CatmullRomCurve3(points.map(v)),48,radius,8,false),mat,parent);}
const colors={wood:m('#743220',.28),darkWood:m('#46251d',.32),skin:m('#dca985',.64),skinJoint:m('#d7a07c',.68),nail:m('#f2ceba',.42),ebony:m('#202321',.3),silver:m('#b8c3c8',.26,.7),hair:m('#e8dfc3',.68),accent:m('#c54c35',.35),highlight:m('#bd633e',.56),gold:m('#b9924c',.38,.25),black:m('#171b18',.48)};
// A continuous swept surface keeps the knuckles soft, rather than joining balls and cylinders.
function swept(name,curve,radiusAt,mat,parent,from=0,to=1,steps=24,sides=12){
 const frames=curve.computeFrenetFrames(96,false),positions=[],normals=[],indices=[];
 for(let i=0;i<=steps;i++){const t=from+(to-from)*i/steps,p=curve.getPointAt(t),j=Math.min(96,Math.round(t*96)),r=radiusAt(t);
  for(let k=0;k<=sides;k++){const a=k/sides*Math.PI*2,n=frames.normals[j].clone().multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[j],Math.sin(a));positions.push(p.x+n.x*r,p.y+n.y*r,p.z+n.z*r);normals.push(n.x,n.y,n.z);}
 }
 for(let i=0;i<steps;i++)for(let k=0;k<sides;k++){const a=i*(sides+1)+k,b=a+sides+1;indices.push(a,a+1,b,b,a+1,b+1);}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));g.setIndex(indices);return mesh(name,g,mat,parent);
}
function shaped(name,shape,depth,mat,parent,position=[0,0,0],bevel=.001){return mesh(name,new T.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelSize:bevel,bevelThickness:bevel,bevelSegments:3,curveSegments:20,steps:1}),mat,parent,position);}
export const BOW_CONTACTS=Object.freeze({thumb:[.076,.029,-.001],index:[.119,.031,.005],middle:[.067,.018,.007],ring:[.047,.017,.007],pinky:[.027,.042,.001]});
export function createBow(){
 const root=group('bow_root'),stick=group('stick',root),frog=group('frog',root),hair=group('horsehair',root),screw=group('screw',root);
 const curve=new T.CatmullRomCurve3([[0,.039,0],[.18,.026,0],[.39,.014,0],[.58,.021,0],[.717,.034,0]].map(v));
 swept('cambered_pernambuco_stick',curve,t=>.0041-.0020*t,colors.wood,stick,0,1,96,12);
 const tip=new T.Shape();tip.moveTo(.710,.034);tip.bezierCurveTo(.725,.037,.734,.030,.738,.013);tip.lineTo(.739,.007);tip.lineTo(.721,.006);tip.bezierCurveTo(.722,.020,.716,.027,.710,.030);tip.closePath();
 shaped('bow_tip',tip,.007,colors.wood,stick,[0,0,-.0035],.0007);
 mesh('tip_plate',new T.BoxGeometry(.018,.0013,.0085),colors.hair,stick,[.730,.0057,0]);
 const frogShape=new T.Shape();frogShape.moveTo(.021,.034);frogShape.lineTo(.064,.031);frogShape.bezierCurveTo(.062,.023,.065,.019,.070,.018);frogShape.lineTo(.070,.007);frogShape.lineTo(.025,.007);frogShape.bezierCurveTo(.032,.016,.026,.026,.021,.034);frogShape.closePath();
 shaped('ebony_frog',frogShape,.012,colors.ebony,frog,[0,0,-.006],.0008);
 const ferrule=mesh('ferrule',new T.CylinderGeometry(.007,.007,.009,20,1,false,0,Math.PI),colors.silver,frog,[.067,.012,0]);ferrule.rotation.z=Math.PI/2;ferrule.rotation.y=Math.PI/2;
 mesh('pearl_slide',new T.BoxGeometry(.030,.001,.009),colors.hair,frog,[.039,.0058,0]);
 for(const z of [-.007,.007]){const eye=mesh('pearl_eye_'+z,new T.CylinderGeometry(.0035,.0035,.001,20),colors.hair,frog,[.039,.021,z]);eye.rotation.x=Math.PI/2;}
 const winding=segment('silver_winding',[.104,.031,0],[.149,.0275,0],.0045,colors.silver,stick);
 segment('leather_grip',[.081,.034,0],[.103,.031,0],.0052,colors.ebony,stick);
 for(let i=0;i<12;i++){const x=.105+i*.0035;const ring=mesh('winding_ring_'+i,new T.TorusGeometry(.0046,.00015,4,10),colors.darkWood,stick,[x,.031-(x-.104)*.08,0]);ring.rotation.y=Math.PI/2;}
 const adjust=segment('adjuster',[-.021,.036,0],[.003,.036,0],.0047,colors.silver,screw);segment('screw_thread',[-.003,.036,0],[.012,.036,0],.002,colors.black,screw);
 mesh('hair_ribbon',new T.BoxGeometry(.659,.0008,.009),colors.hair,hair,[.398,.006,0]);
 for(let i=0;i<7;i++)segment('hair_strand_'+i,[.069,.0054,-.004+i*.0013],[.727,.0054,-.004+i*.0013],.00011,colors.hair,hair);
 root.userData={original:true,approximateLengthMetres:.76,parts:['stick','frog','horsehair','screw'],units:'metres',taperedStick:true,contacts:BOW_CONTACTS};
 return {root,stick,frog,hair,screw};
}
export function createRightHand(){return createAnatomicalHand('right');}
export function createShoulderRest(){
 const root=group('shoulder_rest'),shell=group('curved_shell',root),foam=m('#30302d',.96),composite=m('#252e2e',.58),rubber=m('#3e4542',.91);
 const outline=new T.Shape();outline.moveTo(-.108,-.007);outline.bezierCurveTo(-.077,.039,.021,.041,.106,.002);outline.bezierCurveTo(.117,-.004,.113,-.023,.099,-.022);outline.bezierCurveTo(.020,.007,-.060,.002,-.094,-.028);outline.bezierCurveTo(-.108,-.037,-.121,-.021,-.108,-.007);outline.closePath();
 shaped('ergonomic_shell',outline,.005,composite,shell,[0,0,0],.0015);
 const pad=shaped('foam_pad',outline,.008,foam,root,[0,0,-.011],.002);pad.scale.set(1.005,1.02,1);
 for(const [i,x]of [-.093,.095].entries()){
  const foot=group('adjustable_foot_'+i,root),y=i?-.008:-.006;
  segment('height_post_'+i,[x,y,.005],[x,y,.046],.0022,colors.silver,foot);
  for(let n=0;n<7;n++){const ring=mesh('height_thread_'+i+'_'+n,new T.TorusGeometry(.0023,.00018,4,10),colors.silver,foot,[x,y,.016+n*.003]);}
  segment('foot_crossbar_'+i,[x,y-.018,.047],[x,y+.018,.047],.0045,rubber,foot);
  for(const side of [-1,1])tube('rubber_claw_'+i+'_'+side,[[x,y+side*.018,.047],[x-(i?1:-1)*.009,y+side*.018,.055],[x-(i?1:-1)*.012,y+side*.013,.060]],.0033,rubber,foot);
  mesh('adjustment_nut_'+i,new T.CylinderGeometry(.006,.006,.004,12),colors.black,foot,[x,y,.010]).rotation.x=Math.PI/2;
 }
 root.userData={original:true,units:'metres',type:'generic curved adjustable bridge shoulder rest',feet:2,rubberClaws:4,foam:true,approximateLengthMetres:.23,brandReplica:false};return {root};
}
export function createRosin(){
 const root=group('rosin'),wood=m('#b5804f',.46),cut=m('#d5ac73',.55),amber=m('#c1741c',.19);amber.transparent=true;amber.opacity=.90;
 mesh('wooden_tray_base',new T.BoxGeometry(.058,.040,.005),wood,root,[0,0,0]);
 for(const side of [-1,1])mesh('tray_side_'+side,new T.BoxGeometry(.006,.040,.013),wood,root,[side*.026,0,.007]);
 const shape=new T.Shape();shape.moveTo(-.020,-.014);shape.lineTo(.020,-.014);shape.quadraticCurveTo(.023,-.014,.023,-.011);shape.lineTo(.023,.011);shape.quadraticCurveTo(.023,.014,.020,.014);shape.lineTo(-.020,.014);shape.quadraticCurveTo(-.023,.014,-.023,.011);shape.lineTo(-.023,-.011);shape.quadraticCurveTo(-.023,-.014,-.020,-.014);
 shaped('amber_rosin_cake',shape,.014,amber,root,[0,0,.004],.0015);
 for(let i=0;i<4;i++)segment('rosin_use_mark_'+i,[-.015,-.007+i*.004,.020],[.015,-.007+i*.004,.020],.0001,cut,root);
 const lid=group('sliding_wood_lid',root);mesh('wood_lid',new T.BoxGeometry(.058,.040,.003),wood,lid,[0,0,0]);lid.position.set(.060,.019,-.001);lid.rotation.z=-.24;
 root.userData={original:true,units:'metres',type:'rectangular amber rosin cake in wooden tray',consumable:'rosin cake only; do not rub the wooden case on hair',approximateCakeMetres:[.046,.028,.016],brandReplica:false};return {root};
}
function violinShape(){
 const s=new T.Shape();s.moveTo(0,.13);
 s.bezierCurveTo(.105,.14,.125,.065,.080,.025);s.lineTo(.096,.012);s.bezierCurveTo(.04,.005,.042,-.075,.085,-.082);s.lineTo(.105,-.096);
 s.bezierCurveTo(.165,-.185,.106,-.27,0,-.27);s.bezierCurveTo(-.106,-.27,-.165,-.185,-.105,-.096);s.lineTo(-.085,-.082);s.bezierCurveTo(-.042,-.075,-.04,.005,-.096,.012);s.lineTo(-.080,.025);s.bezierCurveTo(-.125,.065,-.105,.14,0,.13);return s;
}
export function createViolin(instrument='acoustic'){
 const root=group(instrument+'_violin'),wood=m(instrument==='electric'?'#e7e5db':'#9e652f',.43),edge=m('#56301e',.36);
 const shape=violinShape();if(instrument==='electric'){
  const inner=new T.Path();inner.moveTo(0,.09);inner.bezierCurveTo(-.13,.07,-.018,-.01,-.04,-.10);inner.bezierCurveTo(-.12,-.24,.12,-.24,.04,-.10);inner.bezierCurveTo(.018,-.01,.13,.07,0,.09);shape.holes.push(inner);
 }
 const body=mesh('carved_body',new T.ExtrudeGeometry(shape,{depth:.025,bevelEnabled:true,bevelSize:.006,bevelThickness:.009,bevelSegments:4,curveSegments:18,steps:1}),wood,root,[0,0,-.024]);body.scale.set(.78,.89,1);
 if(instrument==='acoustic'){
  const points=shape.getSpacedPoints(128).map(p=>new T.Vector3(p.x*.96*.78,p.y*.98*.89,0.012));mesh('purfling',new T.TubeGeometry(new T.CatmullRomCurve3(points,true),128,.0007,4,true),edge,root);
  for(const side of [-1,1]){const holeMaterial=new T.MeshBasicMaterial({color:'#24150d'}),points=[[.060,.017],[.063,.006],[.054,-.016],[.046,-.040],[.052,-.062],[.061,-.085]].map(([x,y])=>[side*x*.78,y*.89,0]),hole=tube('f_hole_'+side,points,.0026,holeMaterial,root);hole.geometry.scale(1,1,.035);hole.position.z=.011;for(const [n,[x,y]]of [[.060,.017],[.061,-.085]].entries())ellipsoid('f_eye_'+side+'_'+n,[side*x*.78,y*.89,.011],[.004,.004,.00015],holeMaterial,root);}
 }
 const neck=mesh('maple_neck',new T.CylinderGeometry(.011,.014,.224,24),wood,root,[0,.235,-.002]);neck.scale.z=.68;
 const board=new T.Shape();board.moveTo(-.012,.332);board.lineTo(.012,.332);board.lineTo(.020,.066);board.lineTo(-.020,.066);board.closePath();shaped('ebony_fingerboard',board,.0065,colors.ebony,root,[0,0,.013],.0007);
 mesh('nut',new T.BoxGeometry(.028,.004,.006),colors.ebony,root,[0,.328,.023]);
 const pegBox=group('peg_box',root);for(const side of [-1,1])mesh('peg_box_wall_'+side,new T.BoxGeometry(.003,.068,.024),wood,pegBox,[side*.012,.372,-.001]);mesh('peg_box_back',new T.BoxGeometry(.025,.067,.003),wood,pegBox,[0,.372,-.012]);
 const scroll=mesh('scroll',new T.CylinderGeometry(.017,.019,.027,40),wood,root,[0,.418,-.001]);scroll.rotation.z=Math.PI/2;scroll.scale.z=.72;
 for(const side of [-1,1]){const points=Array.from({length:60},(_,i)=>{const t=i/59,a=t*Math.PI*3.8,r=.015*(1-t)+.0015;return [side*.0137,.418+r*Math.cos(a),-.001+r*.70*Math.sin(a)];});tube('carved_scroll_spiral_'+side,points,.00045,edge,root);}
 for(let i=0;i<4;i++){const side=i%2?1:-1,y=.353+i*.014;segment('peg_shaft_'+i,[0,y,0],[side*.041,y,0],.003,colors.ebony,root);ellipsoid('peg_'+i,[side*.042,y,0],[.006,.010,.005],colors.ebony,root);}
 const bridgeShape=new T.Shape();bridgeShape.moveTo(-.023,.015);bridgeShape.lineTo(-.020,.042);bridgeShape.quadraticCurveTo(0,.050,.020,.042);bridgeShape.lineTo(.023,.015);bridgeShape.lineTo(.013,.015);bridgeShape.lineTo(.011,.025);bridgeShape.quadraticCurveTo(0,.032,-.011,.025);bridgeShape.lineTo(-.013,.015);bridgeShape.closePath();for(const [x,y,r]of [[0,.038,.0032],[-.011,.033,.003],[.011,.033,.003]]){const hole=new T.Path();hole.absellipse(x,y,r,r*.8,0,Math.PI*2,true);bridgeShape.holes.push(hole);}const bridge=shaped('bridge',bridgeShape,.003,m('#d5bd84',.7),root,[0,0,0],.0003);bridge.rotation.x=Math.PI/2;
 const tail=mesh('tailpiece',new T.ConeGeometry(.019,.116,4),colors.ebony,root,[0,-.178,.022]);tail.rotation.z=Math.PI;tail.scale.z=.25;
 ellipsoid('chinrest',[-.061,-.223,.026],[.060,.033,.009],colors.ebony,root);
 const strings=[];for(let i=0;i<4;i++){const x=(i-1.5)*.006;strings.push(segment('string_'+['G','D','A','E'][i],[x,.328,.026],[x,0,.047],.0005,colors.silver,root));segment('afterlength_'+i,[x,-.043,.047],[x*.8,-.135,.028],.0004,colors.silver,root);}
 root.userData={instrument,strings:4,units:'metres',scaleLength:.328,original:true};return {root,strings};
}
export function createLeftHand(){return createAnatomicalHand('left');}
export function createModel(topic='hold',instrument='acoustic'){
 if(!TOPICS.includes(topic))throw Error('Unknown teaching model');
 const root=group('silvio_'+topic),bow=['bow','hold','stroke'].includes(topic)?createBow():null,right=['hold','stroke'].includes(topic)?createRightHand():null,violin=['stroke','positions'].includes(topic)?createViolin(instrument):null,left=topic==='positions'?createLeftHand():null,accessory=topic==='shoulder'?createShoulderRest():topic==='rosin'?createRosin():null;
 if(bow)root.add(bow.root);if(right)bow.root.add(right.root);if(violin)root.add(violin.root);if(left)root.add(left.root);if(accessory)root.add(accessory.root);
 let arm=null;if(topic==='stroke')right.root.userData.extendedSleeve=true;
 const targets=topic==='shoulder'?{center:[0,.007,.018],size:[.28,.12,.13]}:topic==='rosin'?{center:[.027,.005,.01],size:[.15,.10,.08]}:topic==='hold'?{center:[.078,.079,-.007],size:[.18,.175,.14]}:topic==='bow'?{center:[.36,.025,0],size:[.82,.12,.12]}:topic==='positions'?{center:[-.035,.258,.025],size:[.23,.25,.20]}:{center:[-.02,.07,.01],size:[1.12,.78,.30]};
 const focusMaterials=new Map();function focusMaterial(original){if(!focusMaterials.has(original)){const copy=original.clone();copy.emissive.set('#a54326');copy.emissiveIntensity=.18;focusMaterials.set(original,copy);}return focusMaterials.get(original);}if(topic==='positions'||topic==='stroke'){root.quaternion.setFromEuler(new T.Euler(-Math.PI*55/180,0,Math.PI/2,'XYZ'));targets.center=new T.Vector3(...targets.center).applyQuaternion(root.quaternion).toArray();targets.size=topic==='positions'?[.36,.23,.20]:[.78,.80,.42];}const originalMaterials=new Map();root.traverse(o=>{if(o.isMesh)originalMaterials.set(o,o.material);});let selected=topic==='bow'?'frog':'thumb';
 function highlight(name){selected=name;if(topic==='bow'){const target=name==='hair'?bow.hair:name==='frog'?bow.frog:name==='screw'?bow.screw:bow.stick;root.traverse(o=>{if(o.isMesh){const active=name==='none'?false:name==='tip'?['bow_tip','tip_plate'].includes(o.name):name==='stick'?o.parent===target:target?.getObjectById(o.id)===o;o.material=active?focusMaterial(originalMaterials.get(o)):originalMaterials.get(o);}});}right?.focus?.(name);for(const [finger,g]of Object.entries(right?.fingers||{}))g.traverse(o=>{if(o.userData.contact)o.visible=finger===name;else if(o.isMesh&&o.name.includes('phalanx'))o.material=finger===name?colors.highlight:colors.skin;});}
 function pose(progress=0,position=1,finger=1,explode=false){
  const p=samplePose(topic,progress,position,finger);
  if(bow){bow.frog.position.y=topic==='bow'&&explode?-.045:0;bow.hair.position.y=topic==='bow'&&explode?-.075:0;bow.screw.position.x=topic==='bow'&&explode?-.04:0;}
  // Keep finger pads fixed on the bow; the former hand-only rotation made them slide through it.
  if(topic==='hold'){bow.root.rotation.x=0;right.poseRight(p.progress);}if(topic==='stroke')right.poseRight(1,p.stroke);
  if(topic==='bow')bow.root.rotation.x=.08*Math.sin(progress*Math.PI*2);
  if(accessory)accessory.root.rotation.y=.18*Math.sin(p.progress*Math.PI*2);
  if(topic==='stroke'){bow.root.rotation.x=Math.PI/2;bow.root.position.set(p.bowX,.033,.041);}

  if(left){left.poseLeft(p.position,p.finger,p.progress);left.focus(['index','middle','ring','pinky'][p.finger-1]);}
  highlight(selected);return p;
 }
 root.userData={original:!['hold','stroke','positions'].includes(topic),authoredPose:true,version:VERSION,topic,referenceOnly:true,source:['hold','stroke','positions'].includes(topic)?'MIT WebXR hand mesh with Silvio authored violin poses':'Silvio authored object geometry',motionCapture:false,units:'metres'};pose(topic==='hold'?1:0);
 function dispose(){const owned=new Set();for(const hand of [right,left])hand?.root.traverse(o=>{if(o.geometry)owned.add(o.geometry);});const geometries=new Set();root.traverse(o=>{if(o.geometry&&!owned.has(o.geometry))geometries.add(o.geometry);});for(const g of geometries)g.dispose();for(const material of focusMaterials.values())material.dispose();right?.dispose?.();left?.dispose?.();}
 return {root,bow,right,violin,left,accessory,targets,pose,highlight,dispose};
}
export {T};
