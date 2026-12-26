import { readFileSync } from "node:fs";
import { revalidatePath } from "next/cache";
import { usuarioAtual } from "@/lib/auth";
import { termosAceitos } from "@/lib/termos";
import {
  categoriasComerciais, configComercial, dbComercial, LISTAS, MODOS, PRIORIDADES,
} from "@/lib/inteligencia-comercial";

export const dynamic = "force-dynamic";

const campo = "rounded border border-current/20 bg-transparent px-2 py-1 text-sm";
const botao = "rounded border border-current/30 px-3 py-1.5 text-sm font-semibold";
const modos = { desativado: "Desativado", observacao: "Observação", ativo: "Ativo" };
const podeAtivar = () => process.env.PEGA_INTELIGENCIA_VALIDADA === "1";

async function salvar(form: FormData) {
  "use server";
  if (!(await usuarioAtual()) || !termosAceitos()) throw new Error("Acesso restrito.");
  const db = dbComercial();
  const id = String(form.get("categoria") || "");
  db.exec("BEGIN IMMEDIATE");
  try {
    let detalhe: string;
    if (id) {
      const antes = categoriasComerciais().find(c => c.id === id);
      const lista = LISTAS.find(v => v === form.get("lista"));
      const prioridade = PRIORIDADES.find(v => v === form.get("prioridade"));
      if (!antes || !lista || !prioridade) throw new Error("Categoria inválida.");
      db.prepare("UPDATE comercial_categorias SET lista=?, prioridade=? WHERE id=?").run(lista, prioridade, id);
      detalhe = `${antes.nome}: ${antes.lista}/${antes.prioridade} → ${lista}/${prioridade}`;
    } else {
      const antes = configComercial();
      const modo = MODOS.find(v => v === form.get("modo"));
      const termos = String(form.get("termos") || "").trim();
      if (!modo || (modo === "ativo" && !podeAtivar()) || termos.length > 8000) throw new Error("Configuração inválida.");
      db.prepare("UPDATE comercial_config SET modo=?, termos=? WHERE id=1").run(modo, termos);
      detalhe = JSON.stringify({ modo_anterior: antes.modo, modo, blacklist_anterior: antes.termos, blacklist: termos });
    }
    db.prepare("INSERT INTO comercial_historico(origem,detalhe,criado_em) VALUES ('Painel',?,?)")
      .run(detalhe, new Date().toISOString());
    db.exec("COMMIT");
  } catch (erro) {
    db.exec("ROLLBACK");
    throw erro;
  }
  revalidatePath("/inteligencia-comercial");
}

