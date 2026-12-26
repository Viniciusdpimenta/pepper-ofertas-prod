import {identidade,moeda,normal} from "./qualidade-pepper";
import { prepararImagemPublicacao } from "./imagem-publicacao";
import {origemFotoDoPost} from "./foto-espelho";
import {fotoAmazonPaginaDireta} from "./scraper-og-telegram";
const canaisFotosAutorizadas = new Set<string>(["achadinhob2", "achadinhosshopeeofertasecupons", "alebabykids", "amelhorescolhaachados", "anunciosdasho", "belezapromodamarilia", "bugspromo", "canalpromocoesdemamae", "catty_moda_feminina", "clubekotas", "cupombr", "economizeiofertas", "fafaofertas", "fralda", "gatunopromos", "lapromotion", "lobaopromo", "looksnashopee", "ofertanasho", "ofertasnasho", "ofertasportateis", "ofertasrelampago", "peguepromo", "pobres", "promo_imperdivel", "promobelezaale", "promocasinha", "promocoesfamiliacanal", "promodamarilia", "promoloucas", "promosgeraistj", "radar_ofertas_moda_feminina", "santostecpromo", "sddescontos", "sdofertas", "topachadinhosbr_oficial", "umticopromos", "urubupromo", "wolf_ofertas"]);
import { canalTelegramDaUrl } from "./telegram-publico";
import { urlPreviaTelegram } from "./telegram-publico";
import { lerPostsDaPrevia } from "./telegram-publico";
import { parsearTextoOferta } from "./parser";
import { fetchSeguro } from "./rede-segura";
import {
  getConfigOperacao,
  getDb,
  gerarId,
  type Fonte,
  type Marca,
} from "./db";
import {
  converterLinkAfiliado,
  desencurtarUrl,
  ehVitrineML,
  produtoDaVitrineML,
  linkCurtoShopee,
  detectarLoja,
  ehLojaOficial,
  extrairHashDedup,
  type LojaDetectada,
} from "./afiliado";
import { extrairCupom, extrairPrecos, limparTituloOferta } from "./parser";
import { extrairMetadadosUrl, registrarCupomAutomatico } from "./scraper-og";
import { registrarPrecoHistorico } from "./db-v3";
import { finalizarLinkAfiliado } from "./shopee-api";
import { ehFonteDeTerceiro, fontesTerceirosLiberadas } from "./termos";
import { coletarShopeeOficial } from "./shopee-coletor";

export interface ResultadoColeta {
  fonte_id: string;
  fonte_nome: string;
  lidas: number;
  novas: number;
  duplicadas: number;
  filtradas: number;
  cupons?: number;
  erro?: string;
}

