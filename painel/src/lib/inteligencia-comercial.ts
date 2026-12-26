import {categoriaPepper} from "./categorias-pepper";
import {impedimento} from "./qualidade-pepper";
import { createHash } from "node:crypto";
import { getDb, type Oferta } from "./db";
import { getDbV3 } from "./db-v3";
import { detectarLoja } from "./afiliado";
import { classificarNichos, NICHOS } from "./nichos";

export const LISTAS = ["whitelist", "greylist", "openlist", "blacklist"] as const;
export const PRIORIDADES = ["muito alta", "alta", "média", "dinâmica", "baixa", "excepcional"] as const;
export const MODOS = ["desativado", "observacao", "ativo"] as const;
type Lista = typeof LISTAS[number];
type Prioridade = typeof PRIORIDADES[number];
type Modo = typeof MODOS[number];
type Categoria = { id: string; nome: string; lista: Lista; prioridade: Prioridade };

const nomes = Object.fromEntries(NICHOS.map(n => [n.id, n.nome]));
const categorias: Categoria[] = [
  ...(["casa", "beleza"].map(id => ({ id, nome: nomes[id], lista: "whitelist", prioridade: "muito alta" })) as Categoria[]),
  ...(["moda", "tech", "celulares", "mercado"].map(id => ({ id, nome: nomes[id], lista: "whitelist", prioridade: "alta" })) as Categoria[]),
  ...(["fitness", "papelaria", "pet", "bebes"].map(id => ({ id, nome: nomes[id] || "Papelaria", lista: "whitelist", prioridade: "média" })) as Categoria[]),
  { id: "lazer", nome: "Lazer, sazonalidade e tendências", lista: "openlist", prioridade: "dinâmica" },
  { id: "descoberta", nome: "Oportunidades sem categoria", lista: "openlist", prioridade: "dinâmica" },
  { id: "auto", nome: "Automotivo leve", lista: "greylist", prioridade: "baixa" },
  { id: "ferramentas", nome: "Ferramentas domésticas", lista: "greylist", prioridade: "baixa" },
  { id: "games", nome: "Hardware e gamers", lista: "greylist", prioridade: "excepcional" },
  { id: "profissional", nome: "Equipamentos especializados", lista: "greylist", prioridade: "excepcional" },
];
const expressaoProibida = /\b(cocaina|cannabis|maconha|cigarro eletronico|vape|arma de fogo|municao para arma|produto falsificado|replica falsificada|falsificad[oa]s?|pirata|replica|caiu do caminhao|produto roubado|sem nota fiscal|anabolizante|fentanil)\b/;
const termosIniciais = "";
const normalizar = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
let inicializado = false;

export function dbComercial() {
  const db = getDb();
  if (inicializado) return db;
  db.exec(`
    CREATE TABLE IF NOT EXISTS comercial_config (id INTEGER PRIMARY KEY CHECK(id=1), modo TEXT NOT NULL, termos TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS comercial_categorias (id TEXT PRIMARY KEY, nome TEXT NOT NULL, lista TEXT NOT NULL, prioridade TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS comercial_decisoes (
      seq INTEGER PRIMARY KEY, oferta_id TEXT NOT NULL, categoria TEXT NOT NULL, lista TEXT NOT NULL,
      classe TEXT NOT NULL, aprovada INTEGER NOT NULL, motivo TEXT NOT NULL, evidencias TEXT NOT NULL,
      modo TEXT NOT NULL, assinatura TEXT NOT NULL, criado_em TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS comercial_decisoes_oferta ON comercial_decisoes(oferta_id, seq DESC);
    CREATE TABLE IF NOT EXISTS comercial_historico (
      seq INTEGER PRIMARY KEY, origem TEXT NOT NULL, detalhe TEXT NOT NULL, criado_em TEXT NOT NULL
    );
  `);
  db.prepare("INSERT OR IGNORE INTO comercial_config VALUES (1,'observacao',?)").run(termosIniciais);
  const inserir = db.prepare("INSERT OR IGNORE INTO comercial_categorias VALUES (?,?,?,?)");
  for (const c of categorias) inserir.run(c.id, c.nome, c.lista, c.prioridade);
  inicializado = true;
  return db;
}

export function configComercial() {
  return dbComercial().prepare("SELECT modo, termos FROM comercial_config WHERE id=1").get() as { modo: Modo; termos: string };
}

export function categoriasComerciais() {
  return dbComercial().prepare("SELECT * FROM comercial_categorias ORDER BY rowid").all() as unknown as Categoria[];
}

