import { Timestamp } from "firebase/firestore";

export interface User {
  id?: string;
  email: string;
  password: string;
}

/** Documento em /admins/{uid} — quem tem esse documento é administrador. */
export interface AdminType {
  id?: string; // = UID da conta no Firebase Auth
  /** "master": não pode ter o acesso removido nem a conta excluída por um admin normal (definido no banco). */
  role: "admin" | "master";
  email?: string;
  /** Nome que aparece em Usuários e sai na comanda (garçom). A própria pessoa ou um master troca. */
  name?: string;
  /** Foto (Minha conta): enviada pela própria pessoa ou escolhida do mural. */
  photoUrl?: string;
  /** "upload" = arquivo só desta conta (apagado ao trocar); "mural" = só aponta para a foto do mural. */
  photoSource?: "upload" | "mural";
  /** "Sair de todos os aparelhos" (ms): sessão aberta antes disso cai. Só o servidor grava. */
  sessionsRevokedAt?: number;
  /** Conquistas (lista em achievements/catalog). Só o servidor grava. */
  achievements?: import("@/lenda/core").Achievement[];
  /** Favoritos do Lançar (chaves de @/pedidos/favorites). A própria conta grava. */
  launchFavorites?: string[];
  /** Lançar: mostrar as comandas recentes no começo (Meus favoritos). Sem o campo = desligado. */
  launchRecents?: boolean;
  createdAt?: Timestamp;
  /**
   * Perfil de permissão (Usuários → Perfis de permissão). Sem perfil = acesso
   * total, como antes dos perfis. Master ignora o perfil e pode tudo.
   */
  profileId?: string | null;
}

/** Documento em /adminRequests/{uid} — conta criada no /signup aguardando aprovação. */
export interface AdminRequestType {
  id?: string; // = UID da conta no Firebase Auth
  email: string;
  createdAt?: Timestamp;
}

/** admin = acesso liberado · pending = pediu acesso e aguarda · none = conta comum */
export type AdminAccessStatus = "admin" | "pending" | "none";

export interface BoardgameType {
  id?: string;
  name: string;
  description: string;
  difficulty: string;
  minPlayers: number;
  maxPlayers: number;
  playTime: number;
  featured: boolean;
  isVisible: boolean;
  image: string;
  types: string[];
  isForSale: boolean;
  value?: string;
}

export interface MenuItemType {
  id?: string;
  name: string;
  description: string;
  value: string;
  type: string;
  subtype?: string;
  observation?: string[];
  sideDish?: string[];
  image?: string;
  isVegan: boolean;
  isFocus: boolean;
  isVisible: boolean;
  /** Dados de venda (código, preço, setor): só a página Pedidos grava. */
  sale?: unknown;
}

export interface ComboType {
  id?: string;
  name: string;
  description: string;
  value: string;
  /** Dados de venda (código, preço, partes): só a página Pedidos grava. */
  sale?: unknown;
}

export interface InfoType {
  id?: string;
  name: string;
  description: string;
  values: string[];
  orderPriority?: number;
}

export interface DescriptionTypeProps {
  id?: string;
  type: string;
  description: string;
}

export interface GeneralConfigsType {
  _id?: string;
  clickEffect: boolean;
  followCursor: boolean;
  canvasCursor: boolean;
  maxCapacityInDay: number;
  maxCapacityInReserve: number;
  enabledTimes: string[];
  disabledDays: number[];
  maxMonthsInAdvance: number;
  hoursToCloseReserve: number;
  isMusicRecommendationEnable: boolean;
  isPersonCheckEnabled: boolean;
  /** Dias fechados (Configurações → Geral): reservas e, com scope "all" (ou sem scope), aluguel e selo "Aberto agora". */
  blockedDates: BlockedDate[];
  /** Dias abertos extras (Configurações → Geral): abrem uma data que o dia da semana deixaria fechada. */
  openDates?: OpenDate[];
  specialDates: { date: string; description?: string }[]; // date as "YYYY-MM-DD"
  /** Mostra no calendário de reservas quantos lugares cada dia já tem (ex: 45/75). */
  showDayOccupancy?: boolean;
  /** Tocar no telefone da reserva abre o WhatsApp com a mensagem de confirmação pronta. */
  reserveWhatsappEnabled?: boolean;
  /** Modelo da mensagem de confirmação ({saudacao}, {nome}...). Vazio ou ausente = texto padrão. */
  reserveWhatsappMessage?: string;
  /** O cliente pode alterar a própria reserva pelo código do e-mail (Consultar / Editar). Ausente = não. */
  clientEditEnabled?: boolean;
  /** O que o cliente pode alterar: "people", "time", "name", "observation". Ausente = tudo. */
  clientEditFields?: string[];
  /** Tema visual do site (todas as páginas). Ausente = "default". */
  siteTheme?: SiteThemeId;
  /** Avisos por tema: lembram de ativar o tema dentro de um período. */
  siteThemeReminders?: Partial<Record<SiteThemeId, SiteThemeReminder>>;
  /** Versão de cada tema (completa, minimalista ou personalizada). Ausente = "full". */
  siteThemeStyles?: Partial<Record<SiteThemeId, SiteThemeStyle>>;
  /** Partes escolhidas na versão personalizada de cada tema (ver SiteThemeParts). */
  siteThemeCustom?: Partial<
    Record<SiteThemeId, Record<string, boolean | string>>
  >;

