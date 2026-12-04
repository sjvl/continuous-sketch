// Tour 2 : règle de ton hybride (blanc = seuil d'Otsu + w, noir = 1er percentile), 4 variantes identiques pour toutes les photos
const E = require('./engine.js'), { score } = require('./score.js'), { otsu } = require('./otsu.js'), { hybridTone } = require('./hybrid.js'), fs = require('fs');
const S = process.argv[2], R = process.argv[3];
const V = {
  A:{ label:'minimal (recette de base)', w:.12, g:1, k:2, r:.012, s:{ weight:.15, density:30, fidelity:100, gesture:6,  loose:55 } },
  B:{ label:'encore moins de trait',     w:.12, g:1, k:2, r:.012, s:{ weight:.15, density:20, fidelity:100, gesture:7,  loose:55 } },
  C:{ label:'un peu plus de matière',    w:.12, g:1, k:2, r:.012, s:{ weight:.15, density:40, fidelity:100, gesture:5,  loose:50 } },
  D:{ label:'plus gestuel',              w:.12, g:1, k:2, r:.012, s:{ weight:.15, density:30, fidelity:90,  gesture:10, loose:70 } },
};
const out=[];
for (let i=0;i<9;i++){
  const img = 'img0'+i, raw = E.readBMP(`${S}/src/${img}.bmp`), orient = raw.width>raw.height?'a5l':'a5p';
  const rec = { img, orient, stats:E.stats(raw, { ...E.BASE, orient }), props:{} };
  for (const [key, v] of Object.entries(V)){
    const src = E.clarity(raw, v.k, v.r), p0 = { ...E.BASE, orient, ...v.s }, p = { ...p0, ...hybridTone(src, p0, v.w, v.g) };
    const r = E.sketch(p, src), sc = score(r, p, raw);
    E.writePNG(`${R}/${img}_${key}.png`, E.rasterize(r, p, 4));
    rec.props[key] = { rule:{ w:v.w, clarity:v.k, radius:v.r, otsu:+otsu(src,p0).toFixed(3) }, brightness:p.brightness, contrast:p.contrast, black:p.black, white:p.white, gamma:p.gamma,
      orient, width:p.width, weight:p.weight, density:p.density, fidelity:p.fidelity, gesture:p.gesture, loose:p.loose, seed:p.seed, metres:Math.round(r.drawn/1000), score:sc };
  }
  out.push(rec); console.log(img);
}
fs.writeFileSync(`${R}/proposals.json`, JSON.stringify(out, null, 1));
const fmt = (p) => `Contr ${p.contrast} · Noir ${p.black} · Blanc ${p.white} · Gamma ${p.gamma}${p.rule.clarity?` · <i>Clarté ${p.rule.clarity}</i>`:''}<br>Poids ${p.weight} · Density ${p.density} · Fidelity ${p.fidelity} · Gesture ${p.gesture} · Loose ${p.loose}<br><span>${p.metres} m de trait · ${p.orient==='a5l'?'A5 paysage':'A5 portrait'}</span>`;
fs.writeFileSync(`${R}/index.html`, `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tour 2</title>
<style>body{font-family:system-ui,sans-serif;margin:0;padding:16px;background:#f3f2ef;color:#111}h1{font-size:20px}section{background:#fff;border-radius:10px;padding:14px;margin:0 0 20px}
h2{font-size:15px;margin:0 0 10px}.row{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px;align-items:start}figure{margin:0}img{width:100%;display:block;border:1px solid #ddd;background:#fff}
figcaption{font-size:11px;color:#555;margin-top:6px;line-height:1.45}figcaption b{font-size:16px;color:#111}figcaption span{color:#999}
@media(max-width:800px){.row{grid-template-columns:repeat(2,minmax(0,1fr))}}</style>
<h1>Tour 2 · minimal : reconnaissable avec le moins de trait possible</h1>
<p>Ton automatique : point blanc = seuil qui sépare le mieux clair et sombre (Otsu) + marge, point noir = 1 % le plus sombre. <i>Clarté 2</i> = renforcement des contours à petit rayon (nouveau, pas encore dans l'app) : le peu de trait va aux traits du visage plutôt qu'aux masses sombres. Photo paysage → A5 paysage.<br>
${Object.entries(V).map(([k,v])=>`<b>${k}</b> = ${v.label}`).join(' · ')}</p>
${out.map(r=>`<section><h2>${r.img}</h2><div class="row"><figure><img src="${r.img}.jpg"><figcaption>photo</figcaption></figure>
${Object.entries(r.props).map(([k,p])=>`<figure><a href="${r.img}_${k}.png" target="_blank"><img src="${r.img}_${k}.png"></a><figcaption><b>${k}</b><br>${fmt(p)}</figcaption></figure>`).join('')}</div></section>`).join('')}</html>`);
