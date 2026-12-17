import {
  Body,
  Button,
  Column,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Row,
  Section,
  Text,
} from "@react-email/components";
import { Fragment, type CSSProperties, type ReactNode } from "react";
import { ReservationEmailConfigType } from "@/types";
import {
  DEFAULT_RESERVATION_EMAIL,
  fillEmailTokens,
  formatWeekday,
  mergeReservationEmailConfig,
} from "@/utils/reservationEmail";
import { EMAIL_TEMPLATES, fillTemplate, type TemplateValues } from "@/utils/emailTemplates";

interface ReservationProps {
  name: string;
  code: string;
  bookingDate: { day: string; month: string; year: string };
  time: string;
  adults: number;
  childs: number;
  email?: string;
  phone?: string;
  observation?: string;
  /** Conteúdo editado no admin; sem isso usa o conteúdo padrão. */
  config?: Partial<ReservationEmailConfigType> | null;
}

const main = {
  backgroundColor: "#fff",
  fontFamily:
    '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Oxygen-Sans,Ubuntu,Cantarell,"Helvetica Neue",sans-serif',
};

const image = {
  maxWidth: "100%",
};

// ── E-mail do cliente ────────────────────────────────────────────────────────

// Fixo de propósito (não editável no admin): mudar esse link quebraria o
// cancelamento.
const CANCEL_URL = "https://www.carcassonnepub.com.br/cancelreserve";

// Layout claro de propósito: fundo escuro é invertido de forma imprevisível
// pelo "modo escuro" de vários clientes de e-mail (Gmail, Outlook).
const color = {
  text: "#1f1d1a",
  body: "#3a3631",
  muted: "#6f6a60",
  gold: "#8a6a14",
  goldSoft: "#fbf5e4",
  goldBorder: "#dcc58a",
  line: "#ece6d8",
  surface: "#faf8f3",
};

