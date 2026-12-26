# Confirmação de reserva pelo WhatsApp — design curto

## Por quê
No dia da reserva a gerência abre o WhatsApp de cada cliente e digita à mão
"Olá, bom dia! Posso confirmar sua reserva para hoje? Inclusive a quantidade
de pessoas?". A ideia é ter a mensagem pronta, com os dados da reserva, ao
tocar no telefone em Reservas.

## Decidido com o dono
- Modelo da mensagem editável em Configurações → Reservas, com variáveis.
- Liga/desliga. Ligado: tocar no telefone abre o WhatsApp com o texto pronto
  (só falta enviar). Desligado: abre a conversa vazia, como hoje.
- Texto e liga/desliga salvos no documento geral (`general-configs`),
  iguais para todas as contas e aparelhos.

## Abordagens
1. **Liga/desliga + clique no número (escolhida)** — o que foi pedido; sem
   botão novo na lista.
2. Botão "Confirmar" ao lado do número — evita apagar o texto quando o assunto
   é outro, mas não foi o pedido.
3. Envio automático (API do WhatsApp Business) — custo, aprovação de modelos
   pela Meta e número dedicado; fora de questão.

## Como
- Campos novos em `GeneralConfigsType`: `reserveWhatsappEnabled?: boolean`,
  `reserveWhatsappMessage?: string` (vazio = texto padrão).
- Módulo puro `src/utils/reserveWhatsapp.ts` (testado): variáveis, montagem da
  mensagem, saudação e "quando" pelo horário de Brasília, link `wa.me`.
- Variáveis: `{saudacao}` (bom dia / boa tarde / boa noite na hora do clique),
  `{nome}`, `{primeiro_nome}`, `{quando}` (hoje / amanhã / sábado, 12/10),
  `{data}`, `{dia_semana}`, `{horario}`, `{pessoas}` ("4 pessoas"),
  `{adultos}`, `{criancas}`, `{codigo}`.
- Painel "Mensagem no WhatsApp" num bloco novo "Contato" em Configurações →
  Reservas: liga/desliga, texto com botões de variável, prévia em balão do
  WhatsApp com uma reserva de exemplo, "Voltar ao texto padrão".
- Minhas reservas: escuta a configuração ao vivo; reserva cancelada abre sem
  texto. Telefone sem o 55 recebe o 55 (antes o link saía sem DDI).
- Ajuda: guias "Falar com o cliente" e um novo em Configurações.

## Fica para quem constrói
Estilo visual seguindo os painéis vizinhos; textos neutros, sem "vocês".
