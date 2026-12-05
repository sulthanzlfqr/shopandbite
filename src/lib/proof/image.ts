import sharp from "sharp";

export const MAX_EDGE = 1280;

export function preprocessProof(image: Buffer) {
  return sharp(image, { failOn: "error" })
    .rotate()
    .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 80 })
    .toBuffer();
}
