# Confirmação de reserva pelo WhatsApp — plano

> Execução inline (o dono pediu para fazer tudo direto).

**Goal:** tocar no telefone da reserva abre o WhatsApp com a mensagem de confirmação pronta, se ligado.
**Spec:** docs/superpowers/specs/2026-12-26-confirmacao-reserva-whatsapp-design.md

## Global Constraints
- Textos em pt-BR, neutros, sem "vocês".
- Configuração no documento `general-configs` (igual para todas as contas).
- Horário de Brasília (`America/Sao_Paulo`) para saudação e "hoje/amanhã".

## Review Focus
- Telefone com/sem 55, com máscara, internacional → link `wa.me` correto.
- Variável desconhecida (`{xyz}`) fica como está, sem sumir.
- 1 pessoa / 1 criança / 0 crianças → singular e "nenhuma criança".
- Nome todo em maiúsculas ou minúsculas → primeiro nome com inicial maiúscula.
- Reserva cancelada → conversa sem texto.

### Task 1: módulo `src/utils/reserveWhatsapp.ts` + testes
- `RESERVE_WHATSAPP_DEFAULT: string`, `RESERVE_WHATSAPP_VARIABLES: {token, description}[]`
- `greetingSP(now: Date): "bom dia" | "boa tarde" | "boa noite"` (5–11 dia, 12–17 tarde, resto noite)
- `whenLabel(dateKey: string, today: string): string` → "hoje" | "amanhã" | "sábado, 12/10"
- `fillReserveWhatsapp(template: string, reserve: ReserveMessageData, now?: Date): string`
- `whatsappNumber(raw: string): string` (só dígitos; 10–11 dígitos ganham 55)
- `reserveWhatsappUrl(phone: string, text?: string): string`
- Teste: `src/utils/reserveWhatsapp.test.ts`, `npx vitest run src/utils/reserveWhatsapp.test.ts`.

### Task 2: configuração
- `types.ts`: `reserveWhatsappEnabled?`, `reserveWhatsappMessage?`.
- `reserve-settings.tsx`: painel `ReserveWhatsappSettings` (id `whatsapp-confirmacao`) no bloco novo "Contato".

### Task 3: Minhas reservas
- Assina `GeneralConfigsRepository.subscribe`; nos dois lugares do telefone usa `reserveWhatsappUrl` com o texto quando ligado e a reserva não está cancelada.

### Task 4: Ajuda
- `reservas.ts` → "contato-cliente-reserva"; `configuracoes.ts` → guia novo "mensagem-whatsapp-reserva".

Verificação final: `npx vitest run`, `npx tsc --noEmit`, `npx eslint` nos arquivos tocados.
