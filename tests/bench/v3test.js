// v3 (ruptures) contre v2/v17, réglages par défaut de v2.html + Image auto identique à la page
// node v3test.js <scratch> img00,img01 '[{"ruptures":0},{"ruptures":60}]' nom [px/mm] [colonnes]
const E = require('./engine.js'), V2 = require('../../sketch-v2.js'), V3 = require('../../sketch-v3.js'), { score } = require('./score.js');
const clamp = (v,a,b) => v<a?a:v>b?b:v;
const DEFAULTS = { brightness:0, contrast:8, black:0, white:100, gamma:1, invert:false, orient:'a5p', fit:'cover', margin:10,
                   width:0.25, weight:0.15, density:100, fidelity:95, gesture:10, loose:60, seed:1, ruptures:0, ruptScale:1.5 };
// = autoLevels() de v2.html
function autoImage(d, p){
  const W = d.width, { sx0, sy0, sW, sH } = V2.frameGeometry(p, d.width, d.height);
  const step = Math.max(1, Math.round(Math.sqrt(sW*sH/250000)));
  const h = new Float64Array(256); let n = 0;
  for (let y=sy0|0; y<sy0+sH; y+=step) for (let x=sx0|0; x<sx0+sW; x+=step){
    const k = (y*W+x)*4; h[Math.min(255, Math.round(0.2126*d.data[k]+0.7152*d.data[k+1]+0.0722*d.data[k+2]))]++; n++; }
  let sum = 0; for (let i=0;i<256;i++) sum += i*h[i];
  let wB = 0, sB = 0, best = -1, th = 128;
  for (let t=0;t<256;t++){ wB += h[t]; if (!wB) continue; const wF = n-wB; if (!wF) break; sB += t*h[t];
    const v = wB*wF*(sB/wB - (sum-sB)/wF)**2; if (v > best){ best = v; th = t; } }
  let c = 0, p01 = 0; for (let i=0;i<256;i++){ c += h[i]; if (c >= 0.01*n){ p01 = i; break; } }
  const toSlider = L => Math.round(100*clamp((L - 0.5)*1.08 + 0.5, 0, 1));
  const black = Math.min(98, toSlider(p01/255)), white = Math.min(100, Math.max(black+2, toSlider(th/255 + 0.12)));
  const bp = black/100, wp = white/100, mid = new Float64Array(256); let m = 0;
  for (let i=0;i<256;i++){ const v = (toSlider(i/255)/100 - bp)/(wp - bp); if (v > 0 && v < 1){ mid[i] = h[i]; m += h[i]; } }
  let gamma = 1;
  if (m > 0.05*n){ let acc = 0, med = 0.5;
    for (let i=0;i<256;i++){ acc += mid[i]; if (acc >= m/2){ med = clamp((toSlider(i/255)/100 - bp)/(wp - bp), 0.02, 0.98); break; } }
    gamma = Math.round(clamp(Math.log(med)/Math.log(0.65), 0.7, 2.5)*20)/20; }
  return { brightness:0, contrast:8, black, white, gamma };
}
module.exports = { autoImage, DEFAULTS };
if (require.main === module){
  const S = process.argv[2], imgs = process.argv[3].split(','), VAR = JSON.parse(process.argv[4]), name = process.argv[5], px = +process.argv[6] || 2.2;
  const tiles = [];
  for (const img of imgs){
    const raw = E.readBMP(`${S}/src/${img}.bmp`), p0 = { ...DEFAULTS }, p1 = { ...p0, ...autoImage(raw, p0) };
    for (const v of VAR){
      const p = { ...p1, ...v }, r = V3.sketch(p, raw), sc = score(r, p, raw);
      if (!v.ruptures){ const r2 = V2.sketch(p, raw); if (JSON.stringify(r2.segs) !== JSON.stringify(r.segs)) console.log('!! ruptures 0 ≠ v2'); }
      tiles.push(E.rasterize(r, p, px));
      console.log(img, JSON.stringify(v), `noir ${p.black} blanc ${p.white} gris ${p.gamma}`, (r.drawn/1000).toFixed(1)+'m', 'T', sc.total);
    }
  }
  E.writePNG(`${S}/out/${name}.png`, E.grid(tiles, +process.argv[7] || VAR.length));
}
