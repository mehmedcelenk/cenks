/** Her iOS/Android kamerasında anında okunan, 4 modül beyaz çerçeveli, dış köşeleri oval standart SVG QR üretir. */
export async function buildModernQrSvg(text: string): Promise<string> {
  const { default: QRCode } = await import('qrcode');
  const rawSvg = await QRCode.toString(text, {
    type: 'svg',
    margin: 4,
    errorCorrectionLevel: 'M',
    color: { dark: '#000000', light: '#ffffff' },
  });
  return rawSvg.replace(
    '<svg ',
    '<svg role="img" aria-label="QR Kod" style="display:block;width:100%;height:auto;border-radius:16px;background:#ffffff;" ',
  );
}
