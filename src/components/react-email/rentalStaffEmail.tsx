import { Body, Button, Container, Head, Heading, Html, Preview, Section, Text } from "@react-email/components";
import type { CSSProperties, ReactNode } from "react";
import { formatBRL } from "@/rental/money";
import { fillTemplate, gamesPhrase, mergeTemplate, type TemplateValues } from "@/utils/emailTemplates";
import { emailRich } from "./emailRich";

export type StaffEmailItem = {
  gameName: string;
  /** "Cópia 1". */
  unitLabel?: string;
  /** Datas já formatadas (dd/mm/aaaa). */
  startDate: string;
  dueDate: string;
  days?: number;
  /** Centavos (jogo + vídeos + dias a mais). */
  price: number;
  videoPrice?: number;
  /** "+5 dias combinados no balcão (R$ 25,00)". */
  extra?: string;
  /** Situação atual do aluguel ("Reservado", "Cancelado"...). */
  status?: string;
};

export type RentalStaffEmailProps = {
  kind: "paid" | "refund";
  code: string;
  isTest?: boolean;
  customer: { name: string; email?: string; phone?: string; cpf?: string };
  /** "Site" ou "Balcão (criado por Ana)". */
  origin: string;
  /** Quando o pedido foi feito (já formatado). */
  createdAt?: string;
  items: StaffEmailItem[];
  /** Centavos. */
  total: number;
  payment: {
    /** "Pix", "Cartão"... */
    method: string;
    /** "Página do Mercado Pago" ou "Pix direto (QR no balcão)". */
    channel?: string;
    paymentId?: string;
    paidAt?: string;
    /** Tarifa de venda (centavos). */
    fee?: number;
    /** Antecipação do cartão recebido na hora (centavos). */
    advanceFee?: number;
    net?: number;
  };
  refund?: {
    /** Devolvido agora (centavos). */
    amount: number;
    reason: string;
    /** Total já devolvido do pedido, contando este (centavos). */
    refundedTotal: number;
    /** Ainda dá para devolver (centavos). */
    remaining: number;
  };
  adminUrl: string;
  /** Textos editados em Configurações → E-mails; ausente = o padrão. */
  copy?: TemplateValues;
};

const templateId = (kind: RentalStaffEmailProps["kind"]) => (kind === "paid" ? "rental-staff-paid" : "rental-staff-refund");

/** Valores das variáveis do e-mail da equipe (assunto e textos). */
export function rentalStaffValues(p: Pick<RentalStaffEmailProps, "kind" | "code" | "customer" | "items" | "total" | "payment" | "refund">): TemplateValues {
  return {
    nome: p.customer.name,
    codigo: p.code,
    valor: formatBRL(p.kind === "refund" && p.refund ? p.refund.amount : p.total),
    jogos: gamesPhrase(p.items.length),
    quantidade: String(p.items.length),
    pagamento: p.payment.method,
    devolvido: formatBRL(p.refund?.refundedTotal ?? 0),
    motivo: p.refund?.reason ?? "",
  };
}

// Mesma paleta clara dos outros e-mails do aluguel.
const color = {
  text: "#1f1d1a",
  body: "#3a3631",
  muted: "#6f6a60",
  gold: "#8a6a14",
  goldSoft: "#fbf5e4",
  goldBorder: "#dcc58a",
  line: "#ece6d8",
  green: "#1f7a4d",
  red: "#a33a2b",
};