function limparHtml(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function extrairTagXml(bloco: string, tag: string): string {
  const m = bloco.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return m ? limparHtml(m[1]) : "";
}

function extrairImagemXml(bloco: string): string {
  const m =
    bloco.match(/<enclosure[^>]+url=["']([^"']+)["']/i) ||
    bloco.match(/<media:content[^>]+url=["']([^"']+)["']/i) ||
    bloco.match(/<img[^>]+src=["']([^"']+)["']/i);
  return m ? m[1] : "";
}

function mapearLojaPorDominio(dominio?: string | null, nome?: string | null): LojaDetectada {
  const s = `${dominio || ""} ${nome || ""}`.toLowerCase();
  if (s.includes("amazon")) return "amazon";
  if (s.includes("mercadolivre") || s.includes("mercadolibre") || s.includes("mercado livre"))
    return "mercadolivre";
  if (s.includes("shopee")) return "shopee";
  if (s.includes("aliexpress")) return "aliexpress";
  if (s.includes("magalu") || s.includes("magazineluiza") || s.includes("magazinevoce"))
    return "magalu";
  if (s.includes("kabum") || s.includes("nike") || s.includes("netshoes"))
    return "awin";
  return "outra";
}

function passaNosFiltros(
  titulo: string,
  preco: number,
  marca: Marca
): boolean {
  const lower = titulo.toLowerCase();
  const bloqueadas = marca.palavras_bloqueadas
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (bloqueadas.some((b) => lower.includes(b))) {
    return false;
  }
  if (preco > 0) {
    if (marca.preco_min > 0 && preco < marca.preco_min) return false;
    if (marca.preco_max > 0 && preco > marca.preco_max) return false;
  }
  return true;
}

const hashesEmVoo = new Set<string>();

function normalizarTituloDedup(titulo: string): string {
  return titulo
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function registrarObservacao(hash:string,preco:number){
 if(!hash || !(preco>0))return;
 const db=getDb();
 if(!db.prepare("SELECT 1 FROM ofertas WHERE hash_dedup=?").get(hash))return;
 if(!db.prepare("SELECT 1 FROM historico_precos WHERE hash_dedup=? AND date(criado_em,'-4 hours')=date('now','-4 hours') AND preco<=? LIMIT 1").get(hash,preco))
   registrarPrecoHistorico(hash,preco);
}

// Uma nova postagem pode voltar após a janela. Se já foi enviada, o preço precisa
// melhorar e a variante precisa ser comparável. Nunca reaproveitar a mídia ou a data anterior.
function variante(url:string,titulo:string){
 const q=new URL(url).searchParams;
 const ids=["variation","variation_id","model_id","attributes","extraParams","attribute_combinations"].map(k=>q.get(k)||"");
 const medidas=normal(titulo).match(/\b\d+(?:[.,]\d+)?\s*(?:unidades?|unid|un|pecas?|kg|g|ml|l|gb|tb|cm|pol|x|v)\b|\b(?:kit|pack|conjunto|caixa)\s*(?:com|de)?\s*\d+\b/g)||[];
 return JSON.stringify([ids,medidas.map(x=>x.replace(/\s+/g,"")).sort()]);
}
export function podeRenovarCanal(hash:string,url:string,titulo:string,data:string,preco:number,foto:string){
 const agora=Date.now(),ts=Date.parse(data);
 if(!hash||!identidade(url)||!foto||!(preco>0)||!(ts<=agora&&ts>agora-3600000)||hashesEmVoo.has(hash)||hashesEmVoo.has("t:"+normalizarTituloDedup(titulo)))return false;
 const db=getDb();
 const corte=new Date(ts-Math.max(24,getConfigOperacao().janela_dedup_horas)*3600000).toISOString();
 const anteriores=db.prepare("SELECT id,criado_em,url_original,titulo,preco FROM ofertas WHERE hash_dedup=? OR url_original=? OR LOWER(TRIM(titulo))=LOWER(TRIM(?))").all(hash,url,titulo);
 if(!anteriores.length)return false;
 // Sem as tabelas iniciais a coleta permanece no modo conservador.
 if(Number(db.prepare("SELECT count(*) n FROM sqlite_master WHERE type='table' AND name IN ('grupo_esteira','pepper_reservas','envios')").get()?.n)!==3)return false;
 const manual=db.prepare("SELECT 1 FROM grupo_esteira WHERE oferta_id=? AND manual=1");
 const anterior=db.prepare("SELECT max(criado_em) ultima FROM envios WHERE oferta_id=? AND status='enviado' AND canal IN ('whatsapp_baileys','telegram')");
 const pendente=db.prepare("SELECT 1 FROM pepper_reservas z WHERE z.oferta=? AND NOT EXISTS(SELECT 1 FROM envios e WHERE e.oferta_id=z.oferta AND e.destino=z.destino AND e.canal='whatsapp_baileys' AND e.status='enviado') UNION ALL SELECT 1 FROM envios WHERE oferta_id=? AND status='erro' LIMIT 1");
 const semHistorico=db.prepare("SELECT 1 FROM grupo_esteira WHERE oferta_id=? AND status='enviada' UNION ALL SELECT 1 FROM envios WHERE oferta_id=? LIMIT 1");
 const telegram=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pepper_telegram'").get()
   ? db.prepare("SELECT 1 FROM pepper_telegram z WHERE z.oferta=? AND NOT EXISTS(SELECT 1 FROM envios e WHERE e.oferta_id=z.oferta AND e.destino=z.destino AND e.canal='telegram' AND e.status='enviado')"):null;
 return anteriores.every(o=>{
   const original=String(o.url_original);
   if(identidade(original)!==identidade(url)||!(String(o.criado_em)<corte)||manual.get(o.id)||pendente.get(o.id,o.id)||telegram?.get(o.id))return false;
   const ultima=anterior.get(o.id)?.ultima;
   if(!ultima)return !semHistorico.get(o.id,o.id);
   return Date.parse(String(ultima))<Date.parse(corte) && Math.round(preco*100)<Math.round(Number(o.preco)*100)
     && variante(url,titulo)===variante(original,String(o.titulo));
 });
}

export function jaExisteRecente(
  hashDedup: string,
  titulo?: string,
  urlOriginal?: string
): boolean {
  if (hashesEmVoo.has(hashDedup)) return true;

  const db = getDb();

  // 1. Mesmo hash_dedup nunca duplica (evita reimportar itens antigos de RSS/Promobit)
  const porHash = db
    .prepare("SELECT id FROM ofertas WHERE hash_dedup = ? LIMIT 1")
    .get(hashDedup) as { id: string } | undefined;
  if (porHash) return true;

  // 2. Mesma URL original exata nunca duplica
  if (urlOriginal && urlOriginal.length > 15 && urlOriginal !== "https://www.promobit.com.br/") {
    const porUrl = db
      .prepare("SELECT id FROM ofertas WHERE url_original = ? LIMIT 1")
      .get(urlOriginal) as { id: string } | undefined;
    if (porUrl) return true;
  }

  // 3. Mesmo titulo entre fontes diferentes dentro da janela de deduplicacao
  if (titulo) {
    const norm = normalizarTituloDedup(titulo);
    if (norm.length >= 12) {
      const chaveTitulo = `t:${norm}`;
      if (hashesEmVoo.has(chaveTitulo)) return true;
      const cfg = getConfigOperacao();
      const limiteIso = new Date(
        Date.now() - Math.max(24, cfg.janela_dedup_horas) * 3600 * 1000
      ).toISOString();
      const porTitulo = db
        .prepare("SELECT id FROM ofertas WHERE LOWER(TRIM(titulo)) = ? AND criado_em >= ? LIMIT 1")
        .get(titulo.trim().toLowerCase(), limiteIso) as { id: string } | undefined;
      if (porTitulo) return true;
    }
  }

  return false;
}

function reservarDedup(hashDedup: string, titulo?: string): () => void {
  const chaves = [hashDedup];
  if (titulo) {
    const norm = normalizarTituloDedup(titulo);
    if (norm.length >= 12) chaves.push(`t:${norm}`);
  }
  for (const c of chaves) hashesEmVoo.add(c);
  return () => {
    for (const c of chaves) hashesEmVoo.delete(c);
  };
}

interface PromobitOffer {
  offerId?: number;
  offerTitle?: string;
  offerPrice?: number;
  offerOldPrice?: number;
  offerDiscontPercentage?: number;
  offerCoupon?: string | null;
  offerPhoto?: string;
  offerSlug?: string;
  storeName?: string;
  storeDomain?: string;
  offerPublished?: string;
}

interface PromobitCoupon {
  couponStatusName?: string;
  visibility?: string;
  couponUntil?: string | null;
  couponCode?: string | null;
  couponDiscount?: string | null;
  couponTitle?: string | null;
  couponInstructions?: string | null;
  storeName?: string | null;
  storeDomain?: string | null;
}

// ---------- Link real da loja (agregadores escondem atras de redirecionamento) ----------

const UA_NAVEGADOR =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";

function hostDe(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

async function seguirAteALoja(url: string): Promise<string> {
  // Agregador e resolvido pela API dele; o resto (qualquer encurtador/redirecionador) segue ate a loja
  if (/(^|\.)(promobit|pechinchou)\.com\.br$/.test(hostDe(url))) return url;
  return desencurtarUrl(url);
}

// O Promobit bloqueia (HTTP 429) quem abre muitos links seguidos: uma consulta por vez,
// com pausa curta; se ele bloquear, espera antes de tentar de novo.
const PAUSA_ENTRE_LINKS_MS = 2600;
const DESCANSO_SE_BLOQUEAR_MS = 10 * 60_000;
let promobitBloqueadoAte = 0;
let filaLinksPromobit: Promise<unknown> = Promise.resolve();

export const PROMOBIT_BLOQUEADO = "bloqueado" as const;
/** Ofertas que ja sabemos que nao tem link de loja (ex.: vitrine do ML): nao consulta de novo. */
const promobitSemLinkDeLoja = new Set<number>();

/** Le o destino real da oferta no Promobit (/Redirect/to/<id>/). */
async function destinoDaOfertaPromobit(offerId: number): Promise<string | null | typeof PROMOBIT_BLOQUEADO> {
  const vez = filaLinksPromobit.then(async () => {
    if (Date.now() < promobitBloqueadoAte) return PROMOBIT_BLOQUEADO;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(`https://www.promobit.com.br/Redirect/to/${offerId}/`, {
        signal: controller.signal,
        headers: { "User-Agent": UA_NAVEGADOR, "Accept-Language": "pt-BR,pt;q=0.9" },
      });
      clearTimeout(timer);
      if (res.status === 429 || res.status === 403) {
        promobitBloqueadoAte = Date.now() + DESCANSO_SE_BLOQUEAR_MS;
        return PROMOBIT_BLOQUEADO;
      }
      if (!res.ok) return null;
      const html = await res.text();
      const destino =
        html.match(/\bl\s*=\s*'(https?:\/\/[^']+)'/)?.[1] ||
        html.match(/<a href="(https?:\/\/[^"]+)"[^>]*>\s*clique aqui/i)?.[1] ||
        null;
      return destino ? destino.replace(/&amp;/g, "&") : null;
    } catch {
      return null;
    } finally {
      await new Promise((r) => setTimeout(r, PAUSA_ENTRE_LINKS_MS));
    }
  });
  filaLinksPromobit = vez.catch(() => null);
  return vez;
}

