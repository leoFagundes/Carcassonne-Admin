# Lançar pedidos e tela ao vivo: plano de implementação

> **Para quem executar:** sub-skill obrigatória: use
> superpowers:executing-plans (execução nesta sessão, sem subagentes, como o
> dono prefere). Os passos usam caixas `- [ ]` para acompanhar.

**Objetivo:** o garçom lança pedidos de treino no celular, a partir do código
do item. Cada item imprime no seu setor pela fila `printJobs`, e o PC mostra
as comandas abertas ao vivo.

**Arquitetura**
- Lógica pura e testada em `src/pedidos/orders.ts`.
- Uma transação do Firestore grava tudo de uma vez: o ponteiro da comanda, a
  comanda, o pedido e os pedidos de impressão. As regras do banco conferem
  cada peça.
- Duas telas React:
  - `/lancar`, para os garçons;
  - a aba "Ao vivo" em `/pedidos`, para quem acompanha no PC.

**Tecnologias:** Next.js 16, TypeScript, Tailwind v4, Firebase client SDK
(`runTransaction`, `onSnapshot`) e Vitest.

**Spec:** `docs/superpowers/specs/2026-12-06-lancar-pedidos-design.md`

## Restrições globais

**Textos e idioma**
- Textos da tela em pt-BR, impessoais: sem "você/vocês" e sem tom de IA.

**Uso pelo teclado**
- Toda a tela de lançar funciona pelo teclado: Enter, Tab, Esc, Ctrl+Enter e
  os números 1 a 9 na escolha do combo.

**Dados e banco**
- Dinheiro em centavos, sempre `number` inteiro.
- Nesta etapa só existe o treino. `treino: true` em tudo, os pedidos de
  impressão saem com `kind: "teste"` e nada vai para o Caixa.
- Não mexer no cardápio do cliente, no editor do Cardápio nem no `print-agent/`.
  O exe v0.2.0 tem que continuar imprimindo.
- Nunca gravar no banco de produção durante o desenvolvimento.
- Nada de commit sem o dono pedir.
- Ordem de publicação: primeiro o site, depois `firestore.rules`.

**Limites**
- Comanda de 1 a 99999.
- Mesa de 1 a 999.
- Até 60 itens por envio.
- Nome do garçom = `admins.name`, de 1 a 30 letras.

## Pontos de atenção na revisão

1. **Dois garçons abrindo a mesma comanda nova ao mesmo tempo.**
   - A transação relê o ponteiro.
   - Quem chegar depois entra na comanda já aberta. Nunca podem existir duas
     comandas abertas com o mesmo número.
2. **Internet caindo no meio do envio.**
   - Ou grava tudo, ou nada.
   - A tela mantém os itens e mostra "Não enviado".
   - Ao reenviar não pode duplicar: as linhas só são apagadas depois do
     sucesso.
3. **Item ou preço mudando no cardápio com a tela aberta.**
   - O envio usa o preço que aparece na tela, que é a cópia guardada.
   - O cardápio é recarregado quando a aba volta a ficar visível.
4. **Combo com uma parte sem escolha** (ex.: Passaporte).
   - A parte entra na conta e não imprime em nenhum setor.
   - Se nenhuma parte imprime nada, nenhum pedido de impressão é criado.
5. **Mesa informada numa comanda já aberta.**
   - A mesa da comanda passa a ser a informada.
   - Sem mesa, vale a última.
   - Comanda nova sem mesa é recusada com a mensagem "Comanda nova: informe
     a mesa (ex.: 1001,5)".

---

## Task 1: Lógica dos pedidos (`src/pedidos/orders.ts`)

**Arquivos**
- Criar: `src/pedidos/orders.ts` (sem imports com "@/", que nem
  `catalog.ts` usa de forma relativa)
- Criar: `src/pedidos/__tests__/orders.test.ts`

**Interfaces**
- Consome, de `catalog.ts`: `MenuSale`, `ComboSale`, `SaleAddon`,
  `menuSaleProblems`, `menuSaleStatus`, `comboSaleProblems`,
  `comboSaleStatus`, `codeUsage`, `itemSector` e `saleItemName`.
- Consome, de `config.ts`: `PedidosConfig`.
- Consome, de `printJobs.ts`: `PrintJobItem`.
- Produz:

