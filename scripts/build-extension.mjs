import { rm } from "node:fs/promises";
import { build as buildVite } from "vite";
import { build as buildEsbuild } from "esbuild";

await buildVite();
// The toolbar and React pages share the same icon. Omit the design source
// and duplicate PNG from the generated package.
await Promise.all(
  ["logo-source.svg", "logo.png"].map((name) => rm("dist/icons/" + name, { force: true })),
);

await buildEsbuild({
  entryPoints: {
    background: "src/background/service-worker.ts",
    content: "src/content/content.ts",
  },
  outdir: "dist",
  bundle: true,
  loader: { ".webp": "dataurl" },
  format: "esm",
  target: "chrome120",
  minify: true,
  sourcemap: false,
  logLevel: "info",
});

await import("./validate-dist.mjs");
