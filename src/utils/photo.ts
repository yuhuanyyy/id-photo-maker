import type {
  ImageSegmenter,
  ImageSegmenterResult,
} from "@mediapipe/tasks-vision";

export const PHOTO_WIDTH = 480;
export const PHOTO_HEIGHT = 640;
export const MIN_BYTES = 20 * 1024;
export const MAX_BYTES = 40_000;

export type PhotoSource = HTMLImageElement | HTMLCanvasElement;
export type PhotoTransform = {
  x: number;
  y: number;
  zoom: number;
  rotation: number;
};

export const DEFAULT_TRANSFORM: PhotoTransform = {
  x: 0,
  y: 0,
  zoom: 1,
  rotation: 0,
};

/** Keeps the photo's own backdrop: the original image is drawn, no cutout. */
export const KEEP_ORIGINAL_BG_ID = "original";

export const BACKGROUNDS = [
  { id: "blue", name: "\u6d45\u84dd\u8272", color: "#c2ddf3" },
  { id: "white", name: "\u767d\u8272", color: "#ffffff" },
  { id: "gray", name: "\u6d45\u7070\u8272", color: "#e9ebee" },
  {
    id: KEEP_ORIGINAL_BG_ID,
    name: "\u539f\u56fe\u80cc\u666f",
    color: "#ffffff",
  },
] as const;

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(
        new Error(
          "浏览器无法解码这张图片（HEIC 等格式需先转换），请改用 JPG、PNG 或 WebP。",
        ),
      );
    image.src = src;
  });
}

export function sourceCanvas(image: HTMLImageElement): HTMLCanvasElement {
  const ratio = Math.min(
    1,
    1800 / Math.max(image.naturalWidth, image.naturalHeight),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.naturalWidth * ratio);
  canvas.height = Math.round(image.naturalHeight * ratio);
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export function sampleCutout(image: HTMLImageElement): HTMLCanvasElement {
  const canvas = sourceCanvas(image);
  const context = canvas.getContext("2d")!;
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);

  // The bundled studio sample has a known blue backdrop, so it needs no model download.
  for (let i = 0; i < pixels.data.length; i += 4) {
    const r = pixels.data[i];
    const g = pixels.data[i + 1];
    const b = pixels.data[i + 2];
    const blue = Math.min((b - r - 16) / 20, (b - g - 2) / 12, (r - 65) / 35);
    pixels.data[i + 3] = Math.round(255 * (1 - Math.max(0, Math.min(1, blue))));
  }
  context.putImageData(pixels, 0, 0);
  return canvas;
}

let segmenterPromise: Promise<ImageSegmenter> | undefined;

async function getSegmenter(): Promise<ImageSegmenter> {
  if (!segmenterPromise) {
    segmenterPromise = (async () => {
      const { FilesetResolver, ImageSegmenter: Segmenter } =
        await import("@mediapipe/tasks-vision");
      const files = await FilesetResolver.forVisionTasks("./wasm");
      return Segmenter.createFromOptions(files, {
        baseOptions: {
          modelAssetPath: "./models/selfie_segmenter.tflite",
          delegate: "CPU",
        },
        runningMode: "IMAGE",
        outputConfidenceMasks: true,
        outputCategoryMask: false,
      });
    })().catch((error) => {
      segmenterPromise = undefined;
      // Assets may be unavailable (single-file hosting, offline, blocked CDN).
      console.warn("background removal unavailable:", error);
      throw new Error("本地抠图组件未能加载");
    });
  }
  return segmenterPromise;
}

export async function removeBackground(
  image: HTMLCanvasElement,
): Promise<HTMLCanvasElement> {
  const segmenter = await getSegmenter();
  let result: ImageSegmenterResult;
  try {
    result = segmenter.segment(image);
  } catch (error) {
    console.warn("segmentation failed:", error);
    throw new Error("抠图计算失败");
  }

  try {
    const masks = result.confidenceMasks;
    if (!masks?.length) throw new Error("未识别到人像");
    const mask = masks.length > 1 ? masks[1] : masks[0];
    const values = mask.getAsFloat32Array();
    const maskCanvas = document.createElement("canvas");
    maskCanvas.width = mask.width;
    maskCanvas.height = mask.height;
    const maskContext = maskCanvas.getContext("2d")!;
    const maskPixels = maskContext.createImageData(mask.width, mask.height);
    let foreground = 0;

    for (let i = 0; i < values.length; i++) {
      const t = Math.max(0, Math.min(1, (values[i] - 0.15) / 0.7));
      maskPixels.data[i * 4 + 3] = Math.round(t * t * (3 - 2 * t) * 255);
      foreground += t;
    }
    if (foreground / values.length < 0.015) throw new Error("未识别到人像");

    maskContext.putImageData(maskPixels, 0, 0);
    const cutout = document.createElement("canvas");
    cutout.width = image.width;
    cutout.height = image.height;
    const context = cutout.getContext("2d")!;
    context.drawImage(image, 0, 0);
    context.globalCompositeOperation = "destination-in";
    context.drawImage(maskCanvas, 0, 0, cutout.width, cutout.height);
    return cutout;
  } catch (error) {
    if (error instanceof Error && error.message === "未识别到人像") throw error;
    console.warn("cutout composition failed:", error);
    throw new Error("抠图计算失败");
  } finally {
    result.close();
  }
}

export type PhotoQualityLevel = "high" | "medium" | "low";

export type PhotoQuality = {
  width: number;
  height: number;
  score: number;
  variance: number;
  resolutionOk: boolean;
  level: PhotoQualityLevel;
  tips: string[];
};

/** Shown in the UI so the verdict is auditable instead of a black box. */
export const QUALITY_RULE =
  "把照片统一缩放到 480px 宽后计算拉普拉斯方差（边缘锐度）：得分 ≥30 判为清晰，15–29 为一般，<15 为模糊；同时核对原图分辨率是否达到 480 × 640。";