```ts
export const MAX_COMANDA = 99_999; export const MAX_TABLE = 999; export const MAX_ORDER_LINES = 60;
export function parseComandaInput(raw: string): { number: number; table: number | null } | null;
export const comandaKey = (number: number, treino: boolean) => string; // "T1001" | "1001"
export function resolveTable(open: { table: number } | null, typed: number | null): { ok: true; table: number } | { ok: false; error: string };

export type LaunchItem = { kind: "item"; code: number; refId: string; optionId: string; name: string; priceCents: number; sector: string; addons: { id: string; label: string; priceCents: number }[] };
export type LaunchSlot = { id: string; label: string; qty: number; choices: { itemId: string; optionId: string; name: string; sector: string }[] };
export type LaunchCombo = { kind: "combo"; code: number; refId: string; name: string; priceCents: number; slots: LaunchSlot[] };
export type LaunchEntry = LaunchItem | LaunchCombo;
export function buildLaunchIndex(
  catalog: { items: { id: string; name: string; type: string; sale: MenuSale | null }[]; combos: { id: string; name: string; sale: ComboSale | null }[] },
  config: PedidosConfig,
): Map<number, LaunchEntry>;

export type OrderPart = { slotId: string; label: string; qty: number; itemId: string; optionId: string; name: string; sector: string } | { slotId: string; label: string; qty: number; itemId: null; optionId: null; name: string; sector: null };
export type OrderLine = { key: string; kind: "item" | "combo"; refId: string; optionId: string | null; code: number; name: string; qty: number; unitCents: number; addons: { id: string; label: string; priceCents: number }[]; notes: string; sector: string | null; parts: OrderPart[] };
export function lineFromEntry(entry: LaunchEntry, picks?: Record<string, number>): OrderLine; // picks: slotId → índice da escolha
export function addEntry(lines: OrderLine[], entry: LaunchEntry, picks?: Record<string, number>): OrderLine[];
export const lineTotalCents = (l: OrderLine) => number; // qty × (unit + Σ addons)
export const orderTotalCents = (lines: OrderLine[]) => number;
export const itemCount = (lines: OrderLine[]) => number; // Σ qty
export function splitBySector(lines: OrderLine[], sectorOrder: string[]): { sector: string; items: PrintJobItem[] }[];
export const slotNeedsPick = (slot: LaunchSlot) => boolean; // mais de uma escolha
```

- [ ] **Passo 1: escrever os testes que falham**, em `orders.test.ts`.

  `parseComandaInput`
  - `"1001,5"` → `{number:1001, table:5}`
  - `"1018.42"` → `{1018, 42}`
  - `" 1001 "` → `{1001, null}`
  - `"0"`, `"100000"`, `"1001,0"`, `"1001,1000"`, `"abc"` e `"1001,5,3"` → `null`

  `comandaKey`
  - `(1001, true)` → `"T1001"`
  - `(1001, false)` → `"1001"`

  `resolveTable`
  - `(null, 5)` → ok 5
  - `(null, null)` → erro `"Comanda nova: informe a mesa (ex.: 1001,5)."`
  - `({table:3}, null)` → ok 3
  - `({table:3}, 7)` → ok 7

  `buildLaunchIndex`
  - Item pronto com duas opções → duas entradas.
  - O nome é `saleItemName`, por exemplo `"Chopp (500 ml)"`.
  - O setor é o da categoria.
  - Os extras vêm com preço.
  - Ficam de fora:
    - item com `active:false`;
    - item com problema (sem impressora);
    - item sem `sale`.
  - Combo pronto:
    - as escolhas trazem o nome e o setor do item escolhido;
    - uma escolha de item que não está pronto é descartada da lista;
    - um combo cuja parte tinha escolhas e ficou sem nenhuma fica de fora.

  `addEntry`
  - O mesmo código duas vezes vira uma linha com qty 2.
  - Uma linha com nota ou extras não junta: vira outra linha.
  - Combo nunca junta.

  `lineTotalCents`
  - qty 2, unit 1500, um extra de 500 → 4000.

  `splitBySector`
  - Item no Bar e item na Cozinha → dois grupos, na ordem de `sectorOrder`.
  - Um extra vira a nota `"+ Vodka"`, junto com a nota do garçom:
    `"+ Vodka · sem gelo"`.
  - Combo qty 2 com parte qty 1 no Bar e outra na Cozinha:
    - cada setor recebe o item da parte com qty 2;
    - a nota é `"Combo <nome>"`.
  - Parte sem item não aparece.
  - Sem nada para imprimir → `[]`.

- [ ] **Passo 2:** rodar `npx vitest run src/pedidos/__tests__/orders.test.ts`.
  Esperado: FALHA (o módulo não existe).

