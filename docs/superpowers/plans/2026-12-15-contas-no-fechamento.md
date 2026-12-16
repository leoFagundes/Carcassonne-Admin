# Contas separadas no Fechar conta — plano

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (inline; o dono não quer subagentes). Steps em checkbox.

**Goal:** No Fechar conta, mostrar e editar as contas separadas de uma mesa na mesma tela (um bloco por conta, pagamento da conta escolhida), com a separação feita pela janela de hoje.

**Architecture:** `CloseBill` vira a casca da mesa (cabeçalho, chips, juntar, separar, rodapé da mesa); o estado de uma conta sai para `ContaBlock` (um por conta, montados em sequência). O bloco escolhido manda o painel de pagamento, os avisos e o rodapé para a casca por portal. Cada conta continua um documento em `contasPendentes`, agora com `grupo` e `grupoN`.

**Tech Stack:** Next.js 16, React 19, TS, Tailwind v4, Firestore, Vitest.

**Spec:** docs/superpowers/specs/2026-12-15-contas-no-fechamento-design.md

## Global Constraints

- Textos pt-BR, neutros (sem "você/vocês"), sem tom de IA, sem "Catedral".
- Tudo pelo teclado. Uma conta só: a tela fica como hoje.
- Arquivos CRLF: editar por script que preserva `\r\n`.
- Não rodar prettier. Não commitar sem OK. Nada escreve no banco real nos testes de navegador.
- Limites: 9 contas, `MAX_COMANDAS_PER_CONTA` (10) comandas por conta.

## Review Focus

1. Comanda fechada pela casca some do `openComandas` antes do `closeConta` resolver: não pode aparecer "fechada em outro lugar".
2. Separar de novo com conta impressa: a conta muda e vira "impressa · muda"; nada some sem aviso.
3. Mover comanda leva os ajustes de linha/entrada dela para a conta nova (não duplica, não perde).
4. Conta com pagamento: comandas dela travadas na janela e sem X quando é a última.
5. Atalhos só na conta escolhida (dois blocos montados não podem reagir ao mesmo Alt+P).

---

### Task 1: Grupo nas contas pendentes + lógica pura da casca

**Files:** Modify `src/pedidos/pendingConta.ts`; Create `src/pedidos/closeGroups.ts`; Test `src/pedidos/__tests__/closeGroups.test.ts`, `src/pedidos/__tests__/pendingConta*.test.ts` (o existente).

**Interfaces — Produces:**
- `PendingDoc.grupo?: string` (≤ 40 chars) e `PendingDoc.grupoN?: number` (1..9); `sanitizePendingConta` mantém (inválido → some); `pendingDocFrom(input & { grupo?: string | null; grupoN?: number })` grava só quando há grupo.
- `type ContaSlot = { key: string; ids: string[]; pending: PendingConta | null }`
- `initialContas(startIds: string[], pendings: PendingConta[], openIds: string[]): { grupo: string | null; contas: ContaSlot[] }` — contas das pendências que tocam `startIds`, mais todas as do mesmo `grupo`; ordem por `grupoN` (sem grupoN: ordem de chegada); ids filtrados por abertos; soltos de `startIds` entram na conta do primeiro id (ou numa nova se não houver); `key` = id da pendência ou `"nova-<n>"`; contas vazias saem.
- `matchGroups(old: string[][], next: string[][]): (number | null)[]` — para cada grupo novo, índice do antigo de maior interseção (cada antigo uma vez; empate: menor índice); sem interseção → null.
- `regroup(contas: ContaSlot[], next: string[][], newKey: () => string): { contas: ContaSlot[]; moved: { id: string; from: string; to: string }[]; dropped: ContaSlot[] }`.

- [ ] Testes (RED): sanitize mantém `grupo`/`grupoN`, descarta `grupoN: 0` e `grupo` não-texto; `initialContas` com (a) nada pendente → 1 conta com todos; (b) pendência de grupo com 2 contas abrindo pela comanda da conta 2 → as 2 contas, na ordem do grupoN; (c) solto entra na conta do primeiro id; (d) comanda fechada some e conta vazia sai. `matchGroups` maior interseção e null. `regroup`: [[a,b],[c]] → [[b],[a,c]] move a para a conta de c... conferir `moved` e chaves reaproveitadas; conta sem par vai para `dropped`.
- [ ] Implementar; `npx vitest run src/pedidos` verde; `npx tsc --noEmit`.

### Task 2: Janela Contas da mesa grava o grupo; modo "aplicar" para o fechamento

**Files:** Modify `src/app/(admin)/pedidos/contasMesaSave.ts`, `src/app/(admin)/pedidos/contasMesa.tsx`; Test `src/pedidos/__tests__/contasMesaSave.test.ts`.

