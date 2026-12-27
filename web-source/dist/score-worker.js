/* Isolated bounded DEFLATE. The caller terminates this worker after three seconds. */
'use strict';
importScripts('vendor/score/fflate.min.js');
self.onmessage=event=>{try{const {bytes,length}=event.data;if(!(bytes instanceof Uint8Array)||!Number.isInteger(length)||length<0||length>2097152||bytes.length>8388608)throw Error('Invalid compression limits');const out=fflate.inflateSync(bytes,{out:new Uint8Array(length)});if(out.length!==length)throw Error('Invalid uncompressed length');self.postMessage({bytes:out},[out.buffer]);}catch(error){self.postMessage({error:'Cannot decompress this MXL entry'});}};
