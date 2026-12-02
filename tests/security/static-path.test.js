import { test, expect, beforeAll, afterAll } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync, realpathSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";
import { resolveStaticFile } from "../../static-path.js";

let base, pub;
beforeAll(() => {
  base = realpathSync(mkdtempSync(join(tmpdir(), "radar-pt-")));
  pub = join(base, ".output", "public");
  mkdirSync(join(pub, "assets"), { recursive: true });
  mkdirSync(join(pub, ".well-known"), { recursive: true });
  writeFileSync(join(pub, "assets", "app.js"), "ok");
  writeFileSync(join(pub, "arquivo com espaço.txt"), "ok");
  writeFileSync(join(pub, ".well-known", "assetlinks.json"), "{}");
  writeFileSync(join(pub, ".env"), "FAKE=1");
  writeFileSync(join(base, "fake-secret.txt"), "SEGREDO_FALSO");
  mkdirSync(join(base, ".output", "public-evil"), { recursive: true });
  writeFileSync(join(base, ".output", "public-evil", "x.txt"), "evil");
  symlinkSync(join(base, "fake-secret.txt"), join(pub, "link-para-fora.txt"));
});
afterAll(() => rmSync(base, { recursive: true, force: true }));

const ok = [
  ["/assets/app.js", "assets/app.js"],
  ["/arquivo%20com%20espa%C3%A7o.txt", "arquivo com espaço.txt"],
  ["/.well-known/assetlinks.json", ".well-known/assetlinks.json"],
];
for (const [p, rel] of ok) {
  test(`permite arquivo legítimo ${p}`, () => {
    expect(resolveStaticFile(pub, p)).toBe(join(pub, rel));
  });
}

const blocked = [
  "/..%2f..%2ffake-secret.txt",
  "/%2e%2e%2f%2e%2e%2ffake-secret.txt",
  "/%2E%2E%2F%2E%2E%2Ffake-secret.txt",
  "/..%2F..%2F..%2F..%2F..%2Fetc%2Fpasswd",
  "/../../fake-secret.txt",
  "/assets/..%2f..%2f..%2ffake-secret.txt",
  "/..%5c..%5cfake-secret.txt",
  "/%2e%2e%5c%2e%2e%5cfake-secret.txt",
  "/%252e%252e%252ffake-secret.txt",
  "/..%2f..%2fpublic-evil%2fx.txt",
  "/assets%2f..%2f..%2f..%2ffake-secret.txt",
  "/%00",
  "/assets/app.js%00.png",
  "/%",
  "/%E0%A4%A",
  "/.env",
  "/%2eenv",
  "/.git/config",
  "/link-para-fora.txt",
  "/assets",
  "/nao-existe.js",
  "relativo/sem-barra",
];
for (const p of blocked) {
  test(`bloqueia ${JSON.stringify(p)}`, () => {
    expect(resolveStaticFile(pub, p)).toBeNull();
  });
}