const BLUR_TIPS = [
  "上传相机或手机里的原图，避免聊天截图、缩略图和二次压缩的图片",
  "拍摄时对焦在眼睛上并保持稳定，避免手抖、运动模糊和过度磨皮",
  "让面部光线均匀充足，避免强逆光；翻拍时正对照片、保持平行",
];

const RESOLUTION_TIPS = [
  "当前原图小于 480 × 640，导出时会被放大而变虚",
  "请改用未裁剪缩小的原图，或用更高像素的设备重新拍摄",
];

const MEDIUM_TIPS = ["清晰度一般，如果手上有更清晰的原图，建议替换后再导出"];

/**
 * Quantifies how sharp a photo is. The image is normalised to 480px wide so
 * scores stay comparable regardless of the uploaded file's size, then the
 * variance of a 4-neighbour Laplacian is measured on its luminance channel.
 */
export function assessPhotoQuality(source: PhotoSource): PhotoQuality {
  const width =
    source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const height =
    source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  const workHeight = Math.max(
    3,
    Math.round((height * PHOTO_WIDTH) / Math.max(1, width)),
  );
  const canvas = document.createElement("canvas");
  canvas.width = PHOTO_WIDTH;
  canvas.height = workHeight;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.drawImage(source, 0, 0, PHOTO_WIDTH, workHeight);

  const pixels = context.getImageData(0, 0, PHOTO_WIDTH, workHeight).data;
  const luma = new Float32Array(PHOTO_WIDTH * workHeight);
  for (let i = 0; i < luma.length; i++) {
    luma[i] =
      0.299 * pixels[i * 4] +
      0.587 * pixels[i * 4 + 1] +
      0.114 * pixels[i * 4 + 2];
  }

  let sum = 0;
  let sumSquares = 0;
  let count = 0;
  for (let y = 1; y < workHeight - 1; y++) {
    for (let x = 1; x < PHOTO_WIDTH - 1; x++) {
      const index = y * PHOTO_WIDTH + x;
      const laplacian =
        4 * luma[index] -
        luma[index - 1] -
        luma[index + 1] -
        luma[index - PHOTO_WIDTH] -
        luma[index + PHOTO_WIDTH];
      sum += laplacian;
      sumSquares += laplacian * laplacian;
      count++;
    }
  }

  const variance =
    count > 0 ? Math.max(0, sumSquares / count - (sum / count) ** 2) : 0;
  const score = Math.round(Math.min(100, Math.sqrt(variance) * 4));
  const resolutionOk = width >= PHOTO_WIDTH && height >= PHOTO_HEIGHT;
  const level: PhotoQualityLevel =
    score >= 30 ? "high" : score >= 15 ? "medium" : "low";
  const tips =
    level === "low"
      ? [...BLUR_TIPS, ...(resolutionOk ? [] : RESOLUTION_TIPS)]
      : !resolutionOk
        ? RESOLUTION_TIPS
        : level === "medium"
          ? MEDIUM_TIPS
          : [];

  return {
    width,
    height,
    score,
    variance: Math.round(variance * 10) / 10,
    resolutionOk,
    level,
    tips,
  };
}

export function drawPhoto(
  canvas: HTMLCanvasElement,
  source: PhotoSource,
  background: string,
  transform: PhotoTransform,
): void {
  const context = canvas.getContext("2d")!;
  const width =
    source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const height =
    source instanceof HTMLImageElement ? source.naturalHeight : source.height;
  const scale =
    Math.max(PHOTO_WIDTH / width, PHOTO_HEIGHT / height) * transform.zoom;
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.fillStyle = background;
  context.fillRect(0, 0, PHOTO_WIDTH, PHOTO_HEIGHT);
  context.translate(
    PHOTO_WIDTH / 2 + transform.x,
    PHOTO_HEIGHT / 2 + transform.y,
  );
  context.rotate((transform.rotation * Math.PI) / 180);
  context.scale(scale, scale);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(source, -width / 2, -height / 2);
  context.restore();
}

function encodeJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(
              new Error(
                "\u7167\u7247\u7f16\u7801\u5931\u8d25\uff0c\u8bf7\u91cd\u8bd5\u3002",
              ),
            ),
      "image/jpeg",
      quality,
    );
  });
}

export async function compressJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  let lower = 0;
  let upper = 1;
  let best: Blob | undefined;
  const full = await encodeJpeg(canvas, 1);
  if (full.size <= MAX_BYTES) best = full;
  else {
    for (let i = 0; i < 11; i++) {
      const quality = (lower + upper) / 2;
      const blob = await encodeJpeg(canvas, quality);
      if (blob.size <= MAX_BYTES) {
        best = blob;
        lower = quality;
      } else upper = quality;
    }
  }
  if (!best) best = await encodeJpeg(canvas, 0);
  if (best.size > MAX_BYTES)
    throw new Error(
      "\u538b\u7f29\u672a\u5b8c\u6210\uff0c\u8bf7\u91cd\u8bd5\u3002",
    );
  if (best.size >= MIN_BYTES) return best;

  // A valid JPEG comment segment ensures even very simple images meet the minimum size.
  const bytes = new Uint8Array(await best.arrayBuffer());
  const paddingSize = Math.max(4, MIN_BYTES - bytes.length);
  const comment = new Uint8Array(paddingSize);
  comment.set([0xff, 0xfe, (paddingSize - 2) >> 8, (paddingSize - 2) & 0xff]);
  return new Blob([bytes.slice(0, 2), comment, bytes.slice(2)], {
    type: "image/jpeg",
  });
}

export function blobDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export function downloadFile(url: string, name: string): void {
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
