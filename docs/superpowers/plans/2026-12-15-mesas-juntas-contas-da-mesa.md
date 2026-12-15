# Mesas juntas, Comanda | Mesa, esvaziar e Contas da mesa — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lançar com teclado numérico (seletor Comanda | Mesa), mesas juntas ("1,2"), esvaziar na tela da mesa, Separar rápido no Ao vivo e a tela Contas da mesa (número de conta por comanda, imprimir várias contas).

**Architecture:** Regras puras novas em `src/pedidos/tableContas.ts` (grupos de contas) e ajustes em `tableLaunch.ts`/`liveSearch.ts` (mesas); a gravação das contas usa o que o fechamento já usa (`computeBill`, `pendingDocFrom`, `savePrintedConta`, `printConta`) numa função de orquestração compartilhada pelo Separar rápido e pela tela Contas da mesa. Nenhuma regra do banco muda.

**Tech Stack:** Next.js 16, React 19, TS, Tailwind v4, Firestore client SDK, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-15-mesas-juntas-contas-da-mesa-design.md`

## Global Constraints
- Textos da tela em pt-BR, neutros (sem "você/vocês"), sem "Catedral".
- Tudo operável por teclado; não mexer no cardápio do cliente.
- Arquivos CRLF: editar por script que normaliza e devolve CRLF; não rodar prettier.
- Sem commit até o fim da rodada (o dono commita tudo junto, depois de aprovar).
- Mesas juntas: até 4 (`MAX_JOINED_TABLES = 4`); comandas por conta: `MAX_COMANDAS_PER_CONTA` (10).
- Rodar `npx vitest run src/pedidos` e `npx tsc --noEmit` ao fim de cada tarefa.

## Review Focus
- Separar comanda de conta **com pagamento lançado**: tem que ficar bloqueado (nunca perder pagamento).
- Contas da mesa com uma conta impressa que **não mudou**: não reimprimir.
- Conta junta antiga cujas comandas foram todas espalhadas: a conta em montagem/impressa antiga tem que ser apagada (não pode sobrar contorno fantasma no Ao vivo).
- "1,2" no modo Comanda continua sendo comanda 1 + mesa 2 (não confundir com mesas juntas).
- Comanda nova numa mesa junta nasce na primeira mesa; comanda já aberta na mesa 2 não muda para a 1.

---

### Task 1: Leitura de mesas (uma ou várias)

**Files:** Modify `src/pedidos/tableLaunch.ts`, `src/pedidos/liveSearch.ts`; Test `src/pedidos/__tests__/tableLaunch.test.ts`, `src/pedidos/__tests__/liveSearch.test.ts`

**Interfaces — Produces:**
- `MAX_JOINED_TABLES = 4`
- `parseTablesInput(raw: string): number[] | null` — "42" → [42]; "1,2" / "1.2" / "1 2" / "1+2" → [1,2]; repetidas somem; >4 mesas, 0, >MAX_TABLE ou lixo → null.
- `parseMesaInput(raw: string): number[] | null` — agora devolve lista: "m42" → [42], "m1,2" → [1,2] (usa parseTablesInput no resto).
- `LiveQuery` mesa vira `{ kind: "mesa"; tables: number[] }`; `liveMatches`/`liveTargets` usam `tables.includes(c.table)`; erro "Nenhuma comanda aberta na mesa 1+2."

- [ ] Testes: `parseTablesInput("1,2")` → [1,2]; `("2,2")` → [2]; `("1,2,3,4,5")` → null; `("0")` → null; `parseMesaInput("M 1.2")` → [1,2]; `parseMesaInput("1001")` → null; `parseLiveQuery("m1,2")` → `{kind:"mesa", tables:[1,2]}`; `liveTargets` com mesas [1,2] traz as comandas das duas.
- [ ] Rodar: falham. Implementar. Ajustar quem chama (`lancarScreen`, `calculatorScreen`, `liveComandas`) para a lista. Rodar: passam; tsc ok.

### Task 2: Grupos de contas (puro)

**Files:** Create `src/pedidos/tableContas.ts`; Test `src/pedidos/__tests__/tableContas.test.ts`

**Interfaces — Produces:**
- `initialAssign(ids: string[], pendings: PendingConta[]): number[]` — índice de conta por comanda: comandas de uma mesma conta pendente ficam juntas; soltas vão para a conta 0; depois `normalizeAssign`.
- `normalizeAssign(assign: number[]): number[]` — renumera na ordem de aparição (0,1,2…), sem buracos.
- `groupIds(ids: string[], assign: number[]): string[][]`
- `type GroupPlan = { ids: string[]; pending: PendingConta | null; status: "igual" | "muda" | "nova" }`
- `planGroups(groups: string[][], pendings: PendingConta[]): { plans: GroupPlan[]; drop: PendingConta[] }` — cada grupo herda a pendente com mais comandas em comum (uma pendente só serve um grupo; empate: a de mais comandas); `igual` = mesmas comandas; pendentes que nenhum grupo herdou vão em `drop`.
- `lockedIds(pendings: PendingConta[]): Set<string>` — comandas de conta com pagamento lançado.
- `trimState(p: PendingConta | null, keepIds: string[], dropLineIds: Set<string>): { options: BillOptions; adjustments: Adjustment[]; split: SplitState; payments: Payment[] }` — sem pendente: padrão do fechamento (`service/autoCombos/consumo: true, skipCombos: []`, modo "livre", 2 pessoas, sem donos/exceções/pagamentos). Com pendente: tira ajustes de entrada das comandas que saíram e de linhas em `dropLineIds`; se a conta mudou, divisão volta para "livre" e exceções/donos somem.
- `ruleNotes(bill: BillResult): string[]` — nomes dos combos automáticos (linhas `type:"combo"` sem `manual`) e "desconto de consumo" quando `consumo.applied > 0`.

- [ ] Testes com os valores do spec (mesa 42, 1001…1005; conta junta 1001+1002 existente; conta com pagamento travada; espalhar uma conta antiga → `drop`). Falham → implementar → passam.

### Task 3: Papel da mesa com mesas juntas

**Files:** Modify `src/pedidos/printJobs.ts`, `src/services/repositories/ComandaRepository.ts`, `src/pedidos/tableLaunch.ts` (RoundPrint), `print-agent` (só se o layout morar lá); Test `src/pedidos/__tests__/printJobs.test.ts`

**Interfaces:** `PrintJob.tables?: number[]` (sanitizado, até 4); `RoundPrint.tables?: number[]`; no layout `round`, cabeçalho "MESA 1+2" quando `tables` tem 2+; sem `tables`, igual a hoje.
- [ ] Teste: job round com `tables:[1,2]` → contém "M E S A   1 + 2" (letra grande espaçada no renderizador de teste). Falha → implementar (repositório grava `tables` nos papéis da mesa) → passa.

### Task 4: Lançar — Comanda | Mesa, mesas juntas, esvaziar; Calculadora

**Files:** Modify `src/app/(admin)/lancar/lancarScreen.tsx`, `mesaScreen.tsx`, `src/pedidos/launchDraft.ts`, `src/pedidos/shortcuts.ts`, `src/app/(admin)/calculadora/calculatorScreen.tsx`; Test `src/pedidos/__tests__/launchDraft.test.ts` (rascunho com `tables`), `shortcuts.test.ts`

- Seletor `role="radiogroup"` "Comanda | Mesa" em cima do campo (setas trocam); campo `inputMode="decimal"` nos dois modos; modo Mesa usa `parseTablesInput`; volta para Comanda ao sair da mesa. Atalho novo `lancar.modoMesa` = Alt+M.
- `MesaScreen` recebe `tables: number[]`; título "Mesa 42" / "Mesas 1 + 2"; comandas abertas de qualquer mesa da lista; "era mesa X" só para mesa fora da lista; ao enviar, cada comanda vai com a mesa dela se estiver na lista, senão `tables[0]`; botão da comanda mostra "· mesa N" quando há 2+ mesas; round leva `tables`.
- `MesaDraft` guarda `tables: number[]` (aceita o antigo `table: number` ao ler).
- Conferência: **Esvaziar** por comanda e **Esvaziar tudo** (com o Desfazer existente e aviso "1002 esvaziada").
- Calculadora: mesmo seletor; modo Mesa "42"/"1,2" põe as comandas abertas dessas mesas.
- [ ] Testes do rascunho e do atalho; tsc; checagem no navegador (360 e 1280).

### Task 5: Ao vivo — Separar rápido e Contas da mesa

**Files:** Create `src/app/(admin)/pedidos/contasMesa.tsx` (tela) e `src/app/(admin)/pedidos/contasMesaSave.ts` (orquestração); Modify `liveComandas.tsx`, `fechar/closeBill.tsx`, `page.tsx`, `src/services/repositories/ContaRepository.ts`

**Interfaces:**
- Repositório: `saveDraftContaAt(id: string, data: PendingDoc): Promise<void>` (setDoc com `printedAt: null`).
- `saveGroups(input: { plans: GroupPlan[]; drop: PendingConta[]; comandas: Comanda[]; orders: Record<string, ComandaOrder[]>; rules: ClosingRules; combos: AutoCombo[]; byName: string; sector: string; print: boolean; services }): Promise<{ failed: { ids: string[]; message: string }[] }>` —
  - por plano: `trimState` → `computeBill` → `pendingDocFrom`;
  - `print`: pula `igual` já impressa; senão `savePrintedConta(pending?.id ?? null, doc)` + `printConta` (linhas `billPrintRows(printableFromBill(bill), { serviceOn })`);
  - sem `print`: 2+ comandas → `saveDraftConta`/`saveDraftContaAt` (impressa que mudou volta para montagem); 1 comanda com pendente → apaga;
  - `drop` → `deletePendingConta`; falha de uma não para as outras.
- Separar rápido: botão por comanda no contorno da conta junta; desligado com pagamento lançado (texto explicando); conta impressa pede confirmação; usa `saveGroups` com `[resto, [id]]`, `print:false`.
- `ContasMesa` (modal): linhas por comanda com botões das contas + "+", resumo por conta (total e `ruleNotes`), "impressa · muda"; travadas com pagamento; teclado ↑/↓, 1–9, +/N, Ctrl+Enter imprime, Esc fecha; ações **Imprimir as N contas**, **Abrir** (grava sem imprimir e abre o fechamento com aquela conta), **Só separar**.
- Entradas: botão "Contas da mesa" no cartão da mesa (2+ comandas); busca/F9 com mesa e 2+ comandas; link "Separar em contas" no fechamento com 2+ comandas (prop `onSeparate(ids)`).
- [ ] tsc; checagem no navegador com harness temporário (dados falsos, nada no banco de verdade).

### Task 6: Ajuda, revisão e limpeza
- Guias: `lancar-mesa` (seletor, mesas juntas, esvaziar), `aovivo-comandas`/`fechar-conta-pedidos` (Separar, Contas da mesa), `calculadora-garcom` e atalhos (Alt+M).
- Apagar harness temporário e restaurar `PermissionsProvider`; `npx tsc --noEmit`, eslint, `npx vitest run`.
