// Banc d'essai : moteur sketch() de continuous-sketch/index.html v17, copié à l'identique.
const fs = require('fs'), zlib = require('zlib');

function readBMP(path){
  const b = fs.readFileSync(path);
  const off = b.readUInt32LE(10), W = b.readInt32LE(18), Hs = b.readInt32LE(22), bpp = b.readUInt16LE(28);
  const H = Math.abs(Hs), bypp = bpp/8, stride = Math.ceil(W*bypp/4)*4;
  const data = new Uint8ClampedArray(W*H*4);
  for (let y=0;y<H;y++){
    const sy = Hs>0 ? H-1-y : y;
    for (let x=0;x<W;x++){
      const s = off + sy*stride + x*bypp, d = (y*W+x)*4;
      data[d]=b[s+2]; data[d+1]=b[s+1]; data[d+2]=b[s]; data[d+3]=255;
    }
  }
  return { width:W, height:H, data };
}

function mulberry32(a){ return function(){ a|=0; a=a+0x6D2B79F5|0; let t=Math.imul(a^a>>>15,1|a); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }
const clamp = (v,a,b) => v<a?a:v>b?b:v;
const ART_MM = 160;
const PAGES = { a4p:[210,297], a4l:[297,210], a5p:[148,210], a5l:[210,148] };
const pageSize = p => PAGES[p.orient] || PAGES.a4p;

function toneAdjuster(p){
  const br = clamp(p.brightness/100,-1,1), ct = Math.max(0, 1+p.contrast/100);
  const bp = clamp(p.black/100,0,0.98), wp = clamp(p.white/100, bp+0.01, 1), ig = 1/clamp(p.gamma,0.1,5);
  return L => {
    let v = clamp((L + br - 0.5)*ct + 0.5, 0, 1);
    v = clamp((v-bp)/(wp-bp), 0, 1);
    v = Math.pow(v, ig);
    return p.invert ? 1-v : v;
  };
}
function bez(a,b,c,d,t){
  const u=1-t, k0=u*u*u, k1=3*u*u*t, k2=3*u*t*t, k3=t*t*t;
  return { x:k0*a.x+k1*b.x+k2*c.x+k3*d.x, y:k0*a.y+k1*b.y+k2*c.y+k3*d.y };
}
function frameGeometry(p, SW, SH){
  const [PW, PH] = pageSize(p), m = clamp(p.margin, 0, 60);
  const aw = Math.max(10, PW-2*m), ah = Math.max(10, PH-2*m);
  let sx0 = 0, sy0 = 0, sW = SW, sH = SH, rw, rh;
  if (p.fit === 'cover'){
    rw = aw; rh = ah;
    const want = aw/ah;
    if (SW/SH > want){ sW = SH*want; sx0 = (SW-sW)/2; } else { sH = SW/want; sy0 = (SH-sH)/2; }
  } else {
    const aspect = SW/SH;
    const box = p.fit === 'art160' ? [Math.min(ART_MM, aw), Math.min(ART_MM, ah)] : [aw, ah];
    rw = Math.min(box[0], box[1]*aspect); rh = rw/aspect;
  }
  return { PW, PH, sx0, sy0, sW, sH, rw, rh, offX:(PW-rw)/2, offY:(PH-rh)/2 };
}

function sketch(p, src){
  const rand = mulberry32(Math.round(p.seed)*7919 + 3);
  const density = clamp(p.density,10,150)/100, fid = clamp(p.fidelity,0,100)/100, loose = clamp(p.loose,0,100)/100;
  const G = clamp(p.gesture,2,30), sw = Math.max(0.05, p.weight);
  const SW = src.width, SH = src.height;
  const { PW, PH, sx0, sy0, sW, sH, rw, rh, offX, offY } = frameGeometry(p, SW, SH);
  const res = Math.round(256 + fid*128);
  const cols = Math.max(2, Math.round(res*rw/Math.max(rw,rh))), rows = Math.max(2, Math.round(res*rh/Math.max(rw,rh)));
  const cw = rw/cols, ch = rh/rows, cA = cw*ch;
  const px = src.data;
  const adj = toneAdjuster(p);
  const tone = new Float32Array(cols*rows);
  for (let y=0;y<rows;y++) for (let x=0;x<cols;x++){
    let s=0;
    for (const oy of [0.25,0.75]) for (const ox of [0.25,0.75]){
      const ix = Math.min(SW-1, (sx0 + (x+ox)/cols*sW)|0), iy = Math.min(SH-1, (sy0 + (y+oy)/rows*sH)|0), k=(iy*SW+ix)*4;
      s += (1 - adj((0.2126*px[k]+0.7152*px[k+1]+0.0722*px[k+2])/255)) * 0.25;
    }
    tone[y*cols+x] = Math.pow(s, 1.35);
  }
  const T = (x,y) => tone[clamp(y,0,rows-1)*cols + clamp(x,0,cols-1)];
  const dir = new Float32Array(cols*rows), str = new Float32Array(cols*rows);
  for (let y=0;y<rows;y++) for (let x=0;x<cols;x++){
    let a=0,b=0,c=0;
    for (let j=-1;j<=1;j++) for (let i=-1;i<=1;i++){
      const gx = T(x+i+1,y+j)-T(x+i-1,y+j), gy = T(x+i,y+j+1)-T(x+i,y+j-1);
      a+=gx*gx; b+=gx*gy; c+=gy*gy;
    }
    dir[y*cols+x] = 0.5*Math.atan2(2*b, a-c) + Math.PI/2;
    str[y*cols+x] = Math.min(1, Math.sqrt(a+c)*2);
  }
  let total = 0;
  const rem = new Float32Array(cols*rows);
  for (let i=0;i<tone.length;i++){
    tone[i] = Math.min(1, tone[i] + fid*str[i]*Math.sqrt(tone[i])*0.25);
    rem[i] = tone[i]; total += tone[i];
  }
  const prio = i => rem[i]/Math.max(0.08, tone[i]);
  const cellOf = q => clamp((q.y/ch)|0,0,rows-1)*cols + clamp((q.x/cw)|0,0,cols-1);
  const centre = i => ({ x:(i%cols+0.5)*cw, y:(((i/cols)|0)+0.5)*ch });
  const inRect = (x,y) => ({ x:clamp(x,0,rw), y:clamp(y,0,rh) });
  const along = (i, h) => dir[i] + (Math.cos(dir[i]-h) < 0 ? Math.PI : 0);
  let start = 0, bs = -1;
  for (let i=0;i<tone.length;i++){ const v = tone[i]*(0.85+0.15*rand()); if (v>bs){bs=v; start=i;} }
  let cur = centre(start), head = rand()*Math.PI*2, drawn = 0;
  const goal = total*cA*density/sw;
  const minStep = Math.max(0.08, Math.min(cw,ch)*0.65);
  const segs = [];
  while (drawn < goal && segs.length < 160000 && total > 0.01){
    let tgt = cur, ts = -Infinity;
    for (let k=0;k<96;k++){
      const i = (rand()*rem.length)|0, q = centre(i);
      const sc = prio(i)/(1 + Math.hypot(q.x-cur.x,q.y-cur.y)/G*0.025);
      if (sc>ts){ts=sc; tgt=q;}
    }
    const ci = cellOf(cur), adh = fid*str[ci];
    let best = null, bScore = -Infinity;
    for (let n=0;n<24;n++){
      const guided = n>=3 && n<16+fid*5 && str[ci]>0.08;
      const ang = guided ? along(ci,head) + (rand()-0.5)*(0.3+loose)*(1-adh*0.85)
                         : head + (rand()-0.5)*Math.PI*2;
      const len = G*(guided ? 0.15+0.85*rand() : 0.35+1.65*rand())/(1+adh*1.5);
      let end, th = ang;
      if (n<3) end = tgt;
      else if (guided && fid>0){
        let q = cur; const st = Math.max(2, Math.min(24, Math.ceil(len/minStep)));
        for (let k=0;k<st;k++){
          const i = cellOf(q), f = along(i, th);
          th += Math.atan2(Math.sin(f-th), Math.cos(f-th)) * fid * str[i];
          q = inRect(q.x+Math.cos(th)*len/st, q.y+Math.sin(th)*len/st);
        }
        end = q;
      } else end = inRect(cur.x+Math.cos(ang)*len, cur.y+Math.sin(ang)*len);
      const d = Math.hypot(end.x-cur.x, end.y-cur.y);
      if (d < minStep) continue;
      const dirE = Math.atan2(end.y-cur.y, end.x-cur.x), ei = cellOf(end);
      const endHead = guided && str[ei]>0.08 ? along(ei,dirE) + (rand()-0.5)*loose*0.8*(1-fid*0.9)
                                            : dirE + (rand()-0.5)*(0.4+loose*2.8);
      const hl = d*(0.16 + loose*0.42*(1-adh*0.8));
      const c1 = inRect(cur.x+Math.cos(head)*hl, cur.y+Math.sin(head)*hl);
      const c2 = inRect(end.x-Math.cos(endHead)*hl, end.y-Math.sin(endHead)*hl);
      const ns = Math.max(8, Math.min(160, Math.ceil(d/Math.min(cw,ch))));
      let sc = 0;
      for (let k=1;k<=ns;k++){ const i = cellOf(bez(cur,c1,c2,end,k/ns)); sc += prio(i) - (1-tone[i])*(0.35+fid*2.5); }
      sc = sc/ns - d/G*0.025 + prio(ei)*0.18 + rand()*0.025*loose;
      if (sc>bScore){ bScore=sc; best={c1,c2,end,d}; }
    }
    if (!best) break;
    const { c1, c2, end, d } = best;
    const ns = Math.max(8, Math.min(512, Math.ceil(d*2/minStep)));
    let prev = cur;
    for (let k=1;k<=ns;k++){
      const q = bez(cur,c1,c2,end,k/ns), L = Math.hypot(q.x-prev.x, q.y-prev.y);
      drawn += L;
      const gx = q.x/cw-0.5, gy = q.y/ch-0.5, ix=Math.floor(gx), iy=Math.floor(gy), fx=gx-ix, fy=gy-iy;
      const inkAmt = L*sw/(cA*density);
      for (let j=0;j<2;j++) for (let i=0;i<2;i++){
        const id = clamp(iy+j,0,rows-1)*cols + clamp(ix+i,0,cols-1);
        rem[id] = Math.max(-1, rem[id] - inkAmt*(i?fx:1-fx)*(j?fy:1-fy));
      }
      prev = q;
    }
    segs.push([cur, c1, c2, end]);
    head = Math.atan2(end.y-c2.y, end.x-c2.x);
    cur = end;
  }
  return { segs, offX, offY, rw, rh, PW, PH, drawn };
}

// ---------- Rendu : accumulation d'encre (trait de largeur p.width mm) ----------
function rasterize(res, p, pxmm){
  const W = Math.round(res.PW*pxmm), H = Math.round(res.PH*pxmm);
  const ink = new Float32Array(W*H);
  const wpx = p.width*pxmm, step = 0.35;
  for (const [a,b,c,d] of res.segs){
    const len = Math.hypot(d.x-a.x,d.y-a.y)+Math.hypot(b.x-a.x,b.y-a.y)*0.5+Math.hypot(c.x-d.x,c.y-d.y)*0.5;
    const n = Math.max(2, Math.ceil(len*pxmm/step));
    for (let k=0;k<=n;k++){
      const q = bez(a,b,c,d,k/n);
      const gx = (q.x+res.offX)*pxmm-0.5, gy = (q.y+res.offY)*pxmm-0.5;
      const ix=Math.floor(gx), iy=Math.floor(gy), fx=gx-ix, fy=gy-iy;
      const amt = wpx*(len*pxmm/n);
      for (let j=0;j<2;j++) for (let i=0;i<2;i++){
        const X=ix+i, Y=iy+j; if (X<0||Y<0||X>=W||Y>=H) continue;
        ink[Y*W+X] += amt*(i?fx:1-fx)*(j?fy:1-fy);
      }
    }
  }
  const g = new Uint8Array(W*H);
  for (let i=0;i<g.length;i++) g[i] = Math.round(255*(1-Math.min(1, ink[i]*0.9)));
  return { W, H, g };
}

// image traitée (ce que voit l'algo) en niveaux de gris, à la taille de la zone dessinée
function processed(src, p, pxmm){
  const { sx0, sy0, sW, sH, rw, rh, offX, offY, PW, PH } = frameGeometry(p, src.width, src.height);
  const W = Math.round(PW*pxmm), H = Math.round(PH*pxmm), g = new Uint8Array(W*H).fill(255);
  const adj = toneAdjuster(p), d = src.data;
  for (let y=0;y<H;y++) for (let x=0;x<W;x++){
    const u = (x/pxmm-offX)/rw, v = (y/pxmm-offY)/rh; if (u<0||v<0||u>=1||v>=1) continue;
    const ix = Math.min(src.width-1,(sx0+u*sW)|0), iy = Math.min(src.height-1,(sy0+v*sH)|0), k=(iy*src.width+ix)*4;
    g[y*W+x] = Math.round(255*adj((0.2126*d[k]+0.7152*d[k+1]+0.0722*d[k+2])/255));
  }
  return { W, H, g };
}

// ---------- PNG niveaux de gris ----------
const CRC = (() => { const t=new Uint32Array(256); for(let n=0;n<256;n++){ let c=n; for(let k=0;k<8;k++) c = c&1 ? 0xEDB88320^(c>>>1) : c>>>1; t[n]=c>>>0; } return t; })();
function crc32(buf){ let c=0xFFFFFFFF; for (const b of buf) c = CRC[(c^b)&255]^(c>>>8); return (c^0xFFFFFFFF)>>>0; }
function chunk(type, data){ const l=Buffer.alloc(4); l.writeUInt32BE(data.length); const td=Buffer.concat([Buffer.from(type), data]); const c=Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, c]); }
function writePNG(path, { W, H, g }){
  const raw = Buffer.alloc((W+1)*H);
  for (let y=0;y<H;y++){ raw[y*(W+1)] = 0; for (let x=0;x<W;x++) raw[y*(W+1)+1+x] = g[y*W+x]; }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W,0); ihdr.writeUInt32BE(H,4); ihdr[8]=8; ihdr[9]=0;
  fs.writeFileSync(path, Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR',ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
// planche : tuiles côte à côte avec 8px de gouttière
function grid(tiles, cols){
  const tw = tiles[0].W, th = tiles[0].H, gap = 8, rows = Math.ceil(tiles.length/cols);
  const W = cols*tw+(cols+1)*gap, H = rows*th+(rows+1)*gap, g = new Uint8Array(W*H).fill(170);
  tiles.forEach((t,i) => { const ox = gap+(i%cols)*(tw+gap), oy = gap+((i/cols)|0)*(th+gap);
    for (let y=0;y<t.H;y++) for (let x=0;x<t.W;x++) g[(oy+y)*W+ox+x] = t.g[y*t.W+x]; });
  return { W, H, g };
}

// stats de luminance de la zone cadrée
function stats(src, p){
  const { sx0, sy0, sW, sH } = frameGeometry(p, src.width, src.height);
  const h = new Float64Array(256); let n=0, s=0, s2=0;
  for (let y=sy0|0; y<sy0+sH; y+=2) for (let x=sx0|0; x<sx0+sW; x+=2){
    const k=(y*src.width+x)*4, L=(0.2126*src.data[k]+0.7152*src.data[k+1]+0.0722*src.data[k+2])/255;
    h[Math.min(255,(L*256)|0)]++; n++; s+=L; s2+=L*L;
  }
  const pct = q => { let c=0; for (let i=0;i<256;i++){ c+=h[i]; if (c>=q*n) return i/255; } return 1; };
  const mean = s/n;
  return { mean:+mean.toFixed(3), sd:+Math.sqrt(s2/n-mean*mean).toFixed(3), p02:pct(.02), p10:pct(.1), p50:pct(.5), p90:pct(.9), p98:pct(.98) };
}

const BASE = { brightness:0, contrast:8, black:0, white:57, gamma:1, invert:false, orient:'a5p', fit:'cover', margin:10,
               color:'#000', width:0.25, weight:0.15, density:85, fidelity:75, gesture:8.5, loose:60, seed:1 };
module.exports = { frameGeometry, toneAdjuster, readBMP, sketch, rasterize, processed, writePNG, grid, stats, BASE };

// ---------- Pré-traitement v2 : clarté (contraste local) ----------
// L' = L + k·(L − flou(L, r)), r en fraction de la largeur ; retourne une nouvelle source
function fastBlur(a, W, H, r){
  const t = new Float32Array(W*H), o = new Float32Array(W*H), n = 2*r+1;
  for (let y=0;y<H;y++){ let s=0; const row=y*W;
    for (let x=-r;x<=r;x++) s += a[row+Math.min(W-1,Math.max(0,x))];
    for (let x=0;x<W;x++){ t[row+x]=s/n; s += a[row+Math.min(W-1,x+r+1)] - a[row+Math.max(0,x-r)]; } }
  for (let x=0;x<W;x++){ let s=0;
    for (let y=-r;y<=r;y++) s += t[Math.min(H-1,Math.max(0,y))*W+x];
    for (let y=0;y<H;y++){ o[y*W+x]=s/n; s += t[Math.min(H-1,y+r+1)*W+x] - t[Math.max(0,y-r)*W+x]; } }
  return o;
}
function clarity(src, k, rFrac){
  if (!k) return src;
  const { width:W, height:H, data } = src, L = new Float32Array(W*H);
  for (let i=0;i<W*H;i++) L[i] = (0.2126*data[i*4]+0.7152*data[i*4+1]+0.0722*data[i*4+2])/255;
  const r = Math.max(1, Math.round(rFrac*W)); let b = L; for (let i=0;i<3;i++) b = fastBlur(b, W, H, r);
  const out = new Uint8ClampedArray(W*H*4);
  for (let i=0;i<W*H;i++){ const v = 255*Math.min(1, Math.max(0, L[i] + k*(L[i]-b[i]))); out[i*4]=out[i*4+1]=out[i*4+2]=v; out[i*4+3]=255; }
  return { width:W, height:H, data:out };
}
module.exports.clarity = clarity;
