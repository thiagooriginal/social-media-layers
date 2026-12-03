// Sobe a réplica VULNERÁVEL e a versão CORRIGIDA localmente (127.0.0.1) e compara.
import { test, expect, beforeAll, afterAll } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";
import { resolveStaticFile } from "../../static-path.js";

let base, pub, vuln, fixed;
beforeAll(() => {
  base = realpathSync(mkdtempSync(join(tmpdir(), "radar-it-")));
  pub = join(base, ".output", "public");
  mkdirSync(pub, { recursive: true });
  writeFileSync(join(pub, "hello.txt"), "public-ok");
  writeFileSync(join(base, "fake-secret.txt"), "SEGREDO_FALSO");
  const { join: pjoin } = require("path");
  const { existsSync, statSync } = require("fs");
  // Lógica idêntica à da main @ b9e8fc3
  vuln = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch(req) {
    const d = decodeURIComponent(new URL(req.url).pathname);
    const f = pjoin(pub, d);
    if (d !== "/" && existsSync(f) && statSync(f).isFile()) return new Response(Bun.file(f));
    return new Response("SSR", { status: 200 });
  }});
  fixed = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch(req) {
    const f = resolveStaticFile(pub, new URL(req.url).pathname);
    return f ? new Response(Bun.file(f)) : new Response("SSR", { status: 200 });
  }});
});
afterAll(() => { vuln.stop(true); fixed.stop(true); rmSync(base, { recursive: true, force: true }); });

async function raw(server, path) {
  // fetch normaliza "../"; usamos socket cru para enviar o caminho exatamente como um atacante
  const sock = await Bun.connect({ hostname: "127.0.0.1", port: server.port, socket: {
    data(s, d) { s.data = (s.data || "") + d.toString(); }, open() {}, close() {}, error() {} } });
  sock.write(`GET ${path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n`);
  await new Promise((r) => setTimeout(r, 150));
  const out = sock.data || ""; sock.end(); return out;
}

test("réplica da main É vulnerável (confirma o achado P0-08 localmente)", async () => {
  expect(await raw(vuln, "/..%2f..%2ffake-secret.txt")).toContain("SEGREDO_FALSO");
});
test("versão corrigida NÃO vaza o arquivo", async () => {
  const r = await raw(fixed, "/..%2f..%2ffake-secret.txt");
  expect(r).not.toContain("SEGREDO_FALSO");
  expect(r).toContain("SSR");
});
test("versão corrigida continua servindo estático legítimo", async () => {
  expect(await raw(fixed, "/hello.txt")).toContain("public-ok");
});
test("versão corrigida não quebra com % malformado", async () => {
  expect(await raw(fixed, "/%")).toMatch(/HTTP\/1\.1 (200|400)/);
});
