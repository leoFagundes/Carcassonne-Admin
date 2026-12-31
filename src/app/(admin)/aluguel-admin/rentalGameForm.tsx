"use client";

import { useEffect, useState } from "react";
import {
  LuBookOpenText,
  LuClock,
  LuDices,
  LuDollarSign,
  LuEye,
  LuEyeClosed,
  LuImage,
  LuPackage,
  LuUserRoundMinus,
  LuUserRoundPlus,
  LuCalendarDays,
  LuHourglass,
  LuFilm,
  LuCopy,
  LuTicket,
} from "react-icons/lu";
import { BackToClose } from "@/components/useBackToClose";
import type { BoardgameType, RentalGameType, RentalSettingsType } from "@/types";
import RentalConfigRepository from "@/services/repositories/RentalConfigRepository";
import { periodLabel, periodPricing, sanitizeExtension } from "@/rental/extension";
import Input from "@/components/input";
import Dropdown from "@/components/dropdown";
import Checkbox from "@/components/checkbox";
import OptionsInput from "@/components/optionsInput";
import FormCard from "@/components/formCard";
import { useAlert } from "@/contexts/alertProvider";
import { difficultiesOptions } from "@/utils/patternValues";
import BoardgameRepository from "@/services/repositories/BoardGameRepository";
import RentalGameRepository from "@/services/repositories/RentalGameRepository";
import { uploadImageToFirebase } from "@/services/repositories/FirebaseImageUtils";
import { formatBRL, parseBRL } from "@/rental/money";
import { todaySP } from "@/rental/dates";
import { withLiveBookings } from "@/rental/payments";
import UnitsEditor from "./unitsEditor";
import DiscountEditor from "./discountEditor";
import TestGameSection from "./testGameSection";
import GameVideoSection, { applyPendingVideos, type PendingVideo, type VideoUploadProgress } from "./gameVideoSection";
import { sanitizeVideoPack, sanitizeVideoSettings } from "@/rental/videoPack";
import { rentalApi } from "@/services/rentalApi";
import { sanitizeExtension as cleanExtension } from "@/rental/extension";
import { discountFromDraft, draftFromDiscount } from "@/rental/discounts";

export const emptyRentalGame: RentalGameType = {
  name: "",
  description: "",
  image: "",
  difficulty: "",
  minPlayers: 1,
  maxPlayers: 4,
  playTime: 30,
  types: [],
  price: 0,
  rentalDays: 7,
  isActive: true,
  units: [{ id: "new-1", label: "Cópia 1", status: "active" }],
  bookings: [],
};

type Tab = "jogo" | "aluguel" | "copias" | "videos";

/** Tempo para o banco confirmar o "Salvar" antes de avisar. */
const SAVE_TIMEOUT_MS = 20_000;

/** O que falta em cada aba para salvar (vazio = pode salvar). */
function formProblems(local: RentalGameType, priceText: string): Record<"jogo" | "aluguel", string[]> {
  const price = parseBRL(priceText);
  const jogo: string[] = [];
  if (!local.name.trim()) jogo.push("nome");
  if (!local.description.trim()) jogo.push("descrição");
  if (!local.difficulty) jogo.push("dificuldade");
  if (!(local.minPlayers >= 1) || !(local.maxPlayers >= local.minPlayers)) jogo.push("número de jogadores");
  if (!(local.playTime >= 1)) jogo.push("tempo de jogo");
  const aluguel: string[] = [];
  if (price === null || price <= 0) aluguel.push("preço do aluguel");
  if (!Number.isInteger(local.rentalDays) || local.rentalDays < 1 || local.rentalDays > 60) aluguel.push("prazo (1 a 60 dias)");
  return { jogo, aluguel };
}

