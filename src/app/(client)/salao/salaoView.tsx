"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { LuArrowLeft, LuBox, LuLibrary, LuMapPin, LuRefreshCw, LuSquare } from "react-icons/lu";
import { leavePage, useBackToClose } from "@/components/useBackToClose";
import PlanCanvas from "@/components/floorplan/planCanvas";
import ShelfFront from "@/components/floorplan/shelfFront";
import { usePublicMap, type PublicMapData } from "@/components/floorplan/usePublicMap";
import { CLIENT_MAP_PATH, findHint, gameIdFromSearch, mapLinkFor, startLevel, visibleShelves } from "@/floorplan/publicMap";
import { shelfColors, shelfCount } from "@/floorplan/shelves";
import GameFinder from "./gameFinder";
import FoundCard from "./foundCard";

const Scene3D = dynamic(() => import("@/components/floorplan/scene3d"), {
  ssr: false,
  loading: () => <MapMessage>Montando o salão em 3D…</MapMessage>,
});

type Dim = "2d" | "3d";
const DIM_KEY = "salao-vista";

function MapMessage({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-3 rounded-2xl border border-primary-gold/15 bg-[#14110e] p-6 text-center text-sm text-primary-gold/60">
      {children}
    </div>
  );
}

function Star() {
  return (
    <svg width="7" height="7" viewBox="0 0 10 10" className="shrink-0 text-primary-gold/50" aria-hidden="true">
      <polygon points="5,0 6.5,3.5 10,3.5 7.5,5.5 8.5,9 5,7 1.5,9 2.5,5.5 0,3.5 3.5,3.5" fill="currentColor" />
    </svg>
  );
}

/** O navegador desenha 3D? (sem WebGL, fica no 2D) */
function canDraw3d(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

function initialDim(): Dim {
  if (!canDraw3d()) return "2d";
  try {
    const saved = localStorage.getItem(DIM_KEY);
    if (saved === "2d" || saved === "3d") return saved;
  } catch {
    /* sem armazenamento: vale o padrão */
  }
  return "3d";
}

/** Botões lado a lado com a pílula dourada na escolhida. */
function Pills<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex h-10 shrink-0 gap-1 rounded-xl border border-primary-gold/20 bg-secondary-black/80 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={`flex items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
            value === o.value ? "border border-primary-gold/50 bg-primary-gold/15 text-primary-gold" : "border border-transparent text-primary-gold/55 hover:text-primary-gold/85"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Mapa do salão para os clientes (/salao): andar, 2D/3D e, se liberado, onde ficam os jogos. */
export default function SalaoView() {
  const { state, retry } = usePublicMap();
  const router = useRouter();
  const [fromLink, setFromLink] = useState(false);
  useEffect(() => setFromLink(!!gameIdFromSearch(window.location.search)), []);
  const backToCollection = () => {
    const ref = document.referrer;
    if (ref.startsWith(`${window.location.origin}/clientCollection`)) leavePage();
    else router.push("/clientCollection");
  };
  const clientGames = state.status === "ready" && state.data.clientGames;

  return (
    <div className="relative flex min-h-[100dvh] w-full flex-col text-primary-gold">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cinzel:wght@400;600;700&display=swap');
        .font-cinzel { font-family: 'Cinzel', serif; }
        @keyframes salao-shimmer { 0% { background-position: -200% center; } 100% { background-position: 200% center; } }
        .salao-title {
          background: linear-gradient(135deg, #e6c56b 0%, #f5e09a 40%, #d4af37 70%, #e6c56b 100%);
          background-size: 200% auto; -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
          animation: salao-shimmer 4s linear infinite;
        }
        @media (prefers-reduced-motion: reduce) { .salao-title { animation: none; } }
      `}</style>

      <header className="relative z-10 flex flex-col items-center px-4 pb-3 pt-5 text-center">
        {fromLink && (
          <button
            type="button"
            onClick={backToCollection}
            className="mb-3 flex h-8 items-center gap-1.5 self-start rounded-xl border border-primary-gold/20 bg-secondary-black/70 px-3 text-xs font-semibold text-primary-gold/80 transition-colors hover:border-primary-gold/50 hover:text-primary-gold sm:absolute sm:left-6 sm:top-4 sm:mb-0 sm:h-9"
          >
            <LuArrowLeft size={14} /> <span className="hidden sm:inline">Voltar à</span> Ludoteca
          </button>
        )}
        <h1 className="salao-title font-cinzel text-2xl uppercase leading-tight tracking-widest sm:text-3xl">Nosso salão</h1>
        <div className="flex w-full max-w-xs items-center gap-2 pt-1.5">
          <div className="h-px flex-1 bg-gradient-to-r from-transparent to-primary-gold/40" />
          <Star />
          <span className="font-cinzel whitespace-nowrap text-[9px] uppercase tracking-[0.3em] text-primary-gold/50">Carcassonne Pub</span>
          <Star />
          <div className="h-px flex-1 bg-gradient-to-l from-transparent to-primary-gold/40" />
        </div>
        <p className="mt-2 max-w-md text-xs italic text-primary-gold/60">
          Dê uma volta pelo pub antes de chegar{clientGames ? " e descubra em que armário está cada jogo" : ""}.
        </p>
      </header>

      <main className="relative z-10 flex w-full flex-1 flex-col px-3 pb-4 sm:px-8">
        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-2.5">
          {state.status === "ready" ? (
            <MapExplorer data={state.data} />
          ) : (
            <div className="min-h-[440px] flex-1">
              {state.status === "error" ? (
                <MapMessage>
                  Não conseguimos carregar o mapa agora.
                  <button
                    type="button"
                    onClick={retry}
                    className="flex items-center gap-2 rounded-xl border border-primary-gold/40 px-4 py-2 text-sm font-semibold text-primary-gold transition-colors hover:bg-primary-gold/10"
                  >
                    <LuRefreshCw size={14} /> Tentar de novo
                  </button>
                </MapMessage>
              ) : (
                <div aria-busy="true" className="h-full w-full animate-pulse">
                  <MapMessage>Carregando o mapa…</MapMessage>
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

const HELP_2D = (games: boolean) => ({
  title: "Como mexer no mapa",
  rows: [
    ...(games ? [{ what: "Ver os jogos de um armário", mouse: "clicar no armário: ele abre de frente", touch: "tocar no armário" }] : []),
    { what: "Mover a vista", mouse: "arrastar o mapa", touch: "arrastar com um dedo" },
    { what: "Aproximar e afastar", mouse: "rodinha do mouse", touch: "pinça com dois dedos" },
    { what: "Ver o andar inteiro", mouse: "botão enquadrar, logo abaixo do −", touch: "botão enquadrar" },
  ],
});

/** A tela é larga o bastante para mapa e armário lado a lado? */
function useWide(): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return wide;
}

type View = "map" | "shelf";

function MapExplorer({ data }: { data: PublicMapData }) {
  const { plan, fullPlan, clientGames, contents, customs, catalog, located } = data;
  const wide = useWide();
  const [dim, setDimState] = useState<Dim>(initialDim);
  const [level, setLevel] = useState(() => startLevel(plan));
  const [openShelf, setOpenShelf] = useState<string | null>(null);
  /** No celular: o mapa (onde fica) ou a frente do armário (qual prateleira). */
  const [view, setView] = useState<View>("map");
  /** No 3D a frente do armário espera a câmera chegar. */
  const [arrived, setArrived] = useState(false);
  const [selSlot, setSelSlot] = useState<string | null>(null);
  const [selGame, setSelGame] = useState<string | null>(null);
  /** Jogo procurado e qual dos lugares dele está aberto. */
  const [found, setFound] = useState<{ gameId: string; idx: number } | null>(null);

  const shelves = useMemo(() => visibleShelves(fullPlan), [fullPlan]);
  const catalogById = useMemo(() => new Map(catalog.map((g) => [g.id, g])), [catalog]);
  const openRef = openShelf ? shelves.find((s) => s.el.id === openShelf) ?? null : null;
  const places = useMemo(() => (found ? located.get(found.gameId) ?? [] : []), [found, located]);
  const place = found ? places[found.idx] ?? places[0] : undefined;
  const foundShelves = useMemo(() => new Set(places.map((p) => p.shelfId)), [places]);
  const openSet = useMemo(() => new Set(openShelf ? [openShelf] : []), [openShelf]);
  const game = found ? catalogById.get(found.gameId) : undefined;
  const hint = place && found ? findHint(place, fullPlan, contents.get(place.shelfId), customs, found.gameId) : null;

  const sideBySide = wide && !!openRef;
  const inShelf = !sideBySide && !!openRef && view === "shelf";
  // Lado a lado o 3D fica na visão geral (o "onde"); no celular, "No armário" leva a câmera até ele
  const focus3d = dim === "3d" && inShelf ? openShelf : null;
  const showFront = !!openRef && (sideBySide || (inShelf && (dim === "2d" || arrived)));

  const badges = useMemo(
    () =>
      clientGames
        ? new Map(
            shelves.flatMap((s) => {
              // Só nos armários com jogos ("0 jogos" em todo canto polui o mapa)
              const n = shelfCount(contents.get(s.el.id));
              return n ? [[s.el.id, `${n} ${n === 1 ? "jogo" : "jogos"}`] as const] : [];
            }),
          )
        : undefined,
    [clientGames, shelves, contents],
  );
  const colors = useMemo(
    () => (clientGames ? new Map(shelves.map((s) => [s.el.id, shelfColors(contents.get(s.el.id), customs)])) : undefined),
    [clientGames, shelves, contents, customs],
  );
  const boxes = useMemo(
    () =>
      clientGames
        ? new Map(shelves.map((s) => [s.el.id, Object.fromEntries(Object.entries(contents.get(s.el.id)?.slots ?? {}).map(([k, v]) => [k, v.games.map((g) => g.name)]))]))
        : undefined,
    [clientGames, shelves, contents],
  );

  const setDim = (d: Dim) => {
    setDimState(d);
    setArrived(false);
    try {
      localStorage.setItem(DIM_KEY, d);
    } catch {
      /* sem armazenamento */
    }
  };
  const showView = (v: View) => {
    setView(v);
    setArrived(false);
  };

  /** Abre um armário: tocando nele no mapa já mostra a frente; pela busca começa no "onde fica". */
  const openAt = useCallback(
    (shelfId: string, start: View) => {
      const sh = shelves.find((s) => s.el.id === shelfId);
      if (!sh) return;
      setLevel(sh.el.level);
      setSelSlot(null);
      setSelGame(null);
      setArrived(false);
      setView(start);
      setOpenShelf(shelfId);
    },
    [shelves],
  );
  const closeShelf = useCallback(() => {
    setOpenShelf(null);
    setView("map");
    setArrived(false);
    setSelSlot(null);
    setSelGame(null);
  }, []);

  // "Voltar" do celular: do armário para o mapa, e do jogo procurado para o mapa limpo.
  // Quem chegou pelo link de um jogo (Ludoteca) volta direto para lá.
  const [byLink, setByLink] = useState(false);
  useBackToClose((!!openShelf || !!found) && !byLink, () => (found ? clearFound() : closeShelf()));
  useBackToClose(!!found && inShelf, () => showView("map"));

  const locate = useCallback(
    (gameId: string, idx = 0) => {
      setFound({ gameId, idx });
      window.history.replaceState(window.history.state, "", mapLinkFor(gameId));
      const p = (located.get(gameId) ?? [])[idx];
      if (p) openAt(p.shelfId, "map");
      else closeShelf();
    },
    [located, openAt, closeShelf],
  );
  const clearFound = () => {
    setFound(null);
    setByLink(false);
    closeShelf();
    window.history.replaceState(window.history.state, "", CLIENT_MAP_PATH);
  };

  // Veio da Ludoteca (/salao?jogo=ID): já mostra onde está o jogo
  useEffect(() => {
    const id = gameIdFromSearch(window.location.search);
    if (id && clientGames) {
      setByLink(true);
      locate(id);
    }
    // Só ao abrir a página
  }, []);

  if (!plan.levels.length || !plan.elements.length) {
    return (
      <div className="min-h-[440px] flex-1">
        <MapMessage>O mapa do salão ainda está sendo preparado. Volte em breve!</MapMessage>
      </div>
    );
  }

  const front = openRef && (
    <ShelfFront
      key={openRef.el.id}
      el={openRef.el}
      name={openRef.name}
      subtitle={openRef.room}
      content={contents.get(openRef.el.id)}
      catalogById={catalogById}
      customs={customs}
      selectedSlot={selSlot}
      selectedGame={selGame}
      highlightGame={found?.gameId ?? null}
      onSelectSlot={(id) => {
        setSelSlot(id);
        setSelGame(null);
      }}
      onSelectGame={(slotId, key) => {
        setSelSlot(slotId);
        setSelGame(key || null);
      }}
      onClose={closeShelf}
    />
  );
  const furniture = openRef?.name.toLowerCase().startsWith("pufe") ? "pufe" : "armário";

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {clientGames && <GameFinder catalog={catalog} located={located} onPick={(id) => (setByLink(false), locate(id))} />}
        <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
          {plan.levels.length > 1 && (
            <Pills
              label="Andar"
              value={level}
              options={plan.levels.map((l) => ({ value: l.id, label: l.name }))}
              onChange={(id) => {
                if (openRef && openRef.el.level !== id) closeShelf();
                setLevel(id);
              }}
            />
          )}
          <Pills
            label="Vista"
            value={dim}
            options={[
              {
                value: "3d",
                label: (
                  <>
                    <LuBox size={14} /> 3D
                  </>
                ),
                title: "Ver em 3D",
              },
              {
                value: "2d",
                label: (
                  <>
                    <LuSquare size={13} /> Planta
                  </>
                ),
                title: "Ver de cima, como uma planta",
              },
            ]}
            onChange={setDim}
          />
        </div>
      </div>

      {found && <FoundCard game={game} places={places} idx={found.idx} hint={hint} onPick={(i) => locate(found.gameId, i)} onClose={clearFound} />}

      {/* Celular: alterna entre onde fica o armário e a frente dele */}
      {openRef && !wide && (
        <div role="tablist" aria-label="O que ver" className="grid grid-cols-2 gap-1 rounded-xl border border-primary-gold/20 bg-secondary-black/80 p-1">
          <TabButton active={view === "map"} onClick={() => showView("map")}>
            <LuMapPin size={14} /> No salão
          </TabButton>
          <TabButton active={view === "shelf"} onClick={() => showView("shelf")}>
            <LuLibrary size={14} /> No {furniture}
          </TabButton>
        </div>
      )}

      <div className={`flex min-h-[440px] flex-1 gap-2.5 ${sideBySide ? "flex-row" : "flex-col"}`}>
        <div className="relative min-h-[440px] min-w-0 flex-1">
          <div className="absolute inset-0">
            {dim === "3d" ? (
              <Scene3D
                elements={plan.elements}
                levels={plan.levels}
                levelHeight={plan.levelHeight}
                level={level}
                selected={openSet}
                highWalls={false}
                topView={false}
                showLabels
                onPickShelf={clientGames ? (id) => (setByLink(false), openAt(id, "shelf")) : undefined}
                focusShelf={focus3d}
                onFocusArrive={() => setArrived(true)}
                shelfGames={boxes}
                shelfHighlight={foundShelves}
                shelfLabels={clientGames}
                tableLabels3d={false}
                shelfPins={place && game ? new Map([[place.shelfId, game.name]]) : undefined}
              />
            ) : (
              <PlanCanvas
                elements={plan.elements}
                level={level}
                mode="day"
                selected={openSet}
                picking={foundShelves}
                shelfBadges={badges}
                shelfColors={colors}
                isInteractive={(el) => clientGames && el.kind === "gameshelf"}
                fitKey={level}
                focus={place && found ? { id: place.shelfId, key: `${found.gameId}|${found.idx}` } : null}
                markers={place ? [{ id: place.shelfId, label: game?.name }] : undefined}
                onTap={(id) => (id ? (setByLink(false), openAt(id, "shelf")) : closeShelf())}
                onMoveStart={() => false}
                onMove={() => {}}
                onMoveEnd={() => {}}
                help={HELP_2D(clientGames)}
              />
            )}
            {!sideBySide && showFront && front}
          </div>
        </div>
        {sideBySide && <div className="relative w-[min(460px,42%)] shrink-0">{front}</div>}
      </div>
    </>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
        active ? "border border-primary-gold/50 bg-primary-gold/15 text-primary-gold" : "border border-transparent text-primary-gold/55 hover:text-primary-gold/85"
      }`}
    >
      {children}
    </button>
  );
}
