# Mesas juntas, teclado numérico, esvaziar e contas da mesa — desenho

Data: 2026-12-15. Continua `2026-12-15-mesa-regras-pedidos-design.md` (ainda sem commit;
o dono pediu para commitar tudo junto no fim desta rodada).

## Por quê

- No pub, mesas são juntadas para grupos grandes (ex.: mesas 1 e 2). O garçom
  precisa lançar para as comandas das duas de uma vez.
- No celular, o campo da comanda abre o teclado numérico. O "m" do "m42" não existe
  nesse teclado: o modo mesa ficou inacessível para quem mais usa (garçom no celular).
- Na tela da mesa, tirar o que foi posto por engano exige tocar item por item.
- No fechamento, uma mesa (ex.: 42 com 1001…1005) costuma pagar em grupos: 1001+1002+1003
  numa conta, 1004 e 1005 cada uma na sua. Hoje "Fechar a mesa" junta **tudo** e, para
  separar, é preciso abrir o fechamento e tirar comanda por comanda.
- Desconto por consumo e combos só valem **entre as comandas da mesma conta**: por isso
  a montagem dos grupos muda o valor, e a tela precisa mostrar isso.

Acima de tudo (pedido do dono): a tela tem que deixar claro o que está acontecendo.

## Decisões do dono

- Contas da mesa: **número de conta por comanda** (botões 1 · 2 · 3 · +), com o resumo de
  cada conta na hora. (Alternativas: "marcar e juntar" — mais passos, resultado aparece aos
  poucos; arrastar — ruim no celular e sem teclado.)
- Mesas juntas: **só ao digitar**. "1,2" no modo Mesa traz as comandas das duas mesas;
  nada fica salvo; no Ao vivo cada mesa continua com o seu cartão.
- Commit: tudo junto no fim desta rodada.

## 1. Campo Comanda | Mesa (Lançar e Calculadora)

- Em cima do campo, um seletor de dois botões: **Comanda** | **Mesa** (radiogroup, setas
  trocam). O campo continua `inputMode="decimal"` (números + vírgula/ponto) nos dois modos.
- Modo Comanda: igual a hoje ("1001,5", "1001").
- Modo Mesa: "42" abre a mesa 42; "1,2" (ou "1.2", "1 2") abre as mesas 1 e 2 juntas. Até
  4 mesas. O placeholder e o rótulo mudam ("Mesa (1,2 para mesas juntas)").
- No computador, digitar "m42" / "m1,2" no modo Comanda continua funcionando (atalho de
  quem usa teclado). Atalho para trocar o modo: **Alt+M** no Lançar (trocável, como os outros).
  (minha)
- O modo escolhido não fica guardado: o campo volta para Comanda depois de enviar ou sair
  da mesa (o caso comum é comanda). (minha)
- Calculadora: o mesmo seletor; no modo Mesa, "42" ou "1,2" trazem as comandas abertas
  dessas mesas, como "m42" faz hoje.
- Ao vivo (busca e F9, só computador): "m1,2" passa a valer também (mesas juntas).

## 2. Mesas juntas no Lançar

- A tela da mesa recebe uma lista de mesas. Título: "Mesa 42" ou "Mesas 1 + 2".
- Entram sozinhas as comandas abertas de qualquer uma das mesas. Comanda aberta em outra
  mesa continua com "era mesa X" (muda para a primeira mesa digitada ao enviar).
- Comanda nova (pelo "+ comanda") nasce na **primeira mesa digitada**. Cada botão de
  comanda mostra a mesa dela quando há mais de uma mesa ("1003 · mesa 2"). (minha)
- Comanda continua com uma mesa só no banco: as mesas juntas são só o jeito de abrir a tela.
- Papel da mesa ("um papel por setor"): cabeçalho "MESA 1+2". O trabalho de impressão leva
  `tables: number[]` além de `table`; o programa 0.5.3 (ainda não publicado) já sai com
  isso. Programa mais antigo imprime só a primeira mesa (não quebra). (minha)
- Rascunho da mesa guarda a lista de mesas.

## 3. Esvaziar na tela da mesa

- Na conferência, cada comanda ganha **Esvaziar** (tira tudo o que ainda não foi enviado
  dela) e, no topo, **Esvaziar tudo**. Sem pergunta: **Desfazer** (o que já existe) volta
  como estava, e o aviso diz o que saiu ("1002 esvaziada · Desfazer").
- Nada já enviado é tocado (a tela da mesa só tem o que não foi enviado).

## 4. Separar rápido (Ao vivo)

- Na conta junta do Ao vivo (contorno "Conta junta · 1001 + 1002"), cada comanda ganha o
  botão **Separar** (ícone de corrente partida + texto).
- Separar tira a comanda da conta: some o que era só dela (ajustes nas linhas dela,
  entrada dela, exceções da divisão por comanda, donos de itens). Se sobra uma comanda só,
  a conta junta deixa de existir (como já acontece no fechamento).