const clientMain: CSSProperties = {
  backgroundColor: "#f4f1ea",
  fontFamily: main.fontFamily,
  padding: "24px 0",
};
const clientCard: CSSProperties = {
  backgroundColor: "#ffffff",
  border: `1px solid ${color.line}`,
  borderRadius: "14px",
  overflow: "hidden",
};
// Banner e rodapé ficam dentro do card, formando o topo e a base dele. O
// arredondamento vai na própria imagem (13px = 14px do card menos 1px de
// borda) porque nem todo cliente de e-mail respeita o overflow do card.
const bannerImage: CSSProperties = { ...image, borderRadius: "13px 13px 0 0" };
const footerImage: CSSProperties = { ...image, borderRadius: "0 0 13px 13px" };
const clientContent: CSSProperties = { padding: "28px 32px 32px" };
const clientHeading: CSSProperties = {
  margin: "0 0 10px",
  fontSize: "24px",
  lineHeight: "1.3",
  color: color.text,
};
const lead: CSSProperties = {
  margin: "0 0 24px",
  fontSize: "16px",
  lineHeight: "1.6",
  color: color.body,
};
const codeBox: CSSProperties = {
  backgroundColor: color.goldSoft,
  border: `1.5px dashed ${color.goldBorder}`,
  borderRadius: "12px",
  padding: "18px 16px",
  textAlign: "center",
};
const codeLabel: CSSProperties = {
  margin: "0",
  fontSize: "11px",
  fontWeight: 700,
  letterSpacing: "2px",
  textTransform: "uppercase",
  color: color.gold,
};
// Código sozinho, sem "#" nem pontuação em volta: assim o "tocar e segurar"
// do celular seleciona exatamente o código. Clientes de e-mail não rodam
// JavaScript, então um botão de copiar de verdade não é possível.
const codeValue: CSSProperties = {
  margin: "8px 0 6px",
  fontFamily:
    "'SFMono-Regular', Menlo, Consolas, 'Liberation Mono', 'Courier New', monospace",
  fontSize: "30px",
  fontWeight: 700,
  letterSpacing: "6px",
  color: color.text,
  userSelect: "all",
  WebkitUserSelect: "all",
};
const codeHint: CSSProperties = {
  margin: "0",
  fontSize: "12px",
  lineHeight: "1.5",
  color: color.muted,
};
const detailsBox: CSSProperties = {
  marginTop: "20px",
  backgroundColor: color.surface,
  border: `1px solid ${color.line}`,
  borderRadius: "12px",
  padding: "4px 18px",
};
const detailRow: CSSProperties = { borderBottom: `1px solid ${color.line}` };
const detailLabel: CSSProperties = {
  padding: "12px 0",
  fontSize: "14px",
  color: color.muted,
  width: "38%",
};
const detailValue: CSSProperties = {
  padding: "12px 0",
  fontSize: "15px",
  fontWeight: 600,
  color: color.text,
  textAlign: "right",
};
// Observação é texto livre (pode ser longo), então fica em linha inteira,
// com o rótulo em cima, em vez de rótulo/valor lado a lado.
const observationCell: CSSProperties = { padding: "12px 0" };
const observationLabel: CSSProperties = {
  margin: "0 0 4px",
  fontSize: "14px",
  lineHeight: "1.5",
  color: color.muted,
};
const observationValue: CSSProperties = {
  margin: "0",
  fontSize: "15px",
  lineHeight: "1.5",
  color: color.text,
  wordBreak: "break-word",
};
const warningBox: CSSProperties = {
  marginTop: "20px",
  backgroundColor: "#fdf2f1",
  borderLeft: "4px solid #d9534f",
  borderRadius: "8px",
  padding: "12px 16px",
};
const warningText: CSSProperties = {
  margin: "0",
  fontSize: "14px",
  lineHeight: "1.5",
  color: "#8f2b25",
};
const addressText: CSSProperties = {
  margin: "18px 0 0",
  fontSize: "13px",
  lineHeight: "1.5",
  color: color.muted,
  textAlign: "center",
};
const divider: CSSProperties = {
  border: "none",
  borderTop: `1px solid ${color.line}`,
  margin: "28px 0 24px",
};
const cancelTitle: CSSProperties = {
  margin: "0 0 4px",
  fontSize: "16px",
  fontWeight: 700,
  color: color.text,
  textAlign: "center",
};
const cancelText: CSSProperties = {
  margin: "0 0 16px",
  fontSize: "14px",
  lineHeight: "1.6",
  color: color.muted,
  textAlign: "center",
};
// Botão discreto de propósito: cancelar é a ação secundária desse e-mail.
const cancelButton: CSSProperties = {
  backgroundColor: "#ffffff",
  border: "1px solid #d6cfbf",
  borderRadius: "8px",
  padding: "11px 22px",
  fontSize: "14px",
  fontWeight: 600,
  color: color.body,
  textDecoration: "none",
};
const fallbackLink: CSSProperties = {
  margin: "12px 0 0",
  fontSize: "12px",
  color: color.muted,
  textAlign: "center",
};
const signOff: CSSProperties = {
  margin: "28px 0 0",
  fontSize: "15px",
  lineHeight: "1.6",
  color: color.body,
};

// Formatação mínima permitida nos textos editados no admin: "**texto**" vira
// negrito e cada quebra de linha vira <br />. Todo o resto é texto puro (o
// React escapa), então não há como injetar HTML pelo editor.
function richText(text: string): ReactNode[] {
  return text.split("\n").flatMap((line, lineIndex) => {
    const parts = line
      .split(/(\*\*[^*]+\*\*)/g)
      .filter((part) => part !== "")
      .map((part, i) =>
        /^\*\*[^*]+\*\*$/.test(part) ? (
          <strong key={`${lineIndex}-${i}`}>{part.slice(2, -2)}</strong>
        ) : (
          <Fragment key={`${lineIndex}-${i}`}>{part}</Fragment>
        ),
      );
    return lineIndex === 0 ? parts : [<br key={`br-${lineIndex}`} />, ...parts];
  });
}