export interface LinkDaLoja {
  urlLoja: string;
  urlAfiliado: string;
  loja: LojaDetectada;
}

/**
 * Do link que o agregador entrega (com a tag DELE) ate o link da loja com a tag do usuario.
 * null = nao ha link de loja que de comissao pro usuario (ex.: vitrine /social/ do ML).
 */
export async function linkDaLojaComTag(destino: string, marca: Marca): Promise<LinkDaLoja | null> {
  let final = await seguirAteALoja(destino);
  // Vitrine de afiliado de terceiros no ML: abre a vitrine e pega o produto em destaque (sem a tag dele)
  if (ehVitrineML(final)) {
    const produto = await produtoDaVitrineML(final);
    if (!produto) return null;
    final = produto;
  }
  const host = hostDe(final);
  if (!host || /(^|\.)promobit\.com\.br$/.test(host) || /(^|\.)pechinchou\.com\.br$/.test(host)) return null;

  // So loja oficial (Amazon, Mercado Livre, Shopee, AliExpress). Site qualquer nao entra.
  const loja = detectarLoja(final);
  if (!ehLojaOficial(loja)) return null;
  // Link curto da Shopee que nao abriu ate o produto: e o link do agregador (comissao dele). Descarta.
  if (linkCurtoShopee(final)) return null;
  const conv = await finalizarLinkAfiliado(converterLinkAfiliado(final, marca), final);
  return { urlLoja: final, urlAfiliado: conv.urlAfiliado, loja: conv.loja };
}

/** Só preservar o preço como evidência se a própria fonte publicou a oferta simples
 * com data, valor em reais e o mesmo identificador do produto da loja. */
