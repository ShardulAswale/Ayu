import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import {
  MAX_DIMENSION,
  MAX_SANITISED_BYTES,
  sanitiseWebp,
} from "../src/image.mjs";

test("server re-encodes a metadata-free bounded WebP", async () => {
  const input = await sharp({
    create: {
      width: 1400,
      height: 900,
      channels: 3,
      background: "#d89b42",
    },
  })
    .withMetadata({ orientation: 1 })
    .webp()
    .toBuffer();
  const output = await sanitiseWebp(input);
  const metadata = await sharp(output.bytes).metadata();
  assert.equal(metadata.format, "webp");
  assert.ok(Math.max(metadata.width, metadata.height) <= MAX_DIMENSION);
  assert.ok(output.bytes.length <= MAX_SANITISED_BYTES);
  assert.equal(metadata.exif, undefined);
});

test("server rejects non-WebP bytes", async () => {
  await assert.rejects(
    () => sanitiseWebp(Buffer.from("not an image")),
    (error) => error.status === 415,
  );
});