// Texto digitado pelo cliente: só as quebras de linha são respeitadas, sem
// nenhuma formatação.
function plainText(text: string): ReactNode[] {
  return text
    .split("\n")
    .flatMap((line, i) => (i === 0 ? [line] : [<br key={i} />, line]));
}

export const ClientReservationEmail = ({
  name,
  code,
  bookingDate,
  time,
  adults,
  childs,
  observation,
  config,
}: ReservationProps) => {
  const c = mergeReservationEmailConfig(config);
  const data = { name, code, bookingDate, time, adults, childs };
  const fill = (text: string) => fillEmailTokens(text, data);
  const people = adults + childs;
  const note = observation?.trim();

  return (
    <Html lang="pt-BR">
      <Head />
      {c.previewText.trim() && <Preview>{fill(c.previewText)}</Preview>}
      <Body style={clientMain}>
        <Container>
          <Section style={clientCard}>
            {c.bannerUrl && (
              <Img
                style={bannerImage}
                width={620}
                src={c.bannerUrl}
                alt="Carcassonne Pub"
              />
            )}

            <Section style={clientContent}>
              {c.heading.trim() && (
                <Heading style={clientHeading}>{fill(c.heading)}</Heading>
              )}
              {c.intro.trim() && (
                <Text style={lead}>{richText(fill(c.intro))}</Text>
              )}

              <Section style={codeBox}>
                {c.codeLabel.trim() && (
                  <Text style={codeLabel}>{fill(c.codeLabel)}</Text>
                )}
                <Text style={codeValue}>{code}</Text>
                {c.codeHint.trim() && (
                  <Text style={codeHint}>{richText(fill(c.codeHint))}</Text>
                )}
              </Section>

              <Section style={detailsBox}>
                <Row style={detailRow}>
                  <Column style={detailLabel}>🗓️ Data</Column>
                  <Column style={detailValue}>
                    {formatWeekday(bookingDate)}, {bookingDate.day}/
                    {bookingDate.month}/{bookingDate.year}
                  </Column>
                </Row>
                <Row style={detailRow}>
                  <Column style={detailLabel}>⏰ Horário</Column>
                  <Column style={detailValue}>{time}h</Column>
                </Row>
                <Row style={note ? detailRow : undefined}>
                  <Column style={detailLabel}>👥 Pessoas</Column>
                  <Column style={detailValue}>
                    {people} {people === 1 ? "pessoa" : "pessoas"}
                  </Column>
                </Row>
                {note && (
                  <Row>
                    <Column style={observationCell}>
                      <Text style={observationLabel}>📝 Observação</Text>
                      <Text style={observationValue}>{plainText(note)}</Text>
                    </Column>
                  </Row>
                )}
              </Section>

              {c.showWarning && c.warningText.trim() && (
                <Section style={warningBox}>
                  <Text style={warningText}>
                    {richText(fill(c.warningText))}
                  </Text>
                </Section>
              )}

              {c.showAddress && c.addressText.trim() && (
                <Text style={addressText}>{richText(fill(c.addressText))}</Text>
              )}

              <Hr style={divider} />

              {c.cancelTitle.trim() && (
                <Text style={cancelTitle}>{fill(c.cancelTitle)}</Text>
              )}
              {c.cancelText.trim() && (
                <Text style={cancelText}>{richText(fill(c.cancelText))}</Text>
              )}
              <Section style={{ textAlign: "center" }}>
                <Button href={CANCEL_URL} style={cancelButton}>
                  {fill(c.cancelButtonLabel).trim() ||
                    DEFAULT_RESERVATION_EMAIL.cancelButtonLabel}
                </Button>
              </Section>
              <Text style={fallbackLink}>
                Se o botão não funcionar, acesse{" "}
                <Link href={CANCEL_URL} style={{ color: color.gold }}>
                  carcassonnepub.com.br/cancelreserve
                </Link>
              </Text>

              {c.signOff.trim() && (
                <Text style={signOff}>{richText(fill(c.signOff))}</Text>
              )}
            </Section>

            {c.footerImageUrl && (
              <Img
                style={footerImage}
                width={620}
                src={c.footerImageUrl}
                alt=""
              />
            )}
          </Section>
        </Container>
      </Body>
    </Html>
  );
};

