# Modo mesa no Lançar, Regras reorganizadas e revisão de Pedidos (2026-12-15)

Pedido do dono, em três mensagens:

> 1- o garçom pode colocar o número da mesa assim: m42, e lá dentro ter uma interface
> em que ele escolhe várias comandas e o que vai em cada comanda. Tem que ser muito
> bem pensado para ser prático e fácil.
> 3- As observações rápidas eu quero poder definir nas Regras da página de Pedidos
> [...] com a opção Todos também, além das categorias.
> 4- Vibração [ao pôr item e ao enviar], e nas Regras para ligar e desligar.
> 5- [Em falta também para itens] pode fazer.
> Papel da mesa: A (um papel por comanda) por padrão, e a escolha nas Regras para o gerente.
> As Regras estão ficando muita coisa [...] revise toda a página e melhore o que achar pertinente.

**Por quê:** a comanda é por pessoa. Quando a mesa pede uma rodada ou cada um pede
uma coisa, o garçom hoje lança comanda por comanda. As Regras cresceram para
8 cartões abertos e ficaram difíceis de ler.

## Objetivos
- `m42` no campo da comanda abre o modo mesa: várias comandas, o que vai em cada
  uma, um envio só.
- Observações rápidas, vibração e papel da mesa configuráveis nas Regras.
- "Em falta" para itens, sem ir ao Cardápio, voltando sozinho no dia seguinte.
- Regras em grupos com resumo; revisão visual das abas de Pedidos.

## Fora / anti-objetivos
- Não muda o lançamento de uma comanda (`1001,5`), que continua idêntico.
- Não mexe no cardápio do cliente (o "acabou hoje" vale só para os pedidos). (minha)
- Nada de sons (o dono recusou o bipe). Nada de "Catedral" na tela.
- O papel padrão continua um por comanda; ninguém precisa atualizar o programa
  se não escolher "um por mesa".

## Modo mesa (Lançar)

**Entrada:** `m42` (ou `M42`, `m 42`) + Enter no campo da comanda. Só a mesa; o
resto é na tela.

**Tela:**
```
┌ Mesa 42 ─────────────────────── trocar ┐
│ Para quem:  [Todas]                     │
│ [✓ 1001] [✓ 1002] [  1003] [+ comanda]  │
├─────────────────────────────────────────┤
│ busca / categorias (o mesmo cardápio)   │
├─────────────────────────────────────────┤
│ Enviar 2 comandas · R$ 48               │
└─────────────────────────────────────────┘
```
- As comandas abertas na mesa (ao vivo) aparecem como botões, com o total que já
  têm. Comanda de dia anterior aparece apagada, com o aviso de sempre, e não marca.
- "+ comanda": digita o número. Se for nova, nasce na mesa 42. Se estiver aberta
  em outra mesa, entra e muda para a 42 no envio, com "(era mesa 12)", como hoje.
- Os botões ligam e desligam; "Todas" marca ou desmarca todas. Com uma comanda
  só na mesa, ela já vem marcada. (minha)
- Tocar num item: +1 em cada comanda marcada. "3*101" põe 3 em cada uma.
  Sem nenhuma marcada, o item não entra e aparece "Marque para quem".
- Item com detalhes (acompanhamento, extras, ½ pizza) ou combo com escolha: os
  detalhes abrem uma vez e o resultado vai igual para cada marcada.
- "Desfazer" desfaz o último toque inteiro (em todas as comandas).
- Conferir (gaveta): os itens agrupados por comanda. Tocar num item abre o editor
  de sempre, com "Passar para" (as outras comandas da mesa) além de mudar e tirar.
- Avulso e Observação entram nas marcadas, como os itens.
- Enviar: "Enviar N comandas · R$ X" (só as que têm itens). Depois, a situação
  de cada impressora para a mesa toda.
- Máximo de 10 comandas na mesa (o mesmo limite de juntar). Limite de linhas: o
  de sempre (60) por comanda.
- Rascunho no aparelho: a mesa volta como estava se a tela recarregar.
- Teclado: Tab passa pelos botões das comandas; Espaço marca; Alt+T marca ou
  desmarca todas (atalho trocável, entra no "?"). O "+ comanda" é um campo:
  número + Enter.

**Envio (minha):** uma transação por comanda, a mesma do lançamento de hoje, uma
depois da outra. Uma transação só para a mesa toda corre o risco de passar do
limite de leituras das regras do banco (20 por escrita). Sem internet, as que
faltam vão para a fila do aparelho, como hoje.