  /** Cor das janelas do admin (aba Temas; ver utils/modalColors). Ausente = original. */
  adminModalColor?: string;

  // ---------- Configurações → Geral ----------
  /** Endereço, contatos e horário de funcionamento (usados no site e nos e-mails). */
  pubInfo?: Partial<PubInfo>;
  /** Mostra o selo "Aberto agora / Fechado" (precisa do horário de funcionamento). */
  showOpenNow?: boolean;
  /** Faixa de aviso no topo das páginas do site. */
  siteNotice?: SiteNotice;
  /** Botões flutuantes do cardápio e do acervo: separados (padrão) ou agrupados num botão. */
  floatingButtons?: "separados" | "agrupados";
  /** Agrupados: botões que ficam fora do botão de opções (top, search, music, events, review, info). Sem valor: top e search. */
  floatingButtonsOutside?: string[];
  /** Áreas do site desligadas (true = desligada; o cliente vê uma mensagem). */
  disabledAreas?: Partial<Record<SiteArea, boolean>>;
  /** Mensagem mostrada nas áreas desligadas (vazia = texto padrão). */
  disabledAreaMessage?: string;
  /** Título, descrição e imagem da prévia ao compartilhar o link do site. */
  shareMeta?: Partial<ShareMeta>;
  /** Por quanto tempo sem uso o login do admin continua valendo (horas). */
  adminSessionHours?: number;
  /** Como os efeitos de mouse se comportam. */
  effectsPrefs?: Partial<EffectsPrefs>;
  /** E-mails que recebem o aviso de nova reserva. */
  staffReserveEmails?: string[];
  /** Logo padrão: "current" (atual) ou "original". Ausente = atual. */
  siteLogo?: "current" | "original";
  /** Menu lateral do admin: ordem, itens ocultos e páginas em manutenção. */
  adminMenu?: import("@/utils/adminMenu").AdminMenuConfig;
}

/** Horário de um dia ("HH:MM"); `close` menor ou igual a `open` = fecha depois da meia-noite. */
export interface OpeningHours {
  open: string;
  close: string;
}

export interface PubInfo {
  address: string;
  /** CEP (ex.: 70855-550); vazio = não aparece. */
  cep: string;
  mapsUrl: string;
  /** Só dígitos, com DDI e DDD (ex.: 5561999684186). */
  whatsapp: string;
  /** Usuário do Instagram, sem @. */
  instagram: string;
  /** Página do Facebook, sem a URL (ex.: CARCASSONNEPUB). */
  facebook: string;
  email: string;
  website: string;
  /** Domingo (0) a sábado (6); null = fechado. */
  hours: (OpeningHours | null)[];
}

export type SiteNoticeTone = "info" | "warning" | "celebration";

export interface SiteNotice {
  enabled: boolean;
  text: string;
  tone: SiteNoticeTone;
  /** "YYYY-MM-DD", inclusive. Vazio = desde já / sem fim. */
  from?: string;
  to?: string;
  linkUrl?: string;
  linkLabel?: string;
}

export type SiteArea =
  | "reservas"
  | "ludoteca"
  | "cardapio"
  | "eventos"
  | "salao";

export interface ShareMeta {
  title: string;
  description: string;
  image: string;
  /**
   * "dark" (padrão): a imagem vai num cartão escuro 1200×630 gerado pelo site
   * (logo com fundo transparente não fica branco no WhatsApp); "original": como foi enviada.
   */
  imageStyle?: "dark" | "original";
}

export type EffectsIntensity = "soft" | "normal" | "strong";

export interface EffectsPrefs {
  /** Desliga os efeitos para quem pediu "reduzir movimento" no sistema. */
  respectReducedMotion: boolean;
  /** Desliga os efeitos em telas de toque (celular e tablet). */
  disableOnTouch: boolean;
  intensity: EffectsIntensity;
}

/**
 * "full": todas as partes do tema. "minimal": a decoração do topo, poucas
 * partículas e o enfeite do logo. "custom": as partes escolhidas no admin
 * (siteThemeCustom).
 */
export type SiteThemeStyle = "full" | "minimal" | "custom";

export type SiteThemeId =
  | "default"
  | "carnaval"
  | "stpatricks"
  | "pascoa"
  | "aniversario"
  | "namorados"
  | "junina"
  | "oktoberfest"
  | "halloween"
  | "natal"
  | "reveillon"
  | "torneio";

/**
 * Aviso de um tema: entre `start` e `end` (inclusive), se o tema não estiver no
 * ar, aparece uma notificação no admin. Datas "MM-DD" repetem todo ano (o
 * padrão); "YYYY-MM-DD" valem só para aquele período.
 */
export interface SiteThemeReminder {
  start: string;
  end: string;
  /** Notificações ligadas — dá para silenciar sem apagar o período. */
  enabled: boolean;
}