// ── Aviso de nova reserva (equipe) ────────────────────────────────────────────
// Mesmo visual do e-mail do cliente (banner e rodapé do editor de reserva);
// textos em Configurações → E-mails → "Aviso de nova reserva (equipe)".

const adminButton: CSSProperties = {
  backgroundColor: color.gold,
  borderRadius: "8px",
  padding: "12px 24px",
  fontSize: "14px",
  fontWeight: 700,
  color: "#ffffff",
  textDecoration: "none",
};
const contactLink: CSSProperties = { color: color.gold, textDecoration: "none", fontWeight: 600 };
const footerNote: CSSProperties = {
  margin: "24px 0 0",
  fontSize: "12px",
  lineHeight: "1.5",
  color: color.muted,
  textAlign: "center",
};

/** Valores das variáveis do aviso da equipe ({nome}, {data}, {pessoas}…). */
export function staffReservationValues(props: Pick<ReservationProps, "name" | "code" | "bookingDate" | "time" | "adults" | "childs" | "email" | "phone">): TemplateValues {
  const people = props.adults + props.childs;
  const { day, month, year } = props.bookingDate;
  return {
    nome: props.name,
    codigo: props.code,
    // Minúscula: a variável entra no meio de frases ("em sábado, 06/12/2026")
    data: `${formatWeekday(props.bookingDate).toLowerCase()}, ${day}/${month}/${year}`,
    horario: `${props.time}h`,
    pessoas: `${people} ${people === 1 ? "pessoa" : "pessoas"}`,
    telefone: props.phone ?? "",
    email: props.email ?? "",
  };
}

/** WhatsApp do cliente: link wa.me com o número (55 + DDD + número). */
function whatsappUrl(phone?: string): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  return `https://wa.me/${digits.startsWith("55") ? digits : `55${digits}`}`;
}

