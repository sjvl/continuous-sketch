// longueur automatique : plus petite longueur dont le score atteint 95 % du plateau (score à 70 m)
const E = require('./engine.js'), V2 = require('../../sketch-v2.js'), { hybridTone } = require('./hybrid.js'), { score, reference } = require('./score.js'), fs = require('fs');
const S = process.argv[2], img = process.argv[3];
const raw = E.readBMP(`${S}/src/${img}.bmp`), orient = raw.width>raw.height?'a5l':'a5p';
const BASE = { brightness:0, contrast:8, gamma:1, invert:false, fit:'cover', margin:10, width:0.25, weight:0.15, fidelity:100, gesture:4, loose:40, seed:1, orient };
const ref = reference(raw, BASE), res = {};
for (const bal of [0, 25]){
  const run = L => { const p0 = { ...BASE, length:L, balance:bal }, p = { ...p0, ...hybridTone(raw, p0, .12, 1) }; return score(V2.sketch(p, raw), p, raw, ref).total; };
  const plateau = run(70), curve = [];
  let pick = 70;
  for (let L=8; L<=70; L+=4){ const t = run(L); curve.push([L,t]); if (t >= 0.95*plateau){ pick = L; break; } }
  res['b'+bal] = { plateau, pick, curve };
}
fs.writeFileSync(`${S}/search/${img}_autolen.json`, JSON.stringify(res));
console.log(img, 'b0: plateau', res.b0.plateau, '→', res.b0.pick+'m', '| b25: plateau', res.b25.plateau, '→', res.b25.pick+'m');
