import sharp from "sharp";
import { HttpError } from "./errors.mjs";

export const MAX_INPUT_BYTES = 5 * 1024 * 1024;
export const MAX_SANITISED_BYTES = 2 * 1024 * 1024;
export const MAX_INPUT_PIXELS = 20_000_000;
export const MAX_DIMENSION = 1024;

const WEBP_SIGNATURE = Buffer.from("WEBP");
const RIFF_SIGNATURE = Buffer.from("RIFF");

function isWebp(buffer) {
  return (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).equals(RIFF_SIGNATURE) &&
    buffer.subarray(8, 12).equals(WEBP_SIGNATURE)
  );
}

export async function sanitiseWebp(input) {
  if (!Buffer.isBuffer(input) || input.length === 0) {
    throw new HttpError(400, "empty_image", "An image is required.");
  }
  if (input.length > MAX_INPUT_BYTES) {
    throw new HttpError(413, "image_too_large", "The image exceeds 5 MB.");
  }
  if (!isWebp(input)) {
    throw new HttpError(
      415,
      "unsupported_image",
      "The recognition endpoint accepts sanitised WebP images only.",
    );
  }
  try {
    const decoder = sharp(input, {
      failOn: "error",
      limitInputPixels: MAX_INPUT_PIXELS,
    });
    const metadata = await decoder.metadata();
    if (metadata.format !== "webp" || !metadata.width || !metadata.height) {
      throw new Error("Unsupported image metadata.");
    }
    if (metadata.width * metadata.height > MAX_INPUT_PIXELS) {
      throw new HttpError(
        413,
        "image_dimensions_too_large",
        "The image exceeds the 20-megapixel decode limit.",
      );
    }
    const output = await decoder
      .rotate()
      .resize({
        width: MAX_DIMENSION,
        height: MAX_DIMENSION,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 78, effort: 4 })
      .toBuffer();
    if (output.length > MAX_SANITISED_BYTES) {
      throw new HttpError(
        413,
        "sanitised_image_too_large",
        "The sanitised image exceeds 2 MB.",
      );
    }
    const cleanMetadata = await sharp(output).metadata();
    return {
      bytes: output,
      mimeType: "image/webp",
      width: cleanMetadata.width,
      height: cleanMetadata.height,
    };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "invalid_image", "The WebP image could not be decoded.");
  }
}
