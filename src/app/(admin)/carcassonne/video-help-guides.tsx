"use client";

import { useMemo, useState } from "react";
import { LuCircleHelp, LuPlus, LuSearch, LuX } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { rentalApi } from "@/services/rentalApi";
import { GUIDES, areaOf, guideById } from "@/help";
import { searchGuides } from "@/help/search";
import { HELP_MAIN_VIDEO } from "@/help/videos";
import type { LibraryVideo } from "@/app/(admin)/aluguel-admin/videoLibrary";
import { field } from "./gallery-video-parts";

/** Guias da Ajuda em que o vídeo aparece: mostra, tira e liga novos. */
export default function VideoHelpGuides({ video, onClose }: { video: LibraryVideo; onClose: () => void }) {
  const { addAlert } = useAlert();
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const linked = (video.helpGuides ?? []).map((id) => guideById(id)).filter((g) => !!g);
  const isMain = (video.helpGuides ?? []).includes(HELP_MAIN_VIDEO);
  const results = useMemo(() => {
    const taken = new Set(video.helpGuides ?? []);
    const list = query.trim() ? searchGuides(GUIDES, query) : [];
    return list.filter((g) => !taken.has(g.id)).slice(0, 8);
  }, [query, video.helpGuides]);

  const save = async (next: string[], done: string) => {
    setBusy(true);
    const result = await rentalApi.updateVideo(video.id, { helpGuides: next });
    setBusy(false);
    addAlert(result.ok ? done : result.message);
    return result.ok;
  };

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-primary-gold/20 bg-primary-black/50 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-primary-gold">
          <LuCircleHelp size={13} /> Guias da Ajuda com este vídeo
        </span>
        <button type="button" onClick={onClose} aria-label="Fechar" className="flex h-7 w-7 items-center justify-center rounded-lg text-primary-gold/55 hover:bg-primary-gold/10 hover:text-primary-gold cursor-pointer">
          <LuX size={14} />
        </button>
      </div>

      {isMain && (
        <div className="flex items-center gap-2 rounded-lg border border-primary-gold/25 bg-primary-gold/10 px-2 py-1.5 text-xs">
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate font-semibold text-primary-gold">Vídeo principal da Ajuda</span>
            <span className="text-[10px] text-primary-gold/50">Aparece logo abaixo da busca</span>
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() => void save((video.helpGuides ?? []).filter((id) => id !== HELP_MAIN_VIDEO), "O vídeo saiu do topo da Ajuda.")}
            aria-label="Tirar do topo da Ajuda"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-primary-gold/45 hover:text-invalid-color disabled:opacity-40 cursor-pointer"
          >
            <LuX size={13} />
          </button>
        </div>
      )}
      {linked.length ? (
        <ul className="flex flex-col gap-1">
          {linked.map((guide) => (
            <li key={guide.id} className="flex items-center gap-2 rounded-lg bg-primary-gold/[0.06] px-2 py-1.5 text-xs">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-primary-gold/90">{guide.title}</span>
                <span className="text-[10px] text-primary-gold/45">{areaOf(guide.area).label}</span>
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void save((video.helpGuides ?? []).filter((id) => id !== guide.id), `Vídeo tirado de “${guide.title}”.`)}
                aria-label={`Tirar de ${guide.title}`}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-primary-gold/45 hover:text-invalid-color disabled:opacity-40 cursor-pointer"
              >
                <LuX size={13} />
              </button>
            </li>
          ))}
        </ul>
      ) : isMain ? null : (
        <span className="text-[11px] text-primary-gold/45">Ainda não aparece em nenhum guia.</span>
      )}

      <div className="relative">
        <LuSearch size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-primary-gold/40" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar guia para ligar"
          aria-label="Buscar guia da Ajuda"
          className={`${field} w-full pl-8`}
        />
      </div>
      {query.trim() &&
        (results.length ? (
          <ul className="flex max-h-56 flex-col overflow-y-auto rounded-lg border border-primary-gold/10">
            {results.map((guide) => (
              <li key={guide.id} className="border-b border-primary-gold/10 last:border-b-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    if (await save([...(video.helpGuides ?? []), guide.id], `Vídeo ligado a “${guide.title}”.`)) setQuery("");
                  }}
                  className="flex w-full items-center gap-2 px-2.5 py-2 text-left hover:bg-primary-gold/5 disabled:opacity-40 cursor-pointer"
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-xs text-primary-gold/90">{guide.title}</span>
                    <span className="text-[10px] text-primary-gold/45">{areaOf(guide.area).label}</span>
                  </span>
                  <LuPlus size={13} className="shrink-0 text-primary-gold/45" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <span className="text-[11px] text-primary-gold/45">Nenhum guia encontrado.</span>
        ))}
    </div>
  );
}
