import { readBarcodes, prepareZXingModule } from './vendor/reader/index.js';
import { PacketReceiver } from './protocol.js';

const $ = id => document.getElementById(id);
const status = $('status'), video = $('video'), start = $('start'), link = $('save');
const canvas = document.createElement('canvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
const wasmURL = new URL('./vendor/reader/zxing_reader.wasm', import.meta.url);

let stream, run = 0, active = false;
function stopCamera() {
  run++;
  active = false;
  stream?.getTracks().forEach(track => track.stop());
  stream = null;
  video.srcObject = null;
  start.disabled = false;
}

async function loop(token, receiver, started) {
  if (token !== run || !active) return;
  try {
    if (video.readyState >= 2 && video.videoWidth && video.videoHeight) {
      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      }
      ctx.drawImage(video, 0, 0);
      const results = await readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), {
        formats: ['QRCode'], maxNumberOfSymbols: 9, tryHarder: false, tryRotate: false, tryInvert: false,
      });
      if (token !== run) return;
      for (const result of results) receiver.push(result.bytes);
      if (receiver.total) {
        $('progress').value = receiver.rank / receiver.total;
        const rate = receiver.rank * receiver.size / 1024 / Math.max(1, (performance.now() - started) / 1000);
        $('stats').textContent = `${receiver.rank}/${receiver.total} blocks · ${rate.toFixed(1)} KiB/s`;
      }
      if (receiver.complete) {
        const { name, blob } = await receiver.file();
        if (token !== run) return;
        link.href = URL.createObjectURL(blob);
        link.download = name;
        link.hidden = false;
        status.textContent = 'Verified: ' + name;
        stopCamera();
        return;
      }
    }
    requestAnimationFrame(() => loop(token, receiver, started));
  } catch (error) {
    if (token !== run) return;
    stopCamera();
    status.textContent = String(error);
  }
}

start.onclick = async () => {
  if (start.disabled) return;
  const token = ++run;
  start.disabled = true;
  if (link.hasAttribute('href')) URL.revokeObjectURL(link.href);
  link.removeAttribute('href');
  link.hidden = true;
  $('progress').value = 0;
  $('stats').textContent = '';
  try {
    const next = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
      audio: false,
    });
    if (token !== run) {
      next.getTracks().forEach(track => track.stop());
      return;
    }
    stream = next;
    video.srcObject = stream;
    await video.play();
    if (token !== run) return;
    active = true;
    status.textContent = 'Receiving';
    requestAnimationFrame(() => loop(token, new PacketReceiver(), performance.now()));
  } catch (error) {
    if (token !== run) return;
    stopCamera();
    status.textContent = String(error);
  }
};

$('stop').disabled = true;
$('stop').onclick = () => {
  stopCamera();
  status.textContent = 'Stopped';
};

try {
  await prepareZXingModule({
    fireImmediately: true,
    overrides: {
      locateFile(file) {
        if (file !== 'zxing_reader.wasm') throw new Error('Unexpected decoder asset: ' + file);
        return wasmURL.href;
      },
    },
  });
  start.disabled = false;
  $('stop').disabled = false;
  status.textContent = 'Ready';
} catch (error) {
  status.textContent = 'Decoder failed: ' + error;
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {
    $('stats').textContent = 'Offline setup failed. Reload while online.';
  });
}