export function textoDoFeed(resumo:string,fonte:string,site:"pechinchou"|"promobit",registro:object,link:string,urlLoja:string){
  const d=registro as Record<string,unknown>, pe=site==="pechinchou";
  const data=String((pe?d.created_at:d.offerPublished)||"");
  const idade=Date.now()-Date.parse(data);
  const valor=pe?d.price:d.offerPrice, antigo=Number(pe?d.old_price:d.offerOldPrice);
  const titulo=String((pe?d.title:d.offerTitle)||"");
  const bruto=normal(titulo+" "+String(d.author_commentary||"")+" "+resumo);
  if(!fonte.startsWith("https://www."+site+".com.br/")||!titulo||!resumo.trim()||
    !Number.isFinite(idade)||idade<0||idade>=3600000||!/(?:Z|[+-]\d\d:?\d\d)$/i.test(data)||
    !/^\d+(?:\.\d{1,2})?$/.test(String(valor))||!(Number(valor)>0)||
    !identidade(link)||identidade(link)!==identidade(urlLoja)||
    /\b(?:cupons?|voucher|codigo|assinatura|recorrente|prime|pix|cartao|cashback|exclusiv[oa]|resgat\w*|moedas|frete pago|aplicativo|app|primeira compra|limitado|a partir|cupom|no carrinho|por unidade|compre \d|parcela\w*|regional|esgotad\w*)\b|r\$|https?:\/\//.test(bruto))return resumo;
  if(pe){
    if(d.status!=="ACTIVE"||!Array.isArray(d.coupons)||d.coupons.length!==0||d.exclusive!==false||
       d.warning||d.warning_temp||d.redeem_coupon||d.redeem_coupon_url||d.call_app||d.discount_coupon||d.is_coupon_bundle||
       d.eligibility_box||d.any_text_price||d.is_any_text_price||d.ame||d.quantity)return resumo;
  }else{
    if(!["APPROVED","TOP_OFFER"].includes(String(d.offerStatusName))||d.offerPriceType!=="NORMAL"||d.offerCoupon||
       !Array.isArray(d.offerTags)||d.offerTags.some(t=>normal(String(t?.name||""))!=="frete gratis"))return resumo;
  }
  const preco=Number(valor);
  const linha=antigo>preco && Number.isFinite(antigo)?"De "+moeda(antigo)+" por "+moeda(preco):"Por "+moeda(preco);
  return resumo+"\n"+linha+"\n"+urlLoja;
}

async function coletarPromobit(fonte: Fonte, marca: Marca): Promise<ResultadoColeta> {
  const db = getDb();
  const res: ResultadoColeta = {
    fonte_id: fonte.id,
    fonte_nome: fonte.nome,
    lidas: 0,
    novas: 0,
    duplicadas: 0,
    filtradas: 0,
    cupons: 0,
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const response = await fetch(fonte.url || "https://www.promobit.com.br/", {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "pt-BR,pt;q=0.9",
      },
    });
    clearTimeout(timer);

    if (!response.ok) {
      res.erro = `Promobit retornou HTTP ${response.status}.`;
      return res;
    }

    const html = await response.text();
    const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if (!match?.[1]) {
      res.erro = "Estrutura de dados do Promobit nao encontrada.";
      return res;
    }

    const json = JSON.parse(match[1]) as {
      props?: {
        pageProps?: {
          serverOffers?: { offers?: PromobitOffer[] };
          serverFeaturedOffers?: PromobitOffer[];
          serverCoupons?: PromobitCoupon[] | {coupons?:PromobitCoupon[]};
          coupons?: PromobitCoupon[];
          initialCoupons?: PromobitCoupon[];
        };
      };
    };

    const pp = json.props?.pageProps || {};
    const grupo=Array.isArray(pp.serverCoupons)?pp.serverCoupons:pp.serverCoupons?.coupons;
    if(fonte.url.includes("/cupons/") && ![grupo,pp.coupons,pp.initialCoupons].some(Array.isArray)){
      res.erro="Lista de cupons indisponível no Promobit.";
      return res;
    }
    const cuponsPromobit: PromobitCoupon[] = [
      ...(Array.isArray(grupo)?grupo:[]),
      ...(Array.isArray(pp.coupons)?pp.coupons:[]),
      ...(Array.isArray(pp.initialCoupons)?pp.initialCoupons:[]),
    ];
    const brutas: PromobitOffer[] = [
      ...(pp.serverOffers?.offers || []),
      ...(pp.serverFeaturedOffers || []),
    ];

    // Deduplica por offerId dentro da mesma coleta
    const vistas = new Set<number>();
    const lista = brutas
      .filter((o) => {
        if (!o.offerTitle || !o.offerId || vistas.has(o.offerId)) return false;
        vistas.add(o.offerId);
        return true;
      })
      .slice(0, 24);

    res.lidas = lista.length;

    const insertStmt = db.prepare(`
      INSERT INTO ofertas (
        id, marca_id, fonte_id, titulo, loja, preco, preco_antigo, desconto_pct,
        cupom, url_original, url_afiliado, imagem_url, hash_dedup, status,
        cliques, exemplo, origem_label, texto_original, criado_em, enviada_em
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'nova', 0, 0, ?, ?, ?, NULL)
    `);

    let consultasPromobit = 0;
    for (const o of lista) {
      if (consultasPromobit >= 6) break;
      const titulo = limparTituloOferta(o.offerTitle || "").slice(0, 140);
      const preco = Number(o.offerPrice) || 0;
      const oldRaw = Number(o.offerOldPrice) || 0;
      const precoAntigo = oldRaw > preco && preco > 0 ? oldRaw : null;
      const descontoPct =
        o.offerDiscontPercentage && o.offerDiscontPercentage > 0
          ? Math.round(o.offerDiscontPercentage)
          : precoAntigo && preco > 0
          ? Math.round(((precoAntigo - preco) / precoAntigo) * 100)
          : null;

      if (!passaNosFiltros(titulo, preco, marca)) {
        res.filtradas++;
        continue;
      }

      const urlOriginal = o.offerSlug
        ? `https://www.promobit.com.br/oferta/${o.offerSlug}/`
        : "https://www.promobit.com.br/";
      const hashDedup = `promobit:${o.offerId}`;

      if (jaExisteRecente(hashDedup, titulo, urlOriginal)) {
        registrarObservacao(hashDedup,preco);
        res.duplicadas++;
        continue;
      }
      const liberarPromobit = reservarDedup(hashDedup, titulo);

      // Link da loja de verdade (nunca a pagina do Promobit)
      if (
        !o.offerId ||
        promobitSemLinkDeLoja.has(o.offerId) ||
        /(^|\.)promobit\.com\.br$/i.test(o.storeDomain || "")
      ) {
        res.filtradas++;
        if (typeof liberarPromobit === "function") liberarPromobit();
        continue;
      }
      if (o.offerId) consultasPromobit++;
      const destino = o.offerId ? await destinoDaOfertaPromobit(o.offerId) : null;
      if (destino === PROMOBIT_BLOQUEADO) {
        res.erro = "Promobit limitou os acessos. As ofertas que faltaram entram na proxima coleta.";
        if (typeof liberarPromobit === "function") liberarPromobit();
        break;
      }
      const link = destino ? await linkDaLojaComTag(destino, marca) : null;
      if (!link) {
        if (destino) promobitSemLinkDeLoja.add(o.offerId);
        res.filtradas++;
        if (typeof liberarPromobit === "function") liberarPromobit();
        continue;
      }
      const mesmaUrl = db.prepare("SELECT 1 FROM ofertas WHERE url_original = ? LIMIT 1").get(link.urlLoja);
      if (mesmaUrl) {
        res.duplicadas++;
        if (typeof liberarPromobit === "function") liberarPromobit();
        continue;
      }

      const lojaFinal = mapearLojaPorDominio(o.storeDomain, o.storeName);
      const imagem = o.offerPhoto
        ? o.offerPhoto.startsWith("http")
          ? o.offerPhoto
          : `https://i.promobit.com.br${o.offerPhoto}`
        : "";
      const cupom = (o.offerCoupon || "").trim().toUpperCase();
      const criadoEm =
        o.offerPublished && !Number.isNaN(Date.parse(o.offerPublished))
          ? new Date(o.offerPublished).toISOString()
          : new Date().toISOString();
      const origemLabel = o.storeName ? `Promobit · ${o.storeName}` : "Promobit";

      insertStmt.run(
        gerarId("ofr"),
        marca.id,
        fonte.id,
        titulo,
        lojaFinal,
        preco,
        precoAntigo,
        descontoPct,
        cupom,
        link.urlLoja,
        link.urlAfiliado,
        imagem,
        hashDedup,
        origemLabel,
        textoDoFeed(`${titulo} — ${o.storeName || ""}`.slice(0, 300),fonte.url,"promobit",o,destino||"",link.urlLoja),
        criadoEm
      );

      if (cupom) {
        registrarCupomAutomatico(cupom, lojaFinal, titulo);
        res.cupons = (res.cupons || 0) + 1;
      }
      if (preco > 0) registrarPrecoHistorico(hashDedup, preco);
      res.novas++;
      if (typeof liberarPromobit === 'function') liberarPromobit();
    }

    // Importa tambem os cupons reais do Promobit direto no Radar de Cupons
    for (const c of cuponsPromobit) {
      if (!c || typeof c.couponCode!=="string" || (c.couponStatusName && c.couponStatusName!=="APPROVED") || (c.visibility && c.visibility!=="ALL")) continue;
      if (c.couponUntil && !(Date.parse(c.couponUntil)>Date.now())) continue;
      const cod = c.couponCode.trim().toUpperCase();
      if (cod.length < 4 || cod.length>80 || /\s/.test(cod)) continue;
      const lojaCup = mapearLojaPorDominio(c.storeDomain, c.storeName);
      if(db.prepare("SELECT 1 FROM cupons WHERE codigo=? AND loja=? LIMIT 1").get(cod,lojaCup))continue;
      const desc =
        c.couponDiscount || c.couponTitle || c.couponInstructions || `Cupom ${c.storeName || ""}`;
      registrarCupomAutomatico(cod, lojaCup, `${c.storeName ? `${c.storeName} · ` : ""}${desc}`);
      if(c.couponUntil) db.prepare("UPDATE cupons SET validade=? WHERE codigo=? AND loja=?").run(new Date(c.couponUntil).toISOString().slice(0,10),cod,lojaCup);
      res.cupons = (res.cupons || 0) + 1;
    }

    db.prepare(
      "UPDATE fontes SET ultima_coleta = ?, total_coletadas = total_coletadas + ? WHERE id = ?"
    ).run(new Date().toISOString(), res.novas, fonte.id);

    return res;
  } catch (err) {
    res.erro = err instanceof Error ? err.message : "Erro ao coletar Promobit.";
    return res;
  }
}

