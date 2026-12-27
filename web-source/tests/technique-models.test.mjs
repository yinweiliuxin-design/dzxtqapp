import test from 'node:test';
import assert from 'node:assert/strict';
import {createModel,createBow,createRightHand,createViolin,createShoulderRest,createRosin,T,samplePose,fingerDistance,FINGER_OFFSETS} from '../dist/technique-models.mjs';

test('down and up bows move the contact along the hair while keeping world contact fixed',()=>{
 const a=samplePose('stroke',0),b=samplePose('stroke',.25),c=samplePose('stroke',.5),d=samplePose('stroke',.75);
 assert(a.down&&b.down&&!d.down);assert(a.contact<b.contact&&b.contact<c.contact);assert.equal(b.contact,d.contact);
 for(let i=0;i<=100;i++){const p=samplePose('stroke',i/100);assert(Math.abs(p.bowX+p.contact)<1e-10);assert(p.contact>=.1&&p.contact<=.6);}
});
test('A-string D-major first and third position examples map to the intended pitches',()=>{
 assert.deepEqual(FINGER_OFFSETS[1],[2,4,5,7]);assert.deepEqual(FINGER_OFFSETS[3],[5,7,9,10]);
 assert.equal(samplePose('positions',0,1,1).midi,71);assert.equal(samplePose('positions',0,3,1).midi,74);assert.equal(samplePose('positions',0,3,3).midi,78);
 assert(fingerDistance(3)-fingerDistance(2)>fingerDistance(10)-fingerDistance(9));assert.equal(fingerDistance(0),0);
 assert.throws(()=>fingerDistance(NaN));assert.throws(()=>fingerDistance(-1));assert.throws(()=>fingerDistance(2,0));
});
test('nonfinite controls cannot generate a NaN pose or out-of-range finger',()=>{
 for(const value of [NaN,Infinity,-Infinity,0,-10,99,2.8]){const p=samplePose('positions',value,1,value);assert(Number.isFinite(p.distance));assert(p.finger>=1&&p.finger<=4&&Number.isInteger(p.finger));}
});
test('bow has independent cambered stick, hair ribbon, frog and adjuster geometry',()=>{
 const b=createBow();assert.equal(b.root.children.length,4);assert(b.stick.getObjectByName('cambered_pernambuco_stick'));assert(b.hair.getObjectByName('hair_ribbon'));assert(b.frog.getObjectByName('ebony_frog'));assert(b.screw.getObjectByName('adjuster'));
 assert(b.hair.getObjectByName('hair_ribbon').geometry.parameters.width>.6);assert.equal(b.root.userData.units,'metres');
});

test('both violin styles preserve four strings and a 328 mm nominal nut-to-bridge span',()=>{
 for(const type of ['acoustic','electric']){const v=createViolin(type);assert.equal(v.strings.length,4);assert.equal(v.root.userData.scaleLength,.328);assert.equal(v.root.getObjectByName('bridge').position.y,0);assert.equal(v.root.getObjectByName('nut').position.y,.328);}
});






test('shoulder rest and rosin expose distinct functional parts rather than generic blocks',()=>{
 const shoulder=createShoulderRest().root;assert(shoulder.getObjectByName('foam_pad'));assert(shoulder.getObjectByName('ergonomic_shell'));
 for(let i=0;i<2;i++){assert(shoulder.getObjectByName('height_post_'+i));for(const side of [-1,1])assert(shoulder.getObjectByName('rubber_claw_'+i+'_'+side));}
 const rosin=createRosin().root;assert(rosin.getObjectByName('amber_rosin_cake'));assert(rosin.getObjectByName('wooden_tray_base'));assert(rosin.getObjectByName('sliding_wood_lid'));assert.equal(rosin.userData.brandReplica,false);
 for(const topic of ['shoulder','rosin']){const model=createModel(topic);for(const p of [0,.25,.5,.75,1]){model.pose(p);model.root.updateMatrixWorld(true);model.root.traverse(o=>assert(o.matrixWorld.elements.every(Number.isFinite)));}model.dispose();}
});

