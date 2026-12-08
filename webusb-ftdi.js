// webusb-ftdi.js — port série par WebUSB pour la puce FTDI FT232R de la carte (MKS BASE 1.4/1.5).
// Sur Android, Chrome a Web Serial mais ne voit pas les ports USB ; WebUSB, lui, accède à la puce.
// FtdiPort se présente comme un SerialPort de Web Serial (open, readable, writable, close),
// pour que serial-v8.js l'utilise sans changement.
//
// Commandes FTDI (requêtes « vendor » vers l'appareil, comme le pilote ftdi_sio de Linux) :
//   0 RESET · 1 MODEM_CTRL (DTR/RTS) · 2 FLOW_CTRL · 3 BAUD_RATE · 4 DATA (8N1) · 9 LATENCY_TIMER
// Chaque paquet reçu (64 octets max) commence par 2 octets d'état, à retirer.
(function(){

const FTDI_VENDOR = 0x0403;
const RESET = 0, MODEM_CTRL = 1, FLOW_CTRL = 2, BAUD_RATE = 3, DATA = 4, LATENCY_TIMER = 9;
const DTR_ON = 0x0101, DTR_OFF = 0x0100, RTS_ON = 0x0202, RTS_OFF = 0x0200;
const PACKET = 64;
// Par défaut la puce attend 16 ms avant de renvoyer une réponse courte (un « ok ») :
// c'est ce qui limitait chaque aller-retour. 2 ms suffit.
const LATENCY_MS = 2;
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Diviseur de vitesse des FT232R/FT232BM : horloge 3 MHz, diviseur en huitièmes (libftdi, ftdi_sio)
// 250000 baud → 3 000 000 / 250 000 = 12 tout rond → valeur 0x000C.
function baudValue(baud){
  const FRAC = [0, 3, 2, 4, 1, 5, 6, 7];
  const eighths = Math.round(24000000 / baud);
  let v = (eighths >> 3) | (FRAC[eighths & 7] << 14);
  if (v === 1) v = 0;            // 3 Mbaud
  else if (v === 0x4001) v = 1;  // 2 Mbaud
  return { value: v & 0xFFFF, index: v >> 16 };
}

// retire les 2 octets d'état au début de chaque paquet de 64
function stripStatus(bytes){
  const out = [];
  for (let i = 0; i < bytes.length; i += PACKET) out.push(...bytes.subarray(i + 2, Math.min(i + PACKET, bytes.length)));
  return Uint8Array.from(out);
}

class FtdiPort {
  constructor(device){ this.device = device; this.readable = null; this.writable = null; }

  async control(request, value, index = 0){
    const r = await this.device.controlTransferOut({ requestType: 'vendor', recipient: 'device', request, value, index });
    if (r.status !== 'ok') throw new Error('la puce FTDI refuse la commande ' + request);
  }

  // DTR/RTS : comme Web Serial, ils restent levés tant que le port est ouvert
  async setSignals({ dataTerminalReady, requestToSend } = {}){
    if (dataTerminalReady !== undefined) await this.control(MODEM_CTRL, dataTerminalReady ? DTR_ON : DTR_OFF);
    if (requestToSend !== undefined) await this.control(MODEM_CTRL, requestToSend ? RTS_ON : RTS_OFF);
  }

  async open({ baudRate }){
    const d = this.device;
    await d.open();
    if (d.configuration === null) await d.selectConfiguration(1);
    const iface = d.configuration.interfaces[0];
    await d.claimInterface(iface.interfaceNumber);
    const eps = iface.alternate.endpoints;
    this.inEp = eps.find(e => e.direction === 'in').endpointNumber;
    this.outEp = eps.find(e => e.direction === 'out').endpointNumber;

    await this.control(RESET, 0);
    const b = baudValue(baudRate);
    await this.control(BAUD_RATE, b.value, b.index);
    await this.control(DATA, 0x0008);            // 8 bits, sans parité, 1 bit de stop
    await this.control(FLOW_CTRL, 0);
    await this.control(LATENCY_TIMER, LATENCY_MS);
    // redémarre la carte comme à l'ouverture d'un port sur l'ordinateur (DTR relâché puis levé) :
    // remet à zéro le compteur du firmware (copie abandonnée vers 55 s)
    await this.setSignals({ dataTerminalReady: false, requestToSend: false });
    await sleep(100);
    await this.setSignals({ dataTerminalReady: true, requestToSend: true });
    await this.control(RESET, 1);                // vide ce que la puce a déjà reçu

    let closed = false;
    this.readable = new ReadableStream({
      pull: async ctrl => {
        for (;;){
          let r;
          try { r = await d.transferIn(this.inEp, 4096); }
          catch(e){ try { if (!closed) ctrl.error(e); else ctrl.close(); } catch(_){} return; }
          if (r.status === 'stall'){ await d.clearHalt('in', this.inEp); continue; }
          const data = stripStatus(new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength));
          if (data.length){ ctrl.enqueue(data); return; }   // sinon : paquet d'état seul, on relit
        }
      },
      cancel: () => { closed = true; }
    });
    this.writable = new WritableStream({
      write: async chunk => {
        const r = await d.transferOut(this.outEp, chunk);
        if (r.status !== 'ok') throw new Error('envoi USB impossible');
      }
    });
    this._closed = () => { closed = true; };
  }

  async close(){
    if (this._closed) this._closed();
    try { await this.device.releaseInterface(0); } catch(e){}
    try { await this.device.close(); } catch(e){}
  }
}

// appareil FTDI déjà autorisé, sinon fenêtre de choix (à appeler pendant un clic)
async function requestPort(){
  if (!('usb' in navigator)) throw new Error('WebUSB indisponible : ouvre la page dans Chrome.');
  const known = (await navigator.usb.getDevices()).filter(d => d.vendorId === FTDI_VENDOR);
  const device = known[0] || await navigator.usb.requestDevice({ filters: [{ vendorId: FTDI_VENDOR }] });
  return new FtdiPort(device);
}

window.WebUsbFtdi = { requestPort, FtdiPort, baudValue, stripStatus };
})();
