// rend les N meilleurs candidats variés d'une recherche (pas deux fois le même style+clarté)
const E = require('./engine.js'), fs = require('fs');
const S = process.argv[2], img = process.argv[3], N = +process.argv[4] || 6;
const all = JSON.parse(fs.readFileSync(`${S}/search/${img}.json`)), raw = E.readBMP(`${S}/src/${img}.bmp`), seen = new Set(), pick = [];
for (const c of all){ const key = c.style+c.clarity; if (seen.has(key)) continue; seen.add(key); pick.push(c); if (pick.length>=N) break; }
const tiles = pick.map(c => { const p = { ...E.BASE, ...c.p }; const src = E.clarity(raw, c.clarity, 0.03); return E.rasterize(E.sketch(p, src), p, 2.2); });
pick.forEach((c,i)=>console.log(i, c.style, 'clar', c.clarity, 'q', c.q, 'g', c.g, 'T', c.total, 'ink', c.ink, c.metres+'m'));
E.writePNG(`${S}/out/${img}_top.png`, E.grid(tiles, Math.min(N, pick[0].p.orient==='a5l'?3:6)));
