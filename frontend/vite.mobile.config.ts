import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const root = fileURLToPath(new URL("./mobile-preview", import.meta.url));
const output = fileURLToPath(new URL("./dist-mobile", import.meta.url));
const nativeOutput = fileURLToPath(new URL("./dist-native", import.meta.url));

function nativeDocument(): Plugin {
  return {
    name: "soulseed-native-document",
    transformIndexHtml: { order: "pre", handler(html) {
      return html.replace('<script type="module" src="./src/main.tsx"></script>', '<script type="module" src="./src/product.tsx"></script>').replace('<link rel="manifest" href="./manifest.webmanifest" />', "")
        .replace("<title>Soulseed · 移动体验</title>", "<title>Soulseed</title>")
        .replace("<meta charset=\"UTF-8\" />", `<meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https:; object-src 'none'; base-uri 'none'; frame-src 'none'; worker-src 'none'; form-action 'none'" />`);
    } },
  };
}

function offlinePreview(): Plugin {
  return {
    name: "soulseed-mobile-offline",
    apply: "build",
    closeBundle() {
      const files = readdirSync(output, { recursive: true })
        .filter((file) => file !== "sw.js" && statSync(join(output, file)).isFile())
        .map((file) => file.replaceAll("\\", "/"))
        .sort();
      const worker = readFileSync(join(root, "service-worker.js"), "utf8");
      const digest = createHash("sha256").update(worker);
      for (const file of files) digest.update(file).update(readFileSync(join(output, file)));
      writeFileSync(join(output, "sw.js"), worker
        .replace("__CACHE_VERSION__", digest.digest("hex").slice(0, 16))
        .replace('"__PRECACHE_FILES__"', JSON.stringify(files)));
    },
  };
}

export default defineConfig(({ mode }) => {
  const native = mode === "native";
  return {
    root,
    base: native ? "/" : "/mobile-preview/",
    appType: "mpa",
    plugins: [react(), native ? nativeDocument() : offlinePreview()],
    build: { outDir: native ? nativeOutput : output, emptyOutDir: true },
    server: { host: "127.0.0.1", port: 5180, strictPort: true },
    preview: { host: "127.0.0.1", port: 4180, strictPort: true },
  };
});
