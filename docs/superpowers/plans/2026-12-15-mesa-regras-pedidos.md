# Modo mesa, Regras reorganizadas e revisão de Pedidos — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `m42` no Lançar lança para várias comandas de uma vez; observações rápidas, vibração e papel da mesa nas Regras; "acabou hoje" para itens; Regras em grupos com resumo; abas de Pedidos revisadas.

**Architecture:** a lógica pura fica em `src/pedidos/*.ts` (testada com Vitest); as telas só juntam. O envio da mesa reaproveita `launchOrder` (uma transação por comanda), com dois campos opcionais para o papel por mesa. "Acabou hoje" é um documento novo em `pedidosConfig`.

**Tech Stack:** Next.js 16, React 19, TS, Tailwind v4, Firestore, Vitest; programa de impressão em `print-agent/` (Electron).

**Spec:** `docs/superpowers/specs/2026-12-15-mesa-regras-pedidos-design.md`

## Global Constraints
- Textos da tela em pt-BR neutro, sem "você/vocês" e sem tom de IA; sem "Catedral".
- Tudo operável pelo teclado (Tab/Enter/Espaço, atalhos trocáveis em `src/pedidos/shortcuts.ts`).
- Nada muda para quem não usa o novo: `1001,5`, padrões das Regras iguais ao comportamento atual (observações = as 4 do código, papel = por comanda); vibração ligada por padrão.
- Não mexer no cardápio do cliente. Não rodar prettier. Commits com caminhos explícitos; visual só com o OK do dono.
- Arquivos CRLF: editar preservando o fim de linha.

## Review Focus
1. Envio da mesa com a internet caindo no meio: nenhum item vai ao papel sem o pedido existir; nada é lançado duas vezes (ids fixos antes de enviar).
2. Comanda da mesa que fecha (ou vira de dia) entre abrir a tela e enviar: recusa só ela, as outras seguem, o papel sai só com as que entraram.
3. Rascunho da mesa recuperado depois de recarregar, sem misturar com o rascunho de uma comanda.
4. "Acabou hoje" gravado ontem não vale hoje (virada do dia de trabalho, não meia-noite).
5. Regras antigas no banco (sem os campos novos) continuam lendo com os padrões.

---

### Task 1: Regras novas (dados)
**Files:** Modify `src/pedidos/closingRules.ts`; Test `src/pedidos/__tests__/closingRules.test.ts`
**Interfaces — Produces:**
- `type QuickNote = { text: string; categories: string[] }` (`categories` vazio = Todos)
- `ClosingRules.quickNotes: QuickNote[]`, `ClosingRules.vibrate: boolean`, `ClosingRules.tablePaper: "comanda" | "mesa"`
- `MAX_QUICK_NOTES = 30`, `MAX_QUICK_NOTE_LEN = 30`
- `quickNotesFor(notes: QuickNote[], category: string | null): string[]`
- [ ] Testes: padrão tem as 4 notas em Todos, `vibrate: true`, `tablePaper: "comanda"`; `sanitizeClosingRules({})` dá o padrão; nota vazia/duplicada (sem diferenciar maiúsculas) cai; corta em 30; `quickNotesFor` com categoria devolve Todos + as da categoria, sem repetir; `null` devolve só Todos.
- [ ] Rodar e ver falhar; implementar; rodar e passar.

### Task 2: "Acabou hoje" (dados, banco)
**Files:** Create `src/pedidos/soldOutItems.ts`, test; Modify `src/pedidos/orders.ts` (`buildLaunchIndex` ganha `soldOutItems?: Set<string>` no fim), `src/services/repositories/SaleCatalogRepository.ts` (`subscribeSoldOutItems`, `saveSoldOutItems`), `firestore.rules`.
**Produces:** `type SoldOutDoc = { day: string; items: string[] }`; `sanitizeSoldOut(raw)`; `activeSoldOut(doc, now): Set<string>` (vazio se `day !== workdayDate(now)`); `toggleSoldOut(doc, refId, now): SoldOutDoc` (troca o dia para hoje e limpa os de ontem); `MAX_SOLD_OUT = 200`.
- [ ] Testes de `soldOutItems` (dia de ontem vale vazio; toggle liga/desliga; ontem + toggle = só o novo) e de `buildLaunchIndex` (item na lista fica `soldOut`, sem `offMenu`; combo perde a escolha).
- [ ] Regra: `pedidosConfig/emFalta` grava com `canAny(['pedidos.cardapio','cardapio.editar'])`, só `day` (string 10) e `items` (lista ≤ 200).