- [ ] **Passo 3:** implementar `orders.ts`.
  - O `key` da linha vem de `newSaleId()`, de `catalog.ts`.
  - A regex da comanda é `^(\d{1,5})(?:[.,](\d{1,3}))?$`, depois de `trim()`.
  - Uma parte de combo com uma única escolha já vem escolhida. Com mais de
    uma, sem `picks`, usa o índice 0. Quem chama garante a escolha.

- [ ] **Passo 4:** rodar os testes. Esperado: PASSA.

## Task 2: Permissões, regras e repositório

**Arquivos**
- Modificar: `src/permissions/catalog.ts`
  - Permissões `pedidos.lancar` e `pedidos.aovivo`.
  - `ROUTE_ACCESS` com `{ prefix: "/lancar", anyOf: ["pedidos.lancar"], title: "Lançar pedidos" }`.
  - `/pedidos` aceitando também `pedidos.aovivo`.
- Modificar: o menu do admin (`src/utils/adminMenu.ts` e os ícones em
  `sidebar.tsx`), com o item "Lançar pedidos" → `/lancar`.
- Modificar: `src/pedidos/printJobs.ts`, com `orderId?: string` em
  `PrintJob` e no `sanitizePrintJob`.
- Criar: `src/services/repositories/ComandaRepository.ts`
- Modificar: `firestore.rules`

**Interfaces**
- Consome: Task 1 (`OrderLine`, `splitBySector`, `orderTotalCents`,
  `itemCount`, `comandaKey`, `resolveTable`).
- Produz:

```ts
export type Comanda = { id: string; key: string; number: number; treino: boolean; status: "aberta" | "fechada"; table: number; firstTable: number; openedAt: number | null; openedByName: string; lastOrderAt: number | null; lastWaiterName: string; totalCents: number; itemCount: number; orderCount: number };
export type ComandaOrder = { id: string; comandaId: string; number: number; table: number; treino: boolean; createdAt: number | null; createdBy: string; waiterName: string; totalCents: number; items: OrderLine[]; printJobIds: string[] };
export function sanitizeComanda(id: string, raw: unknown): Comanda;      // em src/pedidos/orders.ts (testado)
export function sanitizeComandaOrder(id: string, raw: unknown): ComandaOrder; // idem
// ComandaRepository
export function subscribeOpenComanda(key: string, onData: (c: Comanda | null) => void, onError: (e: Error) => void): () => void;
export function launchOrder(i: { number: number; table: number | null; lines: OrderLine[]; waiterName: string; sectorOrder: string[] }): Promise<{ comandaId: string; orderId: string; printJobIds: string[]; table: number }>;
export function subscribeOpenComandas(onData: (c: Comanda[]) => void, onError: (e: Error) => void): () => void;
export function subscribeComandaOrders(comandaId: string, onData: (o: ComandaOrder[]) => void, onError: (e: Error) => void): () => void;
export function subscribeJobs(ids: string[], onData: (jobs: PrintJob[]) => void, onError: (e: Error) => void): () => void; // em blocos de 30 (where documentId() in)
export function closeComanda(c: Comanda): Promise<void>;
export function closeAllTreino(list: Comanda[]): Promise<number>;
```

**O que `launchOrder` faz, numa `runTransaction`**
1. `get(comandasAbertas/{key})`.
2. Se o ponteiro existir, `get(comandas/{id})`. Se o status não for
   "aberta", trata como comanda nova.
3. `resolveTable`. Se der erro, `throw new Error(msg)`.
4. Se a comanda for nova:
   - `set` da comanda com `openedAt: serverTimestamp()`,
     `totalCents: 0` e os contadores em 0;
   - `set` do ponteiro com `{ comandaId }`.
5. `set` de `comandaPedidos/{novo}`.
6. Para cada grupo de `splitBySector`, `set` de `printJobs/{novo}`:
   - `kind: "teste"`, `orderId`, `comanda: String(number)`,
     `table: String(table)`, `waiter: waiterName`, `items`;
   - `status: "pendente"`, `attempts: 0`;
   - `createdAt: serverTimestamp()`, `createdBy`, `createdByName`.
7. Atualizar a comanda:
   - `table`, `lastOrderAt`, `lastWaiterName`;
   - `totalCents` = anterior + total;
   - `itemCount` e `orderCount` somados.
   - Usar `update` quando ela já existe. Quando é nova, o `set` do passo 4
     já sai com os valores finais.

**Regras do banco**

*Coleções novas*
- `comandas`, `comandasAbertas` e `comandaPedidos` entram nas duas listas de
  bloqueio da regra genérica.

*`pedidosConfig`*
- A leitura passa a aceitar também `pedidos.lancar` e `pedidos.aovivo`.

