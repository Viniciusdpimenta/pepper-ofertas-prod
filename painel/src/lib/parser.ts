import {limparValores,normalizarTotal} from "./qualidade-pepper";
import { extrairMetadadosUrl as extrairMetaTelegram } from "./scraper-og-telegram";
import { fotoProdutoShopee } from "./shopee-api-telegram";
import {
  converterLinkAfiliado,
  desencurtarUrl,
  extrairHashDedup,
  formatarMoeda,
  chegouNaLoja,
  NOMES_LOJAS,
  type LojaDetectada,
} from "./afiliado";
import type { Marca } from "./db";
import { extrairMetadadosUrl } from "./scraper-og";
import { finalizarLinkAfiliado } from "./shopee-api";

export interface OfertaParseada {
  titulo: string;
  loja: LojaDetectada;
  preco: number;
  preco_antigo: number | null;
  desconto_pct: number | null;
  cupom: string;
  url_original: string;
  url_afiliado: string;
  imagem_url: string;
  convertido: boolean;
  hash_dedup: string;
  preview_mensagem: string;
}

function parseNumeroBR(str: string): number {
  const limpo = str.replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, "");
  const n = Number(limpo);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Valores que nao sao o preco do produto: parcela, frete, minimo de compra, cashback.
 * Frete so leva o valor colado nele ("frete R$ 15", "frete: R$ 15", "frete de R$ 15"). Qualquer outra
 * palavra no meio ("frete gratis por R$ 99") e o preco do produto e fica.
 */
const VALOR_QUE_NAO_E_PRECO =
  /(?:\d{1,2}\s*x\s*(?:de\s*)?|parcelas?\s+de\s*|frete\s*(?:fixo\s*)?(?:[:=-]\s*|de\s+|custa\s+|sai\s+(?:a\s+|por\s+)?)?|acima\s+de\s*|compras?\s+(?:a\s+partir\s+)?de\s*|m[ií]nimo\s+(?:de\s*)?|cashback\s+(?:de\s*)?|economi[az]e?\s+(?:de\s*)?)R\$\s*[\d.,]+/gi;

const RE_VALOR = /R\$\s*(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)/i;

