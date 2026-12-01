"use client";

import { useState } from "react";
import { LuCheck, LuCopy, LuExternalLink, LuMapPin } from "react-icons/lu";
import { CLIENT_MAP_PATH } from "@/floorplan/publicMap";
import type { GameLocation } from "@/floorplan/shelves";
import type { MapSettings } from "@/floorplan/types";
import { Section } from "./ui";

/**
 * Mapa → Jogos: o que os clientes veem no site. A página /salao mostra a
 * planta; com "Mostrar onde ficam os jogos", a Ludoteca ganha o "Ver no
 * salão" e os armários abrem no mapa do site.
 */
export default function ClientMapSection({
  settings,
  setSettings,
  located,
}: {
  settings: MapSettings;
  setSettings: (patch: Partial<MapSettings>) => void;
  located: ReadonlyMap<string, GameLocation[]>;
}) {
  const [copied, setCopied] = useState(false);
  // Só os jogos da Coleção (os guardados só pelo nome não aparecem na Ludoteca)
  const withPlace = [...located.keys()].filter((k) => !k.startsWith("nome:")).length;
  const on = settings.clientGames;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${CLIENT_MAP_PATH}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* sem permissão: o endereço continua escrito ao lado */
    }
  };

  return (
    <Section
      title="Para os clientes"
      collapse={{ id: "games-clients", defaultOpen: true }}
      summary={on ? "mostrando onde ficam os jogos" : "jogos escondidos no site"}
    >
      <label className="flex items-start justify-between gap-3 text-xs text-primary-gold/80">
        <span className="flex flex-col gap-0.5">
          <span className="flex items-center gap-1.5 font-semibold text-primary-gold">
            <LuMapPin size={13} /> Mostrar onde ficam os jogos
          </span>
          <span className="text-[11px] leading-snug text-primary-gold/50">
            Ligado, cada jogo da Ludoteca do site ganha o botão &quot;Ver no salão&quot;, que abre o mapa já no armário dele, e os
            clientes podem abrir os armários no mapa. Jogos escondidos na Coleção e as fotos de referência não aparecem.
          </span>
        </span>
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => setSettings({ clientGames: e.target.checked })}
          className="mt-0.5 h-4 w-4 shrink-0 accent-[#e6c56b]"
          aria-label="Mostrar aos clientes onde ficam os jogos"
        />
      </label>
      {on && (
        <span className="-mt-1 text-[11px] text-primary-gold/45">
          {withPlace === 0
            ? "Nenhum jogo da Coleção está guardado num armário ainda: o botão só aparece nos jogos que têm lugar."
            : `${withPlace} ${withPlace === 1 ? "jogo da Coleção tem" : "jogos da Coleção têm"} lugar no mapa e ${withPlace === 1 ? "mostra" : "mostram"} o botão.`}
        </span>
      )}

      <div className="flex flex-col gap-1.5 rounded-xl border border-primary-gold/10 bg-primary-black/40 p-2.5">
        <span className="text-[11px] text-primary-gold/60">Página do mapa no site (para pôr nos Links):</span>
        <div className="flex items-center gap-1.5">
          <code className="min-w-0 flex-1 truncate rounded-md bg-primary-black/60 px-2 py-1 text-xs text-primary-gold">{CLIENT_MAP_PATH}</code>
          <button
            type="button"
            onClick={copy}
            title="Copiar o link completo"
            className="flex h-7 shrink-0 items-center gap-1 rounded-lg border border-primary-gold/25 px-2 text-[11px] font-semibold text-primary-gold/80 transition-colors hover:border-primary-gold/60 hover:text-primary-gold"
          >
            {copied ? <LuCheck size={12} /> : <LuCopy size={12} />} {copied ? "Copiado" : "Copiar"}
          </button>
          <a
            href={CLIENT_MAP_PATH}
            target="_blank"
            rel="noopener noreferrer"
            title="Abrir como cliente (nova aba)"
            className="flex h-7 shrink-0 items-center gap-1 rounded-lg border border-primary-gold/25 px-2 text-[11px] font-semibold text-primary-gold/80 transition-colors hover:border-primary-gold/60 hover:text-primary-gold"
          >
            <LuExternalLink size={12} /> Abrir
          </a>
        </div>
        <span className="text-[11px] leading-snug text-primary-gold/45">
          Mostra a planta salva (sem reservas nem o que você escondeu). Para tirar a página do ar: Configurações → Geral → Áreas do site.
        </span>
      </div>
    </Section>
  );
}