*`comandas/{id}`*
- Leitura: `canAny(['pedidos.lancar','pedidos.aovivo'])`.
- Criar: `can('pedidos.lancar')`, e mais:
  - `treino == true`, `status == 'aberta'`;
  - `openedBy == uid`, `openedAt == request.time`;
  - `number is int` entre 1 e 99999;
  - `key == 'T' + string(number)`;
  - `table is int` entre 1 e 999;
  - `totalCents is int >= 0`.
- Atualizar (lançar): `can('pedidos.lancar')`, e mais:
  - `resource.status == 'aberta'`;
  - `changes().hasOnly(['table','lastOrderAt','lastWaiterName','totalCents','itemCount','orderCount'])`;
  - `totalCents`, `itemCount` e `orderCount` maiores ou iguais aos
    anteriores;
  - `lastOrderAt == request.time`;
  - `table` entre 1 e 999.
- Atualizar (fechar): `can('pedidos.aovivo')`, e mais:
  - `resource.treino == true`;
  - `status` de 'aberta' para 'fechada';
  - `changes().hasOnly(['status','closedAt','closedBy','closedByName'])`;
  - `closedAt == request.time`, `closedBy == uid`.
- Apagar: nunca.

*`comandasAbertas/{key}`*
- Leitura: igual à da comanda.
- Criar: `can('pedidos.lancar')` e
  `getAfter(comandas/$(comandaId)).data.key == key` e
  `status == 'aberta'`.
- Atualizar: `can('pedidos.lancar')`, nas mesmas condições do criar, e só
  quando a comanda antiga já está fechada (reabrir um número). Para
  simplificar: o ponteiro pode trocar se `get(comandas/old).data.status == 'fechada'`.
- Apagar: `can('pedidos.aovivo')` e
  `getAfter(comandas/$(resource.data.comandaId)).data.status == 'fechada'`.

*`comandaPedidos/{id}`*
- Leitura: igual à da comanda.
- Criar: `can('pedidos.lancar')`, e mais:
  - `createdBy == uid`, `createdAt == request.time`, `treino == true`;
  - `items is list`, com tamanho entre 1 e 60;
  - `totalCents is int >= 0`;
  - `getAfter(comandas/$(comandaId)).data.status == 'aberta'`.
- Atualizar e apagar: nunca.

*`printJobs`, criação nova (somada às que já existem)*
- `can('pedidos.lancar')`;
- `kind == 'teste'`;
- `orderId is string`;
- `getAfter(comandaPedidos/$(orderId)).data.createdBy == uid`;
- mais as condições que já valem para todo pedido de impressão (status,
  createdBy, createdAt, attempts, setor, itens).

**Passos**

- [ ] **Passo 1:** testes que falham para `sanitizeComanda` e
  `sanitizeComandaOrder`, em `orders.test.ts`:
  - número inválido vira 0;
  - linhas além de 60 são cortadas;
  - campos estranhos voltam ao valor padrão.

  Depois implementar e ver passar.

- [ ] **Passo 2:** permissões, rota, menu e o campo `orderId` em
  `printJobs.ts`. Testes de `printJobs` continuam passando.
- [ ] **Passo 3:** `ComandaRepository.ts`.
- [ ] **Passo 4:** `firestore.rules`.
  - Não dá para testar sem emulador.
  - Reler cada regra contra os campos que `launchOrder` grava, campo por
    campo.
- [ ] **Passo 5:** `npx tsc --noEmit` e eslint nos arquivos mexidos.
  Esperado: sem erros.

## Task 3: Tela de lançar (`/lancar`)

**Arquivos**
- Criar `src/app/(admin)/lancar/page.tsx`.
  - Estado e fluxo da tela.
  - Carrega `loadSaleCatalog()` e `subscribePedidosConfig`.
  - Monta `buildLaunchIndex`.
  - Recarrega o catálogo em `visibilitychange`.
- Criar `src/app/(admin)/lancar/comandaBar.tsx`.
  - O campo "Comanda,mesa", com `inputMode="decimal"`.
  - Enter carrega a comanda.
  - Mostra "Comanda 1001 · Mesa 5 · R$ x já lançado", ou "Comanda nova".
- Criar `src/app/(admin)/lancar/orderLines.tsx`, com as linhas:
  - − e + na quantidade;
  - Obs, num campo que abre na linha;
  - extras, em chips que ligam e desligam;
  - remover.
- Criar `src/app/(admin)/lancar/comboPicker.tsx`, a escolha por parte do
  combo:
  - teclas 1 a 9 escolhem;
  - Enter confirma;
  - Esc cancela.
