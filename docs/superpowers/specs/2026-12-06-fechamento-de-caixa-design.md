# Fechamento de caixa no admin — design

Data: 06/12/2026. Substitui a planilha "Fechamento <mês>.xlsx" (Google Sheets) que o
gerente preenche todo fim de dia. Fonte da análise: `Fechamento caixa setembro.xlsx` e
`Fechamento Novembro 2026.xlsx` (61 dias lidos célula por célula) e o vídeo do gerente
(só imagem; o áudio não foi ouvido).

## 1. Por que

Todo fim de dia o gerente lança na planilha quanto entrou por forma de pagamento, o
repique e o número de clientes. No fim do mês a aba "Mês" junta tudo para ter os números
do mês e calcular quanto cada funcionário recebe de repique.

A planilha funciona, mas é frágil e tem erros que já distorcem os números (seção 3).
O objetivo é levar isso para o admin do site: um lugar só, com permissões, sem fórmulas
quebrando, e fácil para o gerente.

## 2. O que a planilha faz hoje (o que é usado de verdade)

### Aba de cada dia
| O quê | Como | Uso real (61 dias) |
| --- | --- | --- |
| Lista "Forma" (código) + "Valor" (colunas J/K) | digitado | todo dia aberto, 4 a 10 linhas |
| Repique (F7) | digitado | 42 de 42 dias abertos |
| Clientes (F9) | digitado | 46 dias |
| Total por forma, total geral | calculado (soma por código) | — |
| "Depósito" = valor − taxa da maquininha | calculado | — |
| Venda líquida = total − repique − desconto | calculado | — |
| Ticket médio = total ÷ clientes | calculado | — |
| Taxa crédito 2% / débito 1,5% | fixo, copiado em cada aba | nunca mudou |
| Suprimento, Desconto, Comanda, #, Obs., Retiradas (código "X"), Aplicativos | campos existem | **nunca preenchidos** |
| Conferência da gaveta (abertura/fechamento por cédula, R$ 0,05 a R$ 100, "Diferença") | campos existem | **2 dias, com zeros** |
| Colunas N a P (produtos, "resultado primário") | — | ignorar (o dono confirmou) |

Códigos das formas: 1 Dinheiro · 3 Crédito Visa · 4 Crédito Master · 5 Crédito Amex ·
6 Crédito Elo · 7 Débito Visa · 8 Débito Master · 9 Débito Amex · 10 Débito Elo · 100 Pix.
Uso real: todos menos o 9. Às vezes o mesmo código aparece em duas linhas no mesmo dia
(ex.: dinheiro lançado em duas partes) — a soma tem que funcionar.

### Aba "Mês"
- Por dia: Arrecadação (total), "Lucro estimado" (na verdade o Depósito: total − taxas),
  Venda, Repique, Clientes, Ticket médio, "$$$", Crédito, Débito, dia da semana.
- Lateral: Dias trabalhados, Clientes/dia, Meta (venda ÷ meta do mês: 65 mil em novembro,
  90 mil em setembro), Divisão do repique ÷ 5, Participação = 1% da venda, somas semanais
  do repique, taxas por bandeira (Visa 2,5%, Master 2,5%, Amex 4,17%, Elo crédito 3,06%,
  débito Visa/Master 1,3%, débito Elo 1,64%).
- Repique (direita): Repique FDS = soma do repique de sexta, sábado e domingo; ÷6 (o
  funcionário de fim de semana — Davi em novembro, Tevão em setembro — entra na divisão);
  o resto do mês ÷5; "Equipe fixa" = parte dos dias de semana + parte do fim de semana.
- Pelos dados, o pub abre de quarta a domingo.

## 3. Erros encontrados na planilha (o sistema novo elimina)

