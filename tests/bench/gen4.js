// Tour 4 : longueur choisie automatiquement (plus petite longueur atteignant 95 % de la reconnaissance max)
const E = require('./engine.js'), V2 = require('../../sketch-v2.js'), { hybridTone } = require('./hybrid.js'), fs = require('fs');
const S = process.argv[2], R = process.argv[3], out = [];
for (let i=0;i<9;i++){
  const img = 'img0'+i, raw = E.readBMP(`${S}/src/${img}.bmp`), orient = raw.width>raw.height?'a5l':'a5p', al = JSON.parse(fs.readFileSync(`${S}/search/${img}_autolen.json`));
  const BASE = { brightness:0, contrast:8, gamma:1, invert:false, fit:'cover', margin:10, width:0.25, weight:0.15, fidelity:100, gesture:4, loose:40, seed:1, orient };
  const rec = { img, orient, props:{} };
  const jobs = { A:['v2', { balance:25, length:al.b25.pick }], B:['v2', { balance:0, length:al.b0.pick }], C:['v17', { density:70 }] };
  for (const [k, [eng, s]] of Object.entries(jobs)){
    const p0 = eng==='v2' ? { ...BASE, ...s } : { ...E.BASE, orient, fidelity:100, gesture:4, loose:40, ...s }, p = { ...p0, ...hybridTone(raw, p0, .12, 1) };
    const r = eng==='v2' ? V2.sketch(p, raw) : E.sketch(p, raw);
    E.writePNG(`${R}/${img}_${k}.png`, E.rasterize(r, p, 4));
    rec.props[k] = { engine:eng, contrast:p.contrast, black:p.black, white:p.white, gamma:p.gamma, length:p.length, balance:p.balance, density:p.density,
                     weight:p.weight, fidelity:p.fidelity, gesture:p.gesture, loose:p.loose, orient, metres:+(r.drawn/1000).toFixed(1) };
  }
  out.push(rec); console.log(img, Object.entries(rec.props).map(([k,p])=>k+':'+p.metres+'m').join(' '));
}
fs.writeFileSync(`${R}/proposals.json`, JSON.stringify(out, null, 1));
const fmt = p => `${p.engine==='v2' ? `<b>v2.html</b> · Longueur ${p.length} m · Structure ${p.balance}` : `<b>v17 (index.html)</b> · Density ${p.density}`}<br>Contr ${p.contrast} · Noir ${p.black} · Blanc ${p.white} · Gamma 1<br>Poids ${p.weight} · Fidelity ${p.fidelity} · Gesture ${p.gesture} · Loose ${p.loose}<br><span>${p.metres} m de trait · ${p.orient==='a5l'?'A5 paysage':'A5 portrait'}</span>`;
fs.writeFileSync(`${R}/index.html`, `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tour 4</title>
<style>body{font-family:system-ui,sans-serif;margin:0;padding:16px;background:#f3f2ef;color:#111}h1{font-size:20px}section{background:#fff;border-radius:10px;padding:14px;margin:0 0 20px}
h2{font-size:15px;margin:0 0 10px}.row{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;align-items:start}figure{margin:0}img{width:100%;display:block;border:1px solid #ddd;background:#fff}
figcaption{font-size:11px;color:#555;margin-top:6px;line-height:1.45}figcaption>b{font-size:16px;color:#111}figcaption span{color:#999}
@media(max-width:800px){.row{grid-template-columns:repeat(2,minmax(0,1fr))}}</style>
<h1>Tour 4 · longueur de trait choisie automatiquement</h1>
<p>Pour chaque photo, la longueur est la plus petite qui atteint 95 % de la reconnaissance maximale possible (mesurée contre la photo).<br>
<b>A</b> = v2, Structure 25 · <b>B</b> = v2, Structure 0 · <b>C</b> = v17, le rendu « hybrid_all » que tu as validé, pour comparer.<br>
Mes doutes : img00 (le treillis jaune disparaît) et img06 (la photo tient à sa couleur) ne sont pas reconnaissables à mon avis ; img05 et img08 sont limites.</p>
${out.map(r=>`<section><h2>${r.img}</h2><div class="row"><figure><img src="${r.img}.jpg"><figcaption>photo</figcaption></figure>
${Object.entries(r.props).map(([k,p])=>`<figure><a href="${r.img}_${k}.png" target="_blank"><img src="${r.img}_${k}.png"></a><figcaption><b>${k}</b><br>${fmt(p)}</figcaption></figure>`).join('')}</div></section>`).join('')}</html>`);