async function coletarAwinPromotions(fonte: Fonte, marca: Marca): Promise<ResultadoColeta> {
  const res: ResultadoColeta = {
    fonte_id: fonte.id,
    fonte_nome: fonte.nome,
    lidas: 0,
    novas: 0,
    duplicadas: 0,
    filtradas: 0,
    cupons: 0,
  };
  const cfg = getConfigOperacao();
  const token = (cfg.awin_api_token || process.env.AWIN_API_TOKEN || "").trim();
  if (!token) {
    res.erro = "Informe seu Awin API Token na Biblioteca de Fontes para sincronizar a Awin.";
    return res;
  }
  try {
    const response = await fetch(fonte.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ filters: { status: "active" }, pagination: { page: 1, pageSize: 50 } }),
    });
    if (!response.ok) {
      res.erro = `Awin API retornou HTTP ${response.status}.`;
      return res;
    }
    const json = (await response.json()) as {
      data?: Array<{
        title?: string;
        description?: string;
        voucher?: { code?: string };
        advertiser?: { name?: string };
        urlTracking?: string;
      }>;
    };
    const itens = json.data || [];
    res.lidas = itens.length;
    for (const it of itens) {
      const code = (it.voucher?.code || "").trim().toUpperCase();
      if (code) {
        registrarCupomAutomatico(
          code,
          "awin",
          `${it.advertiser?.name ? `${it.advertiser.name} · ` : ""}${it.title || it.description || "Cupom Awin"}`
        );
        res.cupons = (res.cupons || 0) + 1;
      }
    }
    const db = getDb();
    db.prepare(
      "UPDATE fontes SET ultima_coleta = ?, total_coletadas = total_coletadas + ? WHERE id = ?"
    ).run(new Date().toISOString(), res.cupons || 0, fonte.id);
    return res;
  } catch (err) {
    res.erro = err instanceof Error ? err.message : "Erro ao consultar Awin API.";
    return res;
  }
}

interface PechinchouPromo {
  id: number;
  title?: string;
  price?: string | number | null;
  old_price?: string | number | null;
  image?: string | null;
  long_url?: string | null;
  short_url?: string | null;
  status?: string | null;
  created_at?: string | null;
  store?: { name?: string | null; slug?: string | null } | null;
  subcategory?: { name?: string | null } | null;
  coupons?: Array<{ coupon?: string | null } | string> | null;
}

/** Pechinchou: a lista de ofertas vem embutida na pagina (como no Promobit), com link direto da loja. */
async function coletarPechinchou(fonte: Fonte, marca: Marca): Promise<ResultadoColeta> {
  const db = getDb();
  const res: ResultadoColeta = {
    fonte_id: fonte.id,
    fonte_nome: fonte.nome,
    lidas: 0,
    novas: 0,
    duplicadas: 0,
    filtradas: 0,
    cupons: 0,
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const response = await fetch(fonte.url || "https://www.pechinchou.com.br/", {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "pt-BR,pt;q=0.9",
      },
    });
    clearTimeout(timer);
    if (!response.ok) {
      res.erro = `Pechinchou retornou HTTP ${response.status}.`;
      return res;
    }

    const html = await response.text();
    const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if (!match?.[1]) {
      res.erro = "Estrutura de dados do Pechinchou nao encontrada.";
      return res;
    }
    const json = JSON.parse(match[1]) as {
      props?: { pageProps?: { promos?: { results?: PechinchouPromo[] } } };
    };
    const lista = (json.props?.pageProps?.promos?.results || []).slice(0, 30);
    res.lidas = lista.length;

    const insertStmt = db.prepare(`
      INSERT INTO ofertas (
        id, marca_id, fonte_id, titulo, loja, preco, preco_antigo, desconto_pct,
        cupom, url_original, url_afiliado, imagem_url, hash_dedup, status,
        cliques, exemplo, origem_label, texto_original, criado_em, enviada_em
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'nova', 0, 0, ?, ?, ?, NULL)
    `);

    for (const p of lista) {
      const titulo = limparTituloOferta(p.title || "").slice(0, 140);
      const preco = Number(p.price) || 0;
      const antigo = Number(p.old_price) || 0;
      const link = (p.long_url || p.short_url || "").trim();
      // Encerrada, sem preco (brinde/sorteio) ou sem link: nao e oferta para postar
      if (!titulo || !link || preco <= 0 || (p.status && p.status !== "ACTIVE")) {
        res.filtradas++;
        continue;
      }
      if (!passaNosFiltros(titulo, preco, marca)) {
        res.filtradas++;
        continue;
      }

      const hashDedup = `pechinchou:${p.id}`;
      if (jaExisteRecente(hashDedup, titulo)) {
        registrarObservacao(hashDedup,preco);
        res.duplicadas++;
        continue;
      }
      const liberar = reservarDedup(hashDedup, titulo);
      try {
        const lojaLink = await linkDaLojaComTag(link, marca);
        // Sem link de loja que credite o usuario (ex.: vitrine /social/ do ML de terceiros)
        if (!lojaLink) {
          res.filtradas++;
          continue;
        }
        const urlLoja = lojaLink.urlLoja;
        // Mesmo produto que ja chegou por outra fonte (mesmo link da loja)
        const mesmaUrl = db.prepare("SELECT 1 FROM ofertas WHERE url_original = ? LIMIT 1").get(urlLoja);
        if (mesmaUrl) {
          res.duplicadas++;
          continue;
        }
        const conv = { urlAfiliado: lojaLink.urlAfiliado, loja: lojaLink.loja };
        const precoAntigo = antigo > preco ? antigo : null;
        const desconto = precoAntigo ? Math.round(((precoAntigo - preco) / precoAntigo) * 100) : null;
        const cupom =
          (p.coupons || [])
            .map((c) => (typeof c === "string" ? c : c?.coupon || ""))
            .find((c) => c && c.trim().length >= 3)
            ?.trim()
            .toUpperCase() || "";
        const loja = conv.loja !== "outra" ? conv.loja : mapearLojaPorDominio(null, p.store?.name);
        const criadoEm =
          p.created_at && !Number.isNaN(Date.parse(p.created_at))
            ? new Date(p.created_at).toISOString()
            : new Date().toISOString();

        insertStmt.run(
          gerarId("ofr"),
          marca.id,
          fonte.id,
          titulo,
          loja,
          preco,
          precoAntigo,
          desconto,
          cupom,
          urlLoja,
          conv.urlAfiliado,
          p.image || "",
          hashDedup,
          p.store?.name ? `Pechinchou · ${p.store.name}` : "Pechinchou",
          textoDoFeed(`${titulo} — ${p.subcategory?.name || ""}`.slice(0, 300),fonte.url,"pechinchou",p,link,urlLoja),
          criadoEm
        );
        if (cupom) {
          registrarCupomAutomatico(cupom, loja, titulo);
          res.cupons = (res.cupons || 0) + 1;
        }
        registrarPrecoHistorico(hashDedup, preco);
        res.novas++;
      } finally {
        liberar();
      }
    }

    db.prepare(
      "UPDATE fontes SET ultima_coleta = ?, total_coletadas = total_coletadas + ? WHERE id = ?"
    ).run(new Date().toISOString(), res.novas, fonte.id);
    return res;
  } catch (err) {
    res.erro = err instanceof Error ? err.message : "Erro ao coletar Pechinchou.";
    return res;
  }
}