export default function InteligenciaComercial() {
  const db = dbComercial();
  const config = configComercial();
  const categorias = categoriasComerciais();
  const decisoes = db.prepare(`
    SELECT d.*, o.titulo FROM comercial_decisoes d LEFT JOIN ofertas o ON o.id=d.oferta_id
    ORDER BY seq DESC LIMIT 60
  `).all() as unknown as Array<{seq:number; titulo:string; categoria:string; modo:keyof typeof modos;
    classe:string; lista:string; motivo:string; aprovada:number; evidencias:string; criado_em:string}>;
  const desempenho = db.prepare(`
    WITH atual AS (
      SELECT MAX(seq) seq FROM comercial_decisoes
      WHERE julianday(criado_em)>=julianday('now','-7 days') GROUP BY oferta_id
    ),
    publicacoes AS (
      SELECT oferta_id, COUNT(*) publicacoes FROM envios
      WHERE status='enviado' AND julianday(criado_em)>=julianday('now','-7 days') GROUP BY oferta_id
    )
    SELECT d.categoria, COUNT(*) avaliadas, SUM(d.aprovada) aprovadas,
      SUM(COALESCE(o.cliques,0)) cliques_acumulados,
      SUM(COALESCE(p.publicacoes,0)) publicacoes
    FROM atual a JOIN comercial_decisoes d ON a.seq=d.seq
      LEFT JOIN ofertas o ON o.id=d.oferta_id LEFT JOIN publicacoes p ON p.oferta_id=d.oferta_id
    GROUP BY d.categoria
  `).all() as unknown as Array<{categoria:string; avaliadas:number; aprovadas:number; cliques_acumulados:number; publicacoes:number}>;
  const historico = db.prepare("SELECT * FROM comercial_historico ORDER BY seq DESC LIMIT 30").all() as unknown as Array<{seq:number; origem:string; detalhe:string; criado_em:string}>;
  const arquivoGemini = process.env.PEGA_HISTORICO_GEMINI;
  let gemini: Array<{ detalhe: string; criado_em: string }> = [];
  if (arquivoGemini) {
    try {
      gemini = JSON.parse(readFileSync(arquivoGemini, "utf8"));
    } catch {
      // O Supervisor ainda pode não ter emitido a primeira recomendação.
    }
  }
  const registros = [...historico, ...gemini.map((h,i) => ({ ...h, seq: -i-1, origem: "Gemini" }))]
    .sort((a,b) => b.criado_em.localeCompare(a.criado_em)).slice(0,30);
  const nome = (id: string) => categorias.find(c => c.id === id)?.nome || id;
  return (
    <div className="space-y-8">
      <header><h1 className="text-3xl font-bold">Inteligência comercial</h1>
        <p>Modo {modos[config.modo]}. Em observação, as decisões são registradas e a publicação segue o fluxo atual.</p>
      </header>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Política comercial</h2>
        <p>Whitelist aceita S, A e B. Greylist e Openlist aceitam S. Blacklist tem precedência.</p>
        <form action={salvar} className="grid max-w-lg gap-3">
          <label className="grid gap-1">Modo
            <select className={campo} name="modo" defaultValue={config.modo}>
              {MODOS.map(m => <option key={m} value={m} disabled={m === "ativo" && !podeAtivar()}>{modos[m]}</option>)}
            </select>
          </label>
          <label className="grid gap-1">Termos adicionais da Blacklist, um por linha
            <textarea className={campo} name="termos" rows={4} maxLength={8000} defaultValue={config.termos} />
          </label>
          <button className={botao}>Salvar política</button>
        </form>
      </section>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Categorias e desempenho</h2>
        <p>Avaliações e publicações consideram os últimos 7 dias. Cliques são acumulados e contam acessos pela rota /ir; links diretos para as lojas não entram no contador. Vendas confirmadas ainda não são integradas.</p>
        {categorias.map(c => {
          const d = desempenho.find(item => item.categoria === c.id);
          return <form key={c.id} action={salvar} className="grid gap-2 border-b border-current/10 py-2 sm:grid-cols-[2fr_1fr_1fr_auto]">
            <input type="hidden" name="categoria" value={c.id} />
            <div><strong>{c.nome}</strong><p className="text-sm">{d?.avaliadas ?? 0} avaliadas, {d?.aprovadas ?? 0} elegíveis, {d?.publicacoes ?? 0} publicações (7d), {d?.cliques_acumulados ?? 0} cliques rastreados acumulados</p></div>
            <select className={campo} aria-label={`Lista de ${c.nome}`} name="lista" defaultValue={c.lista}>{LISTAS.map(v => <option key={v}>{v}</option>)}</select>
            <select className={campo} aria-label={`Prioridade de ${c.nome}`} name="prioridade" defaultValue={c.prioridade}>{PRIORIDADES.map(v => <option key={v}>{v}</option>)}</select>
            <button className={botao}>Salvar</button>
          </form>;
        })}
      </section>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Decisões recentes</h2>
        {!decisoes.length && <p>Aguardando avaliações no fluxo de envio.</p>}
        {decisoes.map(d => <details key={d.seq} className="border-b border-current/10 py-2">
          <summary>{d.classe} · {d.titulo || "Oferta removida"} · {d.motivo}</summary>
          <p>{nome(d.categoria)} · {d.lista} · {modos[d.modo]} · <time>{d.criado_em}</time></p>
          <pre className="overflow-auto text-xs">{JSON.stringify(JSON.parse(d.evidencias), null, 2)}</pre>
        </details>)}
      </section>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Histórico administrativo e Gemini</h2>
        {!registros.length && <p>Sem registros.</p>}
        {registros.map(h => <article key={h.seq} className="border-b border-current/10 py-2">
          <p><strong>{h.origem}</strong> · <time>{h.criado_em}</time></p><p className="whitespace-pre-wrap">{h.detalhe}</p>
        </article>)}
      </section>
    </div>
  );
}

