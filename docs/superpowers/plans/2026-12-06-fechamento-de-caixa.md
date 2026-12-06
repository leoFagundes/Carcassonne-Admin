# Fechamento de caixa — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Área "Caixa" no admin que substitui a planilha de fechamento: fechar o dia, mês, repique e configurações.

**Architecture:** Contas em funções puras (`src/caixa/`), testadas com Vitest. Dados no Firestore
(`cash-config`, `cash-days` + `history`, `cash-months`) lidos e gravados pelo cliente, com regras
próprias por permissão. Página `/caixa` com quatro abas, no padrão visual do Aluguel.

**Tech Stack:** Next.js 16, TypeScript, Tailwind v4, Firebase client SDK, Vitest, exceljs.

**Spec:** `docs/superpowers/specs/2026-12-06-fechamento-de-caixa-design.md`

## Global Constraints

- Dinheiro em centavos (inteiros); taxas em pontos-base (2,5% = 250).
- Datas "AAAA-MM-DD" em America/Sao_Paulo; dia da semana 0 = domingo … 6 = sábado.
- Textos da interface em pt-BR, no tom do admin; nada do que a planilha não usa (spec §5).
- Coleções novas fora da leitura pública (regra geral de `firestore.rules`).
- Permissões: `caixa.ver`, `caixa.lancar` (requer ver), `caixa.config` (requer ver).
- Não commitar (o dono commita); não publicar regras (o dono publica depois do deploy).

## Review Focus

1. Campo de valor com soma e vírgula ("100+52,30", "1.012,51", "  ") — vazio = 0, inválido = erro visível, nunca NaN.
2. Repique com equipe vazia ou partes fracionadas — soma das partes = repique do dia, centavo a centavo.
3. Editar dia antigo depois de mudar taxas/equipe — o dia mantém o instantâneo.
4. Fechar à 01:30 — data padrão é o dia anterior (virada às 06:00).
5. Mês travado — salvar/excluir recusado na tela e nas regras.

---

### Task 1: Núcleo de cálculo (`src/caixa/`)

**Files:** Create `src/caixa/types.ts`, `src/caixa/defaults.ts`, `src/caixa/amounts.ts`,
`src/caixa/dates.ts`, `src/caixa/calc.ts`, `src/caixa/__tests__/*.test.ts`; Modify `vitest.config.ts`
(incluir `src/caixa/**/*.test.ts`).

**Interfaces (Produces):**
- `type CashKind = "dinheiro" | "credito" | "debito" | "pix" | "outro"`
- `CashMethod {id; name; code?: number; kind; feeBps; active; order}`; `CashStaff {id; name; active; weekdays: number[]; shares: number}`;
  `CashParticipation {id; name; bps}`; `CashSettings {methods; staff; participations; defaultGoal: number; weekStartsOn: number; dayTurnHour: number}`
- `CashDay {date; amounts: Record<string, number>; methods: CashMethodSnap[]; repique; customers; staff: CashStaffSnap[]; createdBy?; updatedBy?; createdAt?; updatedAt?}`;
  `CashMonth {goal?: number; locked?: boolean; lockedBy?; lockedAt?}`
- `DEFAULT_CASH_SETTINGS`, `sanitizeCashSettings(raw): CashSettings`, `sanitizeCashDay(id, raw): CashDay | null`
- `parseAmountExpr(text): number | null` (centavos; "" → 0)
- `businessDate(now: Date, turnHour: number): string`, `monthDates(ym): string[]`, `weeksOfMonth(ym, weekStartsOn): {start; end}[]`
- `dayTotals(day): DayTotals`, `monthSummary(days, opts): MonthSummary`, `splitRepique(days): RepiqueSplit`, `staffForDate(staff, date): CashStaffSnap[]`

