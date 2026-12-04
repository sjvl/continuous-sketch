// Mesure de reconnaissance : dessin flouté vs photo d'origine floutée (zone dessinée), à 1 px/mm.
const E = require('./engine.js');
function boxBlur(a, W, H, r){
  if (r<1) return a;
  const t = new Float32Array(W*H), o = new Float32Array(W*H);
  for (let y=0;y<H;y++) for (let x=0;x<W;x++){ let s=0,n=0; for (let i=-r;i<=r;i++){ const X=x+i; if (X<0||X>=W) continue; s+=a[y*W+X]; n++; } t[y*W+x]=s/n; }
  for (let y=0;y<H;y++) for (let x=0;x<W;x++){ let s=0,n=0; for (let j=-r;j<=r;j++){ const Y=y+j; if (Y<0||Y>=H) continue; s+=t[Y*W+x]; n++; } o[y*W+x]=s/n; }
  return o;
}
const blur = (a,W,H,r,k=2) => { for (let i=0;i<k;i++) a = boxBlur(a,W,H,r); return a; };
function corr(a,b){ let n=a.length,ma=0,mb=0; for(let i=0;i<n;i++){ma+=a[i];mb+=b[i];} ma/=n; mb/=n;
  let sab=0,saa=0,sbb=0; for(let i=0;i<n;i++){const x=a[i]-ma,y=b[i]-mb; sab+=x*y; saa+=x*x; sbb+=y*y;} return sab/Math.sqrt(saa*sbb+1e-12); }
function grad(a,W,H){ const g=new Float32Array(W*H); for(let y=1;y<H-1;y++) for(let x=1;x<W-1;x++){ const gx=a[y*W+x+1]-a[y*W+x-1], gy=a[(y+1)*W+x]-a[(y-1)*W+x]; g[y*W+x]=Math.hypot(gx,gy);} return g; }

// ref : obscurité de la photo d'origine (non retouchée) sur la zone dessinée, 1 px/mm
function reference(src, p){
  const { sx0, sy0, sW, sH, rw, rh } = E.frameGeometry(p, src.width, src.height);
  const W = Math.round(rw), H = Math.round(rh), d = new Float32Array(W*H);
  for (let y=0;y<H;y++) for (let x=0;x<W;x++){
    let s=0; for (const oy of [.25,.75]) for (const ox of [.25,.75]){
      const ix=Math.min(src.width-1,(sx0+(x+ox)/W*sW)|0), iy=Math.min(src.height-1,(sy0+(y+oy)/H*sH)|0), k=(iy*src.width+ix)*4;
      s += 1-(0.2126*src.data[k]+0.7152*src.data[k+1]+0.0722*src.data[k+2])/255; }
    d[y*W+x]=s/4; }
  return { W, H, d };
}
function drawingDark(res, p, W, H){
  const r = E.rasterize(res, { ...p, width:0.25 }, 3), d = new Float32Array(W*H);
  for (let y=0;y<H;y++) for (let x=0;x<W;x++){ let s=0,n=0;
    for (let j=0;j<3;j++) for (let i=0;i<3;i++){ const X=Math.round((res.offX+x)*3)+i, Y=Math.round((res.offY+y)*3)+j; if (X<r.W&&Y<r.H){ s+=1-r.g[Y*r.W+X]/255; n++; } }
    d[y*W+x]=n?s/n:0; }
  return d;
}
function score(res, p, src, ref){
  ref = ref || reference(src, p);
  const { W, H } = ref, dk = drawingDark(res, p, W, H);
  const a3 = blur(dk,W,H,1), b3 = blur(ref.d,W,H,1);            // tons (~flou 2 mm)
  const tone = corr(a3,b3);
  const ga = grad(blur(dk,W,H,1),W,H), gb = grad(blur(ref.d,W,H,1),W,H);  // contours fins
  const edge = corr(ga,gb);
  let ink=0; for (const v of a3) ink+=v; ink/=a3.length;
  return { tone:+tone.toFixed(3), edge:+edge.toFixed(3), total:+(0.5*tone+0.5*edge).toFixed(3), ink:+ink.toFixed(3) };
}
module.exports = { score, reference, blur, corr };
