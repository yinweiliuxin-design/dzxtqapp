/* One bounded Loop subdivision pass for the licensed low-poly hand. Skin weights follow the same stencil. */
import * as T from './vendor/three-r180/three.module.min.js';
export function smoothHandGeometry(input){
 const p=input.attributes.position,j=input.attributes.skinIndex,w=input.attributes.skinWeight,weld=new Map(),vertices=[],remap=[];
 for(let i=0;i<p.count;i++){const xyz=[p.getX(i),p.getY(i),p.getZ(i)],key=xyz.map(v=>Math.round(v*1e6)).join(',');let n=weld.get(key);if(n===undefined){n=vertices.length;weld.set(key,n);vertices.push({p:xyz,weights:new Map(),copies:0});}const v=vertices[n];v.copies++;for(let k=0;k<4;k++){const bone=j.array[i*4+k],weight=w.array[i*4+k];v.weights.set(bone,(v.weights.get(bone)||0)+weight);}remap[i]=n;}
 for(const v of vertices)for(const [bone,weight]of v.weights)v.weights.set(bone,weight/v.copies);
 const faces=[],edges=new Map(),neighbors=vertices.map(()=>new Set()),boundary=vertices.map(()=>[]);
 function edge(a,b,opposite){const key=a<b?a+','+b:b+','+a;let e=edges.get(key);if(!e){e={a:Math.min(a,b),b:Math.max(a,b),opposite:[]};edges.set(key,e);}e.opposite.push(opposite);neighbors[a].add(b);neighbors[b].add(a);}
 for(let k=0;k<input.index.count;k+=3){const a=remap[input.index.getX(k)],b=remap[input.index.getX(k+1)],c=remap[input.index.getX(k+2)];if(a===b||b===c||c===a)continue;faces.push([a,b,c]);edge(a,b,c);edge(b,c,a);edge(c,a,b);}
 for(const e of edges.values())if(e.opposite.length===1){boundary[e.a].push(e.b);boundary[e.b].push(e.a);}
 function mix(stencil){const point=[0,0,0],weights=new Map();for(const [id,coefficient]of stencil){const v=vertices[id];for(let a=0;a<3;a++)point[a]+=v.p[a]*coefficient;for(const [bone,weight]of v.weights)weights.set(bone,(weights.get(bone)||0)+weight*coefficient);}return {p:point,weights};}
 const result=vertices.map((v,i)=>{if(boundary[i].length===2)return mix([[i,.75],...boundary[i].map(n=>[n,.125])]);const n=neighbors[i].size,beta=n===3?3/16:3/(8*n);return mix([[i,1-n*beta],...[...neighbors[i]].map(k=>[k,beta])]);});
 for(const e of edges.values()){e.index=result.length;result.push(mix(e.opposite.length===2?[[e.a,.375],[e.b,.375],...e.opposite.map(k=>[k,.125])]:[[e.a,.5],[e.b,.5]]));}
 const index=(a,b)=>edges.get(a<b?a+','+b:b+','+a).index,indices=[];
 for(const [a,b,c]of faces){const ab=index(a,b),bc=index(b,c),ca=index(c,a);indices.push(a,ab,ca,b,bc,ab,c,ca,bc,ab,bc,ca);}
 const positions=[],joints=[],weights=[];for(const v of result){positions.push(...v.p);const pairs=[...v.weights].sort((a,b)=>b[1]-a[1]).slice(0,4),total=pairs.reduce((n,p)=>n+p[1],0);while(pairs.length<4)pairs.push([0,0]);joints.push(...pairs.map(p=>p[0]));weights.push(...pairs.map(p=>p[1]/total));}
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute(joints,4));geometry.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));geometry.setIndex(indices);geometry.computeVertexNormals();geometry.userData={subdivision:'one Loop pass, welded UV seams',sourceVertices:p.count,vertices:result.length,triangles:indices.length/3};return geometry;
}
