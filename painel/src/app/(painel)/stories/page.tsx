"use client";

import { useEffect, useState } from "react";
import { Download, Copy, Check, RefreshCw, Sparkles, ShieldCheck, MessageCircle } from "lucide-react";

interface StoryOferta {
  id: string;
  titulo: string;
  categoria: string;
  loja: string;
  loja_nome: string;
  preco: number;
  preco_antigo: number | null;
  desconto_pct: number | null;
  cupom: string;
  url_afiliado: string;
  legenda_pronta: string;
}

interface ComunidadeCfg {
  mensagens_diarias_ativas: number;
  hora_mensagem_diaria: number;
  top5_ativo: number;
  hora_top5: number;
  bot_pedidos_ativo: number;
  antilink_ativo: number;
  link_convite_grupo: string;
  nome_bot: string;
}

interface PedidoResumo {
  id: string;
  termo_busca: string;
  preco_max: number;
  status: string;
  criado_em: string;
}

const CHAMADAS = [
  { label: "Automática (CORRE! / % OFF)", valor: "" },
  { label: "CORRE! IMPERDÍVEL", valor: "CORRE! IMPERDÍVEL" },
  { label: "ACHADINHO DO DIA", valor: "ACHADINHO DO DIA" },
  { label: "PREÇO DESPENCOU", valor: "PREÇO DESPENCOU" },
  { label: "OFERTA RELÂMPAGO", valor: "OFERTA RELÂMPAGO" },
];

