/* The Worker's modules as one script: worker/community.mjs after everything it imports, without import and
 * export lines. Used by build-worker.cjs and by the online preview, so both run the same server code. */
'use strict';
const fs=require('node:fs'),path=require('node:path');
module.exports=function joinWorker(directory=path.join(__dirname,'..','worker')){
  const taken=new Set();
  const join=name=>{
    if(taken.has(name))return '';taken.add(name);let needed='';
    const own=fs.readFileSync(path.join(directory,name),'utf8')
      .replace(/^import\s+\{[^}]+\}\s+from\s+'\.\/([\w-]+\.mjs)';?[^\S\n]*$/gm,(_,file)=>{needed+=join(file);return '';})
      .replace(/^export\s+(?=(?:async\s+)?function|const|class)/gm,'');
    return needed+own+'\n';
  };
  const code=join('community.mjs');
  if(/^\s*(?:import|export)\s/m.test(code))throw Error('Community Worker must be standalone');
  return code;
};
