// re-note les propositions d'un tour
const E = require('./engine.js'), { score } = require('./score.js'), fs = require('fs');
const S = process.argv[2], R = process.argv[3];
for (const rec of JSON.parse(fs.readFileSync(`${R}/proposals.json`))){
  const src = E.readBMP(`${S}/src/${rec.img}.bmp`); const line=[rec.img];
  for (const [k,pp] of Object.entries(rec.props)){ const p={...E.BASE,...pp}; const sc=score(E.sketch(p,src),p,src); line.push(`${k} t${sc.tone} e${sc.edge} T${sc.total}`); }
  console.log(line.join(' | '));
}