export default function StoriesComunidadePage() {
  const [ofertas, setOfertas] = useState<StoryOferta[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [chamada, setChamada] = useState("");
  const [copiadoId, setCopiadoId] = useState<string | null>(null);

  const [cfg, setCfg] = useState<ComunidadeCfg | null>(null);
  const [pedidos, setPedidos] = useState<PedidoResumo[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [salvoOk, setSalvoOk] = useState(false);

  async function carregar() {
    setCarregando(true);
    try {
      const [r1, r2] = await Promise.all([
        fetch("/api/stories"),
        fetch("/api/comunidade"),
      ]);
      if (r1.ok) {
        const j1 = await r1.json();
        setOfertas(j1.ofertas || []);
      }
      if (r2.ok) {
        const j2 = await r2.json();
        setCfg(j2.config || null);
        setPedidos(j2.pedidos || []);
      }
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregar();
  }, []);

  async function copiarLegenda(o: StoryOferta) {
    try {
      await navigator.clipboard.writeText(o.legenda_pronta);
      setCopiadoId(o.id);
      setTimeout(() => setCopiadoId(null), 2000);
    } catch {
      /* sem clipboard */
    }
  }

  async function salvarConfig() {
    if (!cfg) return;
    setSalvando(true);
    setSalvoOk(false);
    try {
      const res = await fetch("/api/comunidade", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cfg),
      });
      if (res.ok) {
        const j = await res.json();
        setCfg(j.config);
        setSalvoOk(true);
        setTimeout(() => setSalvoOk(false), 2500);
      }
    } finally {
      setSalvando(false);
    }
  }

  const queryChamada = chamada ? `?chamada=${encodeURIComponent(chamada)}` : "";

  return (
    <div className="mx-auto max-w-6xl space-y-8 p-4 md:p-6">
      {/* Cabecalho */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-fogo">
            100% Gratuito · Risco Zero de Banimento
          </p>
          <h1 className="display text-2xl font-extrabold text-tinta md:text-3xl">
            Stories 9:16 &amp; Bot da Comunidade
          </h1>
          <p className="mt-1 text-sm text-tinta-2">
            Baixe cards prontos (1080×1920) para postar no Status do WhatsApp e Instagram, e gerencie as mensagens diárias e o robô @PepperTech.
          </p>
        </div>
        <button
          type="button"
          onClick={carregar}
          className="inline-flex items-center gap-2 rounded-xl border border-linha bg-superficie px-4 py-2 text-sm font-semibold text-tinta hover:bg-rebaixo"
        >
          <RefreshCw className={`h-4 w-4 ${carregando ? "animate-spin" : ""}`} />
          Atualizar destaques
        </button>
      </div>

      {/* Seletor de chamada do Story */}
      <div className="rounded-2xl border border-linha bg-superficie p-4 shadow-[var(--sombra)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-fogo" />
            <span className="text-sm font-bold text-tinta">Texto de destaque no topo do Story:</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {CHAMADAS.map((c) => (
              <button
                key={c.label}
                type="button"
                onClick={() => setChamada(c.valor)}
                className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                  chamada === c.valor
                    ? "bg-fogo text-white"
                    : "bg-rebaixo text-tinta-2 hover:text-tinta"
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Grade de Stories prontos */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-tinta">
          Destaques prontos de hoje ({ofertas.length})
        </h2>
        {carregando ? (
          <div className="rounded-2xl border border-linha bg-superficie p-8 text-center text-sm text-tinta-2">
            Montando os melhores achadinhos das últimas 24h...
          </div>
        ) : ofertas.length === 0 ? (
          <div className="rounded-2xl border border-linha bg-superficie p-8 text-center text-sm text-tinta-2">
            Nenhuma oferta publicada com foto nas últimas 24h ainda.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {ofertas.map((o) => (
              <div
                key={o.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-linha bg-superficie shadow-[var(--sombra)]"
              >
                <div className="relative aspect-[9/16] w-full overflow-hidden bg-black/80">
                  <img
                    src={`/api/stories/${o.id}${queryChamada}`}
                    alt={o.titulo}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="flex flex-1 flex-col justify-between gap-3 p-3">
                  <div>
                    <div className="flex items-center justify-between text-[11px] font-bold text-tinta-2">
                      <span>{o.categoria}</span>
                      <span>{o.loja_nome}</span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs font-semibold text-tinta">
                      {o.titulo}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <a
                      href={`/api/stories/${o.id}${queryChamada ? `${queryChamada}&download=1` : "?download=1"}`}
                      download={`pepper-story-${o.id}.png`}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-fogo px-3 py-2 text-xs font-bold text-white hover:opacity-90"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Baixar PNG
                    </a>
                    <button
                      type="button"
                      onClick={() => copiarLegenda(o)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-linha bg-rebaixo px-3 py-2 text-xs font-bold text-tinta hover:bg-rebaixo/80"
                    >
                      {copiadoId === o.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                          Copiado
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Legenda
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Painel Comunidade & Bot @PepperTech */}
      {cfg && (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-linha bg-superficie p-5 shadow-[var(--sombra)]">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-fogo" />
              <h2 className="text-base font-bold text-tinta">
                Configurações da Comunidade &amp; Bot
              </h2>
            </div>

            <div className="space-y-3 text-sm">
              <label className="flex items-center justify-between gap-3 rounded-xl bg-rebaixo/60 px-3 py-2.5">
                <span className="font-medium text-tinta">Mensagens diárias (às {cfg.hora_mensagem_diaria}h Cuiabá)</span>
                <input
                  type="checkbox"
                  checked={Boolean(cfg.mensagens_diarias_ativas)}
                  onChange={(e) => setCfg({ ...cfg, mensagens_diarias_ativas: e.target.checked ? 1 : 0 })}
                  className="h-4 w-4 accent-fogo"
                />
              </label>
              <label className="flex items-center justify-between gap-3 rounded-xl bg-rebaixo/60 px-3 py-2.5">
                <span className="font-medium text-tinta">Resumo Top 5 Achadinhos (às {cfg.hora_top5}h Cuiabá)</span>
                <input
                  type="checkbox"
                  checked={Boolean(cfg.top5_ativo)}
                  onChange={(e) => setCfg({ ...cfg, top5_ativo: e.target.checked ? 1 : 0 })}
                  className="h-4 w-4 accent-fogo"
                />
              </label>
              <label className="flex items-center justify-between gap-3 rounded-xl bg-rebaixo/60 px-3 py-2.5">
                <span className="font-medium text-tinta">Anti-Link automático (membros não-admin)</span>
                <input
                  type="checkbox"
                  checked={Boolean(cfg.antilink_ativo)}
                  onChange={(e) => setCfg({ ...cfg, antilink_ativo: e.target.checked ? 1 : 0 })}
                  className="h-4 w-4 accent-fogo"
                />
              </label>
              <label className="flex items-center justify-between gap-3 rounded-xl bg-rebaixo/60 px-3 py-2.5">
                <span className="font-medium text-tinta">Bot {cfg.nome_bot} (Busca 24h + Radar 7 dias)</span>
                <input
                  type="checkbox"
                  checked={Boolean(cfg.bot_pedidos_ativo)}
                  onChange={(e) => setCfg({ ...cfg, bot_pedidos_ativo: e.target.checked ? 1 : 0 })}
                  className="h-4 w-4 accent-fogo"
                />
              </label>

              <div className="space-y-1">
                <label className="text-xs font-bold text-tinta-2">Link de convite oficial do grupo</label>
                <input
                  type="url"
                  value={cfg.link_convite_grupo}
                  onChange={(e) => setCfg({ ...cfg, link_convite_grupo: e.target.value })}
                  placeholder="https://chat.whatsapp.com/..."
                  className="w-full rounded-xl border border-linha bg-fundo px-3 py-2 text-sm text-tinta"
                />
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={salvando}
                onClick={salvarConfig}
                className="rounded-xl bg-fogo px-4 py-2 text-sm font-bold text-white hover:opacity-90 disabled:opacity-50"
              >
                {salvando ? "Salvando..." : "Salvar configurações"}
              </button>
              {salvoOk && <span className="text-xs font-bold text-emerald-500">Salvo com sucesso!</span>}
            </div>
          </div>

          {/* Pedidos recentes do Radar */}
          <div className="space-y-3 rounded-2xl border border-linha bg-superficie p-5 shadow-[var(--sombra)]">
            <div className="flex items-center gap-2">
              <MessageCircle className="h-5 w-5 text-fogo" />
              <h2 className="text-base font-bold text-tinta">
                Pedidos recentes no Radar ({pedidos.length})
              </h2>
            </div>
            {pedidos.length === 0 ? (
              <p className="text-sm text-tinta-2">
                Ainda não houve pedidos via {cfg.nome_bot}. Assim que alguém pedir no grupo, aparece aqui!
              </p>
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {pedidos.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-xl border border-linha bg-rebaixo/40 px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-bold text-tinta">{p.termo_busca}</p>
                      <p className="text-tinta-2">
                        {p.preco_max > 0 ? `Até R$ ${p.preco_max.toFixed(2)}` : "Sem limite de preço"}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        p.status === "atendido"
                          ? "bg-emerald-500/15 text-emerald-500"
                          : p.status === "ativo"
                          ? "bg-amber-500/15 text-amber-500"
                          : "bg-zinc-500/15 text-zinc-400"
                      }`}
                    >
                      {p.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