export const StaffReservationEmail = ({
  name,
  code,
  bookingDate,
  time,
  adults,
  childs,
  email,
  phone,
  observation,
  config,
  copy,
  adminUrl = "https://www.carcassonnepub.com.br/myreserves",
}: ReservationProps & {
  /** Textos editados (Configurações → E-mails); sem isso, o padrão. */
  copy?: TemplateValues;
  /** Página de reservas do admin (botão). */
  adminUrl?: string;
}) => {
  const images = mergeReservationEmailConfig(config);
  const t = { ...EMAIL_TEMPLATES["reserve-staff"].defaults, ...copy };
  const values = staffReservationValues({ name, code, bookingDate, time, adults, childs, email, phone });
  const fill = (text: string) => fillTemplate(text, values);
  const people = adults + childs;
  const note = observation?.trim();
  const wa = whatsappUrl(phone);

  return (
    <Html lang="pt-BR">
      <Head />
      {t.previewText.trim() && <Preview>{fill(t.previewText)}</Preview>}
      <Body style={clientMain}>
        <Container>
          <Section style={clientCard}>
            {images.bannerUrl && <Img style={bannerImage} width={620} src={images.bannerUrl} alt="Carcassonne Pub" />}

            <Section style={clientContent}>
              {t.heading.trim() && <Heading style={clientHeading}>{fill(t.heading)}</Heading>}
              {t.intro.trim() && <Text style={lead}>{richText(fill(t.intro))}</Text>}

              <Section style={codeBox}>
                {t.codeLabel.trim() && <Text style={codeLabel}>{fill(t.codeLabel)}</Text>}
                <Text style={codeValue}>{code}</Text>
              </Section>

              <Section style={detailsBox}>
                <Row style={detailRow}>
                  <Column style={detailLabel}>🗓️ Data</Column>
                  <Column style={detailValue}>
                    {formatWeekday(bookingDate)}, {bookingDate.day}/{bookingDate.month}/{bookingDate.year}
                  </Column>
                </Row>
                <Row style={detailRow}>
                  <Column style={detailLabel}>⏰ Horário</Column>
                  <Column style={detailValue}>{time}h</Column>
                </Row>
                <Row style={detailRow}>
                  <Column style={detailLabel}>👥 Pessoas</Column>
                  <Column style={detailValue}>
                    {people} {people === 1 ? "pessoa" : "pessoas"}
                  </Column>
                </Row>
                <Row style={detailRow}>
                  <Column style={detailLabel}>🙋 Cliente</Column>
                  <Column style={detailValue}>{name}</Column>
                </Row>
                {phone && (
                  <Row style={email || note ? detailRow : undefined}>
                    <Column style={detailLabel}>📱 WhatsApp</Column>
                    <Column style={detailValue}>
                      {wa ? (
                        <Link href={wa} style={contactLink}>
                          {phone}
                        </Link>
                      ) : (
                        phone
                      )}
                    </Column>
                  </Row>
                )}
                {email && (
                  <Row style={note ? detailRow : undefined}>
                    <Column style={detailLabel}>✉️ E-mail</Column>
                    <Column style={detailValue}>
                      <Link href={`mailto:${email}`} style={contactLink}>
                        {email}
                      </Link>
                    </Column>
                  </Row>
                )}
                {note && (
                  <Row>
                    <Column style={observationCell}>
                      <Text style={observationLabel}>📝 Observação do cliente</Text>
                      <Text style={observationValue}>{plainText(note)}</Text>
                    </Column>
                  </Row>
                )}
              </Section>

              <Section style={{ textAlign: "center", marginTop: "24px" }}>
                <Button href={adminUrl} style={adminButton}>
                  {fill(t.buttonLabel).trim() || EMAIL_TEMPLATES["reserve-staff"].defaults.buttonLabel}
                </Button>
              </Section>

              {t.footerNote.trim() && <Text style={footerNote}>{richText(fill(t.footerNote))}</Text>}
            </Section>

            {images.footerImageUrl && <Img style={footerImage} width={620} src={images.footerImageUrl} alt="" />}
          </Section>
        </Container>
      </Body>
    </Html>
  );
};

// ── Reserva cancelada (cliente) ───────────────────────────────────────────────
// Mesmo visual do e-mail de reserva (banner e rodapé do editor de reserva);
// textos e quando enviar em Configurações → E-mails → "Reserva cancelada".

const canceledBadge: CSSProperties = {
  display: "inline-block",
  margin: "0 0 14px",
  padding: "4px 10px",
  borderRadius: "999px",
  backgroundColor: "#fdf2f1",
  border: "1px solid #f0c9c6",
  fontSize: "11px",
  fontWeight: 700,
  letterSpacing: "1.5px",
  textTransform: "uppercase",
  color: "#a3332c",
};
const canceledValue: CSSProperties = { ...detailValue, color: color.muted, textDecoration: "line-through" };
const reasonBox: CSSProperties = {
  marginTop: "20px",
  backgroundColor: color.surface,
  borderLeft: `4px solid ${color.goldBorder}`,
  borderRadius: "8px",
  padding: "12px 16px",
};
const rebookText: CSSProperties = { ...cancelText, margin: "0 0 16px" };

export interface ReserveCanceledEmailProps {
  name: string;
  code: string;
  bookingDate: { day: string; month: string; year: string };
  time: string;
  adults: number;
  childs: number;
  /** Quem cancelou: muda o texto de abertura. */
  canceledBy: "user" | "admin";
  reason?: string;
  /** Banner e rodapé do e-mail de reserva; sem isso, o padrão. */
  config?: Partial<ReservationEmailConfigType> | null;
  /** Textos editados (Configurações → E-mails); sem isso, o padrão. */
  copy?: TemplateValues;
  /** Página de reservas do site (botão). */
  reserveUrl?: string;
}

