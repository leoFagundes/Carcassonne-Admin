// Monta o programa em dist/ (main, preload e tela, cada um num arquivo só).
// As chaves públicas do Firebase vêm do .env do site (NEXT_PUBLIC_FIREBASE_*),
// as mesmas que já vão para o navegador. Nada aqui é segredo.
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeIcons } from "./icon.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(fs.readFileSync(path.join(here, "package.json"), "utf8"));
const out = path.join(here, "dist");

function readEnv() {
  const env = {};
  for (const name of [".env", ".env.local", ".env.production"]) {
    const file = path.join(here, "..", name);
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
  return { ...env, ...process.env };
}

const env = readEnv();
const firebaseConfig = {
  apiKey: env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.NEXT_PUBLIC_FIREBASE_APP_ID,
};
const missing = Object.entries(firebaseConfig).filter(([, v]) => !v).map(([k]) => k);
if (missing.length) {
  console.error(`Faltam chaves do Firebase no .env do site: ${missing.join(", ")}`);
  process.exit(1);
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const common = { bundle: true, minify: true, sourcemap: false, logLevel: "warning", define: { __APP_VERSION__: JSON.stringify(pkg.version) } };

await Promise.all([
  build({ ...common, entryPoints: [path.join(here, "src/main/main.ts")], outfile: path.join(out, "main.js"), platform: "node", target: "node20", format: "cjs", external: ["electron"] }),
  build({ ...common, entryPoints: [path.join(here, "src/preload.ts")], outfile: path.join(out, "preload.js"), platform: "node", target: "node20", format: "cjs", external: ["electron"] }),
  build({
    ...common,
    entryPoints: [path.join(here, "src/renderer/renderer.ts")],
    outfile: path.join(out, "renderer.js"),
    platform: "browser",
    target: "chrome130",
    format: "iife",
    define: { ...common.define, __FIREBASE_CONFIG__: JSON.stringify(firebaseConfig) },
  }),
]);

for (const file of ["index.html", "style.css"]) fs.copyFileSync(path.join(here, "src/renderer", file), path.join(out, file));
// Logo e fontes do site (as mesmas do painel), dentro do programa: funciona sem internet
fs.copyFileSync(path.join(here, "..", "public/images/logo-gold-2.png"), path.join(out, "logo.png"));
fs.mkdirSync(path.join(out, "fonts"));
for (const font of ["cormorant-garamond-latin-600-normal", "cormorant-garamond-latin-700-normal", "saira-latin-400-normal", "saira-latin-500-normal", "saira-latin-600-normal"])
  fs.copyFileSync(path.join(here, "..", "src/app/fonts", `${font}.woff2`), path.join(out, "fonts", `${font}.woff2`));
// Ícone: print-agent/icon.ico (gerado pelo make-icon.mjs: comanda com o meeple)
writeIcons(path.join(here, "icon.ico"), out);

console.log(`Pronto: dist/ (versão ${pkg.version})`);
