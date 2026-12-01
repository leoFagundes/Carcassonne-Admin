import path from "node:path";

const config = {
  // O primeiro garante o caminho do globals.css para o Tailwind (ver o arquivo).
  // process.cwd(): o Next roda na pasta do projeto (o config é avaliado dentro de .next).
  plugins: [path.join(process.cwd(), "postcss-ensure-from.cjs"), "@tailwindcss/postcss"],
};

export default config;