export function avaliarOfertaComercial(
  oferta: Oferta, categoriasAtuais: Categoria[], termos: string,
  sinais: {
    linkValido: boolean;
    mensagem: string;
    repetida: boolean;
    precoObservado: number | null;
    observacoesPreco: number;
  }
) {
  const titulo = normalizar(oferta.titulo);
  const nichos = classificarNichos(oferta.titulo);
  const jogoDeCasa = /\bjogos? de (?:panelas|jantar|cama|mesa|banho|toalhas?|copos|tacas|pratos|talheres|cozinha|fronhas|lencois)\b/.test(titulo);
  const jogoDeFerramentas = /\bjogos? de (?:chaves|ferramentas|brocas)\b/.test(titulo);
  if (jogoDeCasa || jogoDeFerramentas) {
    const indiceGames = nichos.indexOf("games");
    if (indiceGames >= 0) nichos.splice(indiceGames, 1);
    const nichoCorreto = jogoDeCasa ? "casa" : "ferramentas";
    if (!nichos.includes(nichoCorreto)) nichos.push(nichoCorreto);
  }
  if (/\b(organizador|organizadora|organizadores)\b/.test(titulo)) nichos.push("casa");
  if (/\b(caderno|caneta|lapis|fichario|agenda|papel sulfite)\b/.test(titulo)) nichos.push("papelaria");
  if (/\b(placa de video|placa mae|gamer|gaming|gamerstorm|water cooler|watercooler|fonte atx)\b/.test(titulo)) nichos.push("games");
  if (/\b(industrial|profissional|equipamento especializado)\b/.test(titulo)) nichos.push("profissional");
  if (/\b(natal|pascoa|carnaval|piscina|camping|praia)\b/.test(titulo) || nichos.some(n => n === "livros" || n === "viagem")) nichos.push("lazer");
  const correspondencias = categoriasAtuais.filter(c => c.id !== "descoberta" && nichos.includes(c.id));
  const bloqueada = correspondencias.find(c => c.lista === "blacklist");
  const categoria = bloqueada || correspondencias.find(c => c.id === "games" || c.id === "profissional")
    || correspondencias[0] || categoriasAtuais.find(c => c.id === "descoberta")!;
  const bloqueioTermo = expressaoProibida.test(titulo) || termos.split("\n")
    .map(normalizar).some(termo => termo && ` ${titulo} `.includes(` ${termo} `));
  const lojaAutorizada = ["amazon", "mercadolivre", "shopee"].includes(oferta.loja)
    && detectarLoja(oferta.url_afiliado) !== "aliexpress";
  const lista = bloqueioTermo || !lojaAutorizada ? "blacklist" : categoria.lista;
  const preco = Number.isFinite(oferta.preco) && oferta.preco > 0 ? oferta.preco : null;
  const referencia = sinais.precoObservado;
  const economiaObservada = preco && referencia && referencia > preco ? Math.round(100 * (1 - preco / referencia)) : null;
  let imagem = false;
  try { imagem = new URL(oferta.imagem_url).protocol === "https:"; } catch {}
  const mensagem = sinais.mensagem.trim().length >= 20 && sinais.mensagem.length <= 1024
    && Boolean(oferta.url_afiliado && sinais.mensagem.includes(oferta.url_afiliado));
  const evidencias = {
    segmento:categoriaPepper(oferta.titulo),
    preco_informado: preco, preco_confirmado: null, referencia_observada: referencia,
    observacoes_preco_referencia: sinais.observacoesPreco,
    economia_vs_referencia_pct: economiaObservada, desconto_anunciado_pct: oferta.desconto_pct,
    vendedor: null, disponibilidade: null, conversao: null, sazonalidade: null,
    link_tag_validada: sinais.linkValido, imagem_https: imagem, imagem_validada: null,
    repetida: sinais.repetida, mensagem_adequada: mensagem, prioridade: categoria.prioridade,
  };
  const prioridade = { "muito alta": 16, alta: 12, "média": 8, dinâmica: 8, baixa: 4, excepcional: 4 }[categoria.prioridade];
  const pontos = (preco ? 38 : oferta.cupom ? 28 : 0) + prioridade + (mensagem ? 12 : 0)
    + (imagem ? 10 : 0) + Math.min(35, economiaObservada || 0) - (sinais.repetida ? 20 : 0);
  const trava = lista === "blacklist" ? (lojaAutorizada ? "Produto ou categoria na Blacklist" : "Loja fora da política comercial")
    : !sinais.linkValido ? "Link de afiliado reprovado"
    : !imagem ? "Imagem HTTPS ausente"
    : impedimento(oferta) ? impedimento(oferta)
    : !mensagem ? "Mensagem sem link ou incompatível com legenda de imagem" : null;
  const classe = trava ? "C" : economiaObservada && economiaObservada >= 30 && pontos >= 90 ? "S"
    : pontos >= 75 ? "A" : pontos >= 56 ? "B" : "C";
  const aprovada = !trava && (classe === "S" || (lista === "whitelist" && classe !== "C"));
  const motivo = trava || (aprovada ? `Classe ${classe} aceita na ${lista} (${pontos} pontos)`
    : classe === "C" ? `Atratividade insuficiente (${pontos} pontos)` : `${lista} exige classe S`);
  return { categoria: categoria.id, lista, classe, aprovada, motivo, evidencias };
}

