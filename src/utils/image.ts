export interface CompressedImage {
  base64: string;
  mimeType: string;
  previewUrl: string;
}

const MAX_EDGE = 1280;
const JPEG_QUALITY = 0.84;

export async function compressImageFile(file: File): Promise<CompressedImage> {
  const dataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(dataUrl);

  const scale = Math.min(1, MAX_EDGE / Math.max(img.width, img.height));
  const targetWidth = Math.max(1, Math.round(img.width * scale));
  const targetHeight = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const [, base64 = ''] = dataUrl.split(',');
    return {
      base64,
      mimeType: file.type || 'image/jpeg',
      previewUrl: dataUrl,
    };
  }

  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
  const compressedDataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  const [, base64 = ''] = compressedDataUrl.split(',');

  return {
    base64,
    mimeType: 'image/jpeg',
    previewUrl: compressedDataUrl,
  };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('تعذّر قراءة ملف الصورة.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('تعذّر تحميل الصورة.'));
    img.src = src;
  });
}
