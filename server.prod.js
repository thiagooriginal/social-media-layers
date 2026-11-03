import app from "./.output/server/index.mjs";
import { join } from "path";
import { existsSync, statSync } from "fs";

const PORT = Number(process.env.PORT) || 8080;
const PUBLIC_DIR = join(process.cwd(), ".output/public");

function applySecurityHeaders(res) {
  const headers = new Headers(res.headers);
  headers.set("X-Frame-Options", "SAMEORIGIN");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(self), microphone=(), geolocation=(self)");
  headers.set("X-XSS-Protection", "1; mode=block");
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

Bun.serve({
  port: PORT,
  hostname: "0.0.0.0",
  async fetch(req) {
    const url = new URL(req.url);
    const decodedPath = decodeURIComponent(url.pathname);
    const filePath = join(PUBLIC_DIR, decodedPath);

    // Serve static file if it exists in .output/public
    if (decodedPath !== "/" && existsSync(filePath)) {
      try {
        if (statSync(filePath).isFile()) {
          return applySecurityHeaders(new Response(Bun.file(filePath)));
        }
      } catch {}
    }

    // SSR request handler with Cloudflare ASSETS shim for Nitro
    const ssrResponse = await app.fetch(req, {
      ASSETS: {
        fetch: async (r) => {
          const u = new URL(r.url);
          const f = join(PUBLIC_DIR, decodeURIComponent(u.pathname));
          if (existsSync(f) && statSync(f).isFile()) {
            return applySecurityHeaders(new Response(Bun.file(f)));
          }
          return new Response("Not found", { status: 404 });
        }
      }
    });

    return applySecurityHeaders(ssrResponse);
  }
});

console.log(`Radar do Rolê production server running on http://0.0.0.0:${PORT}`);