- Criar `src/app/(admin)/lancar/sentStatus.tsx`.
  - Depois de enviar, mostra cada setor com esperando, saiu ou erro, por
    `subscribeJobs`.

**Fluxo e teclado**

*Comanda*
- O foco começa no campo da comanda.
- Enter valida com `parseComandaInput`. Se der erro, aparece a mensagem
  embaixo e o foco fica no campo.
- Se der certo, assina `subscribeOpenComanda(comandaKey(n, true))` e o foco
  vai para o código.

*Código*
- O campo usa `inputMode="numeric"`.
- Enter procura o código no índice:
  - Não achou: "Código 123 não existe ou está fora dos pedidos." O campo
    continua com o número selecionado.
  - Item: `addEntry`.
  - Combo cujas partes precisam de escolha (`slotNeedsPick`): abre o
    `comboPicker`.
- Com o código vazio, Enter não faz nada.

*Atalhos*
- Ctrl+Enter, ou o botão "Enviar · R$ total", envia.
- Esc no código vazio limpa a comanda, depois de confirmar se houver linhas.

*Nome do garçom*
- Se `me.name` estiver vazio, o envio é bloqueado com uma caixa "Nome na
  comanda" (`AdminNameEditor`, que grava `admins.name`).

*Envio*
- Durante o envio, o botão é desligado.
- Se der certo: guarda os `printJobIds` para o `sentStatus`, limpa as
  linhas e o campo da comanda, e o foco volta para a comanda.
- Se der erro: as linhas continuam, com a mensagem (a de `resolveTable`, ou
  "Não enviado. Confira a internet e tente de novo.").

*Avisos*
- Faixa fixa "TREINO: sai na impressora como TESTE e não conta em nada".
- Sem nenhum item pronto no cardápio de vendas, a tela mostra um aviso com
  link para Pedidos (para quem tiver `pedidos.cardapio`).

**Passos**
- [ ] **Passo 1:** montar os componentes e a página.
- [ ] **Passo 2:** `tsc` e eslint.
- [ ] **Passo 3:** conferir na tela com uma rota temporária `src/app/fp-lancar`.
  - Usar dados de mentira e o envio falso, para não gravar nada.
  - Conferir no celular (390 px) e no PC.
  - Depois apagar a rota.

## Task 4: Aba "Ao vivo" em Pedidos

**Arquivos**
- Criar `src/app/(admin)/pedidos/liveComandas.tsx`, com
  `LiveComandas({ canClose }: { canClose: boolean })`.
- Criar `src/app/(admin)/pedidos/comandaDetail.tsx`.
  - Os pedidos da comanda: hora, garçom, mesa e itens com o total.
  - As impressões de cada pedido (`subscribeJobs`), com Reenviar e Cancelar
    vindos do `PrintJobRepository`.
- Modificar `src/app/(admin)/pedidos/page.tsx`:
  - nova aba `aovivo`, primeira da lista, visível com
    `can('pedidos.aovivo')`;
  - as outras abas continuam como estão.

**O que a aba mostra**
- Uma grade de cartões das comandas abertas, com:
  - número grande e "Mesa N";
  - total;
  - quanto tempo está aberta ("há 42 min", atualizando a cada 30 s);
  - último pedido e último garçom.
- Ordem: pelo `lastOrderAt`, o mais recente primeiro.
- Busca por número, com a tecla "/".
- Clicar ou dar Enter num cartão abre o detalhe ao lado (no celular, embaixo).

**Fechar o treino**
- "Fechar comanda" e "Limpar treino (N)" pedem confirmação em duas etapas,
  como nos setores.
- Os dois botões só aparecem para quem tem `canClose`.

**Passos**
- [ ] **Passo 1:** montar os componentes e a aba.
- [ ] **Passo 2:** `tsc`, eslint e `npx vitest run`. Tudo passando.
- [ ] **Passo 3:** conferir na tela com uma rota temporária `src/app/fp-aovivo`
  e dados de mentira. Depois apagar a rota.

## Task 5: Fechamento

- [ ] Atualizar `pedidos-projeto.md` na memória com o estado da etapa 2.
- [ ] Atualizar a descrição do grupo Pedidos em `permissions/catalog.ts`.
- [ ] Rodar de novo, na árvore final: `npx tsc --noEmit`, eslint nos
  arquivos mexidos e `npx vitest run`.
- [ ] Passar ao dono a ordem para publicar:
  1. publicar o site;
  2. publicar `firestore.rules`;
  3. marcar "Lançar pedidos" no perfil "Atendimento Salão";
  4. marcar "Ver comandas ao vivo" para quem acompanha no PC;
  5. cada garçom define o nome no menu lateral.
