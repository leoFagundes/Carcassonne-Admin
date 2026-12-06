# Caixa — como funciona, passo a passo

O **Caixa** fica no menu lateral do admin. Ele substitui a planilha de fechamento: cada noite se lança o que entrou, e o sistema soma o mês, calcula as taxas da maquininha e divide o repique sozinho.

São 4 abas: **Fechar o dia**, **Mês**, **Repique** e **Configurações**.

Em vários números aparece um ícone **i**: passando o mouse por cima (no celular, tocando) aparece uma explicação curta do que aquele número é.

---

## 1. Antes de começar (só uma vez)

Tudo na aba **Configurações**. No fim, clicar em **Salvar configurações**.

### a) Formas de pagamento

Já vêm prontas, com os mesmos códigos da planilha:

| Código | Forma | | Código | Forma |
| --- | --- | --- | --- | --- |
| 1 | Dinheiro | | 7 | Débito Visa |
| 3 | Crédito Visa | | 8 | Débito Master |
| 4 | Crédito Master | | 9 | Débito Amex |
| 5 | Crédito Amex | | 10 | Débito Elo |
| 6 | Crédito Elo | | 100 | Pix |

Ao lado de cada uma fica a taxa da maquininha (ex.: 2,5%). Se a taxa mudar, é só trocar o número e salvar. **Dias já fechados continuam com a taxa antiga.**

### b) Equipe do repique

Cadastrar cada pessoa e marcar os dias da semana em que trabalha.

> Exemplo: 5 pessoas de quarta a domingo e 1 pessoa só de sexta a domingo.

Dias com **borda vermelha** são os dias em que o pub não abre (pelo horário de funcionamento em Configurações → Geral). Marcar alguém num deles mostra um aviso.

Mudar a equipe depois **não altera os dias já fechados**: cada dia guarda a equipe daquela data.

"Partes" fica em **1** para todos (1,5 = recebe uma vez e meia; 0,5 = metade).

**Freelancers não entram aqui.** Eles são pagos à parte e não dividem o repique.

### c) Meta e participações

Meta de venda do mês (ex.: 65.000) e a participação (vem 1% da venda).

### Permissões

Em **Usuários → Perfis de permissão**:

| Permissão | O que libera |
| --- | --- |
| Ver o caixa | só olhar |
| Fechar o dia | lançar, corrigir e resetar os dias, importar planilhas |
| Configurar o caixa | taxas, equipe, metas e travar o mês |

Existe um modelo pronto chamado **"Caixa"** (ver + fechar o dia) para o gerente.

---

## 2. Todo dia: fechar o dia

Aba **Fechar o dia**:

1. **A data já vem certa.** Se o fechamento for de madrugada (antes das 6h), a data é a do dia anterior, que é o dia que está sendo fechado.
2. **Preencher o valor de cada forma de pagamento.**
   - Duas vendas na mesma forma? Escrever com `+`: `100+52,30`
   - Ou usar o campo **Lançar por código**: digitar `3 1012,51` e apertar Enter (soma 1.012,51 no Crédito Visa). É igual ao jeito da planilha.
   - Enter pula para o próximo campo.
3. **Preencher o Repique do dia.**
4. **Conferir os Clientes.** O campo já vem com as pessoas das **reservas confirmadas** do dia. No fim do dia, trocar pelo número real: quem tinha reserva e quem veio sem reserva.
   - O número de pessoas do dia fica **só no Caixa** (saiu da página de Reservas).
   - Ele entra no ticket médio, no ticket real e no gráfico "Clientes por mês" das Estatísticas.
5. **Conferir a Equipe do dia.** Ela já vem marcada com quem trabalha naquele dia da semana. Se alguém faltou, desmarca. Se alguém cobriu, marca. Freelancers não entram.
6. **Conferir o resumo no rodapé** (Total, Taxas, Líquido, Venda, Repique, Ticket médio, Ticket real) e clicar em **Salvar o dia**.

O calendário ao lado mostra:

- ✓ **verde**: dia já fechado
- **laranja**: dia que tinha equipe trabalhando e ainda não foi fechado (para achar dia esquecido)

**Errou algo?** Clicar no dia no calendário, corrigir e **Salvar correção**.
**Lançou no dia errado?** **Resetar o dia**: o fechamento é apagado e o dia fica em branco.
**Precisa zerar o mês inteiro** (ex.: importação errada)? Aba **Mês → Resetar o mês** (só quem configura o caixa).
Resetar tira também o número de clientes daquele dia das Estatísticas (o gráfico volta a contar as pessoas das reservas). Tudo fica registrado no histórico (quem lançou, quem corrigiu, quem resetou e quando).

---

## 3. O mês

Aba **Mês** (setas para trocar de mês):