- Conta **em montagem**: separa na hora, com aviso "1002 separada · Desfazer".
- Conta **impressa**: pede confirmação ("A conta impressa muda: imprimir de novo"). Depois
  de separar, a conta volta para **em montagem** (o papel que está na mesa ficou errado).
- Conta com **pagamento já lançado**: Separar fica desligado, com a explicação
  ("tem pagamento lançado: separar no fechamento").
- A limpeza do que era da comanda usa a mesma regra do "tirar comanda" do fechamento,
  movida para uma função pura testada (hoje está dentro do `closeBill.tsx`).

## 5. Contas da mesa

### Onde abre
- Ao vivo → Mesas → **Contas da mesa** (no lugar de "Fechar a mesa (N juntas)" quando a
  mesa tem 2+ comandas; com 1 comanda continua "Fechar a 1001").
- Busca do Ao vivo / F9 com "m42" ou "m1,2" e 2+ comandas.
- No fechamento com 2+ comandas: link **Separar em contas** (fecha o fechamento e abre esta
  tela com as mesmas comandas).

### A tela
```
 Contas da mesa 42                              Esc fecha
 1001  R$ 48   [1] 2  3  +
 1002  R$ 35   [1] 2  3  +
 1003  R$ 61   [1] 2  3  +
 1004  R$ 40    1 [2] 3  +
 1005  R$ 22    1  2 [3] +
 ────────────────────────────────────────────
 Conta 1 · 1001+1002+1003        R$ 158,40   Abrir
   combo CarcaPromo · desconto de consumo
 Conta 2 · 1004                  R$  44,00   Abrir
 Conta 3 · 1005                  R$  24,20   Abrir
 [ Imprimir as 3 contas ]   Só separar
```
- Cada comanda tem os botões das contas que existem e **+** (conta nova). Um toque muda.
- Começa como as contas já estão: comandas de uma conta junta já existente ficam juntas
  numa conta; as soltas ficam todas na **conta 1** (a mesa toda junta, como hoje). (minha)
- Contas numeradas na ordem em que aparecem; conta que fica vazia some e as outras se
  renumeram. No máximo 10 comandas por conta (limite de hoje).
- Resumo de cada conta: as comandas, o total **com as regras** (entrada, serviço,
  combos automáticos, desconto de consumo — calculados só entre as comandas daquela
  conta) e uma linha do que entrou de regra ("combo CarcaPromo · desconto de consumo"),
  para ficar claro por que juntar muda o valor.
- Conta que já estava impressa e mudou: etiqueta "impressa · muda" no resumo.
- Teclado: ↑/↓ andam pelas comandas; **1–9** põe a comanda na conta; **+** (ou N) abre
  conta nova; **Ctrl+Enter** imprime todas; Esc fecha sem mudar nada.

### Ações
- **Imprimir as N contas**: grava cada conta (2+ comandas: conta junta; 1 comanda: conta
  dela) e manda cada uma para a impressora da conta, como o "Imprimir conta" do
  fechamento. Cada uma fica "conta impressa" no Ao vivo; os pagamentos seguem como hoje
  (abrir a conta, lançar, fechar). Conta impressa que não mudou não imprime de novo.
- **Abrir** (em cada conta): grava os grupos e abre o fechamento daquela conta (para dar
  desconto, cortesia, montar combo à mão… antes de imprimir).
- **Só separar**: grava os grupos sem imprimir (contas juntas ficam "em montagem").
- Conta com pagamento já lançado: as comandas dela ficam travadas na tela ("tem
  pagamento: mudar no fechamento").
- Ajustes manuais (desconto, cortesia, combo montado à mão) de uma conta que continua
  igual são mantidos; quando a conta muda, os ajustes das comandas que saíram somem e os
  das que ficaram continuam (mesma limpeza do item 4).

### Como funciona
- Cálculo no navegador, igual ao fechamento: lê os pedidos das comandas, as regras e os
  combos, e usa `computeBill` / `billPrintRows` (puros, já existem) por conta.
- Gravação: uma escrita por conta (`contasPendentes`), uma impressão por conta
  (`printJobs`), como o fechamento faz hoje. Se uma falhar, as outras seguem e a tela
  mostra qual falhou com "Tentar de novo". Sem mudança nas regras do banco.
- O garçom (Lançar → consultar, Calculadora) vê a conta junta como hoje.

## Fora (não fazer)
- Mesas juntas salvas / cartão "Mesas 1 + 2" no Ao vivo (decisão do dono).
- Arrastar comandas.
- Mudar a conta impressa que já foi paga em parte por esta tela.

## Para quem constrói
- Nomes de funções, divisão de arquivos e o layout fino ficam com quem constrói, seguindo
  o tema do site e os textos neutros (sem "você/vocês").
- Tudo operável por teclado; nada pode quebrar o cardápio do cliente.
- Testes: leitura de "1,2"/"m1,2", limpeza ao separar, montagem dos grupos a partir das
  contas existentes, total por grupo com combo/consumo só dentro do grupo.