### Task 3: Papel por mesa (impressão)
**Files:** Modify `src/pedidos/printJobs.ts` (campo `round?: boolean`; `ticketLayout` com `round`: "MESA {table}" grande + "Comandas …" quebrando linha), `print-agent/package.json` (0.5.3); Create `src/pedidos/tableLaunch.ts` (parte do papel).
**Produces:** `roundJobs(groups: { number: number; lines: OrderLine[] }[], sectorOrder: string[]): { sector: string; items: PrintJobItem[] }[]` — por setor, itens iguais (nome + notas + obs) somados, até 60 por papel (passou, parte em outro papel do mesmo setor).
- [ ] Testes: dois "1x Chopp" de comandas diferentes viram "2x Chopp"; notas diferentes não somam; ordem dos setores; 61 itens viram 2 papéis; layout com `round` mostra "MESA 42" e "Comandas 1001, 1002" sem cortar.

### Task 4: Mesa (lógica)
**Files:** `src/pedidos/tableLaunch.ts`, test; `src/pedidos/launchDraft.ts` (rascunho da mesa), test.
**Produces:**
- `parseMesaInput(raw): number | null` (`m42`, `M 42`; 1..MAX_TABLE)
- `type MesaGroup = { number: number; lines: OrderLine[] }`
- `addToSelected(groups, selected: number[], add: (lines: OrderLine[]) => OrderLine[]): MesaGroup[]`
- `moveLine(groups, from: number, key: string, to: number): MesaGroup[]` (junta com a igual do destino)
- `MAX_MESA_COMANDAS = 10`
- Rascunho: `type MesaDraft = { mesa: number; groups: MesaGroup[]; savedAt: number }`, `readMesaDraft/writeMesaDraft/clearMesaDraft` com chave própria.
- [ ] Testes de cada função (inclui `parseComandaInput("m42") === null` continuar valendo).

### Task 5: Envio da mesa
**Files:** Modify `src/services/repositories/ComandaRepository.ts` (`launchOrder` aceita `printJobIds?: string[]`, `jobs?: { id: string; sector: string; items: PrintJobItem[]; comanda: string; round: true }[]`), `src/pedidos/sendQueue.ts` (os mesmos campos opcionais no `QueuedOrder` e no `parseQueue`), `src/app/(admin)/lancar/sendQueueFlusher.tsx`; Create `createRoundJobs(orderId, jobs)` no repositório.
- [ ] Testes do `parseQueue` com e sem os campos novos.

### Task 6: Tela da mesa + observações + vibração
**Files:** Create `src/app/(admin)/lancar/mesaScreen.tsx`; Modify `lancarScreen.tsx` (m42 → mesa; regras; vibração), `lineEditor.tsx` (notas pelas Regras, `moveTo` opcional), `src/pedidos/shortcuts.ts` (`lancar.todas`, Alt+T), `src/app/(admin)/lancar/page.tsx` (serviços), `sentStatus.tsx` (título da mesa), `src/pedidos/vibrate.ts`.
- [ ] Verificação: tsc, eslint, vitest e uma checagem no navegador (harness temporário).

### Task 7: Regras reorganizadas + Em falta para itens (UI)
**Files:** Modify `closingRulesTab.tsx` (grupos, linhas com resumo, editores das 3 regras novas), `soldOutPanel.tsx` (seção Itens), `page.tsx` (passa catálogo/serviços); Create `src/pedidos/rulesSummary.ts` + test (os textos de resumo).

### Task 8: Abas de Pedidos + auditoria visual + Ajuda
**Files:** `page.tsx` (abas em dois grupos), o que a auditoria apontar; `src/help/guides/*` (guia de Pedidos).
- [ ] Capturas em 1280 e 360 de cada aba, com dados de mentira; corrigir; uma checagem final.
