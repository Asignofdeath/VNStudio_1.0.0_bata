import * as esbuild from "esbuild";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

await esbuild.build({
  entryPoints: [join(root, "src/screen-effect-postfx-entry.js")],
  outfile: join(root, "js/screen-effect-postfx.js"),
  bundle: true,
  format: "iife",
  globalName: "ScreenEffectPostfxBundle",
  footer: {
    js: "var ScreenEffectPostfx = ScreenEffectPostfxBundle;",
  },
  platform: "browser",
  target: ["es2020"],
  minify: false,
  sourcemap: false,
});

console.log("Built js/screen-effect-postfx.js");