export interface PopupScheduleType {
  id: string;
  days: number[]; // 0 = domingo ... 6 = sábado
  startTime: string; // "HH:mm"
  endTime: string; // "HH:mm" — se <= startTime, entende-se que atravessa a meia-noite
}

export interface PopupType {
  id?: string;
  src: string;
  /** Nome interno — só aparece aqui no admin, pra identificar o popup na galeria. Opcional. */
  label?: string;
  /** Título exibido ao cliente, abaixo da imagem. Opcional. */
  title?: string;
  /** Descrição exibida ao cliente, abaixo do título. Opcional. */
  description?: string;
  isActive: boolean;
  /** Vazio = sempre ativo (respeitando isActive), sem restrição de dia/horário. */
  schedules: PopupScheduleType[];
  createdAt?: Timestamp;
}

export interface CarcaImageType {
  id?: string;
  src: string;
  description: string;
  top: string;
  left: string;
  width: string;
  height: string;
  rotate: string;
}

export type SnakeMode = "normal" | "obstacles";

export interface SnakeScoreType {
  id?: string;
  name: string;
  score: number;
  /** Ausente em registros antigos, de antes dos modos existirem — tratado como "normal". */
  mode?: SnakeMode;
  createdAt?: Date | Timestamp;
}

export interface TypeOrderType {
  id?: string;
  type: {
    name: string;
    order: number;
    /** Ilustração para itens sem foto (id de MENU_ILLUSTRATIONS). */
    illustration?: string;
    subtypes: {
      name: string;
      order: number;
      /** Ilustração da subcategoria; vale antes da categoria. */
      illustration?: string;
    }[];
  };
}

export interface ReserveType {
  id?: string;
  code: string;
  bookingDate: {
    day: string;
    month: string;
    year: string;
  };
  time: string;
  name: string;
  phone: string;
  email: string;
  observation?: string;
  adults: number;
  childs: number;
  status: "confirmed" | "canceled";
  table?: string;
  createdAt?: Timestamp;
  canceledAt?: string;
  canceledReason?: string;
  canceledBy?: "user" | "admin";
  isArrived?: boolean;
  arrivedPeople?: boolean[];
  /** Última alteração feita pelo próprio cliente pelo site (ISO) e o que mudou. */
  clientEditedAt?: string;
  clientEditNote?: string;
}

/** Conteúdo editável do e-mail que o cliente recebe ao reservar (aba Adicionar). */
export interface ReservationEmailConfigType {
  subject: string;
  previewText: string;
  bannerUrl: string; // "" = sem imagem
  heading: string;
  intro: string;
  codeLabel: string;
  codeHint: string;
  showWarning: boolean;
  warningText: string;
  showAddress: boolean;
  addressText: string;
  cancelTitle: string;
  cancelText: string;
  cancelButtonLabel: string;
  signOff: string;
  footerImageUrl: string; // "" = sem imagem
}

