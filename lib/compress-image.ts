const MAX_LONG_SIDE_PX = 1400;
const JPEG_QUALITY = 0.8;

function isHeicLike(file: File): boolean {
  const type = file.type.toLowerCase();
  const name = file.name.toLowerCase();

  return (
    type.includes("heic") ||
    type.includes("heif") ||
    name.endsWith(".heic") ||
    name.endsWith(".heif") ||
    name.endsWith(".hif")
  );
}

function canvasToJpegBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", JPEG_QUALITY);
  });
}

/**
 * Resize and compress a photo before posting to /api/solve-image.
 * HEIC/HEIF and any format the browser canvas cannot decode fall back to the
 * original file so iPhone uploads keep working.
 */
export async function compressImageForUpload(file: File): Promise<File> {
  if (typeof window === "undefined" || isHeicLike(file)) {
    return file;
  }

  try {
    const bitmap = await createImageBitmap(file);
    const longSide = Math.max(bitmap.width, bitmap.height);
    const scale = longSide > MAX_LONG_SIDE_PX ? MAX_LONG_SIDE_PX / longSide : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext("2d");

    if (!context) {
      bitmap.close();
      return file;
    }

    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const blob = await canvasToJpegBlob(canvas);

    if (!blob || blob.size === 0) {
      return file;
    }

    // Keep the original when it is already smaller and within the size cap.
    if (scale === 1 && blob.size >= file.size && file.type === "image/jpeg") {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, "") || "photo";

    return new File([blob], `${baseName}.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  } catch {
    return file;
  }
}