type AvisosEspelho={aoInserir:()=>void;aoLer:(post:number)=>void};
const estadoGlobal=globalThis as typeof globalThis & {__pepperLeituras?:{inicio:Map<string,number>;ocupados:Set<string>;pausa:number}};
const leituras=estadoGlobal.__pepperLeituras??={inicio:new Map<string,number>(),ocupados:new Set<string>(),pausa:0};
// O piloto já agenda a cada minuto. A variação de poucos segundos na ordem de leitura
// dos canais não deve pular um ciclo inteiro.
const INTERVALO_TELEGRAM_MS = 45_000;
/** Na primeira leitura de um canal, so entra o que saiu nessa janela (nao enche a fila de post velho). */
const JANELA_PRIMEIRA_LEITURA_MS = 30 * 60_000;

// Observação de fontes antes da deduplicação. Não comprova estoque ou cupom.
function observarCanal(fonte:string,data:string,url:string,preco:number,cupom:string){
 const produto=identidade(url);
 if(!produto || !(preco>0)||Date.parse(data)<Date.now()-86400000)return;
 try{
   const db=getDb();
   db.exec("CREATE TABLE IF NOT EXISTS pepper_sinais(produto TEXT,centavos INTEGER,cupom TEXT,fonte TEXT,instante INTEGER,PRIMARY KEY(produto,centavos,cupom,fonte))");
   db.prepare("INSERT INTO pepper_sinais VALUES(?,?,?,?,?) ON CONFLICT(produto,centavos,cupom,fonte) DO UPDATE SET instante=max(instante,excluded.instante)").run(produto,Math.round(preco*100),cupom||"",fonte,Date.parse(data));
   db.prepare("DELETE FROM pepper_sinais WHERE instante<?").run(Date.now()-86400000);
 }catch{console.warn("[Pepper] Não foi possível registrar observação do canal")}
}

function bancoTelegramPublico() {
  const db = getDb();
  db.exec("CREATE TABLE IF NOT EXISTS telegram_publico (fonte_id TEXT PRIMARY KEY, ultimo_post INTEGER NOT NULL)");
  return db;
}

// Evitar repetir imediatamente a mesma consulta quando uma foto falhar ou for vetada.
const fotosRetidas=new Set<string>();
function reterFoto(url:string){
 if(fotosRetidas.size>=500||fotosRetidas.has(url))return;
 fotosRetidas.add(url);
 setTimeout(()=>fotosRetidas.delete(url),5*60000).unref();
}
function medirCanal(fonte:string,res:ResultadoColeta,semPreco:number,semFoto:number,ultimo:string){
 try{
   const db=getDb();
   db.exec("CREATE TABLE IF NOT EXISTS pepper_fluxo(fonte TEXT, instante INTEGER, lidas INTEGER, novas INTEGER, duplicadas INTEGER, filtradas INTEGER, sem_preco INTEGER, sem_foto INTEGER, falha INTEGER, ultimo TEXT, PRIMARY KEY(fonte,instante))");
   const agora=Date.now();
   db.prepare("DELETE FROM pepper_fluxo WHERE fonte=? AND instante<?").run(fonte,agora-86400000);
   db.prepare("INSERT OR REPLACE INTO pepper_fluxo VALUES(?,?,?,?,?,?,?,?,?,?)").run(fonte,agora,res.lidas,res.novas,res.duplicadas,res.filtradas,semPreco,semFoto,res.erro?1:0,ultimo);
 }catch{console.warn("[Pepper] Falha no resumo do canal")}
}

