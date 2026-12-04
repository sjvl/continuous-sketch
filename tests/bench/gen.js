// Tour de propositions : 4 réglages par image -> PNG + planche HTML + JSON (réglages et stats)
const E = require(process.argv[2] + '/engine.js');
const S = process.argv[2], R = process.argv[3], fs = require('fs');
const STY = {
  A: { weight:0.15, density:85, fidelity:75, gesture:8.5, loose:60 },     // ta base
  B: { weight:0.15, density:55, fidelity:75, gesture:15, loose:70 },      // aéré, grands gestes
  C: { weight:0.15, density:100, fidelity:95, gesture:5, loose:50 },      // dense, détaillé
};
// ton par image : q = percentile du point blanc, g = gamma ; D = variante propre à l'image
const PLAN = {
  img00:{ q:.6, g:1.5, D:{ q:.5, g:2.0, s:{ ...STY.C } } },
  img01:{ q:.6, g:1.5, D:{ q:.6, g:2.2, s:{ ...STY.A, density:60 } } },
  img02:{ q:.65, g:1.2, D:{ q:.85, g:1.6, s:{ ...STY.A } } },
  img03:{ q:.65, g:1.3, D:{ q:.65, g:1.3, s:{ ...STY.B, density:85, gesture:16 } } },
  img04:{ q:.6, g:1.2, D:{ q:.8, g:1.5, s:{ ...STY.A } } },
  img05:{ q:.6, g:1.5, D:{ q:.8, g:1.5, s:{ ...STY.B } } },
  img06:{ q:.6, g:1.0, D:{ q:.85, g:1.0, s:{ ...STY.B, gesture:20, loose:40 } } },
  img07:{ q:.6, g:1.5, D:{ q:.6, g:1.5, s:{ ...STY.B, density:85, gesture:16 } } },
  img08:{ q:.8, g:1.5, D:{ q:.95, g:1.7, s:{ ...STY.C, density:80 } } },
};
const toSlider = L => Math.round(Math.min(100, Math.max(0, ((L-0.5)*1.08+0.5)*100)));
const out = [];
for (const [img, pl] of Object.entries(PLAN)){
  const src = E.readBMP(`${S}/src/${img}.bmp`);
  const v=[]; for (let i=0;i<src.data.length;i+=4*7) v.push((0.2126*src.data[i]+0.7152*src.data[i+1]+0.0722*src.data[i+2])/255);
  v.sort((a,b)=>a-b); const pct = q => v[Math.floor(q*(v.length-1))];
  const tone = (q,g) => ({ white:toSlider(pct(q)), black:toSlider(pct(0.01)), gamma:g });
  const props = { A:{...tone(pl.q,pl.g), ...STY.A}, B:{...tone(pl.q,pl.g), ...STY.B}, C:{...tone(Math.min(.95,pl.q+.1),pl.g), ...STY.C}, D:{...tone(pl.D.q,pl.D.g), ...pl.D.s} };
  const rec = { img, stats:E.stats(src, E.BASE), props:{} };
  for (const [k,pp] of Object.entries(props)){
    const p = { ...E.BASE, ...pp }, r = E.sketch(p, src);
    E.writePNG(`${R}/${img}_${k}.png`, E.rasterize(r, p, 4));
    rec.props[k] = { brightness:p.brightness, contrast:p.contrast, black:p.black, white:p.white, gamma:p.gamma, invert:p.invert,
                     width:p.width, weight:p.weight, density:p.density, fidelity:p.fidelity, gesture:p.gesture, loose:p.loose, seed:p.seed, metres:Math.round(r.drawn/1000) };
  }
  out.push(rec); console.log(img, 'ok');
}
fs.writeFileSync(`${R}/proposals.json`, JSON.stringify(out, null, 1));
const fmt = p => `Lum ${p.brightness} · Contr ${p.contrast} · Noir ${p.black} · Blanc ${p.white} · Gamma ${p.gamma}${p.invert?' · Inv':''}<br>Poids ${p.weight} · Density ${p.density} · Fidelity ${p.fidelity} · Gesture ${p.gesture} · Loose ${p.loose} · Seed ${p.seed}<br><span>${p.metres} m de trait</span>`;
const html = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tour 1</title>
<style>body{font-family:system-ui,sans-serif;margin:0;padding:16px;background:#f3f2ef;color:#111}h1{font-size:20px}section{background:#fff;border-radius:10px;padding:14px;margin:0 0 20px}
h2{font-size:15px;margin:0 0 10px}.row{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px}figure{margin:0}img{width:100%;display:block;border:1px solid #ddd;background:#fff}
figcaption{font-size:11px;color:#555;margin-top:6px;line-height:1.45}figcaption b{font-size:16px;color:#111}figcaption span{color:#999}
@media(max-width:800px){.row{grid-template-columns:repeat(2,minmax(0,1fr))}}</style>
<h1>Tour 1 · 9 photos × 4 propositions (A5, épaisseur 0,25)</h1><p>A = ta base · B = aéré, grands gestes · C = dense, détaillé · D = variante propre à la photo. Clique sur une image pour l'ouvrir en grand.</p>
${out.map(r=>`<section><h2>${r.img}</h2><div class="row"><figure><img src="${r.img}.jpg"><figcaption>photo</figcaption></figure>
${Object.entries(r.props).map(([k,p])=>`<figure><a href="${r.img}_${k}.png" target="_blank"><img src="${r.img}_${k}.png"></a><figcaption><b>${k}</b><br>${fmt(p)}</figcaption></figure>`).join('')}</div></section>`).join('')}</html>`;
fs.writeFileSync(`${R}/index.html`, html);
