// recherche large pour une image : écrit search/<img>.json trié par score
const E = require('./engine.js'), { score, reference } = require('./score.js'), fs = require('fs');
const S = process.argv[2], img = process.argv[3];
const raw = E.readBMP(`${S}/src/${img}.bmp`);
const orient = raw.width > raw.height ? 'a5l' : 'a5p';
const STY = {
  A:{ weight:.15, density:85, fidelity:75, gesture:8.5, loose:60 },
  C:{ weight:.15, density:100, fidelity:95, gesture:5, loose:50 },
  F:{ weight:.15, density:110, fidelity:100, gesture:3.5, loose:40 },
  G:{ weight:.12, density:90, fidelity:100, gesture:4.5, loose:30 },
};
const toSlider = L => Math.round(Math.min(100, Math.max(0, ((L-0.5)*1.08+0.5)*100)));
const out = [];
for (const k of [0, 1, 2]){
  const src = E.clarity(raw, k, 0.03);
  const v=[]; for (let i=0;i<src.data.length;i+=4*5) v.push((0.2126*src.data[i]+0.7152*src.data[i+1]+0.0722*src.data[i+2])/255);
  v.sort((a,b)=>a-b); const pct = q => v[Math.floor(q*(v.length-1))];
  const ref = reference(raw, { ...E.BASE, orient });
  for (const q of [.35,.5,.65,.8]) for (const g of [.8,1.1,1.5]) for (const [sn, st] of Object.entries(STY)){
    const p = { ...E.BASE, orient, white:toSlider(pct(q)), black:toSlider(pct(.01)), gamma:g, ...st };
    const r = E.sketch(p, src), sc = score(r, p, raw, ref);
    out.push({ clarity:k, q, g, style:sn, p:{ white:p.white, black:p.black, gamma:g, orient, ...st }, metres:Math.round(r.drawn/1000), ...sc });
  }
}
out.sort((a,b)=>b.total-a.total);
fs.writeFileSync(`${S}/search/${img}.json`, JSON.stringify(out));
console.log(img, 'best', JSON.stringify(out[0]));