async function coletarTelegramPublico(fonte: Fonte, marca: Marca, canal: string, avisos?:AvisosEspelho): Promise<ResultadoColeta> {
  const res: ResultadoColeta = { fonte_id: fonte.id, fonte_nome: fonte.nome, lidas: 0, novas: 0, duplicadas: 0, filtradas: 0 };
  const agora = Date.now();
  const chave=canal.toLowerCase();
  const minimo=avisos?20000:INTERVALO_TELEGRAM_MS;
  if(agora<leituras.pausa || leituras.ocupados.has(chave) || agora-(leituras.inicio.get(chave)||0)<minimo)return res;
  leituras.inicio.set(chave,agora);
  leituras.ocupados.add(chave);
  let semPreco=0,semFoto=0,ultimo="";

  try {
    const resposta = await fetchSeguro(urlPreviaTelegram(canal), {
      signal: AbortSignal.timeout(10_000),
      headers: { "User-Agent": "Mozilla/5.0 (compatible; pega-oferta)", Accept: "text/html" },
    });
    if (!resposta.ok) {
      if(resposta.status===429){
        const valor=resposta.headers.get("retry-after")||"";
        const espera=/^\d+$/.test(valor)?Number(valor)*1000:(Date.parse(valor)-Date.now());
        leituras.pausa=Math.max(leituras.pausa,Date.now()+Math.max(60000,espera||120000));
      }
      res.erro = "HTTP "+resposta.status+" ao ler o canal do Telegram.";
      return res;
    }
    const posts = lerPostsDaPrevia(await resposta.text());
    if (posts.length === 0) {
      res.erro = "Canal sem prévia pública. Use o link de um canal público (t.me/nome); grupo e canal privado não funcionam.";
      return res;
    }

    ultimo=posts[posts.length-1].data;
    avisos?.aoLer(Date.parse(ultimo));
    const leitura=Date.now();
    const db = bancoTelegramPublico();

    // Tentar a recuperação só quando o texto, data e produto identificam o post.
    // A conferência visual é compartilhada com a etapa de envio.
    if (canaisFotosAutorizadas.has(canal.toLowerCase())) {
      const pendentes = db.prepare(`
        SELECT id, titulo, texto_original, criado_em, url_original, preco
        FROM ofertas
        WHERE fonte_id = ?
        AND TRIM(COALESCE(imagem_url,'')) = ''
        AND status <> 'descartada'
        AND criado_em >= ?
        ORDER BY criado_em DESC LIMIT 20
      `).all(
        fonte.id,
        new Date(Date.now() - 3600000).toISOString()
      ) as Array<{
        url_original:string;
        preco:number;
        id: string;
        titulo: string;
        texto_original: string;
        criado_em: string;
      }>;

      for (const o of pendentes) {
        if (/^\s*lista\s*:/i.test(o.titulo)) continue;

        const iguais = posts.filter(p =>
          p.texto.slice(0,2000).trim() ===
            String(o.texto_original).trim() &&
          p.data &&
          Date.parse(p.data) === Date.parse(o.criado_em)
        );

        if (iguais.length !== 1) continue;

        const url = iguais[0].foto;
        if (!url) continue;

        if(fotosRetidas.has(url))continue;
        const origem = await origemFotoDoPost(canal, iguais[0], o);
        if (!origem) continue;
        const foto = await prepararImagemPublicacao(url);
        if(!foto)reterFoto(url);
        if (!foto) continue;

        const atualizada = db.prepare("UPDATE ofertas SET imagem_url = ? WHERE id = ? AND TRIM(COALESCE(imagem_url,'')) = ''").run(url, o.id);
        if (atualizada.changes) {
          if (origem !== "post") console.log("[Pepper-foto]", origem, "pendente", canal.toLowerCase());
          avisos?.aoInserir();
        }
      }
    }

    const cursor = db.prepare("SELECT ultimo_post FROM telegram_publico WHERE fonte_id = ?").get(fonte.id) as
      | { ultimo_post: number }
      | undefined;
    const novos = posts.filter((p) =>
      cursor ? p.id > cursor.ultimo_post : Boolean(p.data) && Date.parse(p.data) >= agora - JANELA_PRIMEIRA_LEITURA_MS
    );
    res.lidas = novos.length;

    const insertStmt = db.prepare(`
      INSERT INTO ofertas (
        id, marca_id, fonte_id, titulo, loja, preco, preco_antigo, desconto_pct,
        cupom, url_original, url_afiliado, imagem_url, hash_dedup, status,
        cliques, exemplo, origem_label, texto_original, criado_em, enviada_em
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'nova', 0, 0, ?, ?, ?, NULL)
    `);

    for (const post of novos) {
      // Uma data ausente não pode virar oferta recém-publicada.
      if(!post.data || !Number.isFinite(Date.parse(post.data)) || Date.parse(post.data)>Date.now()+60000){res.filtradas++;continue}
      // Não consultar lojas para posts sem valor nem cupom ou fora da janela do piloto.
      if(Date.parse(post.data)<Date.now()-6*3600000){res.filtradas++;continue}
      if(!(extrairPrecos(post.texto).preco>0)){
        semPreco++;
        if(!extrairCupom(post.texto)){res.filtradas++;continue}
      }
      const oferta = await parsearTextoOferta(post.texto, marca, true);

      // Recado, enquete, sorteio: sem preco e sem cupom nao e oferta
      if (oferta.preco <= 0 && !oferta.cupom) {
        res.filtradas++;
        continue;
      }
      // So link oficial de loja (Amazon, Mercado Livre, Shopee, AliExpress)
      if (!["amazon","mercadolivre","shopee","magalu","awin"].includes(oferta.loja) || !ehLojaOficial(oferta.loja) || !passaNosFiltros(oferta.titulo, oferta.preco, marca)) {
        res.filtradas++;
        continue;
      }

      if (!oferta.imagem_url && canaisFotosAutorizadas.has(chave) && !/^\s*lista\s*:/i.test(oferta.titulo)) {
        let metodo = "";
        if (post.foto && !fotosRetidas.has(post.foto)) {
          const origem = await origemFotoDoPost(canal, post, oferta);
          if (origem) {
            if (await prepararImagemPublicacao(post.foto)) {
              oferta.imagem_url = post.foto;
              metodo = origem;
            } else {
              reterFoto(post.foto);
            }
          }
        }
        // No Critical Hits, muitas fotos têm marca do canal. Após retenção, tentar a própria loja.
        if (!oferta.imagem_url && oferta.loja === "amazon" && (!post.foto || chave === "ofertasportateis")) {
          const url = await fotoAmazonPaginaDireta(oferta.url_original);
          if (url && !fotosRetidas.has(url)) {
            if (await prepararImagemPublicacao(url)) {
              oferta.imagem_url = url;
              metodo = "amazon_direta";
            } else {
              reterFoto(url);
            }
          }
        }
        if (metodo && metodo !== "post") console.log("[Pepper-foto]", metodo, "nova", chave);
      }
      observarCanal(fonte.id,post.data,oferta.url_original,oferta.preco,oferta.cupom);
      if (jaExisteRecente(oferta.hash_dedup, oferta.titulo, oferta.url_original) && !podeRenovarCanal(oferta.hash_dedup,oferta.url_original,oferta.titulo,post.data,oferta.preco,oferta.imagem_url||"")) {
        if(oferta.preco>0 && !db.prepare("SELECT 1 FROM historico_precos WHERE hash_dedup=? AND date(criado_em,'-4 hours')=date('now','-4 hours') AND preco<=? LIMIT 1").get(oferta.hash_dedup,oferta.preco)){
          registrarPrecoHistorico(oferta.hash_dedup,oferta.preco);
        }
        res.duplicadas++;
        continue;
      }
      const liberar = reservarDedup(oferta.hash_dedup, oferta.titulo);
      try {
        insertStmt.run(
          gerarId("ofr"),
          marca.id,
          fonte.id,
          oferta.titulo.slice(0, 140),
          oferta.loja,
          oferta.preco,
          oferta.preco_antigo,
          oferta.desconto_pct,
          oferta.cupom,
          oferta.url_original,
          oferta.url_afiliado,
          // Foto da loja ou mídia conferida do próprio post.
          oferta.imagem_url,
          oferta.hash_dedup,
          fonte.nome,
          post.texto.slice(0, 2000),
          post.data ? new Date(post.data).toISOString() : new Date().toISOString()
        );
        if (oferta.cupom) registrarCupomAutomatico(oferta.cupom, oferta.loja, oferta.titulo);
        if (oferta.preco > 0) registrarPrecoHistorico(oferta.hash_dedup, oferta.preco);
        if(!oferta.imagem_url)semFoto++;
        else if(avisos){
          console.log("[Pepper-tempo]",Math.round((leitura-Date.parse(post.data))/1000),Date.now()-leitura);
          avisos.aoInserir();
        }
        res.novas++;
      } finally {
        liberar();
      }
    }

    db.prepare(
      "INSERT INTO telegram_publico (fonte_id, ultimo_post) VALUES (?, ?) ON CONFLICT(fonte_id) DO UPDATE SET ultimo_post = MAX(ultimo_post, excluded.ultimo_post)"
    ).run(fonte.id, posts[posts.length - 1].id);
    db.prepare(
      "UPDATE fontes SET ultima_coleta = ?, total_coletadas = total_coletadas + ? WHERE id = ?"
    ).run(new Date().toISOString(), res.novas, fonte.id);
    return res;
  } catch (err) {
    res.erro = err instanceof Error ? err.message : "Erro ao ler o canal do Telegram.";
    return res;
  }finally{leituras.ocupados.delete(chave);medirCanal(fonte.id,res,semPreco,semFoto,ultimo)}
}


