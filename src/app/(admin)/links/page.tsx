"use client";

import PageHelp from "../pageHelp";

import LinksForms from "@/components/linksForms";
import LoaderFullscreen from "@/components/loaderFullscreen";
import Modal from "@/components/modal";
import Tooltip from "@/components/Tooltip";
import LinksRepository from "@/services/repositories/LinksRepository";
import { LinkType } from "@/types";
import { patternLink } from "@/utils/patternValues";
import { getLucideIcon } from "@/utils/utilFunctions";
import { useEffect, useState } from "react";
import {
  LuChevronDown,
  LuChevronUp,
  LuExternalLink,
  LuEye,
  LuEyeOff,
  LuGitBranchPlus,
  LuLink,
  LuPencil,
  LuStar,
  LuUnlink,
} from "react-icons/lu";

export default function LinksPage() {
  const [loading, setLoading] = useState(false);
  const [linkFormsModal, setlinkFormsModal] = useState(false);
  const [links, setLinks] = useState<LinkType[]>([]);
  const [currentLink, setCurrentLink] = useState<LinkType>(patternLink);
  const [savingOrder, setSavingOrder] = useState(false);

  const handleToggleVisible = async (link: LinkType) => {
    const next = link.isVisible === false ? true : false;
    setLinks((prev) => prev.map((l) => (l.id === link.id ? { ...l, isVisible: next } : l)));
    await LinksRepository.update(link.id!, { isVisible: next });
  };

  // Destaque: no /linktree, os destacados vêm antes de todos (entre eles, a ordem normal)
  const handleToggleFeatured = async (link: LinkType) => {
    const next = !link.isFeatured;
    setLinks((prev) => prev.map((l) => (l.id === link.id ? { ...l, isFeatured: next } : l)));
    try {
      await LinksRepository.update(link.id!, { isFeatured: next });
    } catch (error) {
      console.error(error);
      setLinks((prev) => prev.map((l) => (l.id === link.id ? { ...l, isFeatured: !next } : l)));
    }
  };

  const fetchLinks = async () => {
    setLoading(true);
    try {
      const fetchedLinks = await LinksRepository.getAll();
      // Sort by order field if available, fallback to original array order
      const sorted = [...fetchedLinks].sort(
        (a, b) => (a.order ?? 0) - (b.order ?? 0),
      );
      setLinks(sorted);
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLinks();
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const createlink = params.get("createlink");
    if (createlink === "true") {
      setlinkFormsModal(true);
    }
  }, []);

  // ── Move handlers ──────────────────────────────────────────────
  const moveLink = async (index: number, direction: "up" | "down") => {
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= links.length) return;

    const updated = [...links];
    [updated[index], updated[targetIndex]] = [
      updated[targetIndex],
      updated[index],
    ];
    setLinks(updated);

    setSavingOrder(true);
    try {
      const updates = updated.map((link, i) => ({ id: link.id!, order: i }));
      await LinksRepository.updateOrder(updates);
    } catch (error) {
      console.error("Erro ao salvar ordem:", error);
    } finally {
      setSavingOrder(false);
    }
  };

  // ── Empty state ────────────────────────────────────────────────
  const EmptyState = () => (
    <div className="flex flex-col items-center justify-center gap-5 py-20 text-center">
      <div className="relative flex items-center justify-center w-20 h-20 rounded-full bg-secondary-black border border-white/10">
        <LuUnlink size={34} className="text-white/20" />
      </div>
      <div className="flex flex-col gap-1">
        <p className="text-base font-semibold text-white/60">
          Nenhum link cadastrado
        </p>
        <p className="text-sm text-white/30 max-w-[260px]">
          Adicione seu primeiro link clicando no botão{" "}
          <span className="text-primary-gold">+</span> acima.
        </p>
      </div>
      <button
        onClick={() => {
          setCurrentLink(patternLink);
          setlinkFormsModal(true);
        }}
        className="mt-1 px-5 py-2 rounded-lg bg-primary-gold/10 border border-primary-gold/30 text-primary-gold text-sm font-medium hover:bg-primary-gold/20 transition-all duration-200 cursor-pointer"
      >
        Criar primeiro link
      </button>
    </div>
  );

  return (
    <section className="flex flex-col gap-5 w-full h-full overflow-y-auto">
      {loading && <LoaderFullscreen />}

      {/* Header */}
      <div className="admin-top flex flex-col gap-2">
        <div className="flex items-center justify-center gap-4 w-full">
          <div className="flex items-center gap-2">
            <LuExternalLink
              size={32}
              className="text-primary-gold/70 shrink-0"
            />
            <h1 className="text-3xl font-semibold text-primary-gold">
              Gerenciamento de Links
            </h1>
            <span className="text-xs text-primary-gold/35 mt-0.5">
              ({links.length})
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Tooltip direction="bottom" content="Criar um novo Link">
              <button
                onClick={() => {
                  setCurrentLink(patternLink);
                  setlinkFormsModal(true);
                }}
                className="p-2.5 rounded-lg border border-primary-gold/20 hover:border-primary-gold/50 text-primary-gold/50 hover:text-primary-gold transition-all cursor-pointer"
              >
                <LuGitBranchPlus size={16} />
              </button>
            </Tooltip>
            <Tooltip direction="bottom" content="Ir para visão do cliente">
              <button
                onClick={() =>
                  window.open("/linktree", "_blank", "noopener,noreferrer")
                }
                className="p-2.5 rounded-lg border border-primary-gold/20 hover:border-primary-gold/50 text-primary-gold/50 hover:text-primary-gold transition-all cursor-pointer"
              >
                <LuLink size={16} />
              </button>
            </Tooltip>
            <PageHelp area="links" />
          </div>
        </div>
        <div className="h-px w-full bg-gradient-to-r from-transparent via-primary-gold/25 to-transparent" />
      </div>

      {links.some((l) => l.isFeatured) && (
        <p className="mx-auto flex max-w-[400px] items-center gap-1.5 text-center text-[11px] text-primary-gold/50">
          <LuStar size={12} className="shrink-0 fill-primary-gold text-primary-gold" />
          Os destacados aparecem primeiro no linktree, nesta ordem entre eles; os outros vêm depois, também nesta ordem.
        </p>
      )}

      {savingOrder && (
        <p className="text-center text-xs text-primary-gold/35 animate-pulse">
          Salvando nova ordem...
        </p>
      )}

      {/* Links list */}
      <section className="flex flex-col items-center gap-4">
        {links.length === 0 && !loading ? (
          <EmptyState />
        ) : (
          links.map((link, index) => {
            const Icon = getLucideIcon(link.icon);

            return (
              <div
                key={link.id}
                className={`w-full max-w-[400px] group relative flex items-center gap-4 p-4 rounded-xl bg-secondary-black border transition-all duration-200 shadow-card ${
                  link.isVisible === false
                    ? "border-white/5 opacity-50 hover:opacity-80"
                    : link.isFeatured
                      ? "border-primary-gold/60 hover:border-primary-gold"
                      : "border-white/10 hover:border-primary-gold"
                }`}
              >
                {/* Up / Down arrows */}
                <div className="flex flex-col gap-0.5">
                  <Tooltip content="Mover para cima">
                    <button
                      onClick={() => moveLink(index, "up")}
                      disabled={index === 0}
                      className="p-1 rounded hover:bg-white/10 disabled:opacity-20 disabled:cursor-not-allowed cursor-pointer transition-all duration-150"
                    >
                      <LuChevronUp size={15} />
                    </button>
                  </Tooltip>
                  <Tooltip content="Mover para baixo">
                    <button
                      onClick={() => moveLink(index, "down")}
                      disabled={index === links.length - 1}
                      className="p-1 rounded hover:bg-white/10 disabled:opacity-20 disabled:cursor-not-allowed cursor-pointer transition-all duration-150"
                    >
                      <LuChevronDown size={15} />
                    </button>
                  </Tooltip>
                </div>

                {/* Icon */}
                <div className="flex items-center justify-center w-12 h-12 rounded-lg bg-white/5">
                  {Icon ? (
                    <Icon size={22} className="text-primary-gold" />
                  ) : (
                    <LuExternalLink size={22} className="text-gray-500" />
                  )}
                </div>

                {/* Content */}
                <div className="flex flex-col flex-1 overflow-hidden">
                  <span className="flex items-center gap-1.5 text-sm font-semibold">
                    <span className="truncate">{link.name}</span>
                    {link.isFeatured && (
                      <span className="shrink-0 rounded-full border border-primary-gold/40 bg-primary-gold/10 px-1.5 py-px text-[10px] font-medium text-primary-gold">
                        Destaque
                      </span>
                    )}
                  </span>
                  <a
                    href={link.url}
                    target="_blank"
                    className="text-xs text-blue-400 truncate hover:underline"
                  >
                    {link.url}
                  </a>
                </div>

                {/* Destaque */}
                <Tooltip content={link.isFeatured ? "Tirar o destaque" : "Destacar (aparece primeiro no linktree)"}>
                  <button
                    onClick={() => handleToggleFeatured(link)}
                    aria-pressed={!!link.isFeatured}
                    aria-label={link.isFeatured ? `Tirar o destaque de ${link.name}` : `Destacar ${link.name}`}
                    className="transition-opacity p-2 rounded-md hover:bg-white/10 cursor-pointer"
                  >
                    <LuStar size={16} className={link.isFeatured ? "fill-primary-gold text-primary-gold" : "text-primary-gold/40"} />
                  </button>
                </Tooltip>

                {/* Visibility toggle */}
                <Tooltip content={link.isVisible === false ? "Mostrar no linktree" : "Ocultar do linktree"}>
                  <button
                    onClick={() => handleToggleVisible(link)}
                    className="transition-opacity p-2 rounded-md hover:bg-white/10 cursor-pointer"
                  >
                    {link.isVisible === false
                      ? <LuEyeOff size={16} className="text-primary-gold/30" />
                      : <LuEye size={16} className="text-primary-gold/70" />
                    }
                  </button>
                </Tooltip>

                {/* Edit button */}
                <Tooltip content="Editar">
                  <button
                    onClick={() => {
                      setCurrentLink(link);
                      setlinkFormsModal(true);
                    }}
                    className="transition-opacity p-2 rounded-md hover:bg-white/10 cursor-pointer"
                  >
                    <LuPencil size={16} />
                  </button>
                </Tooltip>
              </div>
            );
          })
        )}
      </section>

      <Modal
        isOpen={linkFormsModal}
        onClose={() => setlinkFormsModal(false)}
        noPadding
        patternCloseButton={false}
      >
        <LinksForms
          currentLink={currentLink}
          setCurrentLink={setCurrentLink}
          formType={currentLink.id ? "edit" : "add"}
          closeForms={() => {
            setCurrentLink(patternLink);
            setlinkFormsModal(false);
            fetchLinks();
          }}
        />
      </Modal>
    </section>
  );
}
