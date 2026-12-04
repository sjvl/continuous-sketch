// planche de contrôle : photo (gris) | v2 Structure 25 longueur auto | v2 Structure 0 longueur auto | v17 référence validée
const E = require('./engine.js'), V2 = require('../../sketch-v2.js'), { hybridTone } = require('./hybrid.js'), fs = require('fs');
const S = process.argv[2], imgs = process.argv[3].split(','), name = process.argv[4];
const rot = t => { const g=new Uint8Array(t.W*t.H); for(let y=0;y<t.H;y++) for(let x=0;x<t.W;x++) g[x*t.H+(t.H-1-y)]=t.g[y*t.W+x]; return {W:t.H,H:t.W,g}; };
const tiles = [];
for (const img of imgs){
  const raw = E.readBMP(`${S}/src/${img}.bmp`), orient = raw.width>raw.height?'a5l':'a5p', al = JSON.parse(fs.readFileSync(`${S}/search/${img}_autolen.json`));
  const BASE = { brightness:0, contrast:0, black:0, white:100, gamma:1, invert:false, fit:'cover', margin:10, width:0.25, weight:0.15, fidelity:100, gesture:4, loose:40, seed:1, orient };
  const fix = t => orient==='a5l' ? rot(t) : t;
  tiles.push(fix(E.processed(raw, BASE, 1.8)));
  for (const [bal, L] of [[25, al.b25.pick], [0, al.b0.pick]]){
    const p0 = { ...BASE, contrast:8, length:L, balance:bal }, p = { ...p0, ...hybridTone(raw, p0, .12, 1) };
    tiles.push(fix(E.rasterize(V2.sketch(p, raw), p, 1.8)));
  }
  const r0 = { ...E.BASE, orient, density:70, fidelity:100, gesture:4, loose:40 }, rp = { ...r0, ...hybridTone(raw, r0, .12, 1) };
  tiles.push(fix(E.rasterize(E.sketch(rp, raw), rp, 1.8)));
}
E.writePNG(`${S}/out/${name}.png`, E.grid(tiles, 8));
