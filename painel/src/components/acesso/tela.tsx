import type { ReactNode } from "react";
export function TelaAcesso({
  titulo,
  sub,
  children,
}: {
  titulo: string;
  sub?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="ac">
      <aside className="ac-equipe" aria-label="Pepper Ofertas">
        <img className="pepper-simbolo" src="/pepper.png" alt="Pepper Ofertas" width={640} height={640} />
        <p className="ac-manchete font-display">Ofertas quentes.<br/><span>Economia de verdade.</span></p>
      </aside>
      <main className="ac-lado">
        <div className="flex items-center gap-2.5">
          <img src="/pepper.png" alt="Pepper Ofertas" width={60} height={60} className="rounded-full shrink-0" />
          <div className="leading-none">
            <span className="ac-marca font-display text-base font-extrabold tracking-tight">
              Pepper Ofertas
            </span>
            <span className="ac-marca-sub mt-0.5 block text-[11px] font-medium">
              Painel administrativo
            </span>
          </div>
        </div>

        <div className="ac-miolo">
          <h1 className="ac-titulo font-display">{titulo}</h1>
          {sub ? <p className="ac-sub">{sub}</p> : null}
          <div className="ac-corpo">{children}</div>
        </div>

      </main>
    </div>
  );
}