/** Valores das variáveis do e-mail de reserva cancelada ({nome}, {data}, {motivo}…). */
export function canceledReservationValues(
  props: Pick<ReserveCanceledEmailProps, "name" | "code" | "bookingDate" | "time" | "adults" | "childs" | "reason">,
): TemplateValues {
  const { nome, codigo, data, horario, pessoas } = staffReservationValues(props);
  return { nome, codigo, data, horario, pessoas, motivo: props.reason?.trim() ?? "" };
}

export const ReserveCanceledEmail = ({
  name,
  code,
  bookingDate,
  time,
  adults,
  childs,
  canceledBy,
  reason,
  config,
  copy,
  reserveUrl = "https://www.carcassonnepub.com.br/reserve",
}: ReserveCanceledEmailProps) => {
  const images = mergeReservationEmailConfig(config);
  const defaults = EMAIL_TEMPLATES["reserve-canceled"].defaults;
  const t = { ...defaults, ...copy };
  const values = canceledReservationValues({ name, code, bookingDate, time, adults, childs, reason });
  const fill = (text: string) => fillTemplate(text, values);
  const people = adults + childs;
  const intro = canceledBy === "admin" ? t.introByStaff : t.intro;
  const why = reason?.trim();

  return (
    <Html lang="pt-BR">
      <Head />
      {t.previewText.trim() && <Preview>{fill(t.previewText)}</Preview>}
      <Body style={clientMain}>
        <Container>
          <Section style={clientCard}>
            {images.bannerUrl && <Img style={bannerImage} width={620} src={images.bannerUrl} alt="Carcassonne Pub" />}

            <Section style={clientContent}>
              <Text style={canceledBadge}>Cancelada</Text>
              {t.heading.trim() && <Heading style={clientHeading}>{fill(t.heading)}</Heading>}
              {intro.trim() && <Text style={lead}>{richText(fill(intro))}</Text>}

              <Section style={{ ...detailsBox, marginTop: 0 }}>
                <Row style={detailRow}>
                  <Column style={detailLabel}>🗓️ Data</Column>
                  <Column style={canceledValue}>
                    {formatWeekday(bookingDate)}, {bookingDate.day}/{bookingDate.month}/{bookingDate.year}
                  </Column>
                </Row>
                <Row style={detailRow}>
                  <Column style={detailLabel}>⏰ Horário</Column>
                  <Column style={canceledValue}>{time}h</Column>
                </Row>
                <Row style={detailRow}>
                  <Column style={detailLabel}>👥 Pessoas</Column>
                  <Column style={canceledValue}>
                    {people} {people === 1 ? "pessoa" : "pessoas"}
                  </Column>
                </Row>
                <Row>
                  <Column style={detailLabel}>🔖 Código</Column>
                  <Column style={canceledValue}>{code}</Column>
                </Row>
              </Section>

              {why && (
                <Section style={reasonBox}>
                  {t.reasonLabel.trim() && <Text style={observationLabel}>{fill(t.reasonLabel)}</Text>}
                  <Text style={observationValue}>{plainText(why)}</Text>
                </Section>
              )}

              <Hr style={divider} />

              {t.rebookText.trim() && <Text style={rebookText}>{richText(fill(t.rebookText))}</Text>}
              <Section style={{ textAlign: "center" }}>
                <Button href={reserveUrl} style={adminButton}>
                  {fill(t.buttonLabel).trim() || defaults.buttonLabel}
                </Button>
              </Section>

              {t.signOff.trim() && <Text style={signOff}>{richText(fill(t.signOff))}</Text>}
            </Section>

            {images.footerImageUrl && <Img style={footerImage} width={620} src={images.footerImageUrl} alt="" />}
          </Section>
        </Container>
      </Body>
    </Html>
  );
};