1. **O dia 1 tem as linhas em outra ordem** (Pix na linha 4) e os dias 2–31 não (Pix na
   linha 11). A aba Mês lê as mesmas células para todos: do dia 2 ao 31, "Crédito" deixa o
   Visa crédito de fora e inclui o Visa débito; "Débito" inclui o Pix. Ex.: 04/11, crédito
   R$ 920,77 (deveria ser R$ 1.913,03).
2. **"$$$" do Mês soma total + dinheiro** (dinheiro contado duas vezes; total do mês "R$ 110 mil").
3. **Visa débito descontado com a taxa de crédito** (2% em vez de 1,5%).
4. **As taxas por bandeira da aba Mês não entram em nenhuma conta**; tudo usa 2% / 1,5%.
5. **Código 9 (Débito Amex) não tem linha**: lançado, some sem aviso.
6. "Dias trabalhados" soma +3 fixo; meta digitada dentro da fórmula; data do mês parada em
   24/11/2024; somas semanais com intervalos digitados à mão.

## 4. Objetivos

- O gerente fecha o dia em uma tela, em menos de 2 minutos, no celular ou no computador.
- Mês, estatísticas e repique por funcionário saem sozinhos, sem fórmula para manter.
- **Tudo o que pode mudar é configurável no admin**: formas de pagamento (nome, código,
  tipo, taxa, ordem, ativa), metas por mês, participações, equipe e dias de cada um, início
  da semana, horário da virada do dia.
- Números históricos não mudam quando uma taxa ou a equipe muda depois.
- Dados financeiros só para quem tem permissão; tudo explicado na Ajuda.

## 5. Não-objetivos (v1)

Fora porque a planilha não usa hoje: conferência da gaveta por cédula, suprimento,
desconto, retiradas, comandas, aplicativos, produtos/resultado primário, "TM real".
O modelo deixa espaço para entrarem depois sem refazer nada (seção 12).

Também fora da v1: integração com a maquininha ou o sistema do caixa (os valores continuam
digitados), importar as planilhas antigas (v2), comparativo entre anos.

Anti-objetivos: virar um ERP; pedir ao gerente mais campos do que ele preenche hoje;
recalcular silenciosamente meses já fechados.

## 6. Abordagens consideradas

| | Como | Prós | Contras |
| --- | --- | --- | --- |
| **A (escolhida)** | Área nova "Caixa" no admin; dados no Firestore; contas no código | Um lugar só; permissões, Ajuda e exportação que o admin já tem; erros da planilha somem de vez | Mais trabalho para construir |
| B | Continuar no Google Sheets e consertar/automatizar | Mais barato | Frágil (aba copiada errada repete o bug do dia 1), sem permissões, fora do site |
| C | Tela no site que grava numa planilha Google | Mantém a planilha | Dados em dois lugares; conexão com o Google é mais um ponto de falha |

O dono delegou a escolha ("pode tomar o que você entender"); A foi escolhida por ser a
única que resolve os erros e a personalização sem depender de fórmulas.

## 7. Telas (área "Caixa", rota `/caixa`, item novo no menu lateral)

Quatro abas: **Fechar o dia · Mês · Repique · Configurações**.

### 7.1 Fechar o dia
```
Fechar o dia            [ qua, 04/12/2026 ▾ ]
──────────────────────────────────────────────
Formas de pagamento
  1  Dinheiro         [          ]
  3  Crédito Visa     [ 1012,51  ]
  4  Crédito Master   [  939,56  ]
  ...
 100 Pix              [   90,40  ]
Repique               [  160,87  ]
Clientes              [    35    ]
Equipe do dia   (Ana) (Bia) (Caio) (Duda) (Edu)  + adicionar
──────────────────────────────────────────────
Total R$ 2.154,67 · Taxas R$ 40,72 · Líquido R$ 2.113,95
Venda R$ 1.993,80 · Ticket médio R$ 61,56
                                  [ Salvar o dia ]
```
- Um campo por forma ativa, na ordem configurada, com o código ao lado (o gerente está
  acostumado). Aceita soma no campo (`100+52,30`) e vírgula decimal.
