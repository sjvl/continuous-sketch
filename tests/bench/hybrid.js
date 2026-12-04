// Ton hybride : blanc = Otsu + w, noir = percentile 1 %, gamma ; styles variables
const E = require('./engine.js'), { score } = require('./score.js'), { otsu } = require('./otsu.js');
const toSlider = L => Math.round(Math.min(100, Math.max(0, ((L-0.5)*1.08+0.5)*100)));
function pctOf(src, p, q){ const { sx0, sy0, sW, sH } = E.frameGeometry(p, src.width, src.height), v=[];
  for (let y=sy0|0; y<sy0+sH; y+=3) for (let x=sx0|0; x<sx0+sW; x+=3){ const k=(y*src.width+x)*4; v.push((0.2126*src.data[k]+0.7152*src.data[k+1]+0.0722*src.data[k+2])/255); }
  v.sort((a,b)=>a-b); return v[Math.floor(q*(v.length-1))]; }
function hybridTone(src, p, w, g){ return { white:toSlider(otsu(src,p)+w), black:toSlider(pctOf(src,p,.01)), gamma:g }; }
module.exports = { hybridTone, pctOf };
if (require.main === module){
  const S = process.argv[2], imgs = process.argv[3].split(','), V = JSON.parse(process.argv[4]), name = process.argv[5];
  const tiles=[];
  for (const img of imgs){
    const raw = E.readBMP(`${S}/src/${img}.bmp`), orient = raw.width>raw.height?'a5l':'a5p';
    for (const v of V){
      const src = E.clarity(raw, v.k||0, v.r||0.03), p0 = { ...E.BASE, orient, ...v.s }, p = { ...p0, ...hybridTone(src, p0, v.w, v.g||1) };
      const r = E.sketch(p, src), sc = score(r, p, raw);
      let t = E.rasterize(r, p, 2.2);
      if (orient==='a5l'){ const g=new Uint8Array(t.W*t.H); for(let y=0;y<t.H;y++) for(let x=0;x<t.W;x++) g[x*t.H+(t.H-1-y)]=t.g[y*t.W+x]; t={W:t.H,H:t.W,g}; }
      tiles.push(t);
      console.log(img, JSON.stringify(v), 'black', p.black, 'white', p.white, 'T', sc.total, 'ink', sc.ink, Math.round(r.drawn/1000)+'m');
    }
  }
  E.writePNG(`${S}/out/${name}.png`, E.grid(tiles, V.length*3));
}