export async function coletarFonteRss(fonte: Fonte,avisos?:AvisosEspelho): Promise<ResultadoColeta> {
  const db = getDb();
  const res: ResultadoColeta = {
    fonte_id: fonte.id,
    fonte_nome: fonte.nome,
    lidas: 0,
    novas: 0,
    duplicadas: 0,
    filtradas: 0,
  };

  if (!fonte.url) {
    res.erro = "Fonte sem URL configurada.";
    return res;
  }

  const marca = db
    .prepare("SELECT * FROM marcas WHERE id = ?")
    .get(fonte.marca_id) as Marca | undefined;
  if (!marca) {
    res.erro = "Marca vinculada nao encontrada.";
    return res;
  }

  // Site de terceiro (agregador): so coleta se o usuario ligou e assumiu a responsabilidade (TERMOS.md)
  if (ehFonteDeTerceiro(fonte.url) && !fontesTerceirosLiberadas()) {
    res.erro = "Fonte de site de terceiro desligada. Para usar, ligue em Fontes (voce assume a responsabilidade).";
    return res;
  }

  // Roteamento automatico para Promobit (ofertas + cupons ao vivo) e Awin Promotions API
  if (/promobit\.com\.br/i.test(fonte.url)) {
    return coletarPromobit(fonte, marca);
  }
  if (/pechinchou\.com\.br/i.test(fonte.url)) {
    return coletarPechinchou(fonte, marca);
  }
  if (/api\.awin\.com\/publisher\//i.test(fonte.url)) {
    return coletarAwinPromotions(fonte, marca);
  }
  if (/^https:\/\/open-api\.affiliate\.shopee\.com\.br\/graphql/i.test(fonte.url)) {
    return coletarShopeeOficial(fonte, marca, { jaExisteRecente, reservarDedup });
  }

  const canalTelegram = /^(https?:\/\/)?(www\.)?(t|telegram)\.me\//i.test(fonte.url) ? canalTelegramDaUrl(fonte.url) : null;
  if (canalTelegram) {
    return coletarTelegramPublico(fonte, marca, canalTelegram,avisos);
  }

  if (fonte.tipo !== "rss") {
    res.erro = "Tipo de fonte nao suporta coleta HTTP.";
    return res;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const response = await fetch(fonte.url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "pega-oferta/1.0 (+https://github.com/pega-oferta)",
        Accept: "application/rss+xml, application/xml, text/xml, */*",
      },
    });
    clearTimeout(timer);

    if (!response.ok) {
      res.erro = `HTTP ${response.status} ao ler o feed.`;
      return res;
    }

    const xml = await response.text();
    const itens = xml.match(/<(?:item|entry)[\s\S]*?<\/(?:item|entry)>/gi) || [];
    const limiteItens = itens.slice(0, 15);
    res.lidas = limiteItens.length;

    const insertStmt = db.prepare(`
      INSERT INTO ofertas (
        id, marca_id, fonte_id, titulo, loja, preco, preco_antigo, desconto_pct,
        cupom, url_original, url_afiliado, imagem_url, hash_dedup, status,
        cliques, exemplo, origem_label, texto_original, criado_em, enviada_em
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'nova', 0, 0, ?, ?, ?, NULL)
    `);

    for (const bloco of limiteItens) {
      const titulo = limparTituloOferta(extrairTagXml(bloco, "title"));
      const descricao =
        extrairTagXml(bloco, "description") || extrairTagXml(bloco, "summary");
      let link = extrairTagXml(bloco, "link");
      if (!link) {
        const hrefMatch = bloco.match(/<link[^>]+href=["']([^"']+)["']/i);
        if (hrefMatch) link = hrefMatch[1];
      }
      if (!titulo || !link) continue;

      const textoCombinado = `${titulo}\n${descricao}`;
      const { preco, precoAntigo, descontoPct } = extrairPrecos(textoCombinado);
      const cupom = extrairCupom(textoCombinado);
      let imagem = extrairImagemXml(bloco);

      // Noticia nao e oferta: sem preco e sem cupom nao entra na fila
      if (preco <= 0 && !cupom) {
        res.filtradas++;
        continue;
      }

      if (!passaNosFiltros(titulo, preco, marca)) {
        res.filtradas++;
        continue;
      }

      const urlExpandida = await desencurtarUrl(link);
      if (!imagem) {
        const meta = await extrairMetadadosUrl(urlExpandida);
        imagem = meta.imagemUrl;
      }
      const hashDedup = extrairHashDedup(urlExpandida, titulo);

      if (jaExisteRecente(hashDedup, titulo, urlExpandida)) {
        res.duplicadas++;
        continue;
      }
      const liberarRss = reservarDedup(hashDedup, titulo);

      const conv = await finalizarLinkAfiliado(converterLinkAfiliado(urlExpandida, marca), urlExpandida);
      // So link oficial de loja (Amazon, Mercado Livre, Shopee, AliExpress)
      if (!ehLojaOficial(conv.loja)) {
        res.filtradas++;
        if (typeof liberarRss === "function") liberarRss();
        continue;
      }
      const lojaFinal = conv.loja;

      const pubDate = extrairTagXml(bloco, "pubDate") || extrairTagXml(bloco, "updated");
      const criadoEm =
        pubDate && !Number.isNaN(Date.parse(pubDate))
          ? new Date(pubDate).toISOString()
          : new Date().toISOString();

      insertStmt.run(
        gerarId("ofr"),
        marca.id,
        fonte.id,
        titulo.slice(0, 140),
        lojaFinal,
        preco,
        precoAntigo,
        descontoPct,
        cupom,
        urlExpandida,
        conv.urlAfiliado,
        imagem,
        hashDedup,
        fonte.nome,
        textoCombinado.slice(0, 500),
        criadoEm
      );
      if (cupom) registrarCupomAutomatico(cupom, lojaFinal, titulo);
      if (preco > 0) registrarPrecoHistorico(hashDedup, preco);
      res.novas++;
      if (typeof liberarRss === 'function') liberarRss();
    }

    db.prepare(
      "UPDATE fontes SET ultima_coleta = ?, total_coletadas = total_coletadas + ? WHERE id = ?"
    ).run(new Date().toISOString(), res.novas, fonte.id);

    return res;
  } catch (err) {
    res.erro = err instanceof Error ? err.message : "Erro ao coletar feed.";
    return res;
  }
}
