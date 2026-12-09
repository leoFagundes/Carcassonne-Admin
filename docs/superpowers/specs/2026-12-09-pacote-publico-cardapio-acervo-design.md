# Pacote pronto do cardápio e do acervo (menos leituras do banco)

## Por quê
Hoje cada visita ao cardápio do cliente (/clientMenu) e ao acervo (/clientCollection)
lê todos os documentos dessas coleções no Firestore (centenas de leituras por pessoa).
Com movimento, isso passa do limite gratuito (50 mil leituras/dia). O dono escolheu
reduzir isso (item 3 da conversa de custos, 09/12/2026).

## O que muda
- Rotas `GET /api/public/menu` e `GET /api/public/acervo` (sem login) leem o banco pelo
  servidor e a Vercel guarda o resultado (`unstable_cache`, etiqueta por área).
- As páginas do cliente buscam o pacote; se a rota falhar, leem o banco como hoje.
- Ao salvar pelo admin (itens, combos, avisos, descrições, ordem das categorias, pop-ups,
  dados de venda/extras do item e jogos do acervo), o admin avisa a rota
  `POST /api/public/revalidate` e o pacote vence na hora (`revalidateTag(tag, { expire: 0 })`).
- Reserva: o pacote se refaz sozinho a cada 10 min (escolha do Claude), para mudanças
  feitas por fora do admin.

## Fora do escopo (decisão do dono)
Só o cardápio do cliente e o acervo. Aluguel continua ao vivo; telas do admin leem direto.

## Regras
- Visualmente nada muda para o cliente; os dados chegam no mesmo formato (datas do
  Firestore voltam a ser Timestamp no navegador).
- O cardápio nunca pode ficar em branco por causa da rota (sempre há o caminho antigo).
- Acervo: o pacote leva só os jogos visíveis (a página já filtra isso).

## Abordagens consideradas
1. Pacote em cache no servidor com aviso ao salvar (escolhida): poucas leituras, mudança na hora.
2. Só tempo (5–10 min) sem aviso: mais simples, mas item que acabou demoraria a sumir.
3. Documento "publicado" único no Firestore regravado a cada salvamento: 1 leitura por
   visita, mas exige montar o documento no navegador do admin e tem limite de 1 MB.
