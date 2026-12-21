/**
 * A promessa, ou null se falhar ou passar do tempo. Para leituras do banco
 * que em alguns celulares travam sem nunca responder (a tela não pode ficar
 * carregando para sempre).
 */
export function orNullAfter<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      () => {
        clearTimeout(t);
        resolve(null);
      },
    );
  });
}
