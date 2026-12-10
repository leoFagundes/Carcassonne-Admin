import { Fragment } from "react";
import { splitRich } from "@/lenda/core";

// Texto da lenda com trechos dourados ("[[x]]"). O dourado vem de
// --lenda-gold: o pergaminho define um tom de tinta legível sobre o papel;
// fora dele vale o dourado do admin.
export default function RichText({ text }: { text: string }) {
  return (
    <>
      {splitRich(text).map((part, i) =>
        part.gold ? (
          <strong key={i} className="font-bold" style={{ color: "var(--lenda-gold, #e6c56b)" }}>
            {part.text}
          </strong>
        ) : (
          <Fragment key={i}>{part.text}</Fragment>
        ),
      )}
    </>
  );
}
