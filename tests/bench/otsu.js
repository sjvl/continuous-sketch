// Ton « Otsu-band » : seuil d'Otsu sur la zone cadrée, points noir/blanc à ±w autour
const E = require('./engine.js'), { score, reference } = require('./score.js');
const toSlider = L => Math.round(Math.min(100, Math.max(0, ((L-0.5)*1.08+0.5)*100)));
function otsu(src, p){
  const { sx0, sy0, sW, sH } = E.frameGeometry(p, src.width, src.height), h = new Float64Array(256); let n=0;
  for (let y=sy0|0; y<sy0+sH; y+=2) for (let x=sx0|0; x<sx0+sW; x+=2){ const k=(y*src.width+x)*4; h[Math.min(255,Math.round(0.2126*src.data[k]+0.7152*src.data[k+1]+0.0722*src.data[k+2]))]++; n++; }
  let sum=0; for (let i=0;i<256;i++) sum+=i*h[i];
  let wB=0, sB=0, best=0, th=128;
  for (let t=0;t<256;t++){ wB+=h[t]; if(!wB) continue; const wF=n-wB; if(!wF) break; sB+=t*h[t];
    const mB=sB/wB, mF=(sum-sB)/wF, v=wB*wF*(mB-mF)**2; if (v>best){best=v; th=t;} }
  return th/255;
}
function otsuTone(src, p, w, bias=0){ const t = otsu(src, p)+bias; return { black:toSlider(t-w), white:toSlider(t+w), gamma:1 }; }
module.exports = { otsu, otsuTone };
if (require.main === module){
  const S = process.argv[2], imgs = process.argv[3].split(','), W = JSON.parse(process.argv[4]), st = JSON.parse(process.argv[5]), k = +process.argv[6]||0, name = process.argv[7];
  const tiles=[];
  for (const img of imgs){
    const raw = E.readBMP(`${S}/src/${img}.bmp`), orient = raw.width>raw.height?'a5l':'a5p', src = E.clarity(raw, k, 0.03);
    for (const w of W){
      const p0 = { ...E.BASE, orient, ...st }, p = { ...p0, ...otsuTone(src, p0, w) };
      const r = E.sketch(p, src), sc = score(r, p, raw);
      let t = E.rasterize(r, p, 2.2);
      if (orient==='a5l'){ // tourne pour la planche
        const g=new Uint8Array(t.W*t.H); for(let y=0;y<t.H;y++) for(let x=0;x<t.W;x++) g[x*t.H+(t.H-1-y)]=t.g[y*t.W+x]; t={W:t.H,H:t.W,g}; }
      tiles.push(t);
      console.log(img, 'w', w, 'otsu', otsu(src,p0).toFixed(2), 'black', p.black, 'white', p.white, 'T', sc.total, 'ink', sc.ink, Math.round(r.drawn/1000)+'m');
    }
  }
  E.writePNG(`${S}/out/${name}.png`, E.grid(tiles, W.length*3));
}
