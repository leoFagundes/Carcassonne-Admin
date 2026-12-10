/**
 * Foto do admin (Minha conta) ou, sem foto, as iniciais do nome/e-mail.
 * Usado no menu lateral, em Usuários e em Minha conta.
 */
import { adminInitials } from "@/utils/adminName";

type Props = {
  name?: string | null;
  email?: string | null;
  photoUrl?: string | null;
  /** Lado em px. */
  size?: number;
  className?: string;
};

export default function AdminAvatar({ name, email, photoUrl, size = 32, className = "" }: Props) {
  return (
    <span
      style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.34)) }}
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-primary-gold/25 bg-primary-black/60 font-bold text-primary-gold ${className}`}
    >
      {photoUrl ? (
        <img src={photoUrl} alt="" className="h-full w-full object-cover" />
      ) : (
        adminInitials({ name, email })
      )}
    </span>
  );
}