- Data: hoje; antes da "virada do dia" (padrão 06:00) vem o dia anterior. Sem data futura.
- Equipe do dia: já vem marcada pela escala (quem trabalha naquele dia da semana); o
  gerente só desmarca quem faltou ou adiciona quem cobriu. Sem ninguém marcado, o repique
  do dia fica "sem divisão" e aparece como pendência.
- Resumo ao vivo embaixo. Dia já fechado abre para edição (mostra quem fechou e quando).
- "Excluir este dia" (lançamento errado): pede confirmação, guarda a versão no histórico.
- Os dias do mês aparecem como uma faixa de datas acima do formulário, com ✓ nos fechados,
  para achar rápido um dia esquecido.

### 7.2 Mês
- Seletor de mês. Cartões: Arrecadação, Líquido depois das taxas, Venda, Repique,
  Clientes, Ticket médio, Dias com fechamento, Clientes/dia, Meta (% e barra; meta do mês
  editável ali mesmo por quem pode configurar), Participações (cada uma em R$).
- Divisão por tipo: Dinheiro, Crédito, Débito, Pix, Outros — e por forma (com taxa).
- Tabela de dias (como a aba Mês, corrigida): dia, dia da semana, total, líquido, venda,
  repique, clientes, ticket, dinheiro, crédito, débito, pix. Toque no dia abre o fechamento.
- Repique por semana (substitui a coluna N).
- **Exportar Excel** (abas: Dias, Formas de pagamento, Repique) — mesmo padrão das
  Estatísticas.
- **Travar o mês**: depois de pago o repique, trava; ninguém edita os dias até destravar.

### 7.3 Repique
- Período: mês (padrão) ou semana. Por funcionário: dias trabalhados, partes, valor.
- Detalhe por dia: repique do dia, quem estava, quanto cada um levou.
- Mostra a conta em palavras ("Sexta 06/11: R$ 463,81 ÷ 6 = R$ 77,30 cada").

### 7.4 Configurações
- **Formas de pagamento**: nome, código (opcional, único), tipo (dinheiro, crédito,
  débito, pix, outro), taxa %, ativa, ordem (arrastar). Padrão = os 10 códigos da planilha
  com as taxas por bandeira da aba Mês (decisão: são as taxas que o gerente escreveu como
  reais; dá para mudar; Pix e dinheiro 0%). Uma forma usada não é apagada, só desativada.
- **Equipe**: nome, ativo, dias da semana em que trabalha, partes no repique (padrão 1;
  ex.: 1,5 para quem recebe mais). Padrão vazio; o gerente cadastra. Quem já aparece em
  algum dia é desativado, não apagado.
- **Participações**: lista de (nome, % da venda). Padrão: "Participação, 1%".
- **Meta padrão** (novo mês começa com ela; cada mês pode ter a sua).
- **Início da semana** (padrão segunda) e **virada do dia** (padrão 06:00).

## 8. Regras de cálculo (funções puras, testadas)

Dinheiro sempre em centavos (inteiros), como o resto do sistema.

- Por dia: `bruto[forma]`; `taxa[forma] = round(bruto × taxa%)`; `total = Σ bruto`;
  `taxas = Σ taxa`; `líquido = total − taxas`; `venda = total − repique`;
  `ticket = total ÷ clientes` (sem clientes: "—"). Por tipo = soma das formas do tipo.
- Mês: soma dos dias; `dias com fechamento` = dias com total > 0 (sem o +3 da planilha);
  `clientes/dia`, `ticket` do mês = total ÷ clientes; `meta% = venda ÷ meta`;
  `participação = venda × %`.
