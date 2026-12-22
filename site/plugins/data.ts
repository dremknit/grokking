import { cpSync, createReadStream, existsSync, statSync } from "node:fs";
import { join, resolve, normalize } from "node:path";
import type { Plugin } from "vite";

/** Serve repo-root /data at <base>data/ in dev; copy it into dist/data on build. */
export function dataPlugin(dataDir: string): Plugin {
  const root = resolve(dataDir);
  let outDir = "dist";
  return {
    name: "grok-data",
    configResolved(c) { outDir = resolve(c.root, c.build.outDir); },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const m = req.url?.match(/\/data\/([^?#]+)/);
        if (!m) return next();
        const file = normalize(join(root, decodeURIComponent(m[1])));
        if (!file.startsWith(root) || !existsSync(file) || !statSync(file).isFile()) { res.statusCode = 404; return res.end(); }
        res.setHeader("Content-Type", file.endsWith(".json") ? "application/json" : "application/octet-stream");
        createReadStream(file).pipe(res);
      });
    },
    closeBundle() { if (existsSync(root)) cpSync(root, join(outDir, "data"), { recursive: true }); },
  };
}
