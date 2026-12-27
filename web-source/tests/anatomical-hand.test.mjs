import test from 'node:test';
import assert from 'node:assert/strict';
import {createModel,createRightHand,createLeftHand,T,fingerDistance,FINGER_OFFSETS,BOW_CONTACTS} from '../dist/technique-models.mjs';

function surfaceDistance(hand,point){const g=hand.surface.geometry,vertices=Array.from({length:g.attributes.position.count},(_,i)=>hand.surface.getVertexPosition(i,new T.Vector3()));let nearest=Infinity;for(let k=0;k<g.index.count;k+=3){const tri=new T.Triangle(vertices[g.index.getX(k)],vertices[g.index.getX(k+1)],vertices[g.index.getX(k+2)]);nearest=Math.min(nearest,tri.closestPointToPoint(point,new T.Vector3()).distanceTo(point));}return nearest;}

test('hands use one continuous licensed skin with normalized weights and 25 joints',()=>{
 for(const h of [createRightHand(),createLeftHand()]){assert(h.surface.isSkinnedMesh);assert.equal(h.bones.length,25);assert.equal(h.root.userData.meshLicense,'MIT');assert.equal(Object.keys(h.fingers).length,5);assert(h.surface.geometry.attributes.position.count>2000);const weights=h.surface.geometry.attributes.skinWeight;for(let i=0;i<weights.count;i++){const total=[0,1,2,3].reduce((n,k)=>n+weights.array[i*4+k],0);assert(Math.abs(total-1)<1e-6);}h.dispose();}
});
test('forming the grip changes joint directions without stretching finger bones',()=>{
 const h=createRightHand();for(let i=0;i<=20;i++){h.poseRight(i/20);for(const [finger,points]of Object.entries(h.pose.points))for(let k=0;k<3;k++)assert(Math.abs(points[k].distanceTo(points[k+1])-h.lengths[finger][k])<1e-8);}h.dispose();
});
test('the completed right hand meets all five physical bow contact regions',()=>{
 const h=createRightHand();h.poseRight(1);for(const [finger,point]of Object.entries(BOW_CONTACTS)){const distance=surfaceDistance(h,new T.Vector3(...point));assert(distance<.003,finger+' floats '+(distance*1000).toFixed(2)+' mm from contact');}h.dispose();
});
test('pressed fingers reach the A string in both teaching positions',()=>{
 const h=createLeftHand();for(const position of [1,3])for(let finger=1;finger<=4;finger++){h.poseLeft(position,finger,0);const semitones=FINGER_OFFSETS[position][finger-1],y=.328-fingerDistance(semitones),point=new T.Vector3(.003,y,.026+(1-y/.328)*.021),distance=surfaceDistance(h,point);assert(distance<.003,'finger '+finger+' in position '+position+' misses string by '+distance*1000+' mm');}h.dispose();
});
test('authored wrist follow-through changes the wrist while all five bow contacts stay connected',()=>{
 const h=createRightHand();h.poseRight(1,0);const start=h.bones[0].position.clone();
 for(let i=0;i<=16;i++){h.poseRight(1,i/16);for(const [finger,point]of Object.entries(BOW_CONTACTS)){const distance=surfaceDistance(h,new T.Vector3(...point));assert(distance<.003,finger+' wrist contact misses by '+distance*1000+' mm');}}
 assert(h.bones[0].position.distanceTo(start)>.001);h.dispose();
});
test('changing position carries the wrist and supporting thumb by the same distance',()=>{
 const h=createLeftHand();h.poseLeft(1,1,0);const wrist=h.bones.find(b=>b.name==='left_wrist').position.clone(),thumb=h.pose.points.thumb[0].clone();h.poseLeft(3,1,0);const delta=fingerDistance(5)-fingerDistance(2);assert(Math.abs(wrist.y-h.bones.find(b=>b.name==='left_wrist').position.y-delta)<1e-8);assert(Math.abs(thumb.y-h.pose.points.thumb[0].y-delta)<1e-8);h.dispose();
});
test('stroke presents the broad hair plane to the violin and keeps contact on the strings',()=>{
 const m=createModel('stroke');for(let i=0;i<=12;i++){const p=m.pose(i/12);m.root.updateMatrixWorld(true);const contact=m.bow.root.localToWorld(new T.Vector3(p.contact,.006,0)),expected=m.root.localToWorld(new T.Vector3(0,.033,.047));assert(contact.distanceTo(expected)<1e-8);const hairNormal=new T.Vector3(0,1,0).transformDirection(m.bow.root.matrixWorld),plateNormal=new T.Vector3(0,0,1).transformDirection(m.violin.root.matrixWorld);assert(hairNormal.dot(plateNormal)>.9999);}m.dispose();
});
test('inspecting one finger keeps the full hand visible and its skin material stable',()=>{
 const m=createModel('hold'),material=m.right.surface.material;for(const selected of ['thumb','index','middle','ring','pinky']){m.highlight(selected);assert(m.right.surface.visible);assert.equal(m.right.surface.material,material);for(const [name,g]of Object.entries(m.right.fingers)){assert(g.visible);assert.equal(g.getObjectByName(name+'_contact').visible,name===selected);}}m.dispose();
});
test('six model scenes stay finite and dispose each live geometry exactly once',()=>{
 for(const topic of ['bow','hold','stroke','positions','shoulder','rosin']){const m=createModel(topic);for(let i=0;i<=8;i++){m.pose(i/8,i%2?3:1,1+i%4,true);m.root.updateMatrixWorld(true);m.root.traverse(o=>assert(o.matrixWorld.elements.every(Number.isFinite)));}const geometries=new Set();m.root.traverse(o=>{if(o.geometry)geometries.add(o.geometry)});let freed=0;for(const g of geometries)g.addEventListener('dispose',()=>freed++);m.dispose();assert.equal(freed,geometries.size);}assert.throws(()=>createModel('unknown'));
});
