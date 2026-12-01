// O Turbopack às vezes entrega um CSS ao PostCSS sem o caminho do arquivo
// (`from` vazio). O Tailwind então procura o pacote "tailwindcss" na pasta de
// cima do projeto e enche o terminal de "Can't resolve 'tailwindcss'".
// Este plugin roda antes do Tailwind e, se o CSS sem caminho for o que importa
// o Tailwind (o globals.css), devolve o caminho certo.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- o PostCSS do Turbopack carrega plugins com require()
const path = require("node:path");

const GLOBALS = path.join(process.cwd(), "src", "app", "globals.css");

module.exports = () => ({
  postcssPlugin: "ensure-from",
  Once(root, { result }) {
    if (result.opts.from) return;
    if (root.toString().includes('@import "tailwindcss"')) result.opts.from = GLOBALS;
  },
});
module.exports.postcss = true;
