// pour chaque image : score de la référence validée (hybrid_all, v17 density 70) puis échelle de longueurs v2
const E = require('./engine.js'), V2 = require('../../sketch-v2.js'), { hybridTone } = require('./hybrid.js'), { score, reference } = require('./score.js');
const S = process.argv[2], img = process.argv[3];
const raw = E.readBMP(`${S}/src/${img}.bmp`), orient = raw.width>raw.height?'a5l':'a5p';
const refP0 = { ...E.BASE, orient, density:70, fidelity:100, gesture:4, loose:40 }, refP = { ...refP0, ...hybridTone(raw, refP0, .12, 1) };
const ref = reference(raw, refP), r0 = E.sketch(refP, raw), s0 = score(r0, refP, raw, ref);
const line = [`${img} REF v17 ${Math.round(r0.drawn/1000)}m T${s0.total}`];
const BASE = { brightness:0, contrast:8, gamma:1, invert:false, fit:'cover', margin:10, width:0.25, weight:0.15, fidelity:100, gesture:6, loose:55, seed:1, orient };
for (const bal of [0, 40, 70]) for (const L of [10, 20, 30, 45, 60]){
  const p0 = { ...BASE, length:L, balance:bal }, p = { ...p0, ...hybridTone(raw, p0, .12, 1) };
  const r = V2.sketch(p, raw), sc = score(r, p, raw, ref);
  line.push(`b${bal}/${Math.round(r.drawn/1000)}m:${sc.total}`);
}
console.log(line.join(' '));
