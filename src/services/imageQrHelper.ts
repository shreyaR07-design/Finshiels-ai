import jsQR from 'jsqr';

/**
 * Extracts a QR payload (such as upi://pay?... or https://...) from a browser image data URL.
 * Returns null cleanly if no QR code is detected or canvas decoding fails.
 */
export async function extractQrPayloadFromDataUrl(dataUrl: string): Promise<string | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !dataUrl) {
    return null;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 1200;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round((img.width || 600) * scale));
        const height = Math.max(1, Math.round((img.height || 400) * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const imageData = ctx.getImageData(0, 0, width, height);
        const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'attemptBoth',
        });
        resolve(decoded?.data?.trim() || null);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}