- [ ] Testes: códigos padrão 1,3,4,5,6,7,8,9,10,100 com taxas da aba Mês; `parseAmountExpr("100+52,30") === 15230`, `("1.012,51") === 101251`, `("") === 0`, `("abc") === null`, `("-5") === null`;
  `businessDate` 01:30 SP → dia anterior, 10:00 → hoje; dia 04/11 da planilha (Visa 1012,51 · Master 939,56 · Maestro 112,20 · Pix 90,40 · repique 160,87 · 35 clientes) → total 215467, venda 199380, crédito 195207;
  `splitRepique` com novembro (5 fixos qua–dom + 1 sex–dom) → fixo ≈ 135318, FDS ≈ 105175 (±31 centavos); dia sem equipe → `unassigned`; partes 1,5/1 somam exato.
- [ ] Implementar; `npx vitest run src/caixa` verde.

### Task 2: Repositório + regras + permissões

**Files:** Create `src/services/repositories/CashRepository.ts`; Modify `firestore.rules`,
`src/permissions/catalog.ts` (seção "caixa", ROUTE_ACCESS/ROUTE_EDIT `/caixa`), `src/permissions/__tests__/catalog.test.ts` se preciso,
`src/permissions/PermissionGate.tsx` (ADMIN_ROUTE_ORDER), `src/app/(admin)/sidebar.tsx` (item "Caixa", ícone LuWallet).

**Interfaces:** `CashRepository.subscribeSettings(cb)`, `saveSettings(s)`, `subscribeMonthDays(ym, cb)`, `subscribeMonth(ym, cb)`,
`saveMonth(ym, patch)`, `saveDay(day, previous | null)` (lote: dia + `history`), `deleteDay(day)` (lote: apaga + `history`).

- [ ] Regras: `cash-config` (ler ver / gravar config), `cash-months` (ler ver / gravar config), `cash-days` (ler ver; criar/editar/apagar com lançar, id de data, mês não travado, tipos válidos), `history` (ler ver; só criar com lançar). As três fora da regra geral.
- [ ] `npx vitest run src/permissions` verde.

### Task 3: Página `/caixa` + aba Fechar o dia

**Files:** Create `src/app/(admin)/caixa/page.tsx`, `closeDayTab.tsx`, `cashShared.tsx` (hooks de dados, cartões).
- [ ] Abas com `?tab=` (dia | mes | repique | config; config só com `caixa.config`). Fechar o dia conforme spec §7.1 (faixa de dias do mês com ✓, campos por forma com código, soma, repique, clientes, equipe do dia pré-marcada, resumo ao vivo, salvar/excluir, aviso de mês travado, somente leitura sem `caixa.lancar`).

### Task 4: Aba Mês

**Files:** Create `src/app/(admin)/caixa/monthTab.tsx`; Modify `src/app/(admin)/carcassonne/stats-export.tsx` (exportar `downloadXlsx(sheets, filename)`).
- [ ] Spec §7.2: seletor de mês, cartões, meta editável (config), divisão por tipo e por forma, tabela de dias (toque abre o dia), repique por semana, exportar Excel, travar/destravar.

### Task 5: Aba Repique

**Files:** Create `src/app/(admin)/caixa/repiqueTab.tsx`.
- [ ] Spec §7.3: período mês/semana, por funcionário, detalhe por dia com a conta em palavras, aviso de dias sem equipe.

### Task 6: Aba Configurações

**Files:** Create `src/app/(admin)/caixa/settingsTab.tsx`.
- [ ] Spec §7.4: formas (nome, código único, tipo, taxa %, ativa, ordem), equipe (nome, dias, partes, ativo), participações, meta padrão, início da semana, virada do dia. Salvar com validação (código repetido, taxa 0–100%).

### Task 7: Ajuda

**Files:** Modify `src/help/types.ts` (AreaId "caixa"), `src/help/areas.ts`, `src/help/index.ts`, `src/app/(admin)/ajuda/page.tsx` (ícone); Create `src/help/guides/caixa.ts`.
- [ ] Guias da spec §11; `npx vitest run src/help` verde.

### Task 8: Verificação final

- [ ] `npx tsc --noEmit`, `npx eslint` nos arquivos novos, `npx vitest run` tudo verde.
- [ ] Abrir `/caixa` no navegador (desktop e celular): fechar um dia de teste não é possível sem gravar no banco de produção — verificar a tela com dados simulados numa rota temporária `fp-caixa` e apagá-la depois.
