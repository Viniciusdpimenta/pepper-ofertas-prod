import { getDb, gerarId, type Fonte, type Marca } from "./db";
import { extrairHashDedup } from "./afiliado";
import { registrarPrecoHistorico } from "./db-v3";
import { prepararImagemPublicacao } from "./imagem-publicacao";
import { classificarComercial, motivoForaDoFoco } from "./prioridade-comercial";
import { categoriaExcluida, identidade } from "./qualidade-pepper";
import { credenciaisShopee, consultaShopee } from "./shopee-api-telegram";
import type { ResultadoColeta } from "./coletor";

const INTERVALO_MS = 15 * 60 * 1000; // 15 min entre rodadas (leve, zero risco de 429)
const SLOTS_POR_RODADA = 2;
const MAX_NOVAS_POR_RODADA = 3; // ~12/h no máximo, somando aos 43 canais existentes
const LIMITE_POR_QUERY = 20;

// IDs oficiais de categoria da Shopee Brasil (obtidos de shopeeOfferV2).
// Repetições dão peso maior a Moda Feminina, Calçados e Bolsas.
const CATEGORIAS: ReadonlyArray<{ id: number; nome: string; feminino?: boolean; sort: ReadonlyArray<number> }> = [
  { id: 100017, nome: "Moda Feminina", feminino: true, sort: [2, 5, 1] },
  { id: 100532, nome: "Calçados Femininos", feminino: true, sort: [2, 1, 5] },
  { id: 100016, nome: "Bolsas Femininas", feminino: true, sort: [2, 5, 1] },
  { id: 100017, nome: "Moda Feminina", feminino: true, sort: [5, 2, 1] },
  { id: 100630, nome: "Beleza", sort: [2, 5, 1] },
  { id: 100009, nome: "Acessórios de Moda", sort: [2, 5, 1] },
  { id: 100532, nome: "Calçados Femininos", feminino: true, sort: [5, 1, 2] },
  { id: 100017, nome: "Moda Feminina", feminino: true, sort: [1, 2, 5] },
  { id: 100010, nome: "Eletroportáteis & Casa", sort: [2, 5, 1] },
  { id: 100016, nome: "Bolsas Femininas", feminino: true, sort: [5, 2, 1] },
  { id: 100534, nome: "Relógios", sort: [2, 1, 5] },
];

type ShopeeNode = {
  itemId?: number | string;
  shopId?: number | string;
  productName?: string;
  priceMin?: number | string;
  priceMax?: number | string;
  priceDiscountRate?: number | string;
  commissionRate?: number | string;
  sales?: number | string;
  ratingStar?: number | string;
  imageUrl?: string;
  productLink?: string;
  offerLink?: string;
};

let emExecucao = false;

function lerCfg(chave: string): string {
  const row = getDb().prepare("SELECT valor FROM configuracoes WHERE chave = ?").get(chave) as
    | { valor: string }
    | undefined;
  return (row?.valor || "").trim();
}

function gravarCfg(chave: string, valor: string) {
  getDb()
    .prepare(
      "INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor"
    )
    .run(chave, valor);
}

function horaCuiaba(agora = Date.now()): number {
  const h = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Cuiaba",
    hour: "2-digit",
    hour12: false,
  }).format(new Date(agora));
  return Number(h) || 0;
}

function fmtBrl(valor: number): string {
  return valor.toFixed(2).replace(".", ",");
}

function limparTitulo(raw: string): string {
  return raw
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);
}

