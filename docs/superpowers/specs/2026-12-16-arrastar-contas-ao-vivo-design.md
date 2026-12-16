# Arrastar para juntar e separar contas no Ao vivo — desenho

Pedido do dono (2026-12-16): juntar e desfazer grupos (conta junta) e subgrupos
(contas de uma mesa separada) direto no Ao vivo, na Lista e em Mesas, com
"segurar e arrastar"; em Mesas, juntar mesas ali mesmo. Pode usar biblioteca.

## Decisões do dono
- Mesa arrastada sobre outra mesa (Mesas): **uma conta só** com todas as comandas das duas.
- Comanda arrastada para o cartão de outra mesa: **entra na conta daquela mesa**;
  a comanda continua sendo da mesa dela (papel, histórico).
- Aprovou o desenho abaixo ("ok").

## Abordagens
- **@dnd-kit/core (escolhida):** dedo (segurar), mouse e acessível; React 19 ok.
- Arrastar nativo do HTML: não funciona com o dedo no celular. Fora.
- pragmatic-drag-and-drop: baseado no nativo, toque fraco. Fora.

## Como funciona
- Celular: segurar ~0,25 s e arrastar (deslizar sem segurar continua rolando).
  Computador: clicar e arrastar (6 px antes de começar, para o clique continuar abrindo).
- Enquanto arrasta: a comanda (ou a mesa) acompanha o dedo; os alvos válidos ganham
  contorno dourado tracejado; o alvo sob o dedo mostra o que vai acontecer.
- Soltar no vazio: nada muda.

| Arrasta | Solta em | Resultado |
|---|---|---|
| Comanda | outra comanda | juntam numa conta (se a outra já tem conta, entra nela) |
| Comanda | contorno de uma conta | entra nessa conta |
| Comanda de conta junta | faixa "Soltar aqui para separar" | sai e fica sozinha |
| Comanda | "+ Nova conta" (dentro da mesa separada) | vira uma conta nova da mesa |
| Comanda (Mesas) | cartão de outra mesa | entra na conta da mesa (soltas: todas viram uma conta) |
| Mesa (Mesas) | cartão de outra mesa | uma conta só com as duas |

Não aceita (alvo apagado, com o motivo): conta com pagamento lançado (origem ou
destino); mesa inteira sobre mesa separada em contas ("arraste cada comanda para
a conta certa"); a própria conta; mais de 10 comandas numa conta.

Conta impressa que muda volta para montagem (como no "Separar" de hoje): pede
confirmação antes. Depois de cada movimento, aviso com **Desfazer** (refaz o
arranjo anterior; conta que era impressa volta em montagem).

## Por baixo
- Regra pura em `src/pedidos/dragContas.ts`: dado o que foi arrastado, o alvo e
  as contas pendentes, diz se pode, o texto, o arranjo antes e depois (por grupo
  de mesa separada). A gravação usa `planGroups` + `saveGroups` (mesmo caminho das
  Contas da mesa): sem coleção nova, sem mudança no firestore.rules.
- Mesa separada que fica com uma conta só deixa de ser separada.
- Teclado: continuam os caminhos de hoje ("1001,1002", "m42", "m1,2" e Separar).

## Fica para o construtor
Estilo exato dos alvos, posição da faixa de separar, tempo do aviso.
