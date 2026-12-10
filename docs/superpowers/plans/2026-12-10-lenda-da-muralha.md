# A Lenda da Muralha — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar o enigma do login por uma caça ao tesouro em cinco capítulos pelo admin, com muralha de nomes no login e conquista no card do usuário.

**Architecture:** Conteúdo, respostas e fragmentos vivem só no servidor (`server-only`); o navegador recebe apenas os capítulos liberados pelo progresso (`lendaProgress/{uid}`, gravado só pelo servidor). Um `LendaProvider` no layout do admin lê o progresso ao vivo e diz a cada `LendaSeal` escondido se ele aparece. A muralha (`lendaMuralha`) tem leitura pública e é desenhada no login e em `/lenda`.

**Tech Stack:** Next.js 16 (App Router), React 19, Firebase (Auth, Firestore, firebase-admin), Tailwind, framer-motion, vitest.

**Spec:** `docs/superpowers/specs/2026-12-10-lenda-da-muralha-design.md`

## Global Constraints

- Pedido do dono (vale para todas as tarefas): a experiência tem de ser **satisfatória para quem joga**, com **UI inovadora** e **animações harmoniosas** (nada de efeito gratuito; cada animação acompanha uma ação: desenrolar, carimbar, acender, gravar). **Nada de enigma clichê**: proibido "o que é, o que é", charadas de almanaque, "a resposta está mais perto do que imagina", rimas forçadas, "somente os dignos". Cada enigma é curto (1–2 frases), específico do Carcassonne Pub e do próprio admin, e se resolve por observação do lugar, não por adivinhação. O momento de acerto é recompensador (som não; movimento, luz e texto sim).
- Textos de tela e Ajuda em pt-BR, neutros, sem "vocês" e sem tom de IA. Exceção: o enigma de cada capítulo fala com quem joga ("Procure…"), como numa lenda.
- Nenhuma resposta, fragmento, enigma ou história de capítulo ≥ 1 no código do navegador (só em `src/services/server/lenda/`). O Prólogo (capítulo 0) pode ficar no cliente.
- Pistas só em lugares que todo admin abre: login, barra lateral, `/ajuda`, `/minha-conta`, `/snake`.
- Visual harmonioso com o admin: fundo escuro, dourado `primary-gold` (#e6c56b), fonte Cinzel (`font-cinzel`, já carregada pela barra lateral e pelo AuthCard), pergaminho em tons de papel envelhecido só dentro do cartão do capítulo; cera do selo bordô `#7a1f24` com relevo dourado.
- Toda animação com alternativa simples sob `prefers-reduced-motion` (`useReducedMotion` do framer-motion).
- Todo elemento clicável escondido é `<button>` com `aria-label`, alcançável por teclado.
- `season: 1` em todo documento novo.
- Respostas: comparadas sem maiúsculas, acentos e espaços extras.
- Resposta: 1 tentativa a cada 2 s por conta (servidor).
- Nome livre: 1 a 30 letras depois de `trim`.

## Review Focus

1. Duas abas/aparelhos da mesma conta resolvendo ao mesmo tempo → o servidor avança só uma vez (transação); a segunda resposta certa do mesmo capítulo devolve o estado atual, sem pular capítulo. Teste em Task 2 (`applyAnswer` com capítulo já avançado).
2. Gravar na muralha duas vezes (duplo clique, duas abas) → uma pedra só. Teste em Task 2 (`checkEngrave` com `finishedAt`).
3. Admin marcado na cerimônia que foi removido entre abrir e gravar → recusa com mensagem, nada gravado. Teste em Task 2 (`checkEngrave` com id desconhecido).
4. Nome livre só com espaços ou com 31+ letras → recusado; nome com acento/emoji curto → aceito. Teste em Task 1 (`cleanWallName`).
5. Clicar num selo que não é o do capítulo atual (ou chamar a API com `spot` inventado) → 409 sem fragmento. Teste em Task 2 (`applySeal`).

---

## File Structure

- `src/lenda/core.ts` — tipos públicos, constantes, normalização e validação puras (cliente e servidor).
- `src/services/server/lenda/content.ts` — os capítulos 1–5 (história, enigma, imagem, lugar do selo, fragmento, respostas). Sem `import "server-only"` (vitest não carrega esse pacote); só `store.ts`, que tem `server-only`, importa este arquivo.
- `src/lenda/engine.ts` — regras puras do jogo sobre o progresso; recebe os capítulos por parâmetro (não importa o conteúdo, então não carrega segredo nenhum).
- `src/services/server/lenda/store.ts` — leitura/gravação no Firestore (transações).
- `src/app/api/lenda/{state,start,seal,answer,engrave}/route.ts`, `src/app/api/lenda/wall/[id]/route.ts`.
- `src/services/repositories/LendaRepository.ts` — progresso (ao vivo) e muralha (ao vivo) no cliente.
- `src/services/rentalApi.ts` — `lendaApi`.
- `src/components/lenda/` — `waxSeal.tsx`, `wall.tsx`, `scroll.tsx`, `towers.tsx`, `lendaSeal.tsx`, `prologue.tsx`, `ceremony.tsx`, `achievementSeal.tsx`, `richText.tsx`.
- `src/contexts/lendaProvider.tsx` — progresso do admin logado.
- `src/app/(admin)/lenda/page.tsx` — a página do pergaminho.
- Remover: `src/components/puzzle.tsx`, `src/components/puzzleTooltip.tsx`.

---

### Task 1: Núcleo compartilhado (`src/lenda/core.ts`)

**Files:**
- Create: `src/lenda/core.ts`
- Modify: `vitest.config.ts` (acrescentar `"src/lenda/**/*.test.ts"` ao `include`; sem isso os testes não rodam)
- Test: `src/lenda/__tests__/core.test.ts`

**Interfaces:**
- Produces:
  - `LENDA_SEASON = 1`, `CHAPTER_COUNT = 5`, `ACHIEVEMENT_ID = "muralha"`, `STARTED_KEY = "lenda_started"`, `WALL_NAME_MAX = 30`, `ANSWER_COOLDOWN_MS = 2000`
  - `type SealSpot = "ajuda" | "fosso" | "retrato"`
  - `type LendaProgress = { season: number; chapter: number; spot: SealSpot | null; seals: SealSpot[]; startedAt: number; lastTryAt: number; finishedAt: number | null }` (`chapter`: 1–5 em aberto, 6 = resolvidos)
  - `type ChapterView = { n: number; title: string; story: string[]; riddle: string; image: string | null; solved: boolean; fragment: string | null }`
  - `type LendaState = { progress: LendaProgress | null; chapters: ChapterView[] }`
  - `type WallStone = { id: string; name: string; adminIds: string[]; solvedAt: number }`
  - `type Achievement = { id: string; at: number }`
  - `normalizeAnswer(raw: string): string`
  - `cleanWallName(raw: unknown): string | null`
  - `wallNameFor(freeName: string | null, adminNames: string[]): string`
  - `sanitizeProgress(raw: unknown): LendaProgress | null`
  - `sanitizeStone(id: string, raw: unknown): WallStone | null`
  - `hasAchievement(list: unknown, id?: string): Achievement | null`
  - `splitRich(text: string): { text: string; gold: boolean }[]` — `[[x]]` marca trecho dourado

- [ ] **Step 1: Write the failing tests** in `src/lenda/__tests__/core.test.ts`:

```ts
it("normalizeAnswer ignora maiúsculas, acentos e espaços extras", () => {
  expect(normalizeAnswer("  Klaus   Jürgen ")).toBe("KLAUS JURGEN");
  expect(normalizeAnswer("cité")).toBe("CITE");
  expect(normalizeAnswer("")).toBe("");
});
it("cleanWallName: 1 a 30 letras depois do trim", () => {
  expect(cleanWallName("  Ana  ")).toBe("Ana");
  expect(cleanWallName("   ")).toBeNull();
  expect(cleanWallName("x".repeat(31))).toBeNull();
  expect(cleanWallName("João 🏰")).toBe("João 🏰");
  expect(cleanWallName(42)).toBeNull();
});
it("wallNameFor: nome livre vence; senão admins unidos por &", () => {
  expect(wallNameFor("Turma do sábado", ["Ana"])).toBe("Turma do sábado");
  expect(wallNameFor(null, ["Ana", "Leo"])).toBe("Ana & Leo");
});
it("sanitizeProgress recusa lixo e limita o capítulo", () => {
  expect(sanitizeProgress(null)).toBeNull();
  expect(sanitizeProgress({ season: 1, chapter: 9, seals: ["x"], startedAt: 1 })?.chapter).toBe(6);
  expect(sanitizeProgress({ season: 1, chapter: 2, seals: ["ajuda", "zzz"], startedAt: 1 })?.seals).toEqual(["ajuda"]);
});
it("splitRich separa os trechos dourados", () => {
  expect(splitRich("mar[[K]]ada")).toEqual([{ text: "mar", gold: false }, { text: "K", gold: true }, { text: "ada", gold: false }]);
  expect(splitRich("sem marca")).toEqual([{ text: "sem marca", gold: false }]);
});
it("hasAchievement acha a conquista da muralha", () => {
  expect(hasAchievement([{ id: "muralha", at: 5 }])).toEqual({ id: "muralha", at: 5 });
  expect(hasAchievement(undefined)).toBeNull();
});
```

- [ ] **Step 2:** Run `npx vitest run src/lenda` — Expected: FAIL (módulo não existe).
- [ ] **Step 3:** Implement `src/lenda/core.ts` with the interfaces above. `normalizeAnswer`: `NFD`, remove `\p{Diacritic}`, `toUpperCase`, espaços colapsados, `trim`. `cleanWallName` conta letras com `[...s].length`. Sem imports com efeito colateral (é usado no cliente e no servidor).
- [ ] **Step 4:** Run `npx vitest run src/lenda` — Expected: PASS.
- [ ] **Step 5:** Commit `feat(lenda): núcleo compartilhado`.

---

### Task 2: Conteúdo e regras do jogo no servidor

**Files:**
- Create: `src/services/server/lenda/content.ts`, `src/lenda/engine.ts`
- Test: `src/lenda/__tests__/engine.test.ts` (e `src/lenda/__tests__/content.test.ts` para o conteúdo real)

**Interfaces:**
- Consumes: Task 1 (tipos, `normalizeAnswer`, `CHAPTER_COUNT`, `ANSWER_COOLDOWN_MS`).
- Produces:
  - `type ChapterContent = { n: number; title: string; story: string[]; riddle: string; image: string | null; spot: SealSpot | null; fragment: string | null; answers: string[] }`
  - `ChapterContent` é exportado de `src/lenda/engine.ts`; `CHAPTERS: ChapterContent[]` (n = 1..5) de `content.ts`
  - `newProgress(now: number, chapters: ChapterContent[]): LendaProgress` — capítulo 1, `spot` = spot do capítulo 1
  - `viewFor(progress: LendaProgress | null, chapters: ChapterContent[]): LendaState` — só `n <= chapter` (e `<= 5`); `solved = n < chapter`; `fragment` só se o spot do capítulo está em `seals`
  - `applySeal(p: LendaProgress, spot: string, chapters: ChapterContent[]): { progress: LendaProgress; fragment: string } | { error: "wrong_spot" }`
  - `applyAnswer(p: LendaProgress, answer: string, now: number, chapters: ChapterContent[]): { progress: LendaProgress; correct: boolean } | { error: "cooldown" | "done" }`
  - `checkEngrave(p: LendaProgress | null, adminIds: string[], knownAdminIds: string[], freeName: string | null): { ok: true } | { error: "not_ready" | "already" | "unknown_admin" | "empty" }`

- [ ] **Step 1: Write the failing tests** (`engine.test.ts`) using a fake two-chapter list passed as `chapters` (never the real content):

```ts
const FAKE: ChapterContent[] = [
  { n: 1, title: "A", story: ["s"], riddle: "r", image: null, spot: "ajuda", fragment: "PEDRA", answers: ["PEDRA"] },
  { n: 2, title: "B", story: ["s"], riddle: "r", image: null, spot: null, fragment: null, answers: ["TORRE", "A TORRE"] },
];
it("viewFor mostra só os capítulos liberados", () => {
  const p = { ...newProgress(0, FAKE) };
  expect(viewFor(p, FAKE).chapters.map((c) => c.n)).toEqual([1]);
  expect(viewFor(null, FAKE).chapters).toEqual([]);
});
it("applySeal: só o selo do capítulo atual devolve o fragmento", () => {
  const p = newProgress(0, FAKE);
  expect(applySeal(p, "fosso", FAKE)).toEqual({ error: "wrong_spot" });
  const r = applySeal(p, "ajuda", FAKE);
  expect("fragment" in r && r.fragment).toBe("PEDRA");
  expect("progress" in r && r.progress.seals).toEqual(["ajuda"]);
});
it("applyAnswer: certa avança e troca o spot; errada só marca a tentativa", () => {
  const p = newProgress(0, FAKE);
  const wrong = applyAnswer(p, "x", 5000, FAKE);
  expect("correct" in wrong && wrong.correct).toBe(false);
  const right = applyAnswer(p, " pedra ", 5000, FAKE);
  expect("progress" in right && right.progress.chapter).toBe(2);
  expect("progress" in right && right.progress.spot).toBeNull();
});
it("applyAnswer respeita a espera de 2 s", () => {
  const p = { ...newProgress(0, FAKE), lastTryAt: 1000 };
  expect(applyAnswer(p, "PEDRA", 2500, FAKE)).toEqual({ error: "cooldown" });
});
it("applyAnswer depois do último capítulo: done (outra aba já resolveu)", () => {
  const p = { ...newProgress(0, FAKE), chapter: 3 };
  expect(applyAnswer(p, "TORRE", 9000, FAKE)).toEqual({ error: "done" });
});
it("checkEngrave", () => {
  const ready = { ...newProgress(0, FAKE), chapter: 6 };
  expect(checkEngrave(ready, ["a"], ["a", "b"], null)).toEqual({ ok: true });
  expect(checkEngrave({ ...ready, chapter: 5 }, ["a"], ["a"], null)).toEqual({ error: "not_ready" });
  expect(checkEngrave({ ...ready, finishedAt: 1 }, ["a"], ["a"], null)).toEqual({ error: "already" });
  expect(checkEngrave(ready, ["zz"], ["a"], null)).toEqual({ error: "unknown_admin" });
  expect(checkEngrave(ready, [], ["a"], null)).toEqual({ error: "empty" });
});
it("conteúdo real: 5 capítulos, toda resposta já normalizada, selo ⇔ fragmento", () => {
  expect(CHAPTERS.map((c) => c.n)).toEqual([1, 2, 3, 4, 5]);
  for (const c of CHAPTERS) {
    expect(c.answers.length).toBeGreaterThan(0);
    for (const a of c.answers) expect(normalizeAnswer(a)).toBe(a);
    expect(c.spot === null).toBe(c.fragment === null);
  }
});
```

- [ ] **Step 2:** Run `npx vitest run src/lenda` — Expected: FAIL.
- [ ] **Step 3:** Implement `src/lenda/engine.ts` (pure; `chapters` always passed in; the last chapter count is `chapters.length`, so "resolvido" = `chapter > chapters.length`). Write `content.ts` (no `server-only` import; see File Structure) with the five chapters exactly as the spec's table: chapter, homage facts, spot, fragment and answers (answers already normalized, e.g. `"CITE"`, `"KLAUS JURGEN"`). Story text: 2–4 short paragraphs per chapter from the facts in the spec and in the removed `puzzle.tsx`/`page.tsx` texts; chapter 2's story carries the six facts with `[[X]]` marking each golden letter and the order line; no story gives its own answer away. Images: chapter 2 `/images/klausjurgen.png`, chapter 5 `/images/fabio&sali.png`, chapter 1 `/images/city.png`.
  The "conteúdo real" test goes in `src/lenda/__tests__/content.test.ts` and imports `@/services/server/lenda/content`.
- [ ] **Step 4:** Run `npx vitest run src/lenda` — Expected: PASS.
- [ ] **Step 5:** Commit `feat(lenda): capítulos e regras no servidor`.

---

### Task 3: Banco, regras e API

**Files:**
- Create: `src/services/server/lenda/store.ts`, `src/app/api/lenda/state/route.ts`, `src/app/api/lenda/start/route.ts`, `src/app/api/lenda/seal/route.ts`, `src/app/api/lenda/answer/route.ts`, `src/app/api/lenda/engrave/route.ts`, `src/app/api/lenda/wall/[id]/route.ts`
- Modify: `firestore.rules` (novas coleções + listas de exclusão da regra geral), `src/types.ts` (`AdminType.achievements?: Achievement[]`), `src/services/rentalApi.ts` (`lendaApi`)
- Test: as regras do jogo já estão em `src/lenda/__tests__/engine.test.ts`; aqui a verificação é tsc + leitura das regras.

**Interfaces:**
- Consumes: Task 1, Task 2.
- Produces (cliente, `src/services/rentalApi.ts`):
  - `lendaApi.state(): Promise<ApiResult<LendaState>>` (GET `/api/lenda/state`)
  - `lendaApi.start(): Promise<ApiResult<LendaState>>`
  - `lendaApi.seal(spot: SealSpot): Promise<ApiResult<{ fragment: string }>>`
  - `lendaApi.answer(answer: string): Promise<ApiResult<{ correct: boolean; state: LendaState }>>`
  - `lendaApi.engrave(adminIds: string[], name: string | null): Promise<ApiResult<{ stoneId: string }>>`
  - `lendaApi.removeStone(id: string): Promise<ApiResult<null>>` (DELETE)
- Firestore: `lendaProgress/{uid}` (campos de `LendaProgress`), `lendaMuralha/{id}` (`season, name, adminIds, solvedBy, solvedAt`), `admins/{uid}.achievements`.

- [ ] **Step 1:** `store.ts` (`import "server-only"`): `readProgress(uid)`, and `mutateProgress(uid, fn)` running a Firestore transaction (read → `engine` fn → write) so two tabs never double-advance; `engrave(uid, adminIds, freeName)` in one transaction: re-read progress, list admin ids (`admins` collection), `checkEngrave`, create `lendaMuralha` doc, set `finishedAt`, and for each target uid (adminIds, or `[uid]` if empty) append `{ id: ACHIEVEMENT_ID, at: now }` to `achievements` unless `hasAchievement` already.
- [ ] **Step 2:** Routes with `withApi` + `requireAdmin`; bodies via `readJson`; engine errors → `ApiError` (`wrong_spot`/`not_ready`/`already`/`unknown_admin`/`empty`/`done` → 409, `cooldown` → 429) with neutral pt-BR messages ("Aguarde um instante.", "Este selo não guarda nada agora.", "A muralha já tem esta gravação."). `wall/[id]` DELETE: só master (`admins/{uid}.role === "master"`, senão 403).
- [ ] **Step 3:** `firestore.rules`: 
  - `match /lendaProgress/{uid} { allow read: if isSelf(uid) && isAdmin(); allow write: if false; }`
  - `match /lendaMuralha/{id} { allow read: if true; allow write: if false; }`
  - Add `'lendaProgress'` to the general rule's read-exclusion list and both to the write-exclusion list; update the comment block listing them.
- [ ] **Step 4:** `lendaApi` in `rentalApi.ts`; `achievements?: Achievement[]` in `AdminType`.
- [ ] **Step 5:** Run `npx tsc --noEmit` and `npx vitest run` — Expected: no errors, all pass.
- [ ] **Step 6:** Commit `feat(lenda): API, banco e regras`.

---

### Task 4: Peças visuais base

**Files:**
- Create: `src/components/lenda/waxSeal.tsx`, `src/components/lenda/richText.tsx`, `src/components/lenda/scroll.tsx`, `src/components/lenda/towers.tsx`, `src/components/lenda/wall.tsx`, `src/services/repositories/LendaRepository.ts`

**Interfaces:**
- Produces:
  - `WaxSeal({ size: number; lit?: boolean; className?: string })` — SVG: disco de cera bordô com borda irregular, relevo dourado de torre ameiada; `lit` = brilho dourado.
  - `RichText({ text: string })` — usa `splitRich` (Task 1); trecho dourado em negrito.
  - `Scroll({ title?: string; children: ReactNode; image?: string | null; stamped?: boolean })` — cartão de pergaminho (gradiente papel #e9dcc0→#d8c49a, bordas escurecidas, texto `#2b2116`), desenrola com framer-motion (`scaleY` + opacidade); `stamped` mostra o `WaxSeal` carimbando no canto.
  - `Towers({ total: number; lit: number })` — fileira de torres SVG; acesas com chama dourada animada.
  - `Wall({ stones: WallStone[]; variant: "login" | "full"; looseStone?: { label: string; onOpen: () => void } })` — pedras irregulares em CSS grid, nomes em Cinzel dourado baixo; `title` com data `dd/mm/aaaa`; pedras vazias completam a fileira; `looseStone` = uma pedra levemente girada (2–3°) que é `<button aria-label={label}>`.
  - `LendaRepository.subscribeWall(onData: (s: WallStone[]) => void, max?: number): () => void` (`orderBy("solvedAt","desc")`, `limit(max ?? 60)`), `LendaRepository.subscribeProgress(uid: string, onData: (p: LendaProgress | null) => void): () => void`.

- [ ] **Step 1:** Implement the five components + repository per the interfaces and Global Constraints (reduced motion: no scale, just fade).
- [ ] **Step 2:** `npx tsc --noEmit` and eslint on the new files — clean.
- [ ] **Step 3:** Commit `feat(lenda): selo, pergaminho, torres e muralha`.

---

### Task 5: Login — sai o enigma antigo, entra a muralha e o Prólogo

**Files:**
- Create: `src/components/lenda/prologue.tsx`
- Modify: `src/app/page.tsx` (remove `Puzzle`, `carcaPuzzle`, a "visão resolvida", imports de `carcassonneBoardgame`/`fabiosali`/`klausjurgen`, `FiArrowLeft` se sobrar; `AuthBackground` volta a usar sempre `AUTH_SCENE`)
- Delete: `src/components/puzzle.tsx`, `src/components/puzzleTooltip.tsx`

**Interfaces:**
- Consumes: `Wall`, `Scroll`, `LendaRepository.subscribeWall`, `STARTED_KEY`.
- Produces: `Prologue({ open: boolean; onClose: () => void })` — modal com `Scroll` contendo a lenda da Dama Carcas (2 parágrafos) e a frase final da spec; ao abrir grava `localStorage[STARTED_KEY] = "1"`. Esc e clique fora fecham; foco vai para o botão "Fechar" e volta à pedra.

- [ ] **Step 1:** Implement `Prologue`; in `page.tsx` render `<Wall variant="login" stones={stones} looseStone={{ label: "Pedra solta", onOpen }} />` fixed at the bottom (abaixo do AuthCard, sem cobrir o formulário; no celular a faixa fica baixa e rola com a página) and `<Prologue>`.
- [ ] **Step 2:** Remove the old puzzle files and the `localStorage("carcaPuzzle")` reads; `grep -rn "carcaPuzzle\|puzzleTooltip\|components/puzzle" src` returns nothing.
- [ ] **Step 3:** Run `npx tsc --noEmit`, `npx eslint src/app/page.tsx src/components/lenda`, `npx vitest run` — clean.
- [ ] **Step 4:** Commit `feat(lenda): muralha e prólogo no login; enigma antigo removido`.

---

### Task 6: Provider, selos escondidos e selo da barra lateral

**Files:**
- Create: `src/contexts/lendaProvider.tsx`, `src/components/lenda/lendaSeal.tsx`
- Modify: `src/app/(admin)/layout.tsx` (envolver com `LendaProvider` dentro do `PermissionsProvider`), `src/app/(admin)/sidebarAccount.tsx` (selo ao lado do perfil), `src/app/(admin)/ajuda/page.tsx`, `src/app/(admin)/snake/page.tsx`, `src/app/(admin)/minha-conta/page.tsx`, `src/utils/adminMenu.ts` (`EXTRA_TITLES`: `/lenda` → "A Lenda"), `src/permissions/PermissionsProvider.tsx` (`Me.achievements: Achievement[]`)

**Interfaces:**
- Consumes: Task 1, Task 3 (`lendaApi.seal`), Task 4 (`WaxSeal`, `LendaRepository.subscribeProgress`).
- Produces:
  - `useLenda(): { progress: LendaProgress | null; started: boolean; ready: boolean }` — `started` = progresso existe ou `localStorage[STARTED_KEY]`.
  - `LendaSeal({ spot: SealSpot; when?: boolean; className?: string })` — renderiza só se `progress?.spot === spot && when !== false`; botão 12 px com `WaxSeal` e brilho a cada ~6 s; clique chama `lendaApi.seal(spot)` e mostra um mini-pergaminho (popover) com o fragmento; erro → `addAlert` neutro.
- Placement (spots from Task 1; which chapter uses each is server-only):
  - `ajuda`: no ornamento acima do título "Como podemos ajudar?" (`ajuda/page.tsx` ~linha 458), absolutamente posicionado, sem mexer no layout.
  - `fosso`: no tabuleiro da cobrinha, `when={score >= 13}`.
  - `retrato`: no card Perfil de Minha conta, junto à foto, fora da área clicável do `FreelancerPhotoPicker`.
  - Barra lateral: se `started`, um `WaxSeal` (20 px) entre o avatar e a seta em `SidebarAccount`, como link separado para `/lenda` (`aria-label="A Lenda da Muralha"`), sem disparar o clique de Minha conta.

- [ ] **Step 1:** Implement provider + `LendaSeal` + placements.
- [ ] **Step 2:** Check: `npx tsc --noEmit`, eslint on changed files, `npx vitest run` (adminMenu test: add `expect(adminPageTitle("/lenda")).toBe("A Lenda · Carcassonne")`).
- [ ] **Step 3:** Commit `feat(lenda): selos escondidos e entrada pela barra lateral`.

---

### Task 7: Página `/lenda` e a cerimônia

**Files:**
- Create: `src/app/(admin)/lenda/page.tsx`, `src/components/lenda/ceremony.tsx`

**Interfaces:**
- Consumes: `lendaApi.state/start/answer/engrave/removeStone`, `useLenda`, `Scroll`, `Towers`, `Wall`, `RichText`, `AdminRepository.subscribeToAdmins`, `AdminAvatar`, `usePermissions` (`access` para saber se é master: `access.kind === "master"` — conferir o tipo `Access` em `src/permissions/catalog.ts`), `useConfirm` (tirar pedra).
- Produces: `Ceremony({ meUid: string; onDone: () => void })`.

Page states:
1. Sem progresso e sem `started`: muralha `variant="full"` + "Ainda não é hora. Tudo começa onde se entra."
2. Sem progresso e `started`: chama `lendaApi.start()` uma vez e mostra o estado.
3. Em andamento: `Towers(total 5, lit = chapter-1)`; `Scroll` do capítulo atual (título "Capítulo N · Título", imagem, história com `RichText`, ornamento, enigma em itálico); fragmento achado (se houver) num marcador "Achado: …"; cadeado: input + botão "Selar". Errado → tremor (x ±6px, 300 ms) + "A pedra não se move."; 429 → "Aguarde um instante."; certo → `stamped`, torre acende, próximo capítulo desenrola. Abaixo: "O livro" com os capítulos resolvidos recolhidos (`<details>`).
4. `chapter === 6` sem `finishedAt`: `Ceremony` — escurece, muralha sobe, pedra em branco central, "Quem desvendou a Lenda da Muralha?"; lista de admins com foto (checkbox, o próprio já marcado); "Ou um nome" (input, máx. 30); prévia da pedra; botão "Gravar na muralha" (desabilitado sem ninguém/nome); ao gravar: animação de cinzel (letras aparecendo uma a uma), pedra encaixa, cartão final com a foto de Fábio e Salimar.
5. `finishedAt`: muralha completa + livro com os cinco capítulos; master vê "Tirar da muralha" em cada pedra (confirmação `danger`).

- [ ] **Step 1:** Implement page + ceremony.
- [ ] **Step 2:** Run `npx tsc --noEmit`, eslint, `npx vitest run` — clean.
- [ ] **Step 3:** Commit `feat(lenda): página do pergaminho e cerimônia`.

---

### Task 8: Conquista em Usuários e Minha conta; Ajuda

**Files:**
- Create: `src/components/lenda/achievementSeal.tsx`
- Modify: `src/app/(admin)/usuarios/usersTab.tsx` (ao lado do nome no card), `src/app/(admin)/minha-conta/page.tsx` (card "Conquistas"), `src/help/guides/usuariosTemasExtras.ts` (guia novo `lenda-da-muralha`, área `usuarios`, sem spoiler)
- Test: `src/help/__tests__` existente roda sobre os guias (ids únicos etc.) — rodar a suíte.

**Interfaces:**
- Consumes: `hasAchievement`, `WaxSeal`, `Tooltip` de `@/components/Tooltip`.
- Produces: `AchievementSeal({ achievements: unknown; size?: number; showLocked?: boolean })` — com a conquista: `WaxSeal lit` + balão "Guardião da Muralha · desvendou a lenda em {mês abreviado}/{ano}"; sem ela e `showLocked`: selo apagado (grayscale, 35% opacidade) + "Guardião da Muralha · Tudo começa onde se entra."

Copy:
- Usuários: selo 16 px depois do nome (todos os cards; sem a conquista, `showLocked` para despertar a curiosidade).
- Minha conta: card "Conquistas" com selo 56 px, nome da conquista, data ou a frase da isca.
- Ajuda (guia): título "A Lenda da Muralha"; resumo "Uma lenda escondida no admin, em capítulos. Quem desvenda grava um nome na muralha da tela de entrada e ganha a conquista Guardião da Muralha."; passo único "Comece pela tela de entrada."; keywords `["lenda", "muralha", "segredo", "conquista", "enigma", "guardião"]`. Remove do guia `easter-egg-snake` nada (continua valendo).

- [ ] **Step 1:** Implement + placements + guide.
- [ ] **Step 2:** Run `npx tsc --noEmit`, eslint on changed files, `npx vitest run` — clean.
- [ ] **Step 3:** Commit `feat(lenda): conquista Guardião da Muralha`.

---

## Depois das tarefas

- Publicar as regras: `firebase deploy --only firestore:rules` (pedir ao dono).
- Conferir no navegador: login (muralha vazia, pedra solta, prólogo), barra lateral, cada selo, cerimônia, conquista. Sem login de teste aqui: o dono confere.
