import { fragmentLines } from "@/lenda/core";

/** Texto do achado. Com grupos separados por "|", um grupo por linha, sem nunca quebrar no meio. */
export default function FragmentText({ text }: { text: string }) {
  const lines = fragmentLines(text);
  if (lines.length < 2) return <>{text}</>;
  return (
    <span className="flex flex-col items-center gap-0.5">
      {lines.map((line, i) => (
        <span key={i} className="whitespace-nowrap">
          {line}
        </span>
      ))}
    </span>
  );
}