| Número | O que é |
| --- | --- |
| Arrecadação | tudo o que entrou (com repique), quantos dias foram fechados e a média por dia |
| Líquido depois das taxas | arrecadação menos as taxas da maquininha |
| Venda | arrecadação menos repique |
| Repique | soma do repique dos dias |
| Clientes | soma dos clientes; "por dia" conta só os dias com clientes preenchidos |
| Ticket médio | total ÷ clientes (com repique): quanto cada cliente pagou |
| Ticket real | venda ÷ clientes (sem repique): quanto cada cliente consumiu |
| Meta de venda | % alcançado, com barra (dá para mudar a meta só daquele mês) |
| Participação | 1% da venda (ou o que estiver configurado) |

### Ticket médio × ticket real

> **Exemplo:** dia com R$ 1.000 de total, R$ 100 de repique e 10 clientes.
> - Ticket médio = 1.000 ÷ 10 = **R$ 100** (o que cada um pagou, com o repique)
> - Ticket real = 900 ÷ 10 = **R$ 90** (o que cada um consumiu; o repique fica com a equipe)

Era o "Ticket Médio" e o "TM Real" da planilha. No mês, os dois usam só os dias com clientes preenchidos: um dia sem clientes somaria dinheiro sem pessoas e deixaria o ticket alto demais. Se algum dia fechado estiver sem clientes, o cartão Clientes fica laranja e avisa.

Abaixo: divisão por tipo (dinheiro, crédito, débito, Pix), por bandeira, a tabela com todos os dias (clicar num dia abre o fechamento dele) e os totais de cada semana.

---

## 4. Planilhas (baixar, exportar e importar)

Na aba **Mês**, no bloco **Planilhas**:

- **Baixar modelo**: planilha em branco do mês escolhido, uma linha por dia e uma coluna por forma de pagamento, mais Repique, Clientes e Equipe. Serve para preencher fora do sistema e importar depois.
- **Exportar o mês**: a mesma planilha já preenchida com os dias fechados, mais as abas de resumo (mês, bandeiras, semanas e repique).
- **Importar planilha**: lê uma planilha e mostra uma prévia antes de gravar qualquer coisa. Aceita dois formatos:
  - o **modelo do Caixa** (o que é baixado ou exportado aqui);
  - a **planilha antiga de fechamento** (uma aba por dia, com a lista "Forma / Valor", o repique e os clientes). O mês é escolhido na prévia; o nome do arquivo já sugere ("Fechamento Novembro 2026").

Na prévia aparece cada dia com o total, o que é **novo** e o que **já está fechado** no sistema. Dias já fechados só são trocados se a opção **Substituir dias já fechados** estiver marcada. Mês travado não recebe importação.

Na planilha antiga não existe equipe por dia: o sistema usa a equipe de cada dia da semana (Configurações). Depois dá para corrigir dia a dia em **Fechar o dia**.

No modelo do Caixa, nomes na coluna Equipe que não são da equipe do repique (ex.: freelancers) ficam de fora e aparecem como aviso.

**Clientes na importação:** se o dia já tinha um número anotado e a planilha traz outro, a prévia mostra os dois (ex.: "77 antes 80") e avisa; ao importar, vale o da planilha. Dia sem clientes na planilha fica com o número que já existia.

---

## 5. O repique

Aba **Repique**.

**Como é dividido:** o repique de **cada dia** é dividido entre quem trabalhou **naquele dia**. No fim do mês, soma-se o que cada pessoa ganhou em cada dia.

> **Exemplo**
> - Quarta: R$ 160,87 e 5 pessoas → R$ 32,17 para cada
> - Sexta: R$ 463,81 e 6 pessoas → R$ 77,30 para cada
>
> Quem só trabalha de sexta a domingo entra só nesses dias, por isso recebe menos no mês. É exatamente a mesma conta da planilha (fim de semana ÷ 6, outros dias ÷ 5).

A aba mostra quanto cada pessoa recebe no mês (ou numa semana) e a conta de cada dia escrita por extenso. Se algum dia tiver repique sem ninguém marcado, aparece um aviso em laranja para marcar a equipe daquele dia.

---

## 6. Fechar o mês (travar)

Depois de pagar o repique do mês: aba **Mês → Travar o mês**.

- Ninguém consegue mais lançar, corrigir, resetar ou importar dias daquele mês.
- Se precisar corrigir algo depois: **Destravar o mês** (fica registrado quem travou e quando).
- Atenção: corrigir um dia muda o repique já calculado.

---

## Resumo do dia a dia

| Quando | Caminho |
| --- | --- |
| **Toda noite** | Caixa → Fechar o dia → valores, repique, clientes, conferir equipe → **Salvar o dia** |
| **Fim do mês** | Caixa → Repique (ver quanto pagar a cada um) → pagar → Caixa → Mês → **Travar o mês** |
| **Histórico antigo** | Caixa → Mês → Planilhas → **Importar planilha** |
