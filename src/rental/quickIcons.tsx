import type { IconType } from "react-icons";
import {
  LuBaby,
  LuBadgePercent,
  LuBrain,
  LuCircleCheck,
  LuClock,
  LuCoffee,
  LuCrown,
  LuDices,
  LuFlame,
  LuGhost,
  LuGift,
  LuHandshake,
  LuHeart,
  LuHourglass,
  LuLeaf,
  LuMoon,
  LuPartyPopper,
  LuPuzzle,
  LuSparkles,
  LuStar,
  LuSwords,
  LuTag,
  LuTrophy,
  LuUser,
  LuUsers,
  LuZap,
} from "react-icons/lu";
import type { QuickIconKey } from "./catalogSort";

/** Desenho de cada ícone de atalho e o nome que aparece no admin. */
export const QUICK_ICONS: Record<QuickIconKey, { Icon: IconType; label: string }> = {
  sparkles: { Icon: LuSparkles, label: "Brilho (novidade)" },
  crown: { Icon: LuCrown, label: "Coroa (destaque)" },
  star: { Icon: LuStar, label: "Estrela" },
  heart: { Icon: LuHeart, label: "Coração (casal)" },
  flame: { Icon: LuFlame, label: "Fogo (em alta)" },
  users: { Icon: LuUsers, label: "Grupo" },
  user: { Icon: LuUser, label: "Uma pessoa" },
  handshake: { Icon: LuHandshake, label: "Aperto de mão (cooperativo)" },
  baby: { Icon: LuBaby, label: "Criança (família)" },
  party: { Icon: LuPartyPopper, label: "Festa" },
  brain: { Icon: LuBrain, label: "Cérebro (estratégia)" },
  puzzle: { Icon: LuPuzzle, label: "Quebra-cabeça" },
  swords: { Icon: LuSwords, label: "Espadas (combate)" },
  dices: { Icon: LuDices, label: "Dados" },
  ghost: { Icon: LuGhost, label: "Fantasma (terror)" },
  trophy: { Icon: LuTrophy, label: "Troféu" },
  clock: { Icon: LuClock, label: "Relógio" },
  hourglass: { Icon: LuHourglass, label: "Ampulheta (longo)" },
  zap: { Icon: LuZap, label: "Raio (rápido)" },
  leaf: { Icon: LuLeaf, label: "Folha (leve)" },
  moon: { Icon: LuMoon, label: "Lua (noite)" },
  coffee: { Icon: LuCoffee, label: "Café (tranquilo)" },
  gift: { Icon: LuGift, label: "Presente" },
  tag: { Icon: LuTag, label: "Etiqueta (preço)" },
  percent: { Icon: LuBadgePercent, label: "Porcentagem (promoção)" },
  check: { Icon: LuCircleCheck, label: "Certo (disponível)" },
};

export function QuickIcon({ icon, size = 13, className }: { icon?: string; size?: number; className?: string }) {
  const entry = icon ? QUICK_ICONS[icon as QuickIconKey] : undefined;
  if (!entry) return null;
  const { Icon } = entry;
  return <Icon size={size} className={className} aria-hidden="true" />;
}
