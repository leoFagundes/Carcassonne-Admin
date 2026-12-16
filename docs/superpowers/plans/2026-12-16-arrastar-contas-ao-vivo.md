# Arrastar contas no Ao vivo — plano

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use `- [ ]`.

**Goal:** juntar/separar contas e subcontas e juntar mesas arrastando, na Lista e em Mesas do Ao vivo.
**Architecture:** regra pura (`dragContas.ts`) decide e devolve o arranjo antes/depois por escopo; a tela usa @dnd-kit/core e grava com `planGroups` + `saveGroups`.
**Tech Stack:** Next 16, React 19, TS, Tailwind v4, Vitest, @dnd-kit/core 6.
**Spec:** docs/superpowers/specs/2026-12-16-arrastar-contas-ao-vivo-design.md

## Global Constraints
- Textos pt-BR neutros, sem "você".
- Sem mudança em firestore.rules; sem coleção nova.
- Cliques de hoje continuam (abrir comanda, Ver na lista, botões).
- Teclado: caminhos atuais continuam; não criar atalho novo.

## Review Focus
- Comanda filtrada pela busca: o arranjo usa todas as comandas abertas, não só as mostradas.
- Mesa separada que fica com 1 conta deixa de ser grupo; com 0, some.
- Conta com pagamento: nunca entra no arranjo (origem nem destino).
- Desfazer depois de outra mudança no meio: refaz só com as comandas ainda abertas.
- Soltar sobre si mesma / a própria conta: nada acontece.

---

### Task 1: regra pura `src/pedidos/dragContas.ts`
**Produces:**
- `type DragItem = { kind: "comanda"; id: string } | { kind: "mesa"; table: number }`
- `type DropTarget = { kind: "comanda"; id } | { kind: "conta"; pendingId } | { kind: "mesa"; table } | { kind: "nova"; grupo } | { kind: "sozinha" }`
- `type Scope = { grupo: string | null; groups: string[][] }`
- `planDrop(item, target, ctx: { open: {id;number;table}[]; pendings: PendingConta[] }): { ok: false; reason: string } | { ok: true; label: string; message: string; before: Scope[]; after: Scope[]; printed: number[][] }`
- `scopeCalls(scopes: Scope[], pendings: PendingConta[]): { calls: { grupo: string|null; plans: GroupPlan[] }[]; drop: PendingConta[] }` (um `planGroups` para tudo; grupo com 1 conta vira sem grupo).

- [ ] Testes em `src/pedidos/__tests__/dragContas.test.ts`: soltas → conta; entra em conta existente; sair (sozinha); grupo: passar para Conta 2, nova conta, grupo com 1 conta se desfaz; mesa+mesa = uma conta; comanda → mesa com conta / soltas; recusas (pagamento, mesa sobre separada, mesma conta, >10); before/after para desfazer; scopeCalls separa grupos.
- [ ] Ver falhar; implementar; ver passar.

### Task 2: arrastar na Lista
- [ ] `npm i @dnd-kit/core`.
- [ ] `liveComandas.tsx`: DndContext (Mouse distância 6, Touch delay 250/tolerância 8; colisão = menor alvo sob o ponteiro), linhas arrastáveis, alvos (linha, contorno da conta, conta da mesa, "+ Nova conta", faixa de separar), DragOverlay, texto do alvo, confirmação quando muda conta impressa, aviso com Desfazer. Gravação: ordens (`ordersOnce`) + `saveGroups` por chamada (drop só na primeira).
- [ ] tsc/eslint; navegador (tela de teste temporária).

### Task 3: arrastar em Mesas
- [ ] Cartão: alça da mesa arrastável; cartão como alvo "mesa"; chips arrastáveis e alvo "comanda"; linhas de conta da mesa separada como alvo "conta".
- [ ] Navegador 1280 e 360.

### Task 4: Ajuda e fechamento
- [ ] Guias aovivo-comandas / contas-da-mesa com o arrastar; `npx vitest run src/help`.
- [ ] tsc, eslint, vitest completo; apagar tela de teste.