const main: CSSProperties = {
  backgroundColor: "#f4f1ea",
  fontFamily: '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Oxygen-Sans,Ubuntu,Cantarell,"Helvetica Neue",sans-serif',
  padding: "24px 0",
};
const card: CSSProperties = { backgroundColor: "#ffffff", border: `1px solid ${color.line}`, borderRadius: "14px", overflow: "hidden" };
const brand: CSSProperties = {
  margin: "0",
  padding: "18px 28px",
  backgroundColor: color.goldSoft,
  borderBottom: `1px solid ${color.goldBorder}`,
  textAlign: "center",
  fontSize: "13px",
  fontWeight: 700,
  letterSpacing: "4px",
  textTransform: "uppercase",
  color: color.gold,
};
const testBand: CSSProperties = {
  margin: "0",
  padding: "8px 28px",
  backgroundColor: "#fff1d6",
  borderBottom: `1px solid ${color.goldBorder}`,
  textAlign: "center",
  fontSize: "12px",
  fontWeight: 700,
  color: color.gold,
};
const contentBox: CSSProperties = { padding: "24px 28px 28px" };
const heading: CSSProperties = { margin: "0 0 8px", fontSize: "22px", lineHeight: "1.3", color: color.text };
const lead: CSSProperties = { margin: "0 0 20px", fontSize: "15px", lineHeight: "1.6", color: color.body };
const amountBox: CSSProperties = {
  backgroundColor: color.goldSoft,
  border: `1.5px dashed ${color.goldBorder}`,
  borderRadius: "12px",
  padding: "14px 16px",
  textAlign: "center",
};
const amountLabel: CSSProperties = {
  margin: "0",
  fontSize: "11px",
  fontWeight: 700,
  letterSpacing: "2px",
  textTransform: "uppercase",
  color: color.gold,
};
const sectionTitle: CSSProperties = {
  margin: "22px 0 6px",
  fontSize: "11px",
  fontWeight: 700,
  letterSpacing: "2px",
  textTransform: "uppercase",
  color: color.gold,
};
const table: CSSProperties = { width: "100%", borderCollapse: "collapse" };
const keyCell: CSSProperties = {
  padding: "6px 10px 6px 0",
  borderTop: `1px solid ${color.line}`,
  fontSize: "13px",
  color: color.muted,
  verticalAlign: "top",
  whiteSpace: "nowrap",
  width: "38%",
};
const valueCell: CSSProperties = {
  padding: "6px 0",
  borderTop: `1px solid ${color.line}`,
  fontSize: "13px",
  color: color.text,
  verticalAlign: "top",
  textAlign: "right",
  wordBreak: "break-word",
};
const itemBox: CSSProperties = { padding: "10px 0", borderTop: `1px solid ${color.line}` };
const itemName: CSSProperties = { margin: "0", fontSize: "14px", fontWeight: 700, color: color.text };
const itemLine: CSSProperties = { margin: "2px 0 0", fontSize: "12px", lineHeight: "1.5", color: color.muted };
const button: CSSProperties = {
  display: "inline-block",
  marginTop: "24px",
  padding: "12px 22px",
  borderRadius: "10px",
  backgroundColor: color.gold,
  color: "#ffffff",
  fontSize: "14px",
  fontWeight: 700,
  textDecoration: "none",
};
const footer: CSSProperties = { margin: "18px 0 0", fontSize: "12px", lineHeight: "1.5", color: color.muted };