**Papel da mesa (regra):**
- "Um papel por comanda" (padrão): cada comanda sai no seu papel, como hoje.
- "Um papel por setor para a mesa": o papel diz `MESA 42` em letra grande e
  "Comandas 1001, 1002, 1003" embaixo; os itens iguais (mesmo nome e observação)
  saem somados ("5x Chopp"). Precisa do programa 0.5.3. Nas Regras, se algum
  programa ligado estiver numa versão anterior, aparece o aviso.
- Como funciona (minha): os ids dos papéis da mesa são escolhidos antes do envio.
  Cada pedido guarda esses ids; o **último** pedido da mesa cria os papéis na sua
  transação (o banco já confere que o papel é de um pedido de quem lançou). Assim
  o papel só sai depois que todos os pedidos entraram. Se a internet cair no
  meio, o último vai para a fila levando os papéis, e eles saem quando ele sair.
  Se um pedido for recusado (ex.: comanda fechou no meio), os papéis saem só com
  os itens dos pedidos que entraram, numa escrita à parte; se essa também falhar,
  a tela mostra "Imprimir de novo".
- Sem internet já no começo do envio: a mesa sai como "um papel por comanda"
  (cada pedido leva o seu papel na fila), com o aviso. (minha)

## Observações rápidas (Regras → Lançar)
- Lista de até 30 observações (até 30 letras cada). Cada uma vale para "Todos"
  ou para as categorias marcadas (as do cardápio de vendas).
- No Lançar, o editor do item mostra as de "Todos" mais as da categoria do item.
  Avulso e combo: só as de "Todos". (minha)
- Padrão: as 4 que o dono deixou no código (sem gelo, sem cebola, para viagem,
  sem açúcar), em "Todos". Nada muda até alguém editar.

## Vibração (Regras → Lançar)
- Ligada por padrão. Pôr item: vibração curta; enviar: duas curtas; erro: uma
  mais longa. Só funciona no Android (o iPhone ignora; as Regras dizem isso).

## Em falta para itens (Ao vivo → Em falta, Alt+E)
- O painel ganha "Itens": busca por nome ou código, e um botão "Acabou hoje" por
  item (vale para todos os tamanhos dele).
- Fica em `pedidosConfig/emFalta`: `{ day: "AAAA-MM-DD", items: [refId...] }`. Se o
  dia guardado não é o dia de trabalho de agora, vale como lista vazia: volta
  sozinho na virada.
- No Lançar o item aparece "em falta" (apagado, não lança), e some das escolhas dos
  combos. O fechamento ("Pôr na conta") e o cardápio do cliente não mudam.
- Quem muda: quem edita o cardápio ou o cardápio de vendas (o mesmo do painel).
  Regra nova no banco para esse documento.

## Regras reorganizadas
- Três grupos: **Conta** (Entrada, Taxa de serviço, Desconto por consumo, Combos,
  Modelos de desconto, Pagamento, Impressão da conta), **Lançar** (Observações
  rápidas, Vibração, Papel da mesa), **Ao vivo** (Aviso de item cancelado, Comanda
  esquecida).
- Cada regra é uma linha fechada: ícone, nome e o resumo do que vale
  ("qua R$ 20 · outros dias R$ 25"). Tocar abre o editor ali mesmo; a explicação
  longa só aparece aberta. Linha com mudança não salva ganha um ponto.
- No alto, atalhos para os três grupos. A barra "Salvar regras" continua uma só.
- Vale também em Configurações → Pedidos (o mesmo componente).
- Teclado: cada linha é um botão (Enter abre/fecha, `aria-expanded`).

## Revisão da página de Pedidos
- Barra de abas em dois grupos: **No movimento** (Ao vivo, Contas) e **Ajustes**
  (Cardápio de vendas, Regras, Setores, Impressão), com separação visual.
- Auditoria com capturas (computador e celular) de cada aba, para corrigir o que
  estiver desalinhado, cortado ou com pouco contraste, sem mudar fluxos.

## O que fica para quem constrói
- Ícones, textos de ajuda e as classes exatas seguem o tema do site.
- Ajuda: atualizar o guia "Pedidos e Lançar" com o modo mesa, as Regras novas e o
  "acabou hoje".

## Publicação
site → firestore.rules (documento `emFalta`) → programa 0.5.3 (só para quem
escolher "um papel por mesa").
