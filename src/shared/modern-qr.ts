import QRCode from 'qrcode';

/** Yuvarlak noktalı, modern köşe gözlü ve ortasında okutma etiketi bulunan SVG QR üretir. */
export function buildModernQrSvg(text: string, label = 'OKUT'): string {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'H' });
  const size = qr.modules.size;
  const data = qr.modules.data;
  const quiet = 2;
  const view = size + quiet * 2;
  const centerStart = Math.floor(size * 0.34);
  const centerEnd = Math.ceil(size * 0.66);

  const isFinder = (r: number, c: number) =>
    (r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7);
  const isCenter = (r: number, c: number) =>
    r >= centerStart && r < centerEnd && c >= centerStart && c < centerEnd;

  const dots: string[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!data[r * size + c] || isFinder(r, c) || isCenter(r, c)) continue;
      const x = c + quiet + 0.08;
      const y = r + quiet + 0.08;
      dots.push(`<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="0.84" height="0.84" rx="0.38"/>`);
    }
  }

  const finder = (ox: number, oy: number) => `
    <rect x="${ox}" y="${oy}" width="7" height="7" rx="1.8" fill="none" stroke="currentColor" stroke-width="1"/>
    <rect x="${ox + 2}" y="${oy + 2}" width="3" height="3" rx="0.9" fill="currentColor"/>
  `;

  const boxW = centerEnd - centerStart;
  const boxX = centerStart + quiet;
  const mid = view / 2;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${view} ${view}" role="img" aria-label="QR Kod" style="color:#0f172a;background:#fff;border-radius:16px;width:100%;height:auto;display:block;">
    <rect width="${view}" height="${view}" rx="2.5" fill="#ffffff"/>
    <g fill="currentColor">${dots.join('')}</g>
    ${finder(quiet + 0.5, quiet + 0.5)}
    ${finder(size - 7 + quiet + 0.5, quiet + 0.5)}
    ${finder(quiet + 0.5, size - 7 + quiet + 0.5)}
    <rect x="${boxX}" y="${boxX}" width="${boxW}" height="${boxW}" rx="1.8" fill="#0f172a"/>
    <text x="${mid}" y="${mid + 0.35}" text-anchor="middle" dominant-baseline="middle" fill="#ffffff" font-family="'Plus Jakarta Sans',sans-serif" font-weight="800" font-size="${(boxW * 0.34).toFixed(2)}" letter-spacing="0.04em">${label}</text>
  </svg>`;
}
