/* Export the actual app geometry and sampled joint transforms to editable glTF 2.0 binary. */
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createModel,VERSION} from '../dist/technique-models.mjs';

const out=process.argv[2];if(!out||!path.isAbsolute(out))throw Error('Pass an absolute output directory');fs.mkdirSync(out,{recursive:true});
function glb(model,position=1){
 const json={asset:{version:'2.0',generator:'Silvio skeletal teaching model exporter',copyright:'Hand mesh: WebXR Input Profiles assets, MIT, copyright 2019 Amazon. Silvio authored violin poses and object geometry. Three.js renderer: MIT.'},scene:0,scenes:[{nodes:[0]}],nodes:[],meshes:[],materials:[],accessors:[],bufferViews:[],buffers:[],animations:[],skins:[]};
 const chunks=[],nodeMap=new Map(),geometryMap=new Map(),materialMap=new Map(),skinned=[];let bytes=0;
 function accessor(array,type,componentType,bounds=false){
  const raw=Buffer.from(array.buffer,array.byteOffset,array.byteLength),padding=(4-bytes%4)%4;if(padding){chunks.push(Buffer.alloc(padding));bytes+=padding;}
  const view=json.bufferViews.push({buffer:0,byteOffset:bytes,byteLength:raw.length})-1;chunks.push(raw);bytes+=raw.length;
  const itemSize={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}[type],entry={bufferView:view,componentType,count:array.length/itemSize,type};
  if(bounds){entry.min=Array(itemSize).fill(Infinity);entry.max=Array(itemSize).fill(-Infinity);for(let i=0;i<array.length;i++){if(!Number.isFinite(array[i]))throw Error('Invalid vertex');entry.min[i%itemSize]=Math.min(entry.min[i%itemSize],array[i]);entry.max[i%itemSize]=Math.max(entry.max[i%itemSize],array[i]);}}
  return json.accessors.push(entry)-1;
 }
 function material(m){if(materialMap.has(m))return materialMap.get(m);const n=json.materials.push({name:m.name||'original_material_'+json.materials.length,pbrMetallicRoughness:{baseColorFactor:[m.color.r,m.color.g,m.color.b,m.opacity??1],metallicFactor:m.metalness??0,roughnessFactor:m.roughness??.6},...(m.transparent?{alphaMode:'BLEND'}:{}),doubleSided:false})-1;materialMap.set(m,n);return n;}
 function geometry(g,m){const key=g.uuid+':'+m.uuid;if(geometryMap.has(key))return geometryMap.get(key);const p=g.attributes.position,n=g.attributes.normal,attrs={POSITION:accessor(p.array,'VEC3',5126,true)};if(n)attrs.NORMAL=accessor(n.array,'VEC3',5126);if(g.attributes.skinIndex){const joints=g.attributes.skinIndex.array;attrs.JOINTS_0=accessor(joints,'VEC4',joints instanceof Uint8Array?5121:5123);attrs.WEIGHTS_0=accessor(g.attributes.skinWeight.array,'VEC4',5126);}const primitive={attributes:attrs,material:material(m),mode:4};if(g.index)primitive.indices=accessor(g.index.array,'SCALAR',g.index.array instanceof Uint32Array?5125:5123);const id=json.meshes.push({primitives:[primitive]})-1;geometryMap.set(key,id);return id;}
 function visit(object){const id=json.nodes.length;nodeMap.set(object,id);const n={name:object.name||'node_'+id,translation:object.position.toArray(),rotation:object.quaternion.toArray(),scale:object.scale.toArray()};if(Object.keys(object.userData||{}).length)n.extras=object.userData;if(object.isMesh)n.mesh=geometry(object.geometry,object.material);json.nodes.push(n);if(object.isSkinnedMesh)skinned.push({object,node:n});const children=object.children.filter(c=>c.visible!==false).map(visit);if(children.length)n.children=children;return id;}
 model.pose(model.root.userData.topic==='hold'?1:0,position,1);visit(model.root);for(const {object,node}of skinned){const matrices=new Float32Array(object.skeleton.boneInverses.flatMap(m=>m.toArray()));node.skin=json.skins.push({name:object.name+'_skeleton',joints:object.skeleton.bones.map(b=>nodeMap.get(b)),inverseBindMatrices:accessor(matrices,'MAT4',5126)})-1;
  // glTF skin vertices use joint world transforms. Keep the skin at scene root;
  // the animated joint hierarchy retains the bow and instrument transforms.
  const id=nodeMap.get(object);for(const parent of json.nodes)if(parent.children){parent.children=parent.children.filter(child=>child!==id);if(!parent.children.length)delete parent.children;}json.scenes[0].nodes.push(id);delete node.translation;delete node.rotation;delete node.scale;
 }if(!json.skins.length)delete json.skins;
 const moving=model.root.userData.topic==='shoulder'?['shoulder_rest']:model.root.userData.topic==='rosin'?['rosin']:model.root.userData.topic==='stroke'?['bow_root','upper_arm','forearm','elbow']:model.root.userData.topic==='hold'?['right_hand']:model.root.userData.topic==='bow'?['bow_root']:['left_finger_1'];
 const times=Float32Array.from({length:33},(_,i)=>i/4),samplers=[],channels=[];
 model.root.traverse(o=>{if(o.isBone||o.name.endsWith('_nail')||o.name.endsWith('_fabric_cuff'))moving.push(o.name);});
 for(const name of new Set(moving)){const object=model.root.getObjectByName(name);if(!object||!nodeMap.has(object))continue;const tracks={translation:[],rotation:[],scale:[]};for(let i=0;i<33;i++){model.pose(i/32,position,1);tracks.translation.push(...object.position.toArray());tracks.rotation.push(...object.quaternion.toArray());tracks.scale.push(...object.scale.toArray());}
  for(const [property,values]of Object.entries(tracks)){const sampler=samplers.push({input:accessor(times,'SCALAR',5126,true),output:accessor(new Float32Array(values),property==='rotation'?'VEC4':'VEC3',5126),interpolation:'LINEAR'})-1;channels.push({sampler,target:{node:nodeMap.get(object),path:property}});}
 }
 if(channels.length)json.animations.push({name:'Original_slow_teaching_motion',samplers,channels});
 const binary=Buffer.concat(chunks),binPad=Buffer.alloc((4-binary.length%4)%4),bin=Buffer.concat([binary,binPad]);json.buffers=[{byteLength:binary.length}];const text=Buffer.from(JSON.stringify(json)),jsonPad=Buffer.alloc((4-text.length%4)%4,0x20),textBytes=Buffer.concat([text,jsonPad]);
 const header=Buffer.alloc(12),jh=Buffer.alloc(8),bh=Buffer.alloc(8);header.writeUInt32LE(0x46546c67);header.writeUInt32LE(2,4);header.writeUInt32LE(28+textBytes.length+bin.length,8);jh.writeUInt32LE(textBytes.length);jh.writeUInt32LE(0x4e4f534a,4);bh.writeUInt32LE(bin.length);bh.writeUInt32LE(0x004e4942,4);return {bytes:Buffer.concat([header,jh,textBytes,bh,bin]),nodes:json.nodes.length,meshes:json.meshes.length,animations:json.animations.length};
}
const files=[];
for(const [name,topic,position]of [['bow-structure.glb','bow',1],['right-bow-hold.glb','hold',1],['bow-stroke.glb','stroke',1],['left-first-position.glb','positions',1],['left-third-position.glb','positions',3],['shoulder-rest.glb','shoulder',1],['rosin-in-wooden-tray.glb','rosin',1]]){
 const model=createModel(topic),exported=glb(model,position);fs.writeFileSync(path.join(out,name),exported.bytes);
 // Independent header/chunk checks, index bounds and exact binary layout.
 const bytes=fs.readFileSync(path.join(out,name));if(bytes.readUInt32LE(0)!==0x46546c67||bytes.readUInt32LE(4)!==2||bytes.readUInt32LE(8)!==bytes.length)throw Error('Invalid GLB');const jl=bytes.readUInt32LE(12),doc=JSON.parse(bytes.subarray(20,20+jl).toString()),bl=bytes.readUInt32LE(20+jl);if(28+jl+bl!==bytes.length||doc.asset.version!=='2.0')throw Error('Invalid GLB layout');
 for(const v of doc.bufferViews)if(v.byteOffset+v.byteLength>doc.buffers[0].byteLength)throw Error('Invalid buffer bounds');for(const c of doc.animations.flatMap(a=>a.channels))if(c.target.node>=doc.nodes.length)throw Error('Invalid animation target');
 files.push({path:name,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),nodes:exported.nodes,meshes:exported.meshes,animations:exported.animations,topic,position,validated:true});model.dispose();
}
fs.writeFileSync(path.join(out,'MODEL-MANIFEST.json'),JSON.stringify({version:VERSION,format:'glTF 2.0 binary',units:'approximate metres',objectGeometry:'Silvio authored',handMesh:'WebXR Input Profiles generic-hand, MIT',authoredPose:true,motionCapture:false,physicalValidation:false,source:'dist/technique-models.mjs',files},null,2)+'\n');console.log(JSON.stringify({models:files.length,bytes:files.reduce((n,f)=>n+f.bytes,0),validated:files.every(f=>f.validated)}));
