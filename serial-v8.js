// serial-v8.js — copie le G-code sur la carte SD du Makelangelo par USB (WebSerial)
// avec le transfert binaire de Marlin (BINARY_FILE_TRANSFER, compression heatshrink),
// puis lance le dessin depuis la SD. Une fois lancé, l'ordinateur peut être débranché.
//
// Portage en JavaScript de buildroot/share/scripts/MarlinBinaryProtocol.py, vérifié
// contre Marlin/src/feature/binary_stream.h (Marlin-Makelangelo5) :
//   M21 · M28 B1                     ASCII : carte SD, passage en binaire
//   SYNC        → ss<sync>,<taille max d'un paquet>,<version>
//   QUERY       → PFT:version:0.1.0:compression:heatshrink,8,4
//   OPEN        → PFT:success        (fichier sketch.gco, compressé)
//   WRITE × n   → ok<sync>           un paquet à la fois ; rs<sync> = renvoyer
//   CLOSE       → PFT:success
//   CLOSE (ctrl)                     retour en ASCII
//   M21 · M23 sketch.gco · M24       ASCII : remonte la carte (CLOSE l'a démontée), lance le dessin
//
// Paquet : AD B5 | sync | protocole<<4|type | taille (2) | checksum en-tête (2) | données | checksum (2)
// Checksums : Fletcher-16 de Marlin, en-tête sans le jeton, paquet = en-tête + données.
(function(){

const BAUD = 250000;
const FILENAME = 'sketch.gco';    // format 8.3 obligatoire
const RESPONSE_TIMEOUT = 1000;    // ms, comme MarlinBinaryProtocol.py
const MAX_ATTEMPTS = 20;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const CONTROL = 0, FILE_TRANSFER = 1;
const SYNC = 1, CONTROL_CLOSE = 2;
const QUERY = 0, OPEN = 1, CLOSE = 2, WRITE = 3, ABORT = 4;

// ---------- Compression heatshrink (fenêtre 2^8, lookahead 2^4) ----------
// Flux de bits, bit de poids fort d'abord :
//   1 + octet (8 bits)                         littéral
//   0 + (distance-1) (W bits) + (longueur-1) (L bits)   répétition des octets précédents
// Le décodeur de Marlin (libs/heatshrink/heatshrink_decoder.cpp) lit exactement ça.
function heatshrinkEncode(input, W = 8, L = 4){
  const win = 1 << W, maxLen = 1 << L, n = input.length;
  const out = []; let cur = 0, nbits = 0;
  const put = (v, count) => {
    for (let b = count-1; b >= 0; b--){
      cur = (cur << 1) | ((v >> b) & 1);
      if (++nbits === 8){ out.push(cur); cur = 0; nbits = 0; }
    }
  };
  // chaînes de positions par paire d'octets, pour trouver vite les répétitions
  const head = new Int32Array(65536).fill(-1), prev = new Int32Array(n);
  const insert = i => { if (i+1 < n){ const h = (input[i] << 8) | input[i+1]; prev[i] = head[h]; head[h] = i; } };
  let i = 0;
  while (i < n){
    let bestLen = 0, bestDist = 0;
    if (i+1 < n){
      for (let j = head[(input[i] << 8) | input[i+1]]; j >= 0 && i - j <= win; j = prev[j]){
        let l = 0;
        while (l < maxLen && i+l < n && input[j+l] === input[i+l]) l++;
        if (l > bestLen){ bestLen = l; bestDist = i - j; if (l === maxLen) break; }
      }
    }
    if (bestLen >= 2){                       // 13 bits au lieu de 18 pour deux littéraux
      put(0, 1); put(bestDist - 1, W); put(bestLen - 1, L);
      for (let k = 0; k < bestLen; k++) insert(i + k);
      i += bestLen;
    } else {
      put(1, 1); put(input[i], 8);
      insert(i); i++;
    }
  }
  if (nbits) out.push(cur << (8 - nbits));   // bits de bourrage à 0 : ignorés par le décodeur
  return Uint8Array.from(out);
}

// ---------- Paquets ----------
function fletcher(cs, v){
  const lo = ((cs & 0xFF) + v) % 255;
  return ((((cs >> 8) + lo) % 255) << 8) | lo;
}
function buildPacket(sync, protocol, type, data = new Uint8Array(0)){
  const hdr = [sync & 0xFF, ((protocol & 0xF) << 4) | (type & 0xF), data.length & 0xFF, data.length >> 8];
  let cs = 0; for (const b of hdr) cs = fletcher(cs, b);
  hdr.push(cs & 0xFF, cs >> 8);
  const bytes = [0xAD, 0xB5, ...hdr];
  if (data.length){
    let ps = 0; for (const b of hdr) ps = fletcher(ps, b); for (const b of data) ps = fletcher(ps, b);
    bytes.push(...data, ps & 0xFF, ps >> 8);
  }
  return Uint8Array.from(bytes);
}

async function getPort(){
  if (!('serial' in navigator)) throw new Error("WebSerial indisponible : ouvre la page dans Chrome ou Edge.");
  const known = await navigator.serial.getPorts();   // port déjà autorisé une fois
  return known[0] || navigator.serial.requestPort();
}

// ---------- Connexion : lignes reçues, envoi d'octets ----------
async function connect(port){
  await port.open({ baudRate: BAUD });
  const decoder = new TextDecoderStream();
  const piped = port.readable.pipeTo(decoder.writable).catch(()=>{});
  const reader = decoder.readable.getReader();
  const writer = port.writable.getWriter();
  let buf = '', lastRx = performance.now(), waiter = null;
  const pending = [];

  (async () => {
    try {
      for (;;){
        const { value, done } = await reader.read();
        if (done) break;
        lastRx = performance.now(); buf += value;
        let i;
        while ((i = buf.indexOf('\n')) >= 0){
          const line = buf.slice(0, i).trim(); buf = buf.slice(i+1);
          if (!line) continue;
          if (waiter) waiter(line); else pending.push(line);
        }
      }
    } catch(e){}
  })();

  // prochaine ligne reçue, ou null après timeout ms
  function nextLine(timeout){
    if (pending.length) return Promise.resolve(pending.shift());
    return new Promise(ok => {
      const t = setTimeout(() => { waiter = null; ok(null); }, Math.max(0, timeout));
      waiter = l => { clearTimeout(t); waiter = null; ok(l); };
    });
  }

  // ouvrir le port redémarre la carte : attendre la fin du démarrage (plus rien n'arrive)
  async function waitBoot(){
    const t0 = performance.now();
    for (;;){
      await sleep(100);
      const now = performance.now();
      if (now - t0 > 10000 || (now - t0 > 3000 && now - lastRx > 1000)) break;
    }
    pending.length = 0;
  }

  async function close(){
    try { await reader.cancel(); } catch(e){}
    await piped;
    try { writer.releaseLock(); } catch(e){}
    try { await port.close(); } catch(e){}
  }

  return { write: bytes => writer.write(bytes), nextLine, waitBoot, close };
}

// ---------- Protocole binaire ----------
function binaryProtocol(c){
  let sync = 0, blockSize = 0, errors = 0;
  const pft = [];   // réponses PFT:… mises de côté

  // lignes ASCII : envoie une commande, attend « ok »
  async function ascii(cmd, timeout = 10000){
    await c.write(new TextEncoder().encode(cmd + '\n'));
    const lines = [], end = performance.now() + timeout;
    for (;;){
      const l = await c.nextLine(end - performance.now());
      if (l === null) throw new Error(`la machine ne répond pas à ${cmd}`);
      if (l === 'ok' || l.startsWith('ok ')) return lines;
      lines.push(l);
    }
  }

  function keep(l){
    if (l.startsWith('PFT:') || l.startsWith('PTF:')){
      if (l === 'PFT:ioerror') throw new Error('erreur d\'écriture sur la carte SD');
      // plus de fichier ouvert : la carte a abandonné le transfert (et supprimé le fichier)
      if (l === 'PFT:invalid' || l === 'PTF:invalid'){ const e = new Error('la carte a abandonné le fichier'); e.code = 'invalid'; throw e; }
      pft.push(l);
    }
    if (l.startsWith('fe')) throw new Error('erreur fatale du transfert (' + l + ')');
  }

  // SYNC : la carte donne son numéro de paquet et la taille maximale d'un paquet
  async function synchronize(){
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++){
      await c.write(buildPacket(sync, CONTROL, SYNC));
      const end = performance.now() + RESPONSE_TIMEOUT;
      for (;;){
        const l = await c.nextLine(end - performance.now());
        if (l === null) break;
        const m = l.match(/^ss(\d+),(\d+),/);
        if (m){ sync = +m[1]; blockSize = +m[2]; return blockSize; }
      }
    }
    throw new Error('la machine ne passe pas en transfert binaire');
  }

  // envoie un paquet et attend ok<sync> ; renvoie le même paquet si rs<sync> ou sans réponse
  async function send(protocol, type, data){
    const packet = buildPacket(sync, protocol, type, data);
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++){
      await c.write(packet);
      const end = performance.now() + RESPONSE_TIMEOUT;
      for (;;){
        const l = await c.nextLine(end - performance.now());
        if (l === null){ errors++; break; }                 // perdu : renvoyer
        const ok = l.match(/^ok(\d+)$/);
        if (ok){
          if (+ok[1] === sync){ sync = (sync + 1) & 0xFF; return; }
          continue;                                         // ok en double d'un paquet précédent
        }
        if (/^rs\d+/.test(l)){ errors++; break; }           // abîmé : renvoyer
        keep(l);
      }
    }
    throw new Error('trop d\'erreurs de transmission');
  }

  async function response(timeout = 5000){
    const end = performance.now() + timeout;
    while (!pft.length){
      const l = await c.nextLine(end - performance.now());
      if (l === null) throw new Error('la machine ne répond plus');
      keep(l);
    }
    return pft.shift();
  }

  return { ascii, synchronize, send, response, errors: () => errors };
}

