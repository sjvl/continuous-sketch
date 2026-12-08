// gcode-compact-v9.js — réécrit le G-code du slicer (gcode-v6.js) en plus court,
// pour que la copie sur la carte SD (serial-v8.js) tienne sous la limite d'environ 55 s du firmware.
// Mêmes points, seule l'écriture change :
//   - coordonnées relatives (G91) : X.42Y-.31 au lieu de X-12.345 Y56.789
//   - 2 décimales (0,01 mm, plus fin qu'un pas moteur), sans espaces ni 0 inutiles
//   - F seulement quand la vitesse change
//   - écarts calculés depuis les positions absolues arrondies : aucune dérive dans le fichier
//   - une position absolue toutes les RESYNC lignes, au cas où la carte accumulerait des arrondis
// Option simplify (mm) : retire les points alignés à moins de simplify près (Ramer-Douglas-Peucker),
// le tracé ne s'écarte jamais de plus que cette tolérance.
(function(){

const RESYNC = 500;

// centièmes de mm → texte le plus court : 50 → .5, -105 → -1.05, 0 → 0
function num(h){
  const a = Math.abs(h), i = Math.floor(a/100), f = a % 100;
  let s = (i ? String(i) : '') + (f ? '.' + String(f).padStart(2, '0').replace(/0$/, '') : '');
  if (!s) return '0';
  return (h < 0 ? '-' : '') + s;
}

// Ramer-Douglas-Peucker : garde les extrémités et les points qui s'écartent de plus de tol
function simplifyRun(p, tol){
  if (p.length < 3) return p;
  const keep = new Uint8Array(p.length); keep[0] = keep[p.length-1] = 1;
  const stack = [[0, p.length-1]];
  while (stack.length){
    const [a, b] = stack.pop();
    const ax = p[a].x, ay = p[a].y, dx = p[b].x - ax, dy = p[b].y - ay, L = Math.hypot(dx, dy);
    let md = 0, mi = -1;
    for (let i = a+1; i < b; i++){
      const d = L ? Math.abs((p[i].x - ax)*dy - (p[i].y - ay)*dx)/L : Math.hypot(p[i].x - ax, p[i].y - ay);
      if (d > md){ md = d; mi = i; }
    }
    if (md > tol){ keep[mi] = 1; stack.push([a, mi], [mi, b]); }
  }
  return p.filter((_, i) => keep[i]);
}

function compact(gcode, { simplify = 0 } = {}){
  // 1. lecture : lignes de mouvement → points, le reste tel quel
  const items = [];
  let x = 0, y = 0;
  for (const line of gcode.split('\n')){
    const m = line.match(/^(G[01])(\s.*)?$/);
    if (!m){ items.push({ line }); continue; }
    const arg = k => { const a = (m[2] || '').match(new RegExp(k + '(-?[\\d.]+)')); return a ? +a[1] : null; };
    const X = arg('X'), Y = arg('Y'), F = arg('F');
    if (X !== null) x = X;
    if (Y !== null) y = Y;
    items.push({ g: m[1], x, y, f: F });
  }

  // 2. simplification des suites de G1 (traits stylo baissé), départ compris
  if (simplify > 0){
    const out = [];
    for (let i = 0; i < items.length;){
      if (items[i].g !== 'G1'){ out.push(items[i]); i++; continue; }
      let j = i; while (j < items.length && items[j].g === 'G1' && items[j].f === items[i].f) j++;
      // point de départ du trait : le dernier mouvement avant (souvent séparé par un M280)
      let prev = null; for (let k = out.length-1; k >= 0; k--) if (out[k].g){ prev = out[k]; break; }
      const run = prev ? [prev, ...items.slice(i, j)] : items.slice(i, j);
      const kept = simplifyRun(run, simplify);
      out.push(...(prev ? kept.slice(1) : kept));
      i = j;
    }
    items.length = 0; items.push(...out);
  }

  // 3. écriture : relatif compact, position absolue au départ et toutes les RESYNC lignes
  const out = [];
  let cx = null, cy = null, lastF = null, sinceAbs = 0, lastMotion = -1;
  for (const it of items){
    if (!it.g){ out.push(it.line); continue; }
    const hx = Math.round(it.x*100), hy = Math.round(it.y*100);
    const f = it.f !== null && it.f !== lastF ? 'F' + it.f : '';
    if (it.f !== null) lastF = it.f;
    if (cx === null || sinceAbs >= RESYNC){
      out.push('G90', `${it.g}X${num(hx)}Y${num(hy)}${f}`, 'G91');
      sinceAbs = 0;
    } else {
      const dx = hx - cx, dy = hy - cy;
      if (!dx && !dy && !f) continue;   // déplacement nul après arrondi
      out.push(`${it.g}${dx ? 'X' + num(dx) : ''}${dy ? 'Y' + num(dy) : ''}${f}`);
      sinceAbs++;
    }
    cx = hx; cy = hy; lastMotion = out.length - 1;
  }
  // repasser en absolu après le dernier mouvement (et pour le prochain fichier)
  if (lastMotion >= 0) out.splice(lastMotion + 1, 0, 'G90');
  return out.join('\n');
}

window.GcodeCompact = { compact, simplifyRun, num };
})();
