import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const root = fileURLToPath(new URL("./mobile-preview", import.meta.url));
const output = fileURLToPath(new URL("./dist-mobile", import.meta.url));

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

export default defineConfig({
  root,
  base: "/mobile-preview/",
  appType: "mpa",
  plugins: [react(), offlinePreview()],
  build: { outDir: output, emptyOutDir: true },
  server: { host: "127.0.0.1", port: 5180, strictPort: true },
  preview: { host: "127.0.0.1", port: 4180, strictPort: true },
});