export default function RentalGameForm({
  game,
  closeForms,
  pendingCheck,
  live,
}: {
  /** Sem `id` = novo jogo. */
  game: RentalGameType;
  closeForms: VoidFunction;
  /**
   * O mesmo jogo como está agora no banco (atualiza sozinho). As reservas mudam
   * com o formulário aberto, e uma devolução pode tirar uma cópia de circulação.
   */
  live?: RentalGameType;
  /** Cópias devolvidas e ainda sem conferir (id da cópia → texto). */
  pendingCheck?: ReadonlyMap<string, string>;
}) {
  const isEdit = !!game.id;
  const { addAlert } = useAlert();
  const [local, setLocal] = useState<RentalGameType>(() =>
    isEdit ? game : { ...game, units: [{ ...game.units[0], id: crypto.randomUUID() }] },
  );
  const [priceText, setPriceText] = useState(game.price > 0 ? formatBRL(game.price) : "");
  const [promo, setPromo] = useState(() => draftFromDiscount(game.discount));
  const [loading, setLoading] = useState(false);
  const [pubGames, setPubGames] = useState<BoardgameType[]>([]);
  const [importId, setImportId] = useState("");
  const [uploading, setUploading] = useState(false);
  const [tab, setTab] = useState<Tab>("jogo");
  // Depois de tentar salvar, as abas com algo faltando ficam marcadas
  const [attempted, setAttempted] = useState(false);
  const [videoTotal, setVideoTotal] = useState(0);

  useEffect(() => {
    BoardgameRepository.getAll()
      .then(setPubGames)
      .catch((error) => addAlert(`Erro ao carregar o acervo: ${error}`));
  }, []);

  const typeOptions = Array.from(new Set(pubGames.flatMap((g) => g.types)));

  // Rótulos com o nome do jogo; nomes repetidos ganham "(2)", "(3)"...
  const pubLabels = pubGames.map((g, i) => {
    const before = pubGames.slice(0, i).filter((o) => o.name === g.name).length;
    return before ? `${g.name} (${before + 1})` : g.name;
  });

  const importFromPub = (label: string) => {
    setImportId(label);
    const id = pubGames[pubLabels.indexOf(label)]?.id;
    const source = pubGames.find((g) => g.id === id);
    if (!source) return;
    setLocal((prev) => ({
      ...prev,
      name: source.name,
      description: source.description,
      image: source.image,
      difficulty: source.difficulty,
      minPlayers: source.minPlayers,
      maxPlayers: source.maxPlayers,
      playTime: source.playTime,
      types: source.types,
      sourceBoardgameId: source.id,
    }));
  };

  const handleImage = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    try {
      const { url } = await uploadImageToFirebase(file, "rental-games");
      setLocal((prev) => ({ ...prev, image: url }));
    } catch (error) {
      addAlert(`Erro ao enviar a imagem: ${error instanceof Error ? error.message : error}`);
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async () => {
    // Salvar grava as cópias inteiras: se elas mudaram por fora (ex.: devolução
    // com avaria marcou uma cópia como indisponível), salvar desfaria isso.
    if (isEdit && live && JSON.stringify(live.units) !== JSON.stringify(game.units)) {
      addAlert(
        "As cópias deste jogo mudaram enquanto o formulário estava aberto (ex.: uma devolução tirou uma cópia de circulação). Feche e abra o jogo de novo para não desfazer essa mudança.",
      );
      return;
    }
    const price = parseBRL(priceText);
    const problems = formProblems(local, priceText);
    if (problems.jogo.length || problems.aluguel.length || price === null) {
      setAttempted(true);
      const first = problems.jogo.length ? "jogo" : "aluguel";
      setTab(first);
      addAlert(`Falta preencher em ${first === "jogo" ? "Jogo" : "Aluguel"}: ${problems[first].join(", ")}.`);
      return;
    }
    const promoResult = discountFromDraft(promo, todaySP(), { price });
    if (!promoResult.ok) {
      setTab("aluguel");
      addAlert(promoResult.error);
      return;
    }

    // Firestore recusa `undefined`: monta o payload só com chaves definidas
    const units = local.units.map((u) => {
      const { note, ...rest } = u;
      const trimmed = note?.trim();
      return trimmed ? { ...rest, note: trimmed } : rest;
    });
    const data = {
      name: local.name.trim(),
      description: local.description.trim(),
      image: local.image,
      difficulty: local.difficulty,
      minPlayers: local.minPlayers,
      maxPlayers: local.maxPlayers,
      playTime: local.playTime,
      types: local.types,
      price,
      rentalDays: local.rentalDays,
      // Só grava quando o jogo fica de fora do "mais tempo" (ausente = permite)
      ...(local.allowExtension === false ? { allowExtension: false } : isEdit ? { allowExtension: true } : {}),
      // Preço do pacote de vídeos (o padrão de Regras quando não escolhido)
      videoPack: sanitizeVideoPack(local.videoPack),
      // Área de testes: jogo só para admin e as regras próprias dele (null apaga)
      ...(local.testOnly ? { testOnly: true } : isEdit ? { testOnly: false } : {}),
      ...(local.testOnly && local.testRules?.extension
        ? { testRules: { extension: { ...cleanExtension(local.testRules.extension), enabled: true } } }
        : isEdit
          ? { testRules: null }
          : {}),
      isActive: local.isActive,
      units,
      // null = sem promoção própria (apaga a anterior)
      discount: promoResult.discount,
      ...(local.sourceBoardgameId ? { sourceBoardgameId: local.sourceBoardgameId } : {}),
    };

    setLoading(true);
    try {
      // O banco confirma a gravação; se não responder, avisa em vez de girar para sempre
      const slow = new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), SAVE_TIMEOUT_MS));
      const write = isEdit ? RentalGameRepository.update(game.id!, data) : RentalGameRepository.create(data);
      const outcome = await Promise.race([write, slow]);
      if (outcome === "timeout") {
        addAlert(
          "O banco não confirmou a gravação. Pode ser falta de conexão nesta aba: recarregue a página (Ctrl+Shift+R) e confira se a mudança ficou. Se ficar sem salvar de novo, abra o console (F12) e me mande o erro vermelho.",
        );
        return;
      }
      const newId = isEdit ? null : (outcome as string | null);
      const ok = isEdit ? (outcome as boolean) : !!newId;
      if (!ok) {
        addAlert("Não foi possível salvar o jogo. Tente novamente.");
        return;
      }
      // Jogo novo com vídeo escolhido: envia agora (o jogo já existe)
      if (newId && pendingVideo.length) {
        setTab("videos");
        const error = await applyPendingVideos(newId, pendingVideo, setVideoProgress);
        setVideoProgress(null);
        if (error) {
          addAlert(`Jogo ${data.name} criado, mas nem todos os vídeos entraram (${error}). Abra o jogo para tentar de novo.`);
          closeForms();
          return;
        }
      }
      addAlert(`Jogo ${data.name} ${isEdit ? "editado" : "criado"} com sucesso!`);
      closeForms();
    } catch (error) {
      addAlert(`Erro ao salvar jogo: ${error}`);
    } finally {
      setLoading(false);
    }
  };

  // Jogo com vídeo: antes de excluir, pergunta o que fazer com o vídeo
  const [deleteAsk, setDeleteAsk] = useState(false);
  // Vídeos do jogo (contagem do servidor; o selo antigo de um vídeo só também conta)
  const videoCount = (live ?? game).videoCount ?? ((live ?? game).videoId ? 1 : 0);

  const handleDelete = async () => {
    if (withLiveBookings(live ?? game, Date.now()).bookings.length > 0) {
      addAlert("Há aluguéis em aberto para este jogo.");
      return;
    }
    if (videoCount > 0) {
      setDeleteAsk(true);
      return;
    }
    await deleteGame(null);
  };

  /** Exclui o jogo; o vídeo ligado é apagado ("delete") ou fica avulso na Galeria ("keep"). */
  const deleteGame = async (videoChoice: "delete" | "keep" | null) => {
    setDeleteAsk(false);
    setLoading(true);
    try {
      if (videoCount > 0 && videoChoice) {
        const result = await rentalApi.detachGameVideos(game.id!, videoChoice);
        if (!result.ok) {
          addAlert(`Não foi possível ${videoChoice === "delete" ? "apagar" : "guardar"} o vídeo: ${result.message} O jogo não foi excluído.`);
          return;
        }
      }
      const ok = await RentalGameRepository.delete(game.id!);
      if (!ok) {
        addAlert("Não foi possível excluir o jogo. Tente novamente.");
        return;
      }
      addAlert(
        videoChoice === "keep"
          ? `Jogo ${game.name} excluído. ${videoCount === 1 ? "O vídeo continua" : "Os vídeos continuam"} na Galeria.`
          : `Jogo ${game.name} excluído com sucesso!`,
      );
      closeForms();
    } finally {
      setLoading(false);
    }
  };

  // Vídeo de como jogar escolhido num jogo novo: sobe depois de salvar
  const [pendingVideo, setPendingVideo] = useState<PendingVideo[]>([]);
  const [videoProgress, setVideoProgress] = useState<VideoUploadProgress | null>(null);

  // Regras do aluguel: para mostrar as opções de "mais tempo" deste jogo
  const [rentalSettings, setRentalSettings] = useState<RentalSettingsType | null>(null);
  useEffect(() => RentalConfigRepository.subscribeSettings(setRentalSettings), []);
  const extension = sanitizeExtension(rentalSettings?.extension);

  const set = <K extends keyof RentalGameType>(key: K, value: RentalGameType[K]) =>
    setLocal((prev) => ({ ...prev, [key]: value }));

  const full = "!w-full !max-w-none !min-w-0";
  const problems = formProblems(local, priceText);
  const tabs: { id: Tab; label: string; icon: React.ReactNode; badge?: number; error?: boolean }[] = [
    { id: "jogo", label: "Jogo", icon: <LuDices size={14} />, error: attempted && problems.jogo.length > 0 },
    { id: "aluguel", label: "Aluguel", icon: <LuTicket size={14} />, error: attempted && problems.aluguel.length > 0 },
    { id: "copias", label: "Cópias", icon: <LuCopy size={14} />, badge: local.units.length },
    { id: "videos", label: "Vídeos", icon: <LuFilm size={14} />, badge: videoTotal || undefined },
  ];
  const pricePreview = parseBRL(priceText);
  const activeCopies = local.units.filter((u) => u.status === "active").length;

  return (
    <FormCard
      title={local.name || "Novo jogo"}
      subtitle={isEdit ? "Editar jogo de aluguel" : "Adicionar jogo para aluguel"}
      icon={<LuPackage size={18} />}
      onClose={closeForms}
      maxWidth="sm:max-w-[680px]"
      onSubmit={handleSubmit}
      submitLabel={isEdit ? "Salvar alterações" : "Criar jogo"}
      submitDisabled={uploading}
      onDelete={isEdit ? handleDelete : undefined}
      loading={loading}
    >
      <div className="flex flex-col gap-4 text-primary-gold w-full">
        {deleteAsk && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="O que fazer com o vídeo do jogo"
            className="fixed inset-0 z-[9990] flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm sm:items-center"
            onClick={() => setDeleteAsk(false)}
          >
            <BackToClose onBack={() => setDeleteAsk(false)} />
            <div
              onClick={(event) => event.stopPropagation()}
              className="modal-skin flex w-full max-w-md flex-col gap-3 rounded-2xl border border-primary-gold/25 bg-[#1b1916] p-4 shadow-[0_20px_50px_rgba(0,0,0,0.7)]"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-gold/10 text-primary-gold">
                  <LuFilm size={17} />
                </span>
                <div className="flex flex-col gap-1">
                  <span className="text-sm font-semibold text-primary-gold">
                    {videoCount === 1 ? "Este jogo tem um vídeo de como jogar" : `Este jogo tem ${videoCount} vídeos de como jogar`}
                  </span>
                  <span className="text-xs leading-relaxed text-primary-gold/60">
                    Ao excluir {game.name}, o vídeo pode ser apagado ou mantido. Mantido, fica avulso em Configurações → Galeria e
                    pode ser ligado a outro jogo depois.
                  </span>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => void deleteGame("keep")}
                  className="rounded-xl bg-primary-gold px-4 py-2.5 text-sm font-semibold text-primary-black hover:brightness-110 cursor-pointer"
                >
                  Excluir o jogo e manter {videoCount === 1 ? "o vídeo" : "os vídeos"} na Galeria
                </button>
                <button
                  type="button"
                  onClick={() => void deleteGame("delete")}
                  className="rounded-xl border border-invalid-color/60 px-4 py-2.5 text-sm font-semibold text-invalid-color hover:bg-invalid-color/10 cursor-pointer"
                >
                  Excluir o jogo e apagar {videoCount === 1 ? "o vídeo" : "os vídeos"}
                </button>
                <button type="button" onClick={() => setDeleteAsk(false)} className="px-4 py-2 text-xs text-primary-gold/60 hover:text-primary-gold cursor-pointer">
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        )}
        {/* Abas: uma parte do cadastro de cada vez */}
        <div className="sticky -top-6 z-20 -mx-5 -mt-6 border-b border-primary-gold/10 bg-secondary-black/95 px-5 pt-2 backdrop-blur sm:-mx-6 sm:px-6">
          <div role="tablist" aria-label="Partes do cadastro" className="flex gap-1 overflow-x-auto [scrollbar-width:none]">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`relative flex shrink-0 items-center gap-1.5 rounded-t-lg px-2.5 pb-2.5 sm:px-3 pt-2 text-xs font-semibold transition-colors cursor-pointer ${
                  tab === t.id ? "text-primary-gold" : "text-primary-gold/45 hover:text-primary-gold/80"
                }`}
              >
                {t.icon}
                {t.label}
                {t.badge !== undefined && (
                  <span className="rounded-full bg-primary-gold/10 px-1.5 text-[10px] tabular-nums text-primary-gold/70">{t.badge}</span>
                )}
                {t.error && <span aria-label="falta preencher" className="h-1.5 w-1.5 rounded-full bg-orange-400" />}
                {tab === t.id && <span aria-hidden="true" className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-primary-gold" />}
              </button>
            ))}
          </div>
        </div>

        {/* Aparece no catálogo: sempre à vista */}
        <button
          type="button"
          onClick={() => set("isActive", !local.isActive)}
          aria-pressed={local.isActive}
          className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
            local.isActive ? "border-emerald-400/30 bg-emerald-400/[0.06]" : "border-primary-gold/20 bg-primary-black/30"
          }`}
        >
          <span className={local.isActive ? "text-emerald-300" : "text-primary-gold/50"}>
            {local.isActive ? <LuEye size={17} /> : <LuEyeClosed size={17} />}
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className={`text-sm font-semibold ${local.isActive ? "text-emerald-200" : "text-primary-gold/80"}`}>
              {local.isActive ? "Aparece no catálogo" : "Escondido do catálogo"}
            </span>
            <span className="text-[11px] text-primary-gold/50">
              {local.isActive
                ? activeCopies === 0
                  ? "Sem cópia ativa: aparece como indisponível."
                  : "Clientes veem e podem alugar."
                : "Ninguém vê nem aluga. Toque para mostrar."}
            </span>
          </span>
          <span
            aria-hidden="true"
            className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${local.isActive ? "bg-emerald-400/70" : "bg-primary-gold/20"}`}
          >
            <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${local.isActive ? "left-[18px]" : "left-0.5"}`} />
          </span>
        </button>

        {/* ── Jogo ── */}
        <div role="tabpanel" hidden={tab !== "jogo"} className="flex flex-col gap-4">
          {!isEdit && (
            <div className="flex flex-col gap-1.5 rounded-xl border border-dashed border-primary-gold/25 p-3.5">
              <span className="text-sm font-semibold text-primary-gold">Começar por um jogo do acervo (opcional)</span>
              <span className="text-xs text-primary-gold/50">Preenche nome, descrição, imagem, jogadores e categorias. Depois é só ajustar.</span>
              <Dropdown
                options={pubLabels}
                firstLabel="Escolher do acervo do pub"
                value={importId}
                setValue={(e) => importFromPub(e.target.value)}
                variant
                width={full}
              />
            </div>
          )}

          <Section title="Como o cliente vê o jogo">
            <div className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-[1fr_180px]">
              <div className="flex min-w-0 flex-col gap-1">
                <Input
                  labelSpace
                  label="Nome"
                  placeholder="Ex.: Catan"
                  value={local.name}
                  setValue={(e) => set("name", e.target.value)}
                  variant
                  icon={<LuDices size={"20px"} />}
                  width={full}
                />
                <Input
                  labelSpace
                  label="Descrição"
                  placeholder="O que o cliente lê no detalhe do jogo"
                  value={local.description}
                  setValue={(e) => set("description", e.target.value)}
                  variant
                  multiline
                  rows={4}
                  icon={<LuBookOpenText size={"20px"} />}
                  width={full}
                />
              </div>
              {/* Capa: o que o cliente vê no card */}
              <div className="flex items-center gap-3 pt-5 sm:flex-col sm:items-stretch sm:gap-2 sm:pt-7">
                {local.image ? (
                  <img src={local.image} alt={local.name} className="aspect-[4/3] w-28 shrink-0 rounded-xl border border-primary-gold/20 object-cover sm:w-full" />
                ) : (
                  <div className="flex aspect-[4/3] w-28 shrink-0 sm:w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-primary-gold/25 text-primary-gold/35">
                    <LuImage size={26} />
                    <span className="text-[10px]">Capa do jogo</span>
                  </div>
                )}
                <label className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-primary-gold/25 px-3 py-2 text-xs text-primary-gold/80 hover:border-primary-gold/60 hover:text-primary-gold">
                  <LuImage size={14} />
                  {uploading ? "Enviando..." : local.image ? "Trocar capa" : "Enviar capa"}
                  <input
                    type="file"
                    accept="image/*,.heic,.heif"
                    className="hidden"
                    disabled={uploading}
                    onChange={(e) => {
                      handleImage(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
            </div>
          </Section>

          <Section title="Detalhes" hint="Aparecem no card e servem de filtro no catálogo.">
            <div className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
              <div className="relative mt-7">
                <FieldLabel>Dificuldade</FieldLabel>
                <Dropdown
                  options={difficultiesOptions}
                  firstLabel="Escolha a dificuldade"
                  value={local.difficulty}
                  setValue={(e) => set("difficulty", e.target.value)}
                  variant
                  width={full}
                />
              </div>
              <Input
                labelSpace
                label="Tempo de jogo (min)"
                type="number"
                placeholder="Ex.: 60"
                value={String(local.playTime)}
                setValue={(e) => set("playTime", Number(e.target.value))}
                variant
                icon={<LuClock size={"18px"} />}
                width={full}
              />
              <Input
                labelSpace
                label="Mínimo de jogadores"
                type="number"
                placeholder="Ex.: 2"
                value={String(local.minPlayers)}
                setValue={(e) => set("minPlayers", Number(e.target.value))}
                variant
                icon={<LuUserRoundMinus size={"18px"} />}
                width={full}
              />
              <Input
                labelSpace
                label="Máximo de jogadores"
                type="number"
                placeholder="Ex.: 4"
                value={String(local.maxPlayers)}
                setValue={(e) => set("maxPlayers", Number(e.target.value))}
                variant
                icon={<LuUserRoundPlus size={"18px"} />}
                width={full}
              />
            </div>
            <div className="pt-4">
              <OptionsInput
                values={local.types}
                setValues={(values) => set("types", values)}
                placeholder="Categorias (ex.: Estratégia, Cooperativo...)"
                label="Categorias"
                variant
                width={full}
                options={typeOptions}
              />
            </div>
          </Section>
        </div>

        {/* ── Aluguel ── */}
        <div role="tabpanel" hidden={tab !== "aluguel"} className="flex flex-col gap-4">
          <Section title="Preço e prazo">
            <div className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
              <Input
                labelSpace
                label="Preço do aluguel"
                placeholder="Ex.: 45,00"
                value={priceText}
                setValue={(e) => setPriceText(e.target.value)}
                variant
                icon={<LuDollarSign size={"18px"} />}
                width={full}
              />
              <Input
                labelSpace
                label="Prazo (dias com o cliente)"
                type="number"
                placeholder="Ex.: 7"
                value={String(local.rentalDays)}
                setValue={(e) => set("rentalDays", Number(e.target.value))}
                variant
                icon={<LuCalendarDays size={"18px"} />}
                width={full}
              />
            </div>
            {pricePreview !== null && pricePreview > 0 && local.rentalDays > 0 && (
              <p className="rounded-lg bg-primary-gold/[0.05] px-3 py-2 text-xs text-primary-gold/70">
                O cliente paga <strong className="text-primary-gold">{formatBRL(pricePreview)}</strong> e fica{" "}
                <strong className="text-primary-gold">
                  {local.rentalDays} {local.rentalDays === 1 ? "dia" : "dias"}
                </strong>{" "}
                com o jogo.
              </p>
            )}
          </Section>

          <Section title="Mais tempo de aluguel">
            <Checkbox
              checked={local.allowExtension !== false}
              setChecked={() => set("allowExtension", local.allowExtension === false)}
              variant
              width="!max-w-none"
              label="O cliente pode escolher ficar mais tempo (pagando mais)"
              icon={<LuHourglass size={"16px"} />}
            />
            <p className="text-xs text-primary-gold/55">
              {local.testOnly && local.testRules?.extension
                ? "Jogo de teste com regras próprias de mais tempo (veja Área de testes, abaixo)."
                : !extension.enabled
                  ? "Desligado em Regras → Mais tempo de aluguel: por enquanto todos os jogos ficam só o prazo normal."
                  : local.allowExtension === false
                    ? "Este jogo fica só o prazo normal."
                    : pricePreview !== null && pricePreview > 0 && local.rentalDays > 0
                      ? `Opções do cliente: ${Array.from({ length: extension.maxPeriods }, (_, i) => {
                          const p = periodPricing({ ...local, price: pricePreview, discount: null }, { extension: rentalSettings?.extension }, todaySP(), i + 1);
                          return `${periodLabel(p.days)} ${formatBRL(p.price)}`;
                        }).join(" · ")} (sem promoções).`
                      : `O cliente escolhe até ${extension.maxPeriods}× o prazo, pagando mais.`}
            </p>
          </Section>

          <DiscountEditor
            draft={promo}
            onChange={setPromo}
            today={todaySP()}
            price={pricePreview}
            title="Em promoção"
            description="O cliente vê o preço cheio riscado e o novo preço. Se houver promoção em todos os jogos (Regras), vale a que deixar o jogo mais barato."
          />

          <TestGameSection
            testOnly={local.testOnly === true}
            testRules={local.testRules}
            onChange={(patch) => setLocal((prev) => ({ ...prev, ...patch }))}
            game={{ name: local.name || "Este jogo", price: pricePreview ?? 0, rentalDays: local.rentalDays || 1 }}
          />
        </div>

        {/* ── Cópias ── */}
        <div role="tabpanel" hidden={tab !== "copias"} className="flex flex-col gap-4">
          <Section>
            <UnitsEditor
              units={local.units}
              setUnits={(units) => set("units", units)}
              bookings={live?.bookings ?? local.bookings}
              today={todaySP()}
              pendingCheck={pendingCheck}
            />
          </Section>
        </div>

        {/* ── Vídeos ── */}
        <div role="tabpanel" hidden={tab !== "videos"} className="flex flex-col gap-4">
          <GameVideoSection
            gameId={game.id}
            pack={local.videoPack}
            onPack={(videoPack) => set("videoPack", videoPack)}
            defaultPrice={sanitizeVideoSettings(rentalSettings?.videos).defaultPrice}
            pending={pendingVideo}
            onPending={setPendingVideo}
            savingProgress={videoProgress}
            onCount={setVideoTotal}
            expectedCount={(live ?? game).videoCount}
          />
        </div>
      </div>
    </FormCard>
  );
}

/** Bloco do formulário, com título e explicação curta. */
function Section({ title, hint, children }: { title?: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2 rounded-xl border border-primary-gold/15 bg-primary-black/25 p-3.5">
      {title && (
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-semibold text-primary-gold">{title}</span>
          {hint && <p className="text-xs text-primary-gold/50 leading-relaxed">{hint}</p>}
        </div>
      )}
      {children}
    </section>
  );
}

/** Rótulo fixo acima de um campo (mesmo estilo do Input). */
function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="pointer-events-none absolute bottom-[calc(100%+5px)] left-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-gold/70">
      {children}
    </span>
  );
}
