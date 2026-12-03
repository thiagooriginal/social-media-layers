import app from "./.output/server/index.mjs";
import { join } from "path";
import { resolveStaticFile } from "./static-path.js";

const PORT = Number(process.env.PORT) || 8080;
const PUBLIC_DIR = join(process.cwd(), ".output/public");

Bun.serve({
  port: PORT,
  hostname: "0.0.0.0",
  async fetch(req) {
    const url = new URL(req.url);

    // Serve static file only if it resolves to a regular file INSIDE .output/public
    // (fail-closed: encoded traversal like ..%2f, dotfiles, symlinks out -> falls through to SSR)
    if (url.pathname !== "/") {
      const filePath = resolveStaticFile(PUBLIC_DIR, url.pathname);
      if (filePath) {
        return new Response(Bun.file(filePath));
      }
    }

    // SSR request handler with Cloudflare ASSETS shim for Nitro
    return app.fetch(req, {
      ASSETS: {
        fetch: async (r) => {
          const f = resolveStaticFile(PUBLIC_DIR, new URL(r.url).pathname);
          if (f) {
            return new Response(Bun.file(f));
          }
          return new Response("Not found", { status: 404 });
        }
      }
    });
  }
});

console.log(`Radar do Rolê production server running on http://0.0.0.0:${PORT}`);