**Interfaces — Produces:**
- `saveGroups` com 2+ contas: cada conta grava `grupo` (um id novo, ou o que já existia nas pendências) e `grupoN` = número da conta; conta de 1 comanda **dentro do grupo** é gravada como rascunho (não apagada). Com 1 conta só: sem grupo (comportamento de hoje).
- `ContasMesa` props novas: `initial?: string[][]` (grupos iniciais, no lugar das pendências), `locked?: string[]`, `onApply?: (groups: string[][], print: boolean) => void`. Com `onApply`: botões **Separar** e **Separar e imprimir** (Ctrl+Enter), nada gravado pela janela. `onOpen(list, all)` passa a mandar também todas as comandas do grupo para abrir com a conta tocada escolhida.

- [ ] Testes (RED): 2 contas → as duas gravam o mesmo `grupo` e `grupoN` 1 e 2; conta de 1 comanda no grupo vira rascunho, não `apaga`; 1 conta → sem grupo.
- [ ] Implementar; vitest + tsc.

### Task 3: Separar o fechamento em casca + bloco de conta (uma conta igual a hoje)

**Files:** Create `src/app/(admin)/pedidos/fechar/contaBlock.tsx`; Modify `src/app/(admin)/pedidos/fechar/closeBill.tsx`, `src/app/(admin)/pedidos/liveComandas.tsx`.

**Interfaces — Produces:**
- `ContaBlock` props: `slot: ContaSlot`, `index`, `count`, `grupo`, `active`, `onActivate`, `openComandas`, os serviços/dados que o CloseBill já recebe, `targets: { top, side, foot: HTMLElement | null }`, `incoming?: { nonce: number; adjustments: Adjustment[] }`, `onSummary(key, ContaSummary)`, `onClosing(key, on)`, `onClosed(key, ClosedConta)`, `onJoinNumber(n)`, `ref: ContaHandle`.
- `ContaHandle = { print(): Promise<void>; take(comandaId): Adjustment[]; discard(): Promise<void> }`.
- `ContaSummary = { numbers: number[]; totalCents: number; remainingCents: number; paidCents: number; printed: boolean; changed: boolean; ready: boolean }`.
- `CloseBill` props: troca `pending` por `pendings: PendingConta[]`, adiciona `rules`/`billing` só se a janela precisar; `initialActive?: string` (id de comanda cuja conta começa escolhida).
- O estado e a lógica de hoje (ajustes, combos, divisão, pagamentos, gravação, imprimir, fechar) vão inteiros para o bloco; a casca fica com: comandas por conta, juntar/abrir só com entrada, comanda fechada em outro lugar, Esc/Sair, foco. Atalhos do bloco: `useShortcut(..., free && active)`.
- Rascunho: bloco com `grupo` grava mesmo com 1 comanda e não apaga com 1; grava `grupo`/`grupoN`.

- [ ] tsc + eslint; vitest inteiro; navegador (harness temporário) com **uma** conta: igual a hoje (juntar, combo, desconto, pagamento, imprimir, fechar).

### Task 4: Várias contas na mesma tela

**Files:** Modify `closeBill.tsx`, `contaBlock.tsx`, `liveComandas.tsx`, `src/pedidos/shortcuts.ts`; Test `src/pedidos/__tests__/shortcuts.test.ts`.

- Blocos em sequência; com 2+ contas, cada bloco tem título "Conta N · 1001 + 1002", situação (em montagem / impressa / impressa · muda / pago parcial) e total; o escolhido tem barra dourada; tocar escolhe.
- Chips com o número da conta; X sai da conta (escondido se for a última comanda de conta com pagamento).
- Juntar comanda → conta escolhida (placeholder "Juntar na conta N").
- Separar em contas → `ContasMesa` com `initial` = grupos atuais, `locked` = comandas de contas com pagamento, `onApply` → `regroup`; ajustes levados com `take` + `incoming`; `dropped` → `discard`; grupo novo quando 2+ contas.
- Rodapé: "Mesa R$ X" e **Imprimir as N contas** (imprime as não impressas ou mudadas, uma por vez) quando 2+ contas; o resto do rodapé é o da conta escolhida.
- Fechar conta escolhida → bloco vira linha "Conta N · … · fechada ✓ R$" e a próxima aberta é escolhida; última → sai.
- Alt+1…Alt+9 escolhem a conta (dica em `SHORTCUT_HINTS` área fechar).
- Ao vivo: `pendings` para a casca; `onSeparate` sai; "Abrir" da janela abre a casca com o grupo e a conta tocada escolhida.

- [ ] Teste (RED) da dica Alt+1…9 em shortcuts; tsc, eslint, vitest; navegador 1280 e 360: separar 1001+1002 | 1003, desconto numa conta, combo só numa, imprimir as 2, fechar a 1, a 2 continua.

### Task 5: Ajuda e limpeza

**Files:** `src/help/guides/pedidos.ts`; apagar harness.

- [ ] `fechar-conta-pedidos` e `contas-da-mesa` atualizadas; `npx vitest run src/help`.
- [ ] Apagar harness temporário e restaurar arquivos tocados por ele; tsc, eslint, vitest inteiro.
