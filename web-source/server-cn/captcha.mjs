/* Graphic captcha drawn as SVG paths (never as <text>, so the answer is not in the markup).
   Glyphs are simple strokes on a 10 x 14 grid; each one is rotated, scaled and jittered. */
import { randomInt } from 'node:crypto';

const GLYPHS={
  A:[[[0,14],[5,0],[10,14]],[[2.5,8],[7.5,8]]],
  C:[[[10,2],[7,0],[3,0],[0,3],[0,11],[3,14],[7,14],[10,12]]],
  D:[[[0,0],[0,14],[6,14],[10,10],[10,4],[6,0],[0,0]]],
  E:[[[10,0],[0,0],[0,14],[10,14]],[[0,7],[7,7]]],
  F:[[[10,0],[0,0],[0,14]],[[0,7],[7,7]]],
  H:[[[0,0],[0,14]],[[10,0],[10,14]],[[0,7],[10,7]]],
  J:[[[10,0],[10,11],[7,14],[3,14],[0,11]]],
  K:[[[0,0],[0,14]],[[10,0],[0,8]],[[3,6],[10,14]]],
  L:[[[0,0],[0,14],[10,14]]],
  M:[[[0,14],[0,0],[5,8],[10,0],[10,14]]],
  N:[[[0,14],[0,0],[10,14],[10,0]]],
  P:[[[0,14],[0,0],[7,0],[10,3],[10,5],[7,8],[0,8]]],
  R:[[[0,14],[0,0],[7,0],[10,3],[10,5],[7,8],[0,8]],[[5,8],[10,14]]],
  T:[[[0,0],[10,0]],[[5,0],[5,14]]],
  U:[[[0,0],[0,11],[3,14],[7,14],[10,11],[10,0]]],
  W:[[[0,0],[2.5,14],[5,6],[7.5,14],[10,0]]],
  X:[[[0,0],[10,14]],[[10,0],[0,14]]],
  Y:[[[0,0],[5,7],[10,0]],[[5,7],[5,14]]],
  3:[[[0,1],[3,0],[7,0],[10,3],[7,7],[3,7]],[[7,7],[10,10],[10,11],[7,14],[3,14],[0,13]]],
  4:[[[7,14],[7,0],[0,10],[10,10]]],
  7:[[[0,0],[10,0],[4,14]]],
  9:[[[10,5],[7,8],[3,8],[0,5],[0,3],[3,0],[7,0],[10,3],[10,10],[7,14],[3,14],[0,12]]],
};
export const CAPTCHA_ALPHABET=Object.keys(GLYPHS).join('');
const WIDTH=168,HEIGHT=56,INK=['#1f3a5f','#2b5486','#3d4f63','#5a3d63','#28524a'];
const rand=(min,max)=>min+randomInt(0,1e6)/1e6*(max-min);
const fixed=n=>Math.round(n*10)/10;

export function captchaAnswer(length=5){let out='';for(let i=0;i<length;i++)out+=CAPTCHA_ALPHABET[randomInt(0,CAPTCHA_ALPHABET.length)];return out;}

export function captchaSvg(answer){
  const parts=[];
  for(let i=0;i<4;i++){
    const y1=rand(8,HEIGHT-8),y2=rand(8,HEIGHT-8),c1=rand(0,HEIGHT),c2=rand(0,HEIGHT);
    parts.push(`<path d="M0 ${fixed(y1)}C${fixed(WIDTH*0.33)} ${fixed(c1)} ${fixed(WIDTH*0.66)} ${fixed(c2)} ${WIDTH} ${fixed(y2)}" stroke="${INK[randomInt(0,INK.length)]}" stroke-opacity="0.45" stroke-width="${fixed(rand(1,2))}" fill="none"/>`);
  }
  for(let i=0;i<30;i++)parts.push(`<circle cx="${fixed(rand(0,WIDTH))}" cy="${fixed(rand(0,HEIGHT))}" r="${fixed(rand(0.6,1.6))}" fill="${INK[randomInt(0,INK.length)]}" fill-opacity="0.5"/>`);
  const step=(WIDTH-20)/answer.length;
  [...answer].forEach((char,index)=>{
    const glyph=GLYPHS[char];if(!glyph)throw Error('Unsupported captcha character');
    const scale=rand(2.2,2.7),angle=rand(-0.35,0.35),cx=10+step*index+step/2+rand(-3,3),cy=HEIGHT/2+rand(-3,3);
    const cos=Math.cos(angle),sin=Math.sin(angle);
    const d=glyph.map(line=>line.map(([x,y],n)=>{
      const lx=(x-5+rand(-0.5,0.5))*scale,ly=(y-7+rand(-0.5,0.5))*scale*0.95;
      return (n?'L':'M')+fixed(cx+lx*cos-ly*sin)+' '+fixed(cy+lx*sin+ly*cos);
    }).join('')).join('');
    parts.push(`<path d="${d}" stroke="${INK[randomInt(0,INK.length)]}" stroke-width="${fixed(rand(2.6,3.4))}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`);
  });
  // Shuffle so the drawing order does not reveal which path is a glyph.
  for(let i=parts.length-1;i>0;i--){const j=randomInt(0,i+1);[parts[i],parts[j]]=[parts[j],parts[i]];}
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}"><rect width="${WIDTH}" height="${HEIGHT}" fill="#eef3f9"/>${parts.join('')}</svg>`;
}
