// Todos os e-mails automáticos do site, por categoria (Configurações →
// E-mails), e a chave que pausa cada um. Sem Firebase nem React de propósito:
// usado pela tela do admin e pelo servidor que envia.

import { EMAIL_TEMPLATE_COLLECTION, type EmailTemplateId } from "./emailTemplates";

/** O e-mail de reserva do cliente (editor próprio) mais os de texto editável. */
export type EmailKind = "reserve-client" | EmailTemplateId;

/** Documento com os e-mails pausados: `email-templates/switches`. */
export const EMAIL_SWITCHES = { collection: EMAIL_TEMPLATE_COLLECTION, doc: "switches" } as const;

export type EmailSwitches = {
  /** E-mails pausados: não saem até serem ligados de novo. */
  off?: Partial<Record<EmailKind, boolean>>;
};

export interface EmailEntry {
  kind: EmailKind;
  title: string;
  description: string;
  /** Quem recebe. */
  to: "cliente" | "equipe";
  /** Aviso ao pausar (o que deixa de funcionar). */
  pauseWarning?: string;
}

export interface EmailCategory {
  id: "reservas" | "aluguel" | "conta";
  title: string;
  description: string;
  entries: EmailEntry[];
}

export const EMAIL_CATEGORIES: EmailCategory[] = [
  {
    id: "reservas",
    title: "Reservas de mesa",
    description: "Saem a cada reserva feita no site ou criada no admin, e quando ela é cancelada.",
    entries: [
      {
        kind: "reserve-client",
        title: "Confirmação da reserva",
        description: "O cliente recebe o código, a data, o horário e o endereço. Editor completo: imagens, textos, aviso e assinatura.",
        to: "cliente",
      },
      {
        kind: "reserve-staff",
        title: "Aviso de nova reserva",
        description: "Vai para os e-mails da equipe (Configurações → Geral) com os dados da reserva e um botão para abrir as reservas.",
        to: "equipe",
      },
      {
        kind: "reserve-canceled",
        title: "Reserva cancelada",
        description:
          "O cliente recebe a data, o horário e o motivo (quando informado), com um botão para reservar de novo. Em Editar fica quando enviar: cancelamento pelo cliente, pela equipe ou os dois.",
        to: "cliente",
      },
    ],
  },
  {
    id: "aluguel",
    title: "Aluguel de jogos",
    description: "Pedidos, pagamentos e reembolsos do aluguel.",
    entries: [
      {
        kind: "rental-order",
        title: "Confirmação do aluguel",
        description: "O cliente recebe o código, os jogos, as datas, o pagamento e o endereço.",
        to: "cliente",
        pauseWarning: "O cliente fica sem o código do pedido por e-mail (ele continua em Minha conta).",
      },
      {
        kind: "rental-refund",
        title: "Reembolso do aluguel",
        description: "O cliente recebe quanto foi devolvido, o motivo e o prazo.",
        to: "cliente",
      },
      {
        kind: "rental-staff-paid",
        title: "Aluguel pago",
        description: "A equipe recebe todos os detalhes quando um pagamento online é aprovado.",
        to: "equipe",
      },
      {
        kind: "rental-staff-refund",
        title: "Reembolso feito",
        description: "A equipe recebe os detalhes de cada valor devolvido de um aluguel pago online.",
        to: "equipe",
      },
    ],
  },
  {
    id: "conta",
    title: "Contas",
    description: "Contas de cliente do aluguel e de administrador.",
    entries: [
      {
        kind: "account-verify",
        title: "Confirmação de e-mail",
        description: "Link para confirmar o e-mail de uma conta nova.",
        to: "cliente",
        pauseWarning: "Ninguém consegue confirmar o e-mail de uma conta nova enquanto estiver pausado.",
      },
      {
        kind: "account-reset",
        title: "Redefinição de senha",
        description: "Link do “Esqueci minha senha”, que vale por 1 hora.",
        to: "cliente",
        pauseWarning: "Ninguém consegue trocar a senha pelo “Esqueci minha senha” enquanto estiver pausado.",
      },
    ],
  },
];

/** O e-mail está pausado? Sem configuração (ou ilegível), nada está. */
export const isEmailPaused = (switches: EmailSwitches | null | undefined, kind: EmailKind): boolean =>
  switches?.off?.[kind] === true;
