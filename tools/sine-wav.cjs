// Writes a mono 16-bit WAV with one steady tone; the browser checks use it as the fake microphone.
'use strict';
const fs=require('node:fs');
module.exports=function sineWav(file,hz=440,seconds=20,rate=48000){
  const n=rate*seconds,buf=Buffer.alloc(44+n*2);
  buf.write('RIFF',0);buf.writeUInt32LE(36+n*2,4);buf.write('WAVEfmt ',8);buf.writeUInt32LE(16,16);buf.writeUInt16LE(1,20);buf.writeUInt16LE(1,22);
  buf.writeUInt32LE(rate,24);buf.writeUInt32LE(rate*2,28);buf.writeUInt16LE(2,32);buf.writeUInt16LE(16,34);buf.write('data',36);buf.writeUInt32LE(n*2,40);
  for(let i=0;i<n;i++)buf.writeInt16LE(Math.round(9000*Math.sin(2*Math.PI*hz*i/rate)),44+i*2);
  fs.writeFileSync(file,buf);
};