// PEGA_QUALIDADE_COMERCIAL
export function extrairPrecos(texto: string): {
    preco: number;
    precoAntigo: number | null;
    descontoPct: number | null;
} {
    const vazio = {
        preco: 0,
        precoAntigo: null,
        descontoPct: null
    };

    const limpo = limparValores(normalizarTotal(texto))
        // Um subtotal entre parênteses não substitui o total do kit.
        .replace(/(\bpor\s*:?\s*R\$\s*[\d.]+,\d{2})[ \t]+\(R\$\s*[\d.]+,\d{2}\s*(?:cada(?:\s+pacotinho)?|(?:por|\/)\s*(?:unidade|unid\.?))\)/gi,"$1")
        .replace(/https?:\/\/\S+/gi, " ")
        .split(/\r?\n/)
        .filter(l => !/^[^\p{L}\p{N}]*(?:cupom|cashback|economia|desconto|frete|parcelamento)\b/iu.test(l))
        .map(l => l
            .replace(VALOR_QUE_NAO_E_PRECO, " ")
            .replace(/R\$\s*[\d.,]+\s*(?:off|de\s+desconto)\b/gi, " ")
            .replace(/(?:desconto|cupom)\s*(?:de|:)?\s*R\$\s*[\d.,]+/gi, " ")
        )
        .join("\n")
        .replace(/[*_~`]/g, "");

    const resultado = (preco: number, antigo: number | null) => ({
        preco,
        precoAntigo: antigo && antigo > preco ? antigo : null,
        descontoPct: antigo && antigo > preco
            ? Math.round((1 - preco / antigo) * 100)
            : null
    });

    const dePor = limpo.match(
        new RegExp("\\bde\\s*:?\\s*" + RE_VALOR.source +
        "[\\s\\S]{0,60}?\\bpor\\s*:?\\s*" +
        RE_VALOR.source, "i")
    );

    if (dePor) {
        const antigo = parseNumeroBR(dePor[1]);
        const preco = parseNumeroBR(dePor[2]);
        if (preco > 0) return resultado(preco, antigo);
    }

    const valores = [...new Set(
        Array.from(limpo.matchAll(
            new RegExp(RE_VALOR.source, "gi")
        ))
        .map(m => parseNumeroBR(m[1]))
        .filter(n => n > 0)
    )];

    if (valores.length === 1) {
        return resultado(valores[0], null);
    }

    return vazio;
}

/** Palavras que aparecem depois de "cupom"/"codigo" e nunca sao o codigo. */
const NAO_E_CUPOM = new Set([
  "DE", "DO", "DA", "POR", "PARA", "COM", "LINK", "LOJA", "OFERTA", "GRATIS", "ABAIXO", "ACIMA", "AQUI",
  "AGORA", "HOJE", "NO", "NA", "EXCLUSIVO", "EXCLUSIVA", "PROMOCIONAL", "DESCONTO", "DISPONIVEL", "VALIDO",
  "ATIVO", "APLICADO", "AUTOMATICO", "CARRINHO", "SITE", "APP", "PAGINA", "PRODUTO", "FRETE", "CUPOM",
  "CUPONS", "CODIGO", "NOVO", "NOVA", "SECRETO", "SECRETA", "ESPECIAL", "MELI", "SHOPEE", "AMAZON",
  "APLIQUE", "APLICAR", "RESGATE", "RESGATAR", "ATIVE", "ATIVAR", "SELECIONE", "CONFIRA", "COPIE", "COPIAR", "USAR", "CLIQUE", "PEGUE", "ANUNCIO",
]);

/**
 * O texto capturado tem cara de codigo de cupom? Codigo de verdade e escrito em maiusculas ou tem
 * numero (MELI20, VALE10). "use o cupom abaixo" nao vira o cupom ABAIXO.
 */
export function pareceCodigoCupom(bruto: string): boolean {
  const c = (bruto || "").trim();
  if (c.length < 4 || c.length > 22) return false;
  if (!/^[A-Za-z0-9_-]+$/.test(c)) return false;
  if (NAO_E_CUPOM.has(c.toUpperCase())) return false;
  return /\d/.test(c) || c === c.toUpperCase();
}

export function extrairCupom(texto: string): string {
    const limpo = texto.replace(/https?:\/\/\S+/gi, " ");

    const padrao =
        /\b(?:cupom|c[o\u00f3]digo)(?:[ \t]+promocional)?[ \t]*[:\-]?[ \t]*["'*]?([A-Za-z0-9_-]{4,22})\b/gi;

    for (const m of limpo.matchAll(padrao)) {
        const codigo = m[1];
        if (!/[A-Za-z]/.test(codigo)) continue;
        if (pareceCodigoCupom(codigo)) {
            return codigo.toUpperCase();
        }
    }

    return "";
}

/** Links que nunca sao da oferta: convite de grupo, rede social, etc. */
const HOST_NAO_E_OFERTA =
  /(^|\.)(chat\.whatsapp\.com|wa\.me|whatsapp\.com|t\.me|telegram\.me|instagram\.com|facebook\.com|fb\.me|youtube\.com|youtu\.be|tiktok\.com|twitter\.com|x\.com|linktr\.ee|discord\.gg)$/i;

function limparFimDoLink(u: string): string {
  return u.replace(/[.,;:!?*_~'"”’)\]]+$/, "");
}

/** Todos os links da mensagem, na ordem, sem convite de grupo/rede social. Aceita link sem "https://". */
export function extrairUrls(texto: string): string[] {
  const achados: Array<{ pos: number; url: string }> = [];
  for (const m of texto.matchAll(/https?:\/\/[^\s<>()]+/gi)) {
    achados.push({ pos: m.index ?? 0, url: limparFimDoLink(m[0]) });
  }
  // Grupo de WhatsApp costuma mandar o link sem "https://" (ex.: amzn.to/xyz, link.amazon/abc, meli.la/abc)
  const semEsquema =
    /(?:^|[\s(*_~])((?:[a-z0-9-]+\.)*(?:amzn\.[a-z]{2,3}|a\.co|[a-z0-9-]+\.amazon|amazon\.com(?:\.br)?|meli\.la|mercadoli[vb]re\.com(?:\.br)?|shopee\.com\.br|shope\.ee|shp\.ee|aliexpress\.com|bit\.ly|tinyurl\.com|cutt\.ly|tidd\.ly)\/[^\s<>()]+)/gi;
  for (const m of texto.matchAll(semEsquema)) {
    if (/https?:\/\/$/i.test(texto.slice(0, (m.index ?? 0) + m[0].indexOf(m[1])))) continue;
    achados.push({ pos: m.index ?? 0, url: `https://${limparFimDoLink(m[1])}` });
  }
  const vistos = new Set<string>();
  return achados
    .sort((a, b) => a.pos - b.pos)
    .map((a) => a.url)
    .filter((u) => {
      let host = "";
      try {
        host = new URL(u).hostname;
      } catch {
        return false;
      }
      if (HOST_NAO_E_OFERTA.test(host) || vistos.has(u)) return false;
      vistos.add(u);
      return true;
    });
}

export function extrairUrl(texto: string): string {
  return extrairUrls(texto)[0] || "";
}

/** Abre os links da mensagem (ate 4) e fica com o primeiro que chega numa loja oficial. */
export async function urlDaLojaNaMensagem(texto: string): Promise<{ encontrada: string; expandida: string }> {
  const urls = extrairUrls(texto).slice(0, 4);
  let primeiro = { encontrada: urls[0] || "", expandida: "" };
  for (const u of urls) {
    const exp = await desencurtarUrl(u);
    if (!primeiro.expandida) primeiro = { encontrada: u, expandida: exp };
    if (chegouNaLoja(exp)) return { encontrada: u, expandida: exp };
  }
  return primeiro;
}

export function limparTituloOferta(raw: string): string {
  raw = (raw || "").replace(/^\s*d[eê]\s+uma\s+olhada\s+em\s+/i, "");
  return (raw || "")
    .replace(/[\uFE0F\u200D]/g, "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{231A}\u{231B}\u{25AA}-\u{25FF}\u{2B50}\u{2B55}]/gu, "")
    .replace(/[*_~`]/g, "")
    .replace(/^[\s•\-–—|\]>]+|[\s•\-–—|\[]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function limparUrlPlaceholder(urlStr: string): string {
  if (!urlStr) return "";
  try {
    const u = new URL(urlStr);
    const placeholders = new Set([
      "suatag-20",
      "sua_tag_ml",
      "an_seu_id_shopee",
      "seu_id_shopee",
      "seu_id_aliexpress",
      "seu_id_awin",
      "pegaoferta-20",
    ]);
    for (const [k, v] of Array.from(u.searchParams.entries())) {
      if (placeholders.has(v.toLowerCase())) {
        u.searchParams.delete(k);
      }
    }
    return u.toString();
  } catch {
    return urlStr;
  }
}



const PALAVRAS_MINUSCULAS = new Set(["de", "da", "do", "das", "dos", "e", "em", "na", "no", "nas", "nos", "para", "com", "sem", "por", "a", "o", "as", "os"]);

/** Extrai um titulo legivel do proprio slug da URL quando o usuario cola so o link e a loja bloqueia leitura HTML. */
export function tituloDoSlugDaUrl(urlStr: string): string {
  if (!urlStr) return "";
  try {
    const u = new URL(urlStr);
    const host = u.hostname.toLowerCase();
    const path = decodeURIComponent(u.pathname);
    let slug = "";
    if (/(^|\.)(magazineluiza|magazinevoce|magalu)\.com\.br$/.test(host)) {
      const m = path.match(/(?:\/magazine[^/]+)?\/([^/]+)\/p\/[a-z0-9]{6,14}(?:\/|$)/i);
      if (m) slug = m[1].replace(/-\d{7,14}$/, "");
    } else if (/^(?:www\.)?mercadolivre\.com\.br$/.test(host)) {
      const m = path.match(/^\/([^/]+)\/(?:p\/MLB\d+|up\/MLBU\d+)/i);
      if (m) slug = m[1];
    } else if (host === "produto.mercadolivre.com.br") {
      const m = path.match(/^\/MLB-\d+-([^/]+?)(?:-_JM)?\/?$/i);
      if (m) slug = m[1];
    } else if (/(^|\.)shopee\.com\.br$/.test(host)) {
      const m = path.match(/^\/([^/]+)-i\.\d+\.\d+\/?$/i);
      if (m) slug = m[1];
    } else if (/(^|\.)amazon\.com\.br$/.test(host)) {
      const m = path.match(/^\/([^/]+)\/(?:dp|gp\/product)\/[A-Z0-9]{10}/i);
      if (m) slug = m[1];
    }
    const palavras = slug
      .replace(/[-_+]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .split(" ")
      .filter(Boolean);
    if (palavras.length < 2) return "";
    const formatado = palavras
      .map((w, idx) => {
        const low = w.toLowerCase();
        if (idx > 0 && PALAVRAS_MINUSCULAS.has(low)) return low;
        if (/^\d+(?:ml|l|g|kg|w|v|cm|mm|gb|tb|pol|x\d+)?$/i.test(w)) return w;
        if (idx > 0 && /^\d+$/.test(palavras[idx - 1]) && /^(?:ml|mg|g|kg|cm|mm|gb|tb|pol)$/.test(low)) return low;
        return low.charAt(0).toUpperCase() + low.slice(1);
      })
      .join(" ")
      .slice(0, 140);
    return formatado.length >= 6 ? formatado : "";
  } catch {
    return "";
  }
}

export function extrairTitulo(texto: string): string {
    const linhas = texto.split(/\r?\n/).map(raw => ({
        caixa: /^\s*\u{1F4E6}/u.test(raw),
        marcada: /^\s*\u{1F6CD}/u.test(raw),
        titulo: limparTituloOferta(
            raw.normalize("NFKC")
                .replace(/https?:\/\/\S+/gi, "")
                .replace(/\s*(?:de\s+)?R\$\s*[\d.,]+.*$/i, "")
                .replace(/\s+#.*$/g, "")
        )
    }));

    const validas = linhas.filter(({ titulo }) => {
        if (titulo.length < 6) return false;

        if (/^(compre|comprar|clique|acesse|link|cupom|use o cupom|aplique|codigo|frete|cashback|economia|desconto|lista|por\b|de\s*:|oferta sem titulo)/i.test(titulo)) {
            return false;
        }

        if (/^[#|]/.test(titulo)) return false;
        if (/^[A-Z0-9_-]{5,22}$/.test(titulo) && /\d/.test(titulo)) return false;
        if (!/\p{L}/u.test(titulo)) return false;

        return true;
    });

    const semChamada=validas.filter(l=>!/^(\d+\s*[xX]?\s*)?(selecione|de \d|aproveite|na compra|aplicar|mínimo)\b/i.test(l.titulo));
    const ehHype = (s: string) => /^(?:corre+|olha |aproveite|saiu |baixou|preção|só hoje|novo cupom|atenção|oferta do dia|oferta em\s+\d|cupom|resgate|achadinhos|ofertas imperdíveis|tua |seu |sua |cad[eê] |j[aá] garante|vamo |pode at[eé] |guarde |pra quem )/i.test(s);
    const escolhida =
        validas.find(l => l.caixa) ||
        validas.find(l => l.marcada) ||
        (/^\s*🥉/mu.test(texto) && semChamada.find(l=>l.titulo.length>9 && l.titulo!==l.titulo.toUpperCase())) ||
        validas.find(l => l.titulo.length>=10 && !ehHype(l.titulo) && l.titulo!==l.titulo.toUpperCase()) ||
        validas.find(l => l.titulo.length>=10 && !ehHype(l.titulo) && /\d/.test(l.titulo)) || validas[0];

    return escolhida
        ? escolhida.titulo.slice(0, 140)
        : "Oferta sem titulo";
}

export function formatarMensagemOferta(
  oferta: {
    titulo: string;
    loja: string;
    preco: number;
    preco_antigo: number | null;
    desconto_pct: number | null;
    cupom: string;
    url_afiliado: string;
    imagem_url: string;
  },
  template: string,
  extras?: { marca?: string; vitrine?: string }
): string {
  const nomeLoja =
    NOMES_LOJAS[(oferta.loja as LojaDetectada) || "outra"] || oferta.loja;

  const temAntigo = Boolean(
    oferta.preco > 0 && oferta.preco_antigo && oferta.preco_antigo > oferta.preco
  );
  const economiaVal = temAntigo && oferta.preco_antigo ? oferta.preco_antigo - oferta.preco : 0;
  const economiaFmt = economiaVal > 0 ? formatarMoeda(economiaVal) : "";
  const parcelasFmt = "";

  let blocoPreco = "";
  if (temAntigo && oferta.preco_antigo) {
    const desc = oferta.desconto_pct ? ` (-${oferta.desconto_pct}%)` : "";
    blocoPreco = `De ~${formatarMoeda(oferta.preco_antigo)}~ por *${formatarMoeda(
      oferta.preco
    )}*${desc}`;
  } else if (oferta.preco > 0) {
    blocoPreco = `Por *${formatarMoeda(oferta.preco)}*`;
  }

  const blocoCupom = oferta.cupom ? `🏷️ Cupom: \`${oferta.cupom}\`` : "";
  const tituloLimpo = limparTituloOferta(oferta.titulo) || oferta.titulo;
  const linkLimpo = limparUrlPlaceholder(oferta.url_afiliado);

  const mapa: Record<string, string> = {
    "{{titulo}}": tituloLimpo,
    "{{preco}}": oferta.preco > 0 ? formatarMoeda(oferta.preco) : "",
    "{{preco_antigo}}": temAntigo && oferta.preco_antigo ? formatarMoeda(oferta.preco_antigo) : "",
    "{{desconto}}": oferta.desconto_pct ? `${oferta.desconto_pct}%` : "",
    "{{economia}}": economiaFmt,
    "{{parcelas}}": parcelasFmt,
    "{{cupom}}": oferta.cupom || "",
    "{{loja}}": nomeLoja,
    "{{link}}": linkLimpo,
    "{{bloco_preco}}": blocoPreco,
    "{{bloco_cupom}}": blocoCupom,
    "{{marca}}": extras?.marca || "",
    "{{vitrine}}": extras?.vitrine || "",
  };

  // Processa linha por linha: se uma linha continha variaveis opcionais que ficaram vazias, remove a linha inteira para nao deixar lixo visual
  const linhas = template.split(/\r?\n/);
  const saida: string[] = [];
  for (const linha of linhas) {
    const varsNaLinha = linha.match(/\{\{[a-z_]+\}\}/g) || [];
    let substituida = linha;
    for (const [k, v] of Object.entries(mapa)) {
      substituida = substituida.replaceAll(k, v);
    }
    if (varsNaLinha.length > 0) {
      const algumaPreenchida = varsNaLinha.some((v) => Boolean(mapa[v]));
      if (!algumaPreenchida) continue;
    }
    saida.push(substituida.replace(/[ \t]+$/g, ""));
  }

  return saida.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export async function parsearTextoOferta(
  textoBruto: string,
  marca: Marca,
  exigirFotoDaLoja = false
): Promise<OfertaParseada> {
  const { encontrada: urlEncontrada, expandida: urlExpandida } = await urlDaLojaNaMensagem(textoBruto);
  
const meta = urlExpandida
    ? exigirFotoDaLoja
        ? await extrairMetaTelegram(urlExpandida, true)
        : await extrairMetadadosUrl(urlExpandida)
    : { imagemUrl: "", tituloPagina: "" };

if (exigirFotoDaLoja && urlExpandida && !meta.imagemUrl) {
    meta.imagemUrl = await fotoProdutoShopee(urlExpandida)
        .catch(() => "");
}

  const { preco, precoAntigo, descontoPct } = extrairPrecos(textoBruto);
  const cupom = extrairCupom(textoBruto);
  const tituloExtraido = extrairTitulo(textoBruto);
  const titulo = tituloExtraido !== "Oferta sem titulo"
    ? tituloExtraido
    : meta.tituloPagina
      ? meta.tituloPagina.slice(0, 140)
      : tituloDoSlugDaUrl(urlExpandida) || tituloExtraido;

  const conv = urlExpandida
    ? await finalizarLinkAfiliado(converterLinkAfiliado(urlExpandida, marca), urlExpandida)
    : { urlAfiliado: "", loja: "outra" as LojaDetectada, convertido: false };

  const hashDedup = extrairHashDedup(urlExpandida || titulo, titulo);

  const preview = formatarMensagemOferta(
    {
      titulo,
      loja: conv.loja,
      preco,
      preco_antigo: precoAntigo,
      desconto_pct: descontoPct,
      cupom,
      url_afiliado: conv.urlAfiliado || urlEncontrada,
    imagem_url: meta.imagemUrl,
    },
    marca.template_mensagem
  );

  return {
    titulo,
    loja: conv.loja,
    preco,
    preco_antigo: precoAntigo,
    desconto_pct: descontoPct,
    cupom,
    url_original: urlExpandida || urlEncontrada,
    url_afiliado: conv.urlAfiliado || urlEncontrada,
    imagem_url: meta.imagemUrl,
    convertido: conv.convertido,
    hash_dedup: hashDedup,
    preview_mensagem: preview,
  };
}