export interface DayNoteType {
  id?: string;
  date: string; // "YYYY-MM-DD"
  text: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface TableType {
  id?: string;
  code: string;
  capacity: number;
  combinableWith?: string[];
  priority: number;
}

export interface MusicRecommendationType {
  id?: string;
  name: string;
  createdAt?: Date | Timestamp;
}

export type FreelancerBookingStatus = "confirmed" | "standby";

export interface FreelancerType {
  id?: string;
  name: string;
  phone?: string;
  notes?: string;
  photoUrl?: string;
  // "upload" = arquivo exclusivo do perfil (apagar do Storage ao trocar/remover/excluir).
  // "mural" = referência a uma imagem do mural do Carcassonne (nunca apagar o arquivo por aqui).
  photoSource?: "upload" | "mural" | "";
  createdAt?: Date | Timestamp;
}

export interface FreelancerBookingType {
  id?: string;
  freelancerId: string;
  freelancerName: string;
  status: FreelancerBookingStatus;
  isPayed: boolean;
  bookingDate: {
    day: string;
    month: string;
    year: string;
  };
  createdAt?: Date | Timestamp;
}

export interface LinkType {
  id?: string;
  name: string;
  description: string;
  icon: string;
  url: string;
  order?: number;
  clicks?: number;
  clicksByDay?: Record<string, number>;
  isVisible?: boolean;
  /** Destaque: aparece antes dos outros no /linktree (entre destacados, vale a ordem normal). */
  isFeatured?: boolean;
}

/** Acessos à página /linktree (linktreeStats/page): total e por dia (AAAA-MM-DD, Brasília). */
export interface LinktreeStats {
  views: number;
  viewsByDay: Record<string, number>;
}

export interface EventItemType {
  id?: string;
  name: string;
  description: string;
  icon: string;
  subtype: "bolao" | "quiz" | "votacao";
  isActive: boolean;
  createdAt?: Timestamp;
  // Quiz-specific
  quizStatus?: "waiting" | "running" | "finished";
  quizDuration?: number; // seconds (legacy)
  quizStartedAt?: Timestamp;
  quizPrize?: string;
  quizResultsVisible?: boolean;
  quizChampionId?: string; // participantId of the crowned champion
  // Votação-specific
  votacaoStatus?: "cadastro" | "aberta" | "encerrada";
  votacaoResultsVisible?: boolean;
  /** Se o cliente pode cadastrar a própria fantasia (foto + nome) durante o cadastro. Padrão: false. */
  votacaoAllowClientSubmissions?: boolean;
  /** Só tem efeito com votacaoAllowClientSubmissions ligado. Padrão (false): 1 fantasia por dispositivo. */
  votacaoAllowMultipleClientSubmissions?: boolean;
  /** entryId escolhido pelo admin pra desempatar o 1º lugar. Sem isso, empate no topo é dividido. */
  votacaoChampionId?: string;
}

export interface QuizQuestionType {
  id?: string;
  eventId: string;
  text: string;
  type: "multiple_choice" | "text";
  options?: string[];
  correctOption?: number; // index (0-based)
  points: number;
  timeSeconds: number; // seconds the participant has to answer this question
  order?: number;
}

export interface QuizParticipantType {
  id?: string;
  eventId: string;
  participantId: string;
  name: string;
  mesa?: string;
  answers: Record<
    string,
    {
      answer: string | number;
      isCorrect?: boolean;
      pointsEarned?: number;
    }
  >;
  totalScore: number;
  timeTakenSeconds?: number; // sum of per-correct-question times in seconds (float, ms precision)
  questionTimes?: Record<string, number>; // ms spent per question, keyed by questionId
  submittedAt?: Timestamp;
}

export interface BolaoTeamType {
  id?: string;
  name: string;
  image: string;
  eventId: string;
}

export interface BolaoMatchType {
  id?: string;
  eventId: string;
  teamAId: string;
  teamBId: string;
  date?: string;
  order?: number;
}

export interface BolaoParticipantType {
  id?: string;
  eventId: string;
  participantId: string;
  name: string;
  predictions: Record<string, { scoreA: number; scoreB: number }>;
  createdAt?: Timestamp;
}

export interface VotingEntryType {
  id?: string;
  eventId: string;
  name: string; // nome da fantasia / opção de voto
  images: string[]; // URLs do Firebase Storage — vários ângulos da mesma fantasia
  order?: number;
  /** true quando a própria fantasia foi cadastrada pelo cliente (não pelo admin). */
  submittedByClient?: boolean;
  createdAt?: Timestamp;
}

export interface VotingVoteType {
  id?: string;
  eventId: string;
  participantId: string; // cada participante tem até 2 documentos (2 votos) por evento
  entryId: string;
  createdAt?: Timestamp;
}

// ---------- Aluguel de jogos ----------

export interface RentalUnit {
  id: string;
  label: string;
  status: "active" | "unavailable";
  note?: string;
}

export interface RentalBooking {
  rentalId: string;
  unitId: string;
  startDate: string;
  dueDate: string;
  status: "held" | "reserved" | "picked_up";
  /** Fim da reserva temporária (ms); só em status "held". */
  holdUntil?: number;
}

/** Desconto do aluguel: percentual (1 a 90) ou valor em centavos. */
export interface RentalDiscount {
  kind: "percent" | "amount";
  value: number;
  /** Último dia da promoção ("YYYY-MM-DD", inclusive); ausente = até desligar. */
  until?: string;
}

/** Promoção das configurações: mensagem no topo do catálogo e/ou desconto em todos os jogos. */
export interface RentalPromotion {
  /** Mensagem no topo da página de jogos do cliente. */
  message?: string;
  /** Desconto em todos os jogos (o `until` vale para tudo). */
  allGames?: Pick<RentalDiscount, "kind" | "value">;
  /** Último dia da mensagem e do desconto geral ("YYYY-MM-DD"). */
  until?: string;
}

export interface RentalGameType {
  id?: string;
  name: string;
  description: string;
  image: string;
  difficulty: string;
  minPlayers: number;
  maxPlayers: number;
  playTime: number;
  types: string[];
  price: number;
  rentalDays: number;
  isActive: boolean;
  units: RentalUnit[];
  bookings: RentalBooking[];
  /**
   * Cópias devolvidas e ainda sem conferir (ids). Só o servidor grava (fora de
   * `units`, que o formulário do jogo regrava inteira). Com a regra
   * `pendingCheckHold`, ficam fora das reservas até a conferência.
   */
  checkingUnits?: string[];
  /** Promoção deste jogo; null/ausente = sem desconto próprio. */
  discount?: RentalDiscount | null;
  /** Quantas vezes foi alugado e devolvido (conta na devolução; ordena "mais pedidos"). */
  timesRented?: number;
  /** false = só o prazo normal, mesmo com "mais tempo" ligado em Regras. Ausente = permite. */
  allowExtension?: boolean;
  /** Tem vídeo de como jogar (o catálogo mostra; só o servidor muda). */
  hasVideo?: boolean;
  /** Legado (um vídeo por jogo): não é mais usado; os vídeos do jogo são os de rentalVideos com este gameId. */
  videoId?: string;
  /** Quantos vídeos o jogo tem (só o servidor muda). */
  videoCount?: number;
  /** Resumo público dos vídeos do jogo, em ordem (só o servidor muda; o arquivo nunca vem aqui). */
  videoPreview?: { title: string; thumbnailUrl?: string; durationSec?: number }[];
  /** Preço do pacote de vídeos deste jogo (ausente = o padrão de Regras → Vídeos). */
  videoPack?: RentalVideoPack;
  /** Jogo de teste: só admin vê e aluga; os aluguéis dele ficam marcados como teste. */
  testOnly?: boolean;
  /** Regras próprias do jogo de teste (só valem com testOnly). null/ausente = as regras gerais. */
  testRules?: { extension?: RentalExtension } | null;
  sourceBoardgameId?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type RentalStatus =
  | "awaiting_payment"
  | "reserved"
  | "picked_up"
  | "returned"
  | "canceled";
export type RentalReturnCondition = "ok" | "damaged" | "missing_parts";

/** Dias a mais combinados no balcão (admin decide na hora). */
export interface RentalExtraTime {
  days: number;
  /** "per_day": `amount` por dia; "total": `amount` pelos dias todos. */
  charge: "per_day" | "total";
  /** Centavos. */
  amount: number;
  /** Quanto os dias a mais somaram (já dentro de `price`). */
  total: number;
}

export interface RentalType {
  id?: string;
  orderId: string;
  code: string;
  customerUid: string;
  customer: { name: string; email: string; phone: string };
  gameId: string;
  gameName: string;
  unitId: string;
  unitLabel: string;
  /** O que o cliente paga por este jogo (já com desconto). */
  price: number;
  /** Preço cheio, quando o aluguel saiu com desconto. */
  listPrice?: number;
  /** Dias com o jogo (prazo do jogo × períodos). */
  rentalDays: number;
  /** Períodos escolhidos (ausente = 1, o prazo normal). */
  periods?: number;
  /** Dias a mais combinados no balcão (já contados em rentalDays, dueDate e price). */
  extraTime?: RentalExtraTime;
  /** Aluguel de um jogo de teste: fica fora das estatísticas e do "mais pedidos". */
  isTest?: boolean;
  /** Código secreto do link do vídeo de como jogar (vale enquanto o aluguel está ativo). */
  videoToken?: string;
  /**
   * Vídeos do jogo neste aluguel, decididos no pedido (mudar preço depois não mexe):
   * "included" (grátis ou pago) ou "declined" (oferecido e não comprado). Ausente =
   * o jogo não tinha vídeo no pedido (ou aluguel antigo): vale Regras → Vídeos.
   */
  video?: RentalVideoEntitlement;
  startDate: string;
  dueDate: string;
  status: RentalStatus;
  pickedUpAt?: Timestamp;
  pickedUpBy?: string;
  /** Quando a devolução foi registrada no sistema. */
  returnedAt?: Timestamp;
  returnedBy?: string;
  /**
   * Dia em que o cliente devolveu ("YYYY-MM-DD"); pode ser antes do registro.
   * É por ele que se mede o atraso. Ausente (aluguéis antigos) = dia de `returnedAt`.
   */
  returnedOn?: string;
  /** Devolvido, mas a equipe ainda não conferiu as peças. */
  checkPending?: boolean;
  /**
   * Atraso retirado pelo admin (combinado, intencional): o aluguel devolvido depois
   * do prazo deixa de contar como atraso no perfil do cliente e nas estatísticas.
   */
  lateWaived?: boolean;
  lateWaivedAt?: Timestamp;
  lateWaivedBy?: string;
  checkedAt?: Timestamp;
  checkedBy?: string;
  /** Estado do jogo, informado na conferência. */
  returnCondition?: RentalReturnCondition;
  returnNote?: string;
  canceledAt?: Timestamp;
  canceledBy?: "customer" | "admin" | "system";
  cancelReason?: string;
  rulesVersion: number;
  createdAt?: Timestamp;
}

export interface RentalCustomerType {
  id?: string;
  name: string;
  phone: string;
  cpf: string;
  email: string;
  isBlocked?: boolean;
  blockedReason?: string;
  acceptedTermsAt?: Timestamp;
  createdAt?: Timestamp;
  /**
   * Cliente sem conta, cadastrado pelo admin no balcão (id `guest_…`). Quando a
   * pessoa cria conta com o mesmo CPF e WhatsApp, o histórico passa para a conta.
   */
  guest?: boolean;
  /** Admin que cadastrou o cliente sem conta. */
  createdBy?: string;
}

export type CancellationPolicy = "full" | "fee" | "manual";

export interface OnlinePaymentSettings {
  enabled: boolean;
  /**
   * Oferece no site o "Pix aqui na tela" (QR gerado na hora, sem sair do site)
   * além do Mercado Pago. Ausente = ligado. Se o Pix falhar, o cliente segue
   * para o Mercado Pago.
   */
  pixDirect?: boolean;
  holdMinutes: number;
  cancellationPolicy: CancellationPolicy;
  feePercent: number;
}

export interface RentalSettingsType {
  isEnabled: boolean;
  /**
   * Dias fechados do pub que valem para o aluguel (vêm de Configurações → Geral;
   * só em memória, nunca gravado aqui). Sem retirada; devolução vai para o próximo dia aberto.
   */
  closedDays?: { date: string; reason?: string }[];
  /**
   * Dias abertos extras que valem para o aluguel (vêm de Configurações → Geral,
   * só em memória): têm retirada mesmo fora dos dias da semana marcados.
   */
  openDays?: { date: string; reason?: string }[];
  /** Mais tempo de aluguel (o cliente escolhe 2, 3… períodos pagando mais). Ausente = desligado. */
  extension?: RentalExtension;
  /** Vídeos de como jogar (preço padrão, aviso antes de pagar, comprar depois). */
  videos?: RentalVideoSettings;
  pickupWeekdays: number[];
  maxAdvanceDays: number;
  maxGamesPerOrder: number;
  maxActiveGamesPerCustomer: number;
  requireCpf: boolean;
  staffEmail?: string;
  onlinePayment: OnlinePaymentSettings;
  /**
   * Deixa reservar uma cópia que está com outro cliente (ou que alguém vai
   * retirar antes), para quando ela voltar. Desligado: só cópias sem ninguém
   * na frente. Ausente = ligado.
   */
  allowQueue?: boolean;
  /**
   * Com a fila ligada: "before" = só antes de quem já reservou (devolvendo
   * antes), "after" = só depois de quem está com a cópia ou já reservou,
   * "both" = os dois. Ausente = "both".
   */
  queueMode?: "before" | "after" | "both";
  /**
   * Folga mínima, em dias, entre a devolução de um aluguel e a retirada do
   * próximo na mesma cópia (1 = no dia seguinte). Ausente = 1.
   */
  queueGapDays?: number;
  /**
   * Cópia devolvida e ainda não conferida: "block" impede a próxima retirada
   * dela até alguém conferir; "warn" só avisa e deixa entregar. Ausente = "block".
   */
  pendingCheckPickup?: "block" | "warn";
  /**
   * Cópia devolvida e ainda não conferida fica indisponível para reservas (só
   * aquela cópia) até alguém conferir. Ausente = ligado.
   */
  pendingCheckHold?: boolean;
  /** Promoção: mensagem no topo do catálogo e desconto em todos os jogos. */
  promotion?: RentalPromotion;
  /** Catálogo começa pelos mais pedidos (aluguéis devolvidos). Ausente = ligado. */
  sortByPopularity?: boolean;
  /**
   * Atalhos de filtro ligados (ids dos padrão e dos criados), na faixa abaixo
   * da busca. Ausente = todos.
   */
  quickFilters?: string[];
  /** Atalhos criados pelo pub (categoria, jogadores, duração, dificuldade, preço). */
  customQuickFilters?: RentalCustomQuickFilter[];
}

/**
 * Vídeo da Galeria (rentalVideos/{id}): avulso ou ligado a um jogo do
 * aluguel (um jogo tem no máximo um vídeo). O arquivo fica em rental-videos/
 * no Storage, que ninguém lê direto: o servidor gera um link temporário para
 * quem está com o jogo alugado.
 */
export interface RentalVideo {
  id?: string;
  title: string;
  /** Jogo ligado (null/ausente = avulso, só na Galeria). */
  gameId?: string | null;
  storagePath: string;
  contentType: string;
  size: number;
  fileName: string;
  uploadedAt: number;
  /**
   * Miniatura escolhida à mão pelo admin (pública: aparece para o cliente
   * antes de comprar). Sem ela, vale o quadro do próprio vídeo (frame*).
   */
  thumbnailUrl?: string;
  thumbnailPath?: string;
  /** Quadro tirado do próprio vídeo no envio: a imagem padrão quando não há miniatura. */
  frameUrl?: string;
  framePath?: string;
  /** Duração em segundos (lida do arquivo no envio). */
  durationSec?: number;
  /** Ordem dentro do jogo (1, 2, 3…). */
  position?: number;
  /** Categoria dos vídeos sem jogo (ex.: "Sistema", "Treinamento"). */
  category?: string;
  /** Guias da Ajuda em que o vídeo aparece (ids). */
  helpGuides?: string[];
  uploadedBy: string;
  views?: number;
  lastViewedAt?: number;
}

/**
 * Link especial de um vídeo da Galeria (videoShareLinks/{id}): o próprio id é
 * o segredo do link (/v/{id}). Vale até `expiresAt` ou até ser revogado.
 */
export interface VideoShareLink {
  id?: string;
  videoId: string;
  /** Para quem (só para o admin lembrar). */
  label?: string;
  createdAt: number;
  createdBy: string;
  expiresAt: number;
  revoked?: boolean;
  views?: number;
  lastViewedAt?: number;
}

/** Dia fechado do pub (feriado, evento). Data "AAAA-MM-DD". */
export interface BlockedDate {
  date: string;
  reason?: string;
  /** "all" (padrão): reservas, aluguel e selo "Aberto agora"; "reserves": só reservas de mesa. */
  scope?: "all" | "reserves";
}

/**
 * Dia aberto extra: abre uma data que o dia da semana deixaria fechada (ou
 * muda o horário de um dia). Um dia fechado na mesma data vale mais.
 */
export interface OpenDate {
  date: string;
  reason?: string;
  /** "all" (padrão): reservas, aluguel e selo "Aberto agora"; "reserves": só reservas de mesa. */
  scope?: "all" | "reserves";
  /** Horário do dia (selo "Aberto agora"); ausente = o horário normal do dia da semana. */
  hours?: OpeningHours;
  /**
   * Na tela de reservas, destaca a data como evento (verde, com o motivo).
   * Ausente = dia normal: só libera a data, sem destaque nem mensagem.
   */
  highlight?: boolean;
}

/** Preço do pacote de vídeos de um jogo: o padrão de Regras, grátis ou um valor (centavos). */
export interface RentalVideoPack {
  pricing: "default" | "free" | "custom";
  price?: number;
}

/** Vídeos de um aluguel (decididos no pedido ou comprados depois). */
export interface RentalVideoEntitlement {
  status: "included" | "declined";
  /** Quanto custou (0 = grátis); em "declined", o preço oferecido. */
  price: number;
  /** De onde veio (incluído): grátis, no pedido, no balcão ou comprado depois. */
  source?: "free" | "order" | "counter" | "later";
  /** Quando foi comprado depois (ms). */
  at?: number;
  /** Compra feita depois (videoPurchases/{id}). */
  purchaseId?: string;
}

/** Regras dos vídeos de como jogar (Regras do aluguel → Vídeos). */
export interface RentalVideoSettings {
  /** Preço padrão do pacote de cada jogo (centavos; 0 = grátis). */
  defaultPrice: number;
  /** Aviso antes de pagar oferecendo os pacotes que o cliente não marcou. */
  askBeforePayment: boolean;
  /** Comprar os vídeos depois (Minha conta), enquanto o jogo estiver com o cliente. */
  allowBuyLater: boolean;
  /** Aluguéis sem decisão sobre vídeos (antigos, ou o jogo ganhou vídeo depois): liberar grátis ou oferecer. */
  legacyAccess: "free" | "offer";
}

/**
 * Compra dos vídeos de um aluguel depois do pedido (videoPurchases/{id}, id
 * começa com "vp"). Pagamento próprio, separado do pedido do aluguel.
 */
export interface VideoPurchase {
  id?: string;
  rentalId: string;
  orderId: string;
  code: string;
  customerUid: string;
  customer: { name: string; email: string; phone: string };
  gameId: string;
  gameName: string;
  amount: number;
  status: "pending" | "approved" | "rejected" | "expired" | "refunded";
  channel: "pix" | "checkout";
  createdAt: number;
  expiresAt: number;
  pixCode?: string;
  checkoutUrl?: string;
  providerPaymentId?: string;
  method?: "pix" | "card" | "other";
  paidAt?: number;
  fee?: number;
  /** Taxa de antecipação do cartão (centavos); antigas não têm (ver feeSplit). */
  advanceFee?: number;
  netAmount?: number;
  refundedAt?: number;
  refundId?: string;
  /** Por que foi devolvido (ex.: o aluguel foi cancelado). */
  refundReason?: string;
  isTest?: boolean;
}

/** Mais tempo de aluguel: até quantos períodos e quanto custa cada período a mais. */
export interface RentalExtension {
  enabled: boolean;
  /** Máximo de períodos (2 a 4); 1 período = o prazo do jogo. */
  maxPeriods: number;
  /** "percent": % do preço do jogo por período a mais; "amount": valor fixo (centavos). */
  kind: "percent" | "amount";
  value: number;
}

/** Atalhos de filtro padrão do catálogo do aluguel. */
export type RentalQuickFilter =
  | "available"
  | "promo"
  | "two"
  | "group"
  | "quick"
  | "light"
  | "twoOnly";

/**
 * Condição de um atalho criado pelo pub:
 * - listas (`values`): type (categorias), difficulty (dificuldades), games (ids dos jogos escolhidos a dedo);
 * - números (`value`): players (joga com N), groupMin (grupos de N ou mais), maxTime/minTime (minutos),
 *   maxPrice (reais), new (cadastrado nos últimos N dias);
 * - sem valor: available (disponível agora), promo (em promoção).
 */
export type RentalCustomQuickKind =
  | "type"
  | "difficulty"
  | "games"
  | "players"
  | "groupMin"
  | "maxTime"
  | "minTime"
  | "maxPrice"
  | "new"
  | "available"
  | "promo"
  | "exactPlayers";

export interface RentalQuickRule {
  kind: RentalCustomQuickKind;
  value?: number;
  values?: string[];
}

/** Atalho criado pelo pub: nome, ícone e as condições (o jogo precisa passar em todas). */
export interface RentalCustomQuickFilter {
  /** "c-..." (os padrão não começam com "c-"). */
  id: string;
  label: string;
  /** Chave de QUICK_ICON_KEYS (rental/catalogSort); ausente = sem ícone. */
  icon?: string;
  rules: RentalQuickRule[];
}

export interface RentalRuleSection {
  id: string;
  title: string;
  body: string;
}

export interface RentalRulesType {
  sections: RentalRuleSection[];
  version: number;
  updatedAt?: Timestamp;
}

// ---------- Pagamento online do aluguel ----------

export type OrderPaymentStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "expired"
  | "refunded"
  | "partially_refunded";

export interface RentalRefund {
  amount: number;
  at: number;
  by: string;
  providerRefundId: string;
  rentalId?: string;
  /** Aluguéis cobertos (aprovação de um cancelamento em análise). */
  rentalIds?: string[];
  /** Chave de idempotência do reembolso (uma por operação lógica). */
  key?: string;
  reason?: string;
}

/** Reembolso gravado antes da chamada ao provedor; ao concluir vira um `RentalRefund`. */
export interface RentalPendingRefund {
  key: string;
  amount: number;
  at: number;
  by: string;
  rentalId?: string;
  rentalIds?: string[];
  reason?: string;
  /**
   * A última chamada ao provedor falhou sem resposta definitiva (5xx, rede):
   * o reembolso pode ter saído. Continua contando no limite; repetir a mesma
   * operação (mesma chave) retoma.
   */
  failed?: boolean;
}

/** Pagamento a mais no mesmo pedido (cliente pagou duas vezes), devolvido integralmente. */
export interface RentalDuplicatePayment {
  paymentId: string;
  amount: number;
  at: number;
  providerRefundId?: string;
  refundFailed?: boolean;
}

export interface RentalOrderPayment {
  status: OrderPaymentStatus;
  provider: "mercadopago";
  checkoutUrl: string;
  providerCheckoutId: string;
  providerPaymentId?: string;
  /** "other": saldo da conta Mercado Pago. */
  method?: "pix" | "card" | "other";
  paidAt?: number;
  /** Tarifa de venda do Mercado Pago sobre o pagamento (centavos), quando informada. */
  fee?: number;
  /**
   * Taxa de antecipação do cartão (receber na hora), em centavos. Pedidos
   * antigos não têm: sai de valor − líquido − tarifa (ver feeSplit).
   */
  advanceFee?: number;
  /** Líquido recebido pelo pub (centavos), quando informado. */
  netAmount?: number;
  holdUntil: number;
  refunds: RentalRefund[];
  refundedTotal: number;
  /** Reembolsos em andamento: já contam no limite do que ainda pode ser devolvido. */
  pendingRefunds?: RentalPendingRefund[];
  lateApprovalRefunded?: boolean;
  /** Pago depois de o pedido fechar; o reembolso integral ainda não foi concluído. */
  lateApprovalRefundPending?: boolean;
  /** A última tentativa do reembolso tardio falhou no provedor (precisa de atenção). */
  lateApprovalRefundFailed?: boolean;
  duplicatePayments?: RentalDuplicatePayment[];
  /** Quem encerrou o pedido não pago (status "expired"): cliente cancelou × sistema expirou. */
  closedBy?: "customer" | "system";
  /** Como o cliente paga: página do Mercado Pago (padrão) ou Pix direto (QR gerado no balcão). */
  channel?: "checkout" | "pix";
  /** Pix direto: código "copia e cola" (o QR é gerado a partir dele) e o pagamento criado. */
  pix?: { qrCode: string; paymentId: string };
}

/** Pagamento registrado pelo admin num pedido de balcão. */
export type CounterPaymentMethod = "cash" | "card" | "pix";

export interface RentalCounterPayment {
  /** "paid": recebido no balcão; "courtesy": saiu de graça. */
  kind: "paid" | "courtesy";
  method?: CounterPaymentMethod;
  /** Recebido (centavos); 0 na cortesia. */
  amount: number;
  /** Cortesia: quanto o pedido custaria (centavos). */
  waived?: number;
  reason?: string;
  at: number;
  by: string;
  byName: string;
}

export interface RentalCancellationReview {
  status: "pending" | "approved" | "denied";
  requestedAt: number;
  rentalIds: string[];
  decidedBy?: string;
  decidedAt?: number;
  amount?: number;
  reason?: string;
}

export interface RentalOrderType {
  id?: string;
  /** Pedido com jogo de teste (fora das estatísticas). */
  isTest?: boolean;
  code: string;
  customerUid: string;
  customer: { name: string; email: string; phone: string };
  rentalIds: string[];
  gameIds: string[];
  items: {
    rentalId: string;
    gameId: string;
    gameName: string;
    /** O que foi cobrado por este aluguel (jogo + vídeos, quando comprados no pedido). */
    price: number;
    /** Parte do preço que é dos vídeos de como jogar (ausente = 0). */
    videoPrice?: number;
  }[];
  total: number;
  startDate: string;
  paymentMode: "counter" | "online";
  payment?: RentalOrderPayment;
  /** Ausente = pedido feito pelo cliente no site; "admin" = criado no balcão. */
  origin?: "customer" | "admin";
  createdBy?: { uid: string; name: string };
  /** Balcão: pago na hora ou cortesia (ausente = paga na retirada). */
  counterPayment?: RentalCounterPayment;
  cancellationReview?: RentalCancellationReview;
  /** Análises já decididas que deram lugar a uma nova (mais antiga primeiro). */
  cancellationReviewHistory?: RentalCancellationReview[];
  createdAt?: Timestamp;
}
