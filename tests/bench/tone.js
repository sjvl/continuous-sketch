// matrice de ton pour une image : lignes = point blanc au percentile q, colonnes = gamma
const E = require(process.argv[2] + '/engine.js');
const S = process.argv[2], img = process.argv[3], extra = JSON.parse(process.argv[4]||'{}');
const src = E.readBMP(`${S}/src/${img}.bmp`);
const st0 = E.stats(src, E.BASE);
const pct = q => { // percentile sur la zone cadrée
  const v=[]; const {data,width,height}=src;
  for (let i=0;i<data.length;i+=4*7) v.push((0.2126*data[i]+0.7152*data[i+1]+0.0722*data[i+2])/255);
  v.sort((a,b)=>a-b); return v[Math.floor(q*(v.length-1))]; };
const toSlider = L => Math.round(Math.min(100, Math.max(0, ((L-0.5)*1.08+0.5)*100)));
const Q = extra.Q || [0.6, 0.8, 0.95], GM = extra.G || [0.7, 1.0, 1.5];
const tiles=[];
for (const q of Q) for (const g of GM){
  const p = { ...E.BASE, ...extra.p, white: toSlider(pct(q)), black: toSlider(pct(0.01)), gamma:g };
  const r = E.sketch(p, src); tiles.push(E.rasterize(r, p, 2));
  console.log(img, 'q',q,'g',g,'white',p.white,'black',p.black,'m',Math.round(r.drawn));
}
E.writePNG(`${S}/out/${img}_tone.png`, E.grid(tiles, GM.length));