/**
 * Copie le G-code sur la SD (sketch.gco) et lance le dessin.
 * onStatus(texte) : avancement ; signal : AbortSignal pour annuler la copie ;
 * port : un port déjà choisi (par ex. WebUsbFtdi sur Android), sinon port Web Serial.
 */
async function sendToSd(gcode, { onStatus = () => {}, signal, port: given } = {}){
  const raw = new TextEncoder().encode(gcode);
  const port = given || await getPort();
  onStatus('Connexion à la machine…');
  const c = await connect(port);
  const tBoot = performance.now();   // ouvrir le port redémarre la carte
  const since = () => Math.round((performance.now() - tBoot)/1000);
  const p = binaryProtocol(c);
  let binary = false, open = false, pct = 0;
  try {
    await c.waitBoot();
    await p.ascii('M21');
    await p.ascii('M28 B1');
    binary = true;
    const size = await p.synchronize();

    await p.send(FILE_TRANSFER, QUERY);
    const version = await p.response();
    const hs = version.match(/compression:heatshrink,(\d+),(\d+)/);
    const data = hs ? heatshrinkEncode(raw, +hs[1], +hs[2]) : raw;

    const name = new TextEncoder().encode(FILENAME);
    const openPayload = Uint8Array.from([0, hs ? 1 : 0, ...name, 0]);   // pas de test à vide, compression, nom\0
    await p.send(FILE_TRANSFER, OPEN, openPayload);
    let r = await p.response();
    if (r === 'PFT:busy'){                     // transfert précédent interrompu : on le purge
      await p.send(FILE_TRANSFER, ABORT); await p.response();
      await p.send(FILE_TRANSFER, OPEN, openPayload);
      r = await p.response();
    }
    if (r !== 'PFT:success') throw new Error('impossible d\'ouvrir le fichier sur la carte SD (' + r + ')');
    open = true;

    const t0 = performance.now();
    let lastUi = 0;
    for (let i = 0; i < data.length; i += size){
      if (signal && signal.aborted) throw new Error('envoi annulé');
      await p.send(FILE_TRANSFER, WRITE, data.subarray(i, i + size));
      const now = performance.now();
      if (now - lastUi > 250){
        lastUi = now;
        const done = Math.min(i + size, data.length), rate = done / ((now - t0)/1000);
        pct = Math.floor(100*done/data.length);
        onStatus(`Copie sur la carte SD : ${pct} % · ${(rate*raw.length/data.length/1024).toFixed(1)} Ko/s · encore ~${Math.ceil((data.length - done)/rate)} s · ${since()} s depuis la connexion`);
      }
    }

    await p.send(FILE_TRANSFER, CLOSE);
    r = await p.response();
    if (r !== 'PFT:success') throw new Error('fermeture du fichier impossible (' + r + ')');
    open = false;
    await p.send(CONTROL, CONTROL_CLOSE); binary = false;

    await p.ascii('M21');   // la fermeture du transfert binaire démonte la carte (card.release)
    const sel = await p.ascii(`M23 ${FILENAME}`);
    if (!sel.some(l => l.startsWith('File opened'))) throw new Error('fichier introuvable sur la carte SD (' + sel.join(' · ') + ')');
    await p.ascii('M24');
    return { bytes: raw.length, compressed: data.length, seconds: (performance.now() - t0)/1000, sinceBoot: since(), errors: p.errors() };
  } catch(e){
    if (e.code === 'invalid'){
      open = false;   // déjà abandonné par la carte
      e.message = `la carte a abandonné le fichier à ${pct} %, ${since()} s après la connexion (le firmware coupe les transferts vers 55 s)`;
    }
    try {
      if (open) { await p.send(FILE_TRANSFER, ABORT); await p.response(1000); }
      if (binary) await p.send(CONTROL, CONTROL_CLOSE);
    } catch(_){}
    throw e;
  } finally {
    await c.close();
  }
}

window.SdBinary = { sendToSd, heatshrinkEncode, buildPacket };
})();
