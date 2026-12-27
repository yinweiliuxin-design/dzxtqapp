'use strict';
/* Draws the still pictures of the hand and bow models again, from the same model, camera and light as the 3D view in the app, on a see-through ground.
   Usage: NODE_PATH="$(npm root -g)" node scripts/render-technique-frames.cjs [folder]   (needs Playwright with Chromium; without a folder the pictures of the app
   and their manifest are replaced). */
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{createHash}=require('node:crypto'),{chromium}=require('playwright');
const dist=path.join(__dirname,'../dist'),own=path.join(dist,'visuals/technique-v35'),out=process.argv[2]?path.resolve(process.argv[2]):own;
const manifest=JSON.parse(fs.readFileSync(path.join(own,'MANIFEST.json'),'utf8')),{width,height}=manifest;
const types={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.json':'application/json'};
const server=http.createServer((req,res)=>{
  const name=decodeURIComponent(req.url.split('?')[0]);
  if(name==='/'){res.setHeader('Content-Type','text/html');return res.end(`<!doctype html><style>body{margin:0}#host{width:${width}px;height:${height}px}</style><div id="host"></div>`);}
  const file=path.join(dist,path.normalize(name));if(!file.startsWith(dist)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.statusCode=404;return res.end();}
  res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
});
(async()=>{
  await new Promise(done=>server.listen(0,'127.0.0.1',done));const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{
    fs.mkdirSync(out,{recursive:true});const waiting=[...manifest.files];
    await Promise.all(Array.from({length:3},async()=>{const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});page.on('pageerror',error=>{throw error;});await page.goto(`http://127.0.0.1:${server.address().port}/`);
    for(let entry;entry=waiting.shift();){
      const shot=await page.evaluate(async entry=>{
        const {createViewer}=await import('/technique-viewer.mjs'),host=document.getElementById('host');host.replaceChildren();
        const viewer=createViewer(host,{topic:entry.topic,instrument:entry.instrument||'acoustic',pixelRatio:1,keepPicture:true,zoom:['contact','frog','tip'].includes(entry.view)?1:1.12});
        viewer.highlight('none');viewer.pose(entry.progress,entry.position||1,entry.finger||1,false);viewer.view(entry.view==='full'?'angle':entry.view||'angle');await new Promise(requestAnimationFrame);viewer.pose(entry.progress,entry.position||1,entry.finger||1,false);
        const canvas=host.querySelector('canvas'),copy=document.createElement('canvas');copy.width=canvas.width;copy.height=canvas.height;copy.getContext('2d').drawImage(canvas,0,0);
        const triangles=viewer.info().triangles,data=copy.toDataURL('image/webp',.86);viewer.dispose();return {data,triangles,width:copy.width,height:copy.height};
      },entry);
      if(shot.width!==width||shot.height!==height)throw Error(`${entry.name}: ${shot.width}×${shot.height}`);
      const bytes=Buffer.from(shot.data.split(',')[1],'base64');fs.writeFileSync(path.join(out,entry.file),bytes);
      Object.assign(entry,{bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),triangles:shot.triangles});
    }}));
    Object.assign(manifest,{version:'V40',date:new Date().toISOString().slice(0,10),background:'transparent'});
    fs.writeFileSync(path.join(out,'MANIFEST.json'),JSON.stringify(manifest,null,2)+'\n');
    console.log(`${manifest.files.length} pictures, ${(manifest.files.reduce((sum,f)=>sum+f.bytes,0)/1e6).toFixed(2)} MB → ${out}`);
  }finally{await browser.close();server.close();}
})().catch(error=>{console.error(error);process.exit(1);});
