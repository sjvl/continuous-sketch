// Tour 3 : moteur v2 (sketch-v2.js), ton automatique (blanc = Otsu + 0,12, noir = 1er percentile)
const E = require('./engine.js'), V2 = require('../../sketch-v2.js'), { hybridTone } = require('./hybrid.js'), fs = require('fs');
const S = process.argv[2], R = process.argv[3];
const BASE = { brightness:0, contrast:8, gamma:1, invert:false, fit:'cover', margin:10, color:'#151515', width:0.25,
               length:10, balance:70, weight:0.15, fidelity:100, gesture:6, loose:55, seed:1 };
const V = {
  A:{ label:'10 m · Structure 70 (défaut v2)', s:{} },
  B:{ label:'6 m · Structure 70 (plus minimal)', s:{ length:6 } },
  C:{ label:'10 m · Structure 40 (plus de masses)', s:{ balance:40 } },
  D:{ label:'10 m · Structure 100 (que la structure)', s:{ balance:100 } },
};
const out = [];
for (let i=0;i<9;i++){
  const img = 'img0'+i, raw = E.readBMP(`${S}/src/${img}.bmp`), orient = raw.width>raw.height?'a5l':'a5p';
  const rec = { img, orient, stats:E.stats(raw, { ...E.BASE, orient }), props:{} };
  for (const [k, v] of Object.entries(V)){
    const p0 = { ...BASE, orient, ...v.s }, p = { ...p0, ...hybridTone(raw, p0, .12, 1) };
    const r = V2.sketch(p, raw);
    E.writePNG(`${R}/${img}_${k}.png`, E.rasterize(r, p, 4));
    const { color, invert, fit, ...shown } = p;
    rec.props[k] = { ...shown, metres:+(r.drawn/1000).toFixed(1) };
  }
  out.push(rec); console.log(img);
}
fs.writeFileSync(`${R}/proposals.json`, JSON.stringify(out, null, 1));
const fmt = p => `Contr ${p.contrast} · Noir ${p.black} · Blanc ${p.white} · Gamma ${p.gamma}<br>Longueur ${p.length} m · Structure ${p.balance} · Poids ${p.weight} · Fidelity ${p.fidelity} · Gesture ${p.gesture} · Loose ${p.loose}<br><span>${p.orient==='a5l'?'A5 paysage':'A5 portrait'}</span>`;
fs.writeFileSync(`${R}/index.html`, `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tour 3</title>
<style>body{font-family:system-ui,sans-serif;margin:0;padding:16px;background:#f3f2ef;color:#111}h1{font-size:20px}section{background:#fff;border-radius:10px;padding:14px;margin:0 0 20px}
h2{font-size:15px;margin:0 0 10px}.row{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px;align-items:start}figure{margin:0}img{width:100%;display:block;border:1px solid #ddd;background:#fff}
figcaption{font-size:11px;color:#555;margin-top:6px;line-height:1.45}figcaption b{font-size:16px;color:#111}figcaption span{color:#999}
@media(max-width:800px){.row{grid-template-columns:repeat(2,minmax(0,1fr))}}</style>
<h1>Tour 3 · moteur v2</h1>
<p>Même moteur que <b>v2.html</b> : la ligne va d'abord aux traits importants (yeux, bouche, contours) au lieu de tout dépenser dans les masses sombres. Ton automatique (blanc = seuil d'Otsu + 0,12, noir = 1 % le plus sombre) — à reporter à la main dans v2.html pour l'instant.<br>
${Object.entries(V).map(([k,v])=>`<b>${k}</b> = ${v.label}`).join(' · ')}</p>
${out.map(r=>`<section><h2>${r.img}</h2><div class="row"><figure><img src="${r.img}.jpg"><figcaption>photo</figcaption></figure>
${Object.entries(r.props).map(([k,p])=>`<figure><a href="${r.img}_${k}.png" target="_blank"><img src="${r.img}_${k}.png"></a><figcaption><b>${k}</b><br>${fmt(p)}</figcaption></figure>`).join('')}</div></section>`).join('')}</html>`);
