import fs from 'node:fs';import path from 'node:path';import {pathToFileURL} from 'node:url';
const source=process.argv[2],{createAnatomicalHand}=await import(pathToFileURL(path.join(source,'dist/hand-anatomy.mjs'))),T=await import(pathToFileURL(path.join(source,'dist/vendor/three-r180/three.module.min.js')));
const h=createAnatomicalHand('right',{raw:true});h.poseRight(1);const g=h.surface.geometry,vertices=Array.from({length:g.attributes.position.count},(_,i)=>h.surface.getVertexPosition(i,new T.Vector3())),targets={thumb:[.076,.029,-.001],middle:[.067,.018,.007],ring:[.047,.017,.007],index:[.119,.031,.005],pinky:[.027,.042,.001]},records={};
for(const [finger,p]of Object.entries(targets)){
 const target=new T.Vector3(...p),ids=h.rest[finger].ids;let best=null;
 for(let k=0;k<g.index.count;k+=3){const indices=[0,1,2].map(i=>g.index.getX(k+i)),weights=indices.map(index=>Array.from({length:4},(_,n)=>ids.includes(g.attributes.skinIndex.array[index*4+n])?g.attributes.skinWeight.array[index*4+n]:0).reduce((a,b)=>a+b,0));if(Math.max(...weights)<.5)continue;
  const tri=new T.Triangle(...indices.map(i=>vertices[i])),point=tri.closestPointToPoint(target,new T.Vector3()),d=point.distanceTo(target);if(!best||d<best.distance){best={vertexIndices:indices,barycentric:tri.getBarycoord(point,new T.Vector3()).toArray(),distance:d,target:p};}
 }
 records[finger]=best;
}
fs.writeFileSync(path.join(source,'assets-src/webxr-hand/right-contact-patches.json'),JSON.stringify(records,null,2)+'\n');console.log(JSON.stringify(Object.fromEntries(Object.entries(records).map(([name,r])=>[name,r.distance*1000]))));h.dispose();
