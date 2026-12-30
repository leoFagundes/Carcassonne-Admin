"use client";

import { useEffect, useRef } from "react";

// O botão/gesto de "voltar" do celular fecha a camada aberta (modal, gaveta,
// foto ampliada, categoria, comanda) em vez de sair da página. Fechando pela
// própria interface, a entrada da camada sai do histórico.
//
// Cada entrada do histórico guarda quantas camadas estavam abertas nela
// (`history.state[LAYER_KEY]`). Abrir e fechar só mexe na lista `layers`; logo
// depois, `sync` acerta o histórico com a lista de uma vez. Assim, fechar uma
// gaveta e abrir outra no mesmo toque não mexe no histórico, e uma volta que
// ainda está a caminho nunca se mistura com uma entrada nova.

interface Layer {
  /** Fecha a camada. Devolver `false` = continua aberta (ex.: perguntou antes de sair). */
  onBack: () => unknown;
  /** O Esc do teclado também volta (falso: a camada cuida do próprio Esc). */
  esc: boolean;
  /** O componente ainda está com a camada aberta. */
  alive: boolean;
}

const LAYER_KEY = "__carcassonneLayer";
/** Volta pedida por nós que não respondeu nesse tempo: segue sem ela. */
const MOVE_TIMEOUT_MS = 600;
/** Camada que não fechou nesse tempo depois do "voltar": recusou, volta para a lista. */
const REFUSED_AFTER_MS = 800;

// Camadas abertas, da mais antiga para a de cima
const layers: Layer[] = [];
let listening = false;
let scheduled = false;
// Volta no histórico pedida por nós, ainda a caminho (não fecha nada)
let moving = false;
let moveTimer = 0;
let waiting: (() => void)[] = [];
let savedScrollRestoration: ScrollRestoration | null = null;

/** Quantas camadas a entrada atual do histórico representa. */
function depthHere(): number {
  const n: unknown = window.history.state?.[LAYER_KEY];
  return typeof n === "number" && n > 0 ? n : 0;
}

function schedule() {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    sync();
  });
}

/** Deixa o histórico com uma entrada por camada aberta. */
function sync() {
  if (moving) return;
  let depth = depthHere();
  if (layers.length > depth) {
    if (savedScrollRestoration === null) {
      // Ao voltar, o navegador não pode "desfazer" uma rolagem feita com a
      // camada aberta (ex.: a busca levando até o item)
      savedScrollRestoration = window.history.scrollRestoration;
      window.history.scrollRestoration = "manual";
    }
    // Mesma URL: o Next copia o próprio estado para a entrada e não navega
    try {
      while (depth < layers.length) window.history.pushState({ [LAYER_KEY]: ++depth }, "");
    } catch {
      // Limite do navegador (muitas entradas em poucos segundos): sem entrada desta vez
    }
  } else if (layers.length < depth) {
    moving = true;
    moveTimer = window.setTimeout(moved, MOVE_TIMEOUT_MS);
    window.history.go(layers.length - depth);
    return;
  }
  settle();
}

/** A volta pedida por nós terminou. */
function moved() {
  window.clearTimeout(moveTimer);
  moving = false;
  // Outra camada pode ter aberto ou fechado enquanto isso
  if (layers.length > depthHere()) sync();
  else settle();
}

function settle() {
  if (!layers.length && savedScrollRestoration !== null) {
    window.history.scrollRestoration = savedScrollRestoration;
    savedScrollRestoration = null;
  }
  const run = waiting;
  waiting = [];
  // Depois de o Next tratar esta mesma volta (senão ela cancela a navegação)
  run.forEach((fn) => window.setTimeout(fn, 0));
}

function addLayer(layer: Layer) {
  layers.push(layer);
  schedule();
}

function closeByBack(layer: Layer) {
  const stay = layer.onBack() === false;
  if (stay) return addLayer(layer);
  // Rede de proteção: a camada não fechou (ex.: salvando). Volta para a lista.
  window.setTimeout(() => {
    if (layer.alive && !layers.includes(layer)) addLayer(layer);
  }, REFUSED_AFTER_MS);
}

function onPopState() {
  if (moving) return moved();
  // De cima para baixo: segurar o "voltar" e pular várias entradas fecha todas
  for (const layer of layers.splice(depthHere()).reverse()) closeByBack(layer);
  // Entrada de uma camada que já não existe (avançar, ou voltar de outra página): passa por ela
  schedule();
}

function onKeyDown(event: KeyboardEvent) {
  if (event.key !== "Escape" || event.defaultPrevented) return;
  const top = layers[layers.length - 1];
  if (!top?.esc) return;
  event.preventDefault();
  layers.pop();
  schedule();
  closeByBack(top);
}

function listen() {
  if (listening) return;
  listening = true;
  window.addEventListener("popstate", onPopState);
  window.addEventListener("keydown", onKeyDown);
  // Página recarregada com uma camada aberta: tira a entrada que sobrou
  schedule();
}

/**
 * Enquanto `open` for verdadeiro, o "voltar" do celular/navegador chama
 * `onBack` (que deve fechar a camada) em vez de sair da página.
 * `esc: false` para quem já trata o Esc por conta própria.
 */
export function useBackToClose(open: boolean, onBack: () => unknown, { esc = true }: { esc?: boolean } = {}) {
  const onBackRef = useRef(onBack);
  useEffect(() => {
    onBackRef.current = onBack;
  });

  useEffect(() => {
    listen();
    if (!open) return;
    const layer: Layer = { onBack: () => onBackRef.current(), esc, alive: true };
    addLayer(layer);
    return () => {
      layer.alive = false;
      const index = layers.indexOf(layer);
      // Fechada pelo "voltar": já saiu da lista e do histórico
      if (index === -1) return;
      layers.splice(index, 1);
      schedule();
    };
  }, [open, esc]);
}

/** O mesmo, para pôr dentro do que só existe enquanto está aberto. */
export function BackToClose({ onBack, esc }: { onBack: () => unknown; esc?: boolean }) {
  useBackToClose(true, onBack, { esc });
  return null;
}

/**
 * Fechar uma camada e ir para outra página no mesmo toque: espera a entrada da
 * camada sair do histórico (senão a volta a caminho cancela a navegação).
 */
export function afterLayersClose(go: () => void) {
  window.setTimeout(() => {
    if (moving || scheduled) waiting.push(go);
    else go();
  }, 0);
}

/** Volta para a página anterior, por cima das camadas abertas nesta. */
export function leavePage() {
  window.history.go(-1 - depthHere());
}