function Rows({ rows }: { rows: [string, ReactNode | undefined][] }) {
  const shown = rows.filter(([, value]) => value !== undefined && value !== "");
  return (
    <table style={table} cellPadding={0} cellSpacing={0} role="presentation">
      <tbody>
        {shown.map(([key, value]) => (
          <tr key={key}>
            <td style={keyCell}>{key}</td>
            <td style={valueCell}>{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const mailLink = (email: string) => (
  <a href={`mailto:${email}`} style={{ color: color.gold }}>
    {email}
  </a>
);
const phoneLink = (phone: string) => {
  const digits = phone.replace(/\D/g, "");
  const wa = digits.length >= 10 ? `https://wa.me/${digits.startsWith("55") ? digits : `55${digits}`}` : null;
  return wa ? (
    <a href={wa} style={{ color: color.gold }}>
      {phone}
    </a>
  ) : (
    phone
  );
};

/**
 * Aviso para a equipe: pagamento online aprovado ou valor devolvido, com o
 * cliente, os jogos, as datas, os valores e o pagamento.
 */
export const RentalStaffEmail = (props: RentalStaffEmailProps) => {
  const { kind, code, isTest, customer, origin, createdAt, items, total, payment, refund, adminUrl, copy } = props;
  const c = mergeTemplate(templateId(kind), copy);
  const fill = (text: string) => fillTemplate(text, rentalStaffValues(props));
  const amount = kind === "refund" && refund ? refund.amount : total;

  return (
    <Html lang="pt-BR">
      <Head />
      <Preview>{fill(c.previewText)}</Preview>
      <Body style={main}>
        <Container>
          <Section style={card}>
            <Text style={brand}>Carcassonne Pub · Aluguel</Text>
            {isTest && <Text style={testBand}>Pedido de teste (jogo de teste): fora das estatísticas</Text>}
            <Section style={contentBox}>
              <Heading style={heading}>{fill(c.heading)}</Heading>
              <Text style={lead}>{emailRich(fill(c.intro))}</Text>

              <Section style={amountBox}>
                <Text style={amountLabel}>{kind === "refund" ? "Devolvido agora" : "Valor pago"}</Text>
                <Text
                  style={{ margin: "6px 0 2px", fontSize: "28px", fontWeight: 700, color: kind === "refund" ? color.red : color.green }}
                >
                  {kind === "refund" ? "− " : ""}
                  {formatBRL(amount)}
                </Text>
                <Text style={{ margin: "0", fontSize: "12px", color: color.muted }}>Pedido {code}</Text>
              </Section>

              {kind === "refund" && refund && (
                <>
                  <Text style={sectionTitle}>Reembolso</Text>
                  <Rows
                    rows={[
                      ["Motivo", refund.reason],
                      ["Total já devolvido", formatBRL(refund.refundedTotal)],
                      ["Ainda pode devolver", formatBRL(refund.remaining)],
                    ]}
                  />
                </>
              )}

              <Text style={sectionTitle}>Cliente</Text>
              <Rows
                rows={[
                  ["Nome", customer.name],
                  ["E-mail", customer.email ? mailLink(customer.email) : "sem e-mail"],
                  ["WhatsApp", customer.phone ? phoneLink(customer.phone) : undefined],
                  ["CPF", customer.cpf],
                ]}
              />

              <Text style={sectionTitle}>
                {items.length === 1 ? "Jogo" : `Jogos (${items.length})`}
              </Text>
              {items.map((item, i) => (
                <Section key={`${item.gameName}-${i}`} style={itemBox}>
                  <table style={table} cellPadding={0} cellSpacing={0} role="presentation">
                    <tbody>
                      <tr>
                        <td style={{ verticalAlign: "top" }}>
                          <Text style={itemName}>
                            {item.gameName}
                            {item.unitLabel ? <span style={{ fontWeight: 400, color: color.muted }}> · {item.unitLabel}</span> : null}
                          </Text>
                          <Text style={itemLine}>
                            Retirada {item.startDate} · devolução {item.dueDate}
                            {item.days ? ` (${item.days} ${item.days === 1 ? "dia" : "dias"})` : ""}
                          </Text>
                          {item.extra && <Text style={itemLine}>{item.extra}</Text>}
                          {item.videoPrice ? <Text style={itemLine}>Inclui os vídeos de como jogar ({formatBRL(item.videoPrice)})</Text> : null}
                          {item.status && <Text style={itemLine}>Situação: {item.status}</Text>}
                        </td>
                        <td style={{ verticalAlign: "top", textAlign: "right", fontSize: "14px", fontWeight: 700, color: color.text, whiteSpace: "nowrap" }}>
                          {formatBRL(item.price)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </Section>
              ))}
              <Rows rows={[["Total do pedido", <strong key="t">{formatBRL(total)}</strong>]]} />

              <Text style={sectionTitle}>Pagamento</Text>
              <Rows
                rows={[
                  ["Forma", payment.method],
                  ["Como pagou", payment.channel],
                  ["Pago em", payment.paidAt],
                  ["Tarifa de venda (Mercado Pago)", payment.fee !== undefined ? formatBRL(payment.fee) : undefined],
                  [
                    "Antecipação (cartão recebido na hora)",
                    payment.advanceFee ? formatBRL(payment.advanceFee) : undefined,
                  ],
                  ["Líquido para o pub", payment.net !== undefined ? formatBRL(payment.net) : undefined],
                  ["ID no Mercado Pago", payment.paymentId],
                ]}
              />

              <Text style={sectionTitle}>Pedido</Text>
              <Rows
                rows={[
                  ["Código", code],
                  ["Feito pelo", origin],
                  ["Feito em", createdAt],
                ]}
              />

              <Button href={adminUrl} style={button}>
                {fill(c.buttonLabel)}
              </Button>
              <Text style={footer}>Enviado automaticamente pelo sistema de aluguel do Carcassonne Pub.</Text>
            </Section>
          </Section>
        </Container>
      </Body>
    </Html>
  );
};
