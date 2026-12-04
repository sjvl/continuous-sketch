// compare moteurs : v17 (engine.js) et v2 (../../sketch-v2.js), ton hybride automatique
const E = require('./engine.js'), V2 = require('../../sketch-v2.js'), { hybridTone } = require('./hybrid.js'), { score } = require('./score.js');
const S = process.argv[2], imgs = process.argv[3].split(','), VAR = JSON.parse(process.argv[4]), name = process.argv[5], px = +process.argv[6] || 2.2;
const V2BASE = { brightness:0, contrast:8, black:0, white:100, gamma:1, invert:false, orient:'a5p', fit:'cover', margin:10, width:0.25,
                 weight:0.15, length:10, balance:70, fidelity:100, gesture:6, loose:55, seed:1 };
const tiles = [];
for (const img of imgs){
  const raw = E.readBMP(`${S}/src/${img}.bmp`), orient = raw.width>raw.height?'a5l':'a5p';
  for (const v of VAR){
    const base = v.engine==='v17' ? { ...E.BASE, orient } : { ...V2BASE, orient };
    const p0 = { ...base, ...v.s }, p = { ...p0, ...hybridTone(raw, p0, v.w ?? 0.12, v.g ?? 1) };
    const t0 = Date.now(), r = v.engine==='v17' ? E.sketch(p, raw) : V2.sketch(p, raw), ms = Date.now()-t0, sc = score(r, p, raw);
    let t = E.rasterize(r, p, px);
    if (orient==='a5l'){ const g=new Uint8Array(t.W*t.H); for(let y=0;y<t.H;y++) for(let x=0;x<t.W;x++) g[x*t.H+(t.H-1-y)]=t.g[y*t.W+x]; t={W:t.H,H:t.W,g}; }
    tiles.push(t);
    console.log(img, v.engine||'v2', JSON.stringify(v.s), Math.round(r.drawn/100)/10+'m', ms+'ms', 'T', sc.total);
  }
}
E.writePNG(`${S}/out/${name}.png`, E.grid(tiles, +process.argv[7] || VAR.length));
