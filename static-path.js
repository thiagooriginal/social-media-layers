// Resolução segura de arquivos estáticos para server.prod.js (protótipo Fase 002).
// Retorna o caminho absoluto do arquivo SOMENTE se ele estiver dentro de publicDir;
// caso contrário retorna null (fail-closed).
import { resolve, sep } from "path";
import { realpathSync, statSync } from "fs";

export function resolveStaticFile(publicDir, rawPathname) {
  if (typeof rawPathname !== "string" || !rawPathname.startsWith("/")) return null;

  let decoded;
  try {
    decoded = decodeURIComponent(rawPathname);
  } catch {
    return null; // sequência % malformada
  }

  // Bytes/forma proibidos depois da decodificação
  if (decoded.includes("\0") || decoded.includes("\\")) return null;
  const segments = decoded.split("/");
  if (segments.some((s) => s === ".." || s === ".")) return null;
  // Arquivos ocultos (.env, .git...) nunca são servidos, exceto /.well-known/
  if (segments.some((s, i) => s.startsWith(".") && !(i === 1 && s === ".well-known"))) return null;

  let root;
  try {
    root = realpathSync(resolve(publicDir));
  } catch {
    return null;
  }
  const candidate = resolve(root, "." + decoded);
  if (!candidate.startsWith(root + sep)) return null;

  // Segue links simbólicos e confere de novo que continua dentro da raiz
  let real;
  try {
    real = realpathSync(candidate);
    if (!statSync(real).isFile()) return null;
  } catch {
    return null; // não existe
  }
  if (!real.startsWith(root + sep)) return null;
  return real;
}
