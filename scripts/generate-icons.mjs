import sharp from "sharp";
import { mkdir } from "node:fs/promises";

await mkdir("public/icons", { recursive: true });
await sharp("public/icons/logo-source.svg").png().toFile("public/icons/logo.png");
await Promise.all(
  [16, 32, 48, 128].map((size) =>
    sharp("public/icons/logo.png").resize(size, size).png().toFile(`public/icons/icon-${size}.png`),
  ),
);
