// Continuous Sketch — moteur v4 (utilisé par v4.html et par le banc d'essai Node)
//
// = moteur v17 à l'identique + « ruptures » : là où la photo change brusquement (quel que soit
// le côté le plus sombre, même entre deux tons clairs), on demande de l'encre le long de la
// ligne de rupture, et le trait y est orienté. Ruptures 0 = v17 exactement.
// + « évitement » : la ligne contourne les zones claires (peau) au lieu de les traverser :
// cibles choisies plutôt dans le sombre et plus près, traversée du clair plus pénalisée.
// Évitement 0 = v3 exactement.
(function (root) {
  const clamp = (v,a,b) => v<a?a:v>b?b:v;
  function mulberry32(a){ return function(){ a|=0; a=a+0x6D2B79F5|0; let t=Math.imul(a^a>>>15,1|a); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }

  const ART_MM = 160;
  const PAGES = { a5p:[148,210], a5l:[210,148] };
  const pageSize = p => PAGES[p.orient] || PAGES.a5p;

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

  // cadrage : quelle partie de la photo est utilisée, et où elle va sur la page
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

  // flou (3 passes de boîte ≈ gaussienne d'écart-type r cases)
  function blurGrid(a, W, H, r){
    r = Math.max(1, Math.round(r));
    let s = Float32Array.from(a), t = new Float32Array(W*H);
    for (let pass=0; pass<3; pass++){
      for (let y=0;y<H;y++){ let acc=0; for (let i=-r;i<=r;i++) acc += s[y*W+clamp(i,0,W-1)];
        for (let x=0;x<W;x++){ t[y*W+x] = acc/(2*r+1); acc += s[y*W+clamp(x+r+1,0,W-1)] - s[y*W+clamp(x-r,0,W-1)]; } }
      for (let x=0;x<W;x++){ let acc=0; for (let j=-r;j<=r;j++) acc += t[clamp(j,0,H-1)*W+x];
        for (let y=0;y<H;y++){ s[y*W+x] = acc/(2*r+1); acc += t[clamp(y+r+1,0,H-1)*W+x] - t[clamp(y-r,0,H-1)*W+x]; } }
    }
    return s;
  }

  // ruptures de la photo à l'échelle sig (en cases) :
  //  s  = force (≈ hauteur de la marche de luminosité, 0,04 = bruit → 0, 0,30 → 1)
  //  nx, ny = direction de la marche ; band = ligne de crête (affinée, ~3 cases de large)
  function ruptureMap(lum, W, H, sig){
    const B = blurGrid(lum, W, H, sig), N = W*H;
    const g = new Float32Array(N), nx = new Float32Array(N), ny = new Float32Array(N), s = new Float32Array(N);
    const at = (x,y) => B[clamp(y,0,H-1)*W + clamp(x,0,W-1)];
    for (let y=0;y<H;y++) for (let x=0;x<W;x++){
      const gx = (at(x+1,y)-at(x-1,y))/2, gy = (at(x,y+1)-at(x,y-1))/2, m = Math.hypot(gx,gy), i = y*W+x;
      g[i] = m; if (m>0){ nx[i]=gx/m; ny[i]=gy/m; }
      s[i] = clamp((m*Math.max(1,sig)*2.5 - 0.04)/0.26, 0, 1);
    }
    // on ne garde que le sommet de la marche (comme un trait de contour), puis on l'épaissit d'une case
    const crest = new Float32Array(N);
    for (let y=0;y<H;y++) for (let x=0;x<W;x++){
      const i = y*W+x; if (!s[i]) continue;
      const dx = Math.round(nx[i]), dy = Math.round(ny[i]);
      const a = g[clamp(y+dy,0,H-1)*W+clamp(x+dx,0,W-1)], b = g[clamp(y-dy,0,H-1)*W+clamp(x-dx,0,W-1)];
      if (g[i] >= a && g[i] >= b) crest[i] = s[i];
    }
    const band = new Float32Array(N);
    for (let y=0;y<H;y++) for (let x=0;x<W;x++){
      let m = 0; for (let j=-1;j<=1;j++) for (let i=-1;i<=1;i++){ const v = crest[clamp(y+j,0,H-1)*W+clamp(x+i,0,W-1)]; if (v>m) m=v; }
      band[y*W+x] = m;
    }
    return { s, nx, ny, band };
  }

  // src : { width, height, data } (ImageData ou équivalent)
  function sketch(p, src){
    const rand = mulberry32(Math.round(p.seed)*7919 + 3);
    const density = clamp(p.density,10,150)/100, fid = clamp(p.fidelity,0,100)/100, loose = clamp(p.loose,0,100)/100;
    const G = clamp(p.gesture,2,30), sw = Math.max(0.05, p.weight);
    const SW = src.width, SH = src.height;
    const { PW, PH, sx0, sy0, sW, sH, rw, rh, offX, offY } = frameGeometry(p, SW, SH);

    // grille de tons
    const res = Math.round(256 + fid*128);
    const cols = Math.max(2, Math.round(res*rw/Math.max(rw,rh))), rows = Math.max(2, Math.round(res*rh/Math.max(rw,rh)));
    const cw = rw/cols, ch = rh/rows, cA = cw*ch;
    const px = src.data;
    const adj = toneAdjuster(p);
    const tone = new Float32Array(cols*rows), lum = new Float32Array(cols*rows);
    for (let y=0;y<rows;y++) for (let x=0;x<cols;x++){
      let s=0, l=0;
      for (const oy of [0.25,0.75]) for (const ox of [0.25,0.75]){
        const ix = Math.min(SW-1, (sx0 + (x+ox)/cols*sW)|0), iy = Math.min(SH-1, (sy0 + (y+oy)/rows*sH)|0), k=(iy*SW+ix)*4;
        const L = (0.2126*px[k]+0.7152*px[k+1]+0.0722*px[k+2])/255;
        s += (1 - adj(L)) * 0.25; l += L * 0.25;
      }
      tone[y*cols+x] = Math.pow(s, 1.35); lum[y*cols+x] = l;
    }

    // ruptures : mesurées sur la photo brute (avant les niveaux, qui écrasent les clairs)
    const R = clamp(p.ruptures ?? 0, 0, 100)/100;
    const rupt = R > 0 ? ruptureMap(lum, cols, rows, Math.max(0.5, p.ruptScale ?? 1.5)/cw) : null;

    // champ de direction (tenseur de structure) : angle le long des contours + force
    const T = (x,y) => tone[clamp(y,0,rows-1)*cols + clamp(x,0,cols-1)];
    const dir = new Float32Array(cols*rows), str = new Float32Array(cols*rows);
    for (let y=0;y<rows;y++) for (let x=0;x<cols;x++){
      let a=0,b=0,c=0;
      for (let j=-1;j<=1;j++) for (let i=-1;i<=1;i++){
        const gx = T(x+i+1,y+j)-T(x+i-1,y+j), gy = T(x+i,y+j+1)-T(x+i,y+j-1);
        a+=gx*gx; b+=gx*gy; c+=gy*gy;
      }
      if (rupt){   // le trait longe aussi les ruptures, même dans les clairs
        const i = y*cols+x, w = R*rupt.s[i]*rupt.s[i];
        a += w*rupt.nx[i]*rupt.nx[i]; b += w*rupt.nx[i]*rupt.ny[i]; c += w*rupt.ny[i]*rupt.ny[i];
      }
      dir[y*cols+x] = 0.5*Math.atan2(2*b, a-c) + Math.PI/2;
      str[y*cols+x] = Math.min(1, Math.sqrt(a+c)*2);
    }
    // les contours reçoivent un peu plus d'encre avec la fidélité ; les ruptures en demandent
    let total = 0;
    const rem = new Float32Array(cols*rows);
    for (let i=0;i<tone.length;i++){
      tone[i] = Math.min(1, tone[i] + fid*str[i]*Math.sqrt(tone[i])*0.25);
      if (rupt) tone[i] = Math.min(1, tone[i] + R*rupt.band[i]);
      rem[i] = tone[i]; total += tone[i];
    }

    const prio = i => rem[i]/Math.max(0.08, tone[i]);
    // évitement : une case claire attire moins la ligne (0 = v3)
    const A = clamp(p.avoid ?? 0, 0, 100)/100;
    const lure = A > 0 ? Float32Array.from(tone, t => Math.pow(Math.min(1, t/0.4), 2*A)) : null;
    const reach = G/0.025*(1/(1+8*A)), cross = (0.35+fid*2.5)*(1+3*A);
    const cellOf = q => clamp((q.y/ch)|0,0,rows-1)*cols + clamp((q.x/cw)|0,0,cols-1);
    const centre = i => ({ x:(i%cols+0.5)*cw, y:(((i/cols)|0)+0.5)*ch });
    const inRect = (x,y) => ({ x:clamp(x,0,rw), y:clamp(y,0,rh) });
    const along = (i, h) => dir[i] + (Math.cos(dir[i]-h) < 0 ? Math.PI : 0);

    // départ : case la plus sombre (avec un peu d'aléa)
    let start = 0, bs = -1;
    for (let i=0;i<tone.length;i++){ const v = tone[i]*(0.85+0.15*rand()); if (v>bs){bs=v; start=i;} }
    let cur = centre(start), head = rand()*Math.PI*2, drawn = 0;
    const goal = total*cA*density/sw;               // longueur de trait (mm) pour reproduire les tons
    const minStep = Math.max(0.08, Math.min(cw,ch)*0.65);
    const segs = [];

    while (drawn < goal && segs.length < 160000 && total > 0.01){
      // cible : la case la plus « en manque », pas trop loin
      let tgt = cur, ts = -Infinity;
      for (let k=0;k<96;k++){
        const i = (rand()*rem.length)|0, q = centre(i);
        const sc = (lure ? prio(i)*lure[i] : prio(i))/(1 + Math.hypot(q.x-cur.x,q.y-cur.y)/reach);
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
          // on suit le champ de direction sur la longueur du geste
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
        // note : passe-t-elle dans l'encre restante ? pénalité si elle traverse du blanc
        const ns = Math.max(8, Math.min(160, Math.ceil(d/Math.min(cw,ch))));
        let sc = 0;
        for (let k=1;k<=ns;k++){ const i = cellOf(bez(cur,c1,c2,end,k/ns)); sc += prio(i) - (1-tone[i])*cross; }
        sc = sc/ns - d/G*0.025 + prio(ei)*0.18 + rand()*0.025*loose;
        if (sc>bScore){ bScore=sc; best={c1,c2,end,d}; }
      }
      if (!best) break;
      const { c1, c2, end, d } = best;
      // dépôt d'encre le long de la courbe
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

  const api = { sketch, toneAdjuster, frameGeometry, pageSize, PAGES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SketchV4 = api;
})(typeof window !== 'undefined' ? window : globalThis);