function registrarAvaliacao(oferta: Oferta, mensagem: string, linkValido: boolean) {
  if (oferta.exemplo) return null;
  const db = dbComercial();
  const cfg = configComercial();
  if (cfg.modo === "desativado") return null;
  const hashDeProdutoRastreavel =
    (oferta.loja === "amazon" && /^amazon:[A-Z0-9]{10}$/.test(oferta.hash_dedup))
    || (oferta.loja === "mercadolivre" && /^mercadolivre:MLB\d{7,14}$/.test(oferta.hash_dedup))
    || (oferta.loja === "shopee" && /^shopee:\d+$/.test(oferta.hash_dedup));
  const anterior = hashDeProdutoRastreavel ? getDbV3().prepare(`
    SELECT MIN(preco) AS preco, COUNT(*) AS observacoes FROM historico_precos
    WHERE hash_dedup=? AND preco>0 AND julianday(criado_em)
      BETWEEN julianday(?) - 30 AND julianday(?) - 1
  `).get(oferta.hash_dedup, oferta.criado_em, oferta.criado_em) as { preco: number | null; observacoes: number }
    : { preco: null, observacoes: 0 };
  const observacaoIdentica = db.prepare(`
    SELECT MIN(preco) AS preco, COUNT(*) AS observacoes FROM ofertas WHERE id<>? AND exemplo=0 AND loja=?
    AND url_original=? AND url_original<>'' AND preco>0
    AND julianday(criado_em) BETWEEN julianday(?) - 30 AND julianday(?) - 1
  `).get(oferta.id, oferta.loja, oferta.url_original, oferta.criado_em, oferta.criado_em) as { preco: number | null; observacoes: number };
  const precos = [anterior.preco, observacaoIdentica.preco].filter((p): p is number => p !== null);
  const observacoesPreco = anterior.observacoes + observacaoIdentica.observacoes;
  const repetida = Boolean(db.prepare(`
    SELECT 1 FROM ofertas o WHERE o.id<>? AND o.exemplo=0 AND o.loja=?
    AND (o.hash_dedup=? OR o.titulo=?)
    AND EXISTS (SELECT 1 FROM envios e WHERE e.oferta_id=o.id AND e.status='enviado'
                AND julianday(e.criado_em)>=julianday('now','-1 day')) LIMIT 1
  `).get(oferta.id, oferta.loja, oferta.hash_dedup, oferta.titulo));
  const d = avaliarOfertaComercial(oferta, categoriasComerciais(), cfg.termos, {
    linkValido, mensagem, repetida,
    precoObservado: precos.length ? Math.min(...precos) : null,
    observacoesPreco,
  });
  const assinatura = createHash("sha256").update(JSON.stringify([cfg.modo, d])).digest("hex");
  db.prepare(`
    INSERT INTO comercial_decisoes(oferta_id,categoria,lista,classe,aprovada,motivo,evidencias,modo,assinatura,criado_em)
    SELECT ?,?,?,?,?,?,?,?,?,? WHERE ? IS NOT (
      SELECT assinatura FROM comercial_decisoes WHERE oferta_id=? ORDER BY seq DESC LIMIT 1
    )
  `).run(oferta.id,d.categoria,d.lista,d.classe,Number(d.aprovada),d.motivo,JSON.stringify(d.evidencias),
    cfg.modo,assinatura,new Date().toISOString(),assinatura,oferta.id);
  return cfg.modo === "ativo" && process.env.PEGA_INTELIGENCIA_VALIDADA === "1" ? d : null;
}


export function verificarComercial(oferta: Oferta, mensagem: string, linkValido: boolean) {
  try {
    return registrarAvaliacao(oferta, mensagem, linkValido);
  } catch (erro) {
    console.error("[pega-inteligencia] Falha ao registrar avaliação", erro instanceof Error ? erro.name : "Erro");
    if (process.env.PEGA_INTELIGENCIA_VALIDADA === "1") throw erro;
    return null;
  }
}
