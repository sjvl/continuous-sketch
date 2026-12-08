// serial-v7.js — envoie le G-code sur la carte SD du Makelangelo par USB (WebSerial),
// puis lance le dessin depuis la SD. Une fois lancé, l'ordinateur peut être débranché.
//
// Protocole Marlin (vérifié dans Marlin-Makelangelo5) :
//   M21                      carte SD
//   M110 N0                  remise à zéro des numéros de ligne
//   M28 sketch.gco           ouvre le fichier (nom 8.3 obligatoire)
//   N1 G0 X… Y…*cs  …        pendant M28, chaque ligne DOIT avoir N<n> et *<checksum>,
//                            sinon « No Checksum with line number » et la ligne est refusée.
//                            Le firmware retire N et * avant d'écrire sur la carte.
//                            Ligne abîmée → « Resend: n » : on renvoie à partir de n.
//   M29                      ferme le fichier
//   M23 sketch.gco · M24     sélectionne et lance le dessin
(function(){

const BAUD = 250000;
const FILENAME = 'sketch.gco';
const sleep = ms => new Promise(r => setTimeout(r, ms));

// N<n> <commande>*<checksum> (XOR de tous les caractères avant *)
function numbered(n, cmd){
  const s = `N${n} ${cmd}`;
  let cs = 0; for (let i=0;i<s.length;i++) cs ^= s.charCodeAt(i);
  return `${s}*${cs}`;
}

// lignes utiles : sans commentaires ni lignes vides
function commands(gcode){
  return gcode.split('\n').map(l => l.replace(/;.*$/, '').trim()).filter(Boolean);
}

async function getPort(){
  if (!('serial' in navigator)) throw new Error("WebSerial indisponible : ouvre la page dans Chrome ou Edge.");
  const known = await navigator.serial.getPorts();   // port déjà autorisé une fois
  return known[0] || navigator.serial.requestPort();
}

// Connexion : lecture ligne par ligne, envoi d'une commande et attente du « ok »
async function connect(port){
  await port.open({ baudRate: BAUD });
  const decoder = new TextDecoderStream();
  const piped = port.readable.pipeTo(decoder.writable).catch(()=>{});
  const reader = decoder.readable.getReader();
  const writer = port.writable.getWriter();
  const enc = new TextEncoder();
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

  function nextLine(timeout){
    if (pending.length) return Promise.resolve(pending.shift());
    return new Promise((ok, ko) => {
      const t = setTimeout(() => { waiter = null; ko(new Error('la machine ne répond plus')); }, timeout);
      waiter = l => { clearTimeout(t); waiter = null; ok(l); };
    });
  }

  // envoie une ligne, lit jusqu'au « ok » ; renvoie les lignes reçues et un éventuel Resend
  async function command(cmd, timeout = 10000){
    await writer.write(enc.encode(cmd + '\n'));
    const lines = []; let resend = null;
    for (;;){
      const l = await nextLine(timeout);
      if (l.startsWith('ok')) return { lines, resend };
      const m = l.match(/^Resend:\s*(\d+)/i);
      if (m) resend = +m[1];
      lines.push(l);
    }
  }

  // ouvrir le port redémarre la carte : attendre la fin du démarrage (plus rien ne arrive)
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

  return { command, waitBoot, close };
}

/**
 * Copie le G-code sur la SD (sketch.gco) et lance le dessin.
 * onStatus(texte) : avancement ; signal : AbortSignal pour annuler la copie.
 */
async function sendToSd(gcode, { onStatus = () => {}, signal } = {}){
  const cmds = commands(gcode);
  const port = await getPort();
  onStatus('Connexion à la machine…');
  const c = await connect(port);
  let saving = false;
  try {
    await c.waitBoot();
    await c.command('M21');
    await c.command('M110 N0');
    const open = await c.command(`M28 ${FILENAME}`);
    if (!open.lines.some(l => l.includes('Writing to file'))) throw new Error('impossible d\'ouvrir le fichier sur la carte SD (' + open.lines.join(' · ') + ')');
    saving = true;

    let i = 0, retries = 0, lastUi = 0;
    const t0 = performance.now();
    while (i < cmds.length){
      if (signal && signal.aborted) throw new Error('envoi annulé');
      const r = await c.command(numbered(i+1, cmds[i]));
      if (r.resend != null){
        if (++retries > 20) throw new Error('trop d\'erreurs de transmission (' + r.lines.join(' · ') + ')');
        i = r.resend - 1;   // Resend: n → la ligne N<n> est cmds[n-1]
        continue;
      }
      retries = 0; i++;
      const now = performance.now();
      if (now - lastUi > 250){
        lastUi = now;
        const rate = i / ((now - t0)/1000), left = Math.ceil((cmds.length - i)/rate);
        onStatus(`Copie sur la carte SD : ${Math.floor(100*i/cmds.length)} % · ${Math.round(rate)} lignes/s · encore ~${left} s`);
      }
    }

    await c.command('M29'); saving = false;
    const sel = await c.command(`M23 ${FILENAME}`);
    if (!sel.lines.some(l => l.startsWith('File opened'))) throw new Error('fichier introuvable sur la carte SD (' + sel.lines.join(' · ') + ')');
    await c.command('M24');
    return { lines: cmds.length, seconds: (performance.now() - t0)/1000 };
  } catch(e){
    if (saving) { try { await c.command('M29', 3000); } catch(_){} }
    throw e;
  } finally {
    await c.close();
  }
}

window.SdUpload = { sendToSd, numbered, commands };
})();
