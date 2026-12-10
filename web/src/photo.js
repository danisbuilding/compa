// Turns a phone photo into a Tamero listing photo: background removed (in the browser,
// with @imgly/background-removal), the piece set on a soft studio backdrop with a
// shadow, inside a white mat with a hairline border. 4:5, 1200×1500.
const W = 1200;
const H = 1500;
const MAT = 44;

function alphaBox(img) {
  const s = 240 / Math.max(img.width, img.height);
  const w = Math.max(1, Math.round(img.width * s));
  const h = Math.max(1, Math.round(img.height * s));
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3] > 24) {
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (x > x1) x1 = x;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return { x: 0, y: 0, w: img.width, h: img.height };
  return { x: x0 / s, y: y0 / s, w: (x1 - x0 + 1) / s, h: (y1 - y0 + 1) / s };
}

function drawFrame(ctx) {
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);
  const g = ctx.createLinearGradient(0, MAT, 0, H - MAT);
  g.addColorStop(0, '#F5F3EF');
  g.addColorStop(0.72, '#EFEBE5');
  g.addColorStop(1, '#E6E1D9');
  ctx.fillStyle = g;
  ctx.fillRect(MAT, MAT, W - MAT * 2, H - MAT * 2);
}

function hairline(ctx) {
  ctx.strokeStyle = 'rgba(180,156,118,0.8)'; // sand hairline
  ctx.lineWidth = 2;
  ctx.strokeRect(MAT - 14, MAT - 14, W - (MAT - 14) * 2, H - (MAT - 14) * 2);
}

async function encode(canvas) {
  for (const type of ['image/webp', 'image/jpeg']) {
    const blob = await canvas.convertToBlob({ type, quality: 0.86 });
    if (blob.type === type) return blob;
  }
  return canvas.convertToBlob({ type: 'image/png' });
}

export async function framePhoto(file, { clean = true, onProgress } = {}) {
  let cutout = null;
  if (clean) {
    try {
      onProgress?.('model');
      const { removeBackground } = await import('@imgly/background-removal');
      cutout = await removeBackground(file, {
        output: { format: 'image/png' },
        progress: (key, current, total) => onProgress?.(key.startsWith('fetch') ? 'model' : 'cleaning', total ? current / total : 0),
      });
    } catch (e) {
      console.warn('background removal failed', e);
      cutout = null;
    }
  }
  onProgress?.('framing');
  const canvas = new OffscreenCanvas(W, H);
  const ctx = canvas.getContext('2d');
  drawFrame(ctx);

  if (cutout) {
    const img = await createImageBitmap(cutout);
    const box = alphaBox(img);
    const maxW = (W - MAT * 2) * 0.8;
    const maxH = (H - MAT * 2) * 0.72;
    const s = Math.min(maxW / box.w, maxH / box.h);
    const dw = box.w * s, dh = box.h * s;
    const dx = (W - dw) / 2;
    const base = H - MAT - (H - MAT * 2) * 0.13;
    const dy = base - dh;
    // soft contact shadow
    ctx.save();
    ctx.translate(W / 2, base + 4);
    ctx.scale(Math.max(dw * 0.55, 60) / 40, 0.6);
    const sh = ctx.createRadialGradient(0, 0, 0, 0, 0, 40);
    sh.addColorStop(0, 'rgba(30,30,30,0.32)');
    sh.addColorStop(1, 'rgba(30,30,30,0)');
    ctx.fillStyle = sh;
    ctx.beginPath();
    ctx.arc(0, 0, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.drawImage(img, box.x, box.y, box.w, box.h, dx, dy, dw, dh);
  } else {
    const img = await createImageBitmap(file);
    const aw = W - MAT * 2, ah = H - MAT * 2;
    const s = Math.max(aw / img.width, ah / img.height);
    const sw = aw / s, sh = ah / s;
    ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, MAT, MAT, aw, ah);
  }
  hairline(ctx);
  const blob = await encode(canvas);
  return { blob, width: W, height: H };
}