- Semana: dias de [início da semana] a [início + 6], cortados no mês exibido.
- **Repique**: cada dia é dividido entre a equipe daquele dia, proporcional às partes:
  `parte_i = repique × partes_i ÷ Σ partes`, arredondado em centavos pelo maior resto
  (a soma das partes dá exatamente o repique do dia). Por funcionário = soma dos dias.
  Com a equipe padrão (5 fixos de quarta a domingo + 1 de sexta a domingo) isso dá o mesmo
  que a planilha: em novembro, fixo R$ 1.353,18 e fim de semana R$ 1.051,75 (vira teste,
  com tolerância de poucos centavos pelo arredondamento dia a dia).
- **Instantâneo**: cada dia salva as formas (nome, tipo, taxa) e a equipe (nome, partes)
  como estavam ao fechar. Mudar a configuração depois não altera dias já fechados. Ao
  editar um dia antigo, ele mantém o instantâneo; o botão "Usar as taxas atuais" atualiza
  só aquele dia.

## 9. Dados (Firestore)

| Coleção / doc | Conteúdo |
| --- | --- |
| `cash-config/settings` | `methods[]` {id, name, code?, kind, feeBps, active, order}, `staff[]` {id, name, active, weekdays[] (0 = domingo … 6 = sábado), shares}, `participations[]` {id, name, bps}, `defaultGoal`, `weekStartsOn`, `dayTurnHour`, `updatedAt/By` |
| `cash-days/{AAAA-MM-DD}` | `amounts` {methodId: centavos}, `repique`, `customers`, `staff[]` {id, name, shares}, `methods[]` (instantâneo), `createdAt/By`, `updatedAt/By` |
| `cash-days/{id}/history/{auto}` | versão anterior a cada edição (quem, quando, o quê) |
| `cash-months/{AAAA-MM}` | `goal`, `locked`, `lockedAt/By` |

Taxas em pontos-base (2,5% = 250) para não ter erro de vírgula. Leitura do mês = uma
consulta por intervalo de ids (`AAAA-MM-01` a `AAAA-MM-31`), ~31 documentos.

## 10. Segurança e permissões

- Área nova no catálogo de permissões, **Caixa**:
  - `caixa.ver` — ver o mês, as estatísticas e o repique.
  - `caixa.lancar` — fechar e editar dias (requer ver).
  - `caixa.config` — formas, taxas, equipe, metas, participações e travar/destravar o mês
    (requer ver).
- `firestore.rules`: regras próprias para `cash-config`, `cash-days` (e `history`) e
  `cash-months`, e as três **entram na lista de exceção da regra geral** (hoje coleção nova
  é de leitura pública). Escrita em dia de mês travado: recusada. `history` só cria, nunca
  edita nem apaga. Validação de tipos (inteiros ≥ 0, data no formato do id).
- Publicar as regras depois do código, como de costume.

## 11. Ajuda e perfis

Guias novos na área "Caixa": fechar o dia; corrigir um dia; entender o mês; como o repique
é dividido (com o exemplo da planilha); cadastrar a equipe e os dias; formas de pagamento e
taxas; metas e participações; travar o mês; exportar para Excel. As três permissões
entram no catálogo (e aparecem em Usuários → Perfis).

## 12. Depois (v2), já previsto no modelo

Importar as planilhas antigas (formato estável: J/K, F7, F9); conferência da gaveta;
desconto e retiradas; comparativo de meses/ano; cartão do caixa no painel inicial.

## 13. Decisões tomadas sem confirmação do dono (revisar)

1. Equipe do dia marcada por padrão pela escala e editável (falta/cobertura mudam o repique).
2. Taxas padrão = as por bandeira da aba Mês, não os 2%/1,5% das abas dos dias.
3. "Dias trabalhados" = dias com fechamento (o +3 da planilha não tem explicação).
4. "Lucro estimado" passa a se chamar "Líquido depois das taxas" (é o que a conta faz).
5. Semana de segunda a domingo; virada do dia às 06:00.
6. Repique e estatísticas na mesma permissão (`caixa.ver`): quem vê um vê o outro.
