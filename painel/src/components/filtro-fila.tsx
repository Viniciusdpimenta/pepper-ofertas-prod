"use client";

const opcoes={fila:"Prontas",pendentes:"Pendentes",bloqueadas:"Bloqueadas"};
export type AbaFila=keyof typeof opcoes;
export function FiltroFila({aba,totais,mudar}:{aba:AbaFila;totais:Record<AbaFila,number>;mudar:(k:AbaFila)=>void}){
  return <div className="space-y-2">
    <div role="group" aria-label="Situação das ofertas" className="flex flex-wrap gap-1.5">
      {(Object.keys(opcoes) as AbaFila[]).map(k=><button key={k} type="button" aria-pressed={aba===k}
        onClick={()=>mudar(k)} className={"inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition "+(k===aba?"border-acao bg-acao text-acao-texto":"border-linha bg-superficie text-tinta hover:bg-rebaixo")}>
        {opcoes[k]} <span className="num tabular-nums">{totais[k]??0}</span>
      </button>)}
    </div>
    <p className="text-xs leading-relaxed text-tinta-2">{aba==="fila"?"Passaram pela triagem. O preço, o cupom e a foto são conferidos antes de enviar.":aba==="pendentes"?"Aguardam foto, conferência da loja ou confirmação de envio.":"Confira o motivo em cada oferta. Estes itens ficam fora do lote."}</p>
  </div>;
}