function dormir(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function buscarCategoriaShopee(
  cat: { id: number; nome: string; sort: ReadonlyArray<number> },
  page: number,
  cred: { appId: string; secret: string }
): Promise<{ ok: true; nodes: ShopeeNode[]; sortUsado: number } | { ok: false; erro: string }> {
  let ultimoErro = "Erro desconhecido na Shopee.";
  const tentativas: Array<{ pg: number; st: number }> = cat.sort.map((st) => ({ pg: page, st }));
  // Se estiver em p2/p3 e o backend da Shopee der erro intermitente [10000], tenta fallback em p1
  if (page > 1) tentativas.push({ pg: 1, st: cat.sort[0] });
  for (let i = 0; i < tentativas.length; i++) {
    const { pg, st } = tentativas[i];
    const query = `{ productOfferV2(productCatId: ${cat.id}, sortType: ${st}, page: ${pg}, limit: ${LIMITE_POR_QUERY}) { nodes { itemId shopId productName priceMin priceMax priceDiscountRate commissionRate sales ratingStar imageUrl productLink offerLink } } }`;
    const resp = await consultaShopee<{ productOfferV2?: { nodes?: ShopeeNode[] } }>(query, cred, 12_000);
    if (resp.ok) {
      return { ok: true, nodes: resp.data.productOfferV2?.nodes || [], sortUsado: st };
    }
    ultimoErro = resp.erro;
    // error [10000] costuma ser intermitente no backend da Shopee: backoff crescente antes da proxima tentativa
    if (i < tentativas.length - 1) await dormir(600 + i * 400);
  }
  return { ok: false, erro: ultimoErro };
}

export async function coletarShopeeOficial(
  fonte: Fonte,
  marca: Marca,
  hooks: {
    jaExisteRecente: (hash: string, titulo?: string, urlOriginal?: string) => boolean;
    reservarDedup: (hash: string, titulo?: string) => () => void;
  },
  opcoes?: {
    forcar?: boolean;
    ignorarJanela?: boolean;
    maxNovas?: number;
    categorias?: ReadonlyArray<{ id: number; nome: string; feminino?: boolean; sort: ReadonlyArray<number> }>;
  }
): Promise<ResultadoColeta> {
  const res: ResultadoColeta = {
    fonte_id: fonte.id,
    fonte_nome: fonte.nome,
    lidas: 0,
    novas: 0,
    duplicadas: 0,
    filtradas: 0,
  };

  if (emExecucao) return res;

  const cred = credenciaisShopee();
  if (!cred) {
    res.erro = "Shopee Open API sem AppID/Secret configurados.";
    return res;
  }

  const agora = Date.now();
  if (!opcoes?.ignorarJanela) {
    const h = horaCuiaba(agora);
    if (h < 7 || h > 21) return res;
  }

  if (!opcoes?.forcar) {
    const ultimoTs = Number(lerCfg("shopee_coletor_ultimo_ts") || "0");
    if (ultimoTs > 0 && agora - ultimoTs < INTERVALO_MS) {
      return res;
    }
  }

  emExecucao = true;
  try {
    const listaCats = opcoes?.categorias?.length ? opcoes.categorias : CATEGORIAS;
    const totalRodadas = Math.max(0, Number(lerCfg("shopee_coletor_idx") || "0"));
    const escolhidas = opcoes?.categorias?.length
      ? listaCats.slice(0, SLOTS_POR_RODADA).map((c) => ({ cat: c, page: 1 }))
      : Array.from({ length: SLOTS_POR_RODADA }, (_, i) => {
          const pos = totalRodadas + i;
          const cat = listaCats[pos % listaCats.length];
          const volta = Math.floor(pos / listaCats.length);
          const page = (volta % 3) + 1;
          return { cat, page };
        });

    if (!opcoes?.forcar) {
      gravarCfg("shopee_coletor_ultimo_ts", String(agora));
      gravarCfg("shopee_coletor_idx", String((totalRodadas + SLOTS_POR_RODADA) % (listaCats.length * 3)));
    }

    const candidatos: Array<{
      score: number;
      titulo: string;
      preco: number;
      precoAntigo: number;
      desconto: number;
      urlOriginal: string;
      offerLink: string;
      imageUrl: string;
      hashDedup: string;
      comissaoPct: number;
      vendas: number;
      nota: number;
      categoria: string;
    }> = [];
    const vistos = new Set<string>();

    for (const { cat, page } of escolhidas) {
      const resp = await buscarCategoriaShopee(cat, page, cred);
      if (!resp.ok) {
        console.warn("[shopee-coletor] falha em", cat.nome, `(p${page}):`, resp.erro);
        res.erro = resp.erro;
        continue;
      }

      res.lidas += resp.nodes.length;

      for (const n of resp.nodes) {
        const shopId = String(n.shopId || "").replace(/\D/g, "");
        const itemId = String(n.itemId || "").replace(/\D/g, "");
        if (!shopId || !itemId) {
          res.filtradas++;
          continue;
        }

        const urlOriginal = `https://shopee.com.br/product/${shopId}/${itemId}`;
        if (!/^shopee:\d+:\d+$/.test(identidade(urlOriginal))) {
          res.filtradas++;
          continue;
        }
        if (vistos.has(urlOriginal)) continue;
        vistos.add(urlOriginal);

        const offerLink = String(n.offerLink || "").trim();
        if (!/^https:\/\/s\.shopee\.com\.br\/[A-Za-z0-9_-]{4,24}\/?$/i.test(offerLink)) {
          res.filtradas++;
          continue;
        }

        const imageUrl = String(n.imageUrl || "").trim();
        if (!/^https:\/\/(?:[a-z0-9-]+\.)*(?:shopee\.com\.br|susercontent\.com)\//i.test(imageUrl)) {
          res.filtradas++;
          continue;
        }

        const titulo = limparTitulo(String(n.productName || ""));
        if (titulo.length < 8) {
          res.filtradas++;
          continue;
        }

        const preco = Math.round(Number(n.priceMin) * 100) / 100;
        const desconto = Math.round(Number(n.priceDiscountRate) || 0);
        const comissao = Number(n.commissionRate) || 0;
        const vendas = Number(n.sales) || 0;
        const nota = Number(n.ratingStar) || 0;

        if (!(preco >= 12 && preco <= 1200) || desconto < 15 || desconto > 85 || nota < 4.6 || vendas < 20 || comissao < 0.03) {
          res.filtradas++;
          continue;
        }

        if (cat.feminino && /\bmasculin[oa]s?\b/i.test(titulo) && !/\bfeminin[oa]s?\b/i.test(titulo)) {
          res.filtradas++;
          continue;
        }

        if (categoriaExcluida(titulo, { semJogos: true }) || motivoForaDoFoco(titulo)) {
          res.filtradas++;
          continue;
        }

        const hashDedup = extrairHashDedup(urlOriginal, titulo);
        if (!/^shopee:\d+$/.test(hashDedup)) {
          res.filtradas++;
          continue;
        }
        if (hooks.jaExisteRecente(hashDedup, titulo, urlOriginal)) {
          res.duplicadas++;
          continue;
        }

        const precoAntigo = Math.round((preco / (1 - desconto / 100)) * 100) / 100;
        if (!(precoAntigo > preco)) {
          res.filtradas++;
          continue;
        }

        const classif = classificarComercial(titulo);
        const bonusCat =
          classif.categoria === "Moda feminina"
            ? 28
            : classif.categoria === "Calçados" || classif.categoria === "Acessórios"
              ? 24
              : classif.prioridade === "A"
                ? 14
                : 0;
        const score = Math.min(comissao, 0.35) * 100 + Math.log10(vendas + 1) * 22 + desconto * 1.1 + bonusCat;

        candidatos.push({
          score,
          titulo,
          preco,
          precoAntigo,
          desconto,
          urlOriginal,
          offerLink,
          imageUrl,
          hashDedup,
          comissaoPct: Math.round(comissao * 1000) / 10,
          vendas,
          nota,
          categoria: cat.nome,
        });
      }
      await dormir(250);
    }

    candidatos.sort((a, b) => b.score - a.score);

    const db = getDb();
    const insertStmt = db.prepare(`
      INSERT INTO ofertas (
        id, marca_id, fonte_id, titulo, loja, preco, preco_antigo, desconto_pct,
        cupom, url_original, url_afiliado, imagem_url, hash_dedup, status,
        cliques, exemplo, origem_label, texto_original, criado_em, enviada_em
      ) VALUES (?, ?, ?, ?, 'shopee', ?, ?, ?, '', ?, ?, ?, ?, 'nova', 0, 0, ?, ?, ?, NULL)
    `);

    const limiteNovas = opcoes?.maxNovas ?? MAX_NOVAS_POR_RODADA;
    for (const c of candidatos) {
      if (res.novas >= limiteNovas) break;
      if (hooks.jaExisteRecente(c.hashDedup, c.titulo, c.urlOriginal)) {
        res.duplicadas++;
        continue;
      }

      const imgOk = await prepararImagemPublicacao(c.imageUrl);
      if (!imgOk) {
        res.filtradas++;
        continue;
      }

      const textoOriginal = [
        `${c.titulo} — Shopee`,
        `De R$ ${fmtBrl(c.precoAntigo)} por R$ ${fmtBrl(c.preco)} (-${c.desconto}%)`,
        c.urlOriginal,
      ].join("\n");

      const liberar = hooks.reservarDedup(c.hashDedup, c.titulo);
      try {
        insertStmt.run(
          gerarId("ofr"),
          marca.id,
          fonte.id,
          c.titulo,
          c.preco,
          c.precoAntigo,
          c.desconto,
          c.urlOriginal,
          c.offerLink,
          c.imageUrl,
          c.hashDedup,
          fonte.nome,
          textoOriginal,
          new Date().toISOString()
        );
        registrarPrecoHistorico(c.hashDedup, c.preco);
        res.novas++;
        console.log(
          `[shopee-coletor] +1 (${c.categoria}) R$${c.preco.toFixed(2)} -${c.desconto}% vendas=${c.vendas} nota=${c.nota} com=${c.comissaoPct}%`
        );
      } finally {
        liberar();
      }
    }

    db.prepare(
      "UPDATE fontes SET ultima_coleta = ?, total_coletadas = total_coletadas + ? WHERE id = ?"
    ).run(new Date().toISOString(), res.novas, fonte.id);
    if (res.novas > 0 || candidatos.length > 0) delete res.erro;
    return res;
  } catch (e) {
    res.erro = e instanceof Error ? e.message : "Falha no coletor oficial da Shopee.";
    return res;
  } finally {
    emExecucao = false;
  }
}
