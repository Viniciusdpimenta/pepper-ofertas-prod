import sharp from "sharp";
import { getDb, type Oferta } from "./db";
import { prepararImagemPublicacao } from "./imagem-publicacao";
import { moeda, tituloLimpo } from "./qualidade-pepper";
import { classificarComercial, motivoForaDoFoco, pesoComercial } from "./prioridade-comercial";

export interface StoryCandidata {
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
  criado_em: string;
  legenda_pronta: string;
}

const LOJA_ESTILO: Record<string, { nome: string; bg: string; fg: string }> = {
  shopee: { nome: "SHOPEE OFICIAL", bg: "#EE4D2D", fg: "#FFFFFF" },
  mercadolivre: { nome: "MERCADO LIVRE", bg: "#FFE600", fg: "#2D3277" },
  amazon: { nome: "AMAZON BRASIL", bg: "#FF9900", fg: "#111111" },
  magalu: { nome: "MAGALU OFICIAL", bg: "#0086FF", fg: "#FFFFFF" },
};

function escXml(s: string): string {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function limparParaSvg(s: string): string {
  // Remove emojis/simbolos fora do conjunto suportado pela DejaVu Sans para evitar quadrados
  return String(s || "")
    .normalize("NFKC")
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

function quebrarLinhas(texto: string, maxChars: number, maxLinhas: number): string[] {
  const palavras = limparParaSvg(texto).split(/\s+/).filter(Boolean);
  const linhas: string[] = [];
  let atual = "";
  for (const p of palavras) {
    const prox = atual ? `${atual} ${p}` : p;
    if (prox.length <= maxChars) {
      atual = prox;
    } else {
      if (atual) linhas.push(atual);
      atual = p.length > maxChars ? p.slice(0, maxChars - 1) + "..." : p;
      if (linhas.length >= maxLinhas) break;
    }
  }
  if (atual && linhas.length < maxLinhas) linhas.push(atual);
  if (linhas.length === maxLinhas) {
    const usado = linhas.join(" ");
    const original = palavras.join(" ");
    if (original.length > usado.length + 2) {
      linhas[maxLinhas - 1] = linhas[maxLinhas - 1].replace(/\s+\S*$/, "").slice(0, maxChars - 3) + "...";
    }
  }
  return linhas.length ? linhas : ["Oferta selecionada"];
}

export function listarOfertasParaStories(limite = 8): StoryCandidata[] {
  const db = getDb();
  const corte = new Date(Date.now() - 24 * 3600_000).toISOString();
  const rows = db.prepare(`
    SELECT o.* FROM envios e
    JOIN ofertas o ON o.id = e.oferta_id
    WHERE e.canal = 'whatsapp_baileys'
      AND e.status = 'enviado'
      AND e.criado_em >= ?
      AND o.preco > 0
      AND TRIM(COALESCE(o.imagem_url, '')) != ''
      AND TRIM(COALESCE(o.url_afiliado, '')) != ''
    ORDER BY e.criado_em DESC
    LIMIT 240
  `).all(corte) as unknown as Oferta[];

  const scored = rows
    .filter((o) => !motivoForaDoFoco(o.titulo))
    .map((o) => {
      const cat = classificarComercial(o.titulo).categoria;
      const peso = pesoComercial(o.titulo, o.preco);
      const desc = Number(o.desconto_pct || 0);
      const bonusFoco = ["Moda feminina", "Calçados", "Acessórios", "Beleza", "Casa", "Cozinha"].includes(cat) ? 16 : 0;
      return { o, cat, score: peso * 3 + bonusFoco + Math.min(45, desc) };
    })
    .sort((a, b) => b.score - a.score);

  const out: StoryCandidata[] = [];
  const vistos = new Set<string>();
  const porCat = new Map<string, number>();

  for (const item of scored) {
    if (out.length >= limite) break;
    const chave = (item.o.hash_dedup || item.o.id).toLowerCase();
    if (vistos.has(chave)) continue;
    const cnt = porCat.get(item.cat) || 0;
    if (cnt >= 3 && out.length < 6) continue;
    vistos.add(chave);
    porCat.set(item.cat, cnt + 1);

    const o = item.o;
    const tit = tituloLimpo(o.titulo);
    const lojaNome = ({ amazon: "Amazon", mercadolivre: "Mercado Livre", shopee: "Shopee", magalu: "Magalu" } as Record<string, string>)[o.loja] || o.loja;
    const descTxt = o.desconto_pct && o.desconto_pct >= 15 ? ` (${o.desconto_pct}% OFF)` : "";
    const cupTxt = o.cupom ? `\n🎟️ Cupom: ${o.cupom}` : "";
    const legenda = `🔥 CORRE! ${tit}\n💰 Por apenas ${moeda(o.preco)}${descTxt} na ${lojaNome}${cupTxt}\n👉 ${o.url_afiliado}`;

    out.push({
      id: o.id,
      titulo: tit,
      categoria: item.cat,
      loja: o.loja,
      loja_nome: lojaNome,
      preco: o.preco,
      preco_antigo: o.preco_antigo ?? null,
      desconto_pct: o.desconto_pct ?? null,
      cupom: o.cupom || "",
      url_afiliado: o.url_afiliado,
      criado_em: o.criado_em,
      legenda_pronta: legenda,
    });
  }
  return out;
}

const cacheStories = new Map<string, { exp: number; buf: Buffer }>();

export async function gerarStoryPng(ofertaId: string, chamadaCustom?: string): Promise<Buffer | null> {
  const chamadaLimpa = limparParaSvg(chamadaCustom || "").slice(0, 26).toUpperCase();
  const cacheKey = `${ofertaId}:${chamadaLimpa}`;
  const cached = cacheStories.get(cacheKey);
  if (cached && cached.exp > Date.now()) return cached.buf;

  const db = getDb();
  const oferta = db.prepare("SELECT * FROM ofertas WHERE id = ? LIMIT 1").get(ofertaId) as unknown as Oferta | undefined;
  if (!oferta || !oferta.imagem_url || !(oferta.preco > 0)) return null;

  const fotoBase = await prepararImagemPublicacao(oferta.imagem_url);
  if (!fotoBase) return null;

  const W = 1080;
  const H = 1920;

  // Foto limpa centralizada em 780x720 sobre fundo branco
  const fotoRedim = await sharp(fotoBase)
    .resize(780, 720, { fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 1 } })
    .flatten({ background: "#ffffff" })
    .png()
    .toBuffer();

  const desc = oferta.desconto_pct && oferta.desconto_pct >= 15 ? Math.round(oferta.desconto_pct) : 0;
  const headline = chamadaLimpa || (desc >= 25 ? `CORRE! ${desc}% OFF` : "CORRE! IMPERDÍVEL");
  const estiloLoja = LOJA_ESTILO[oferta.loja] || { nome: (oferta.loja || "LOJA OFICIAL").toUpperCase(), bg: "#374151", fg: "#FFFFFF" };
  const linhasTit = quebrarLinhas(tituloLimpo(oferta.titulo), 34, 2);
  const precoAtualTxt = moeda(oferta.preco);
  const precoAntigoTxt =
    oferta.preco_antigo && oferta.preco_antigo > oferta.preco ? `DE ${moeda(oferta.preco_antigo)}` : "";
  const cupomTxt = oferta.cupom ? `CUPOM: ${limparParaSvg(oferta.cupom).toUpperCase().slice(0, 24)}` : "";

  const precoFontSize = precoAtualTxt.length >= 11 ? 86 : 102;
  const tituloY1 = linhasTit.length === 1 ? 1275 : 1248;
  const tituloY2 = 1304;
  const precoBoxY = precoAntigoTxt ? 1405 : 1385;

  const bgSvg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="0.2" y2="1">
        <stop offset="0%" stop-color="#22070B"/>
        <stop offset="48%" stop-color="#4A0D17"/>
        <stop offset="100%" stop-color="#170508"/>
      </linearGradient>
      <radialGradient id="glow" cx="50%" cy="38%" r="48%">
        <stop offset="0%" stop-color="#FF4D4D" stop-opacity="0.34"/>
        <stop offset="100%" stop-color="#FF4D4D" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="pricePill" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#E11D48"/>
        <stop offset="100%" stop-color="#F97316"/>
      </linearGradient>
    </defs>

    <rect width="${W}" height="${H}" fill="url(#bg)"/>
    <rect width="${W}" height="${H}" fill="url(#glow)"/>

    <!-- Marca topo -->
    <rect x="335" y="76" width="410" height="58" rx="29" fill="#FFFFFF" fill-opacity="0.11" stroke="#FDA4AF" stroke-opacity="0.45" stroke-width="2"/>
    <circle cx="378" cy="105" r="11" fill="#F97316"/>
    <text x="552" y="116" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="27" font-weight="700" letter-spacing="3" fill="#FFF1F2">PEPPER OFERTAS</text>

    <!-- Headline de urgencia -->
    <text x="540" y="218" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="66" font-weight="800" fill="#FDE047">${escXml(headline)}</text>

    <!-- Selo loja oficial -->
    <rect x="355" y="248" width="370" height="54" rx="27" fill="${estiloLoja.bg}"/>
    <text x="540" y="284" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="26" font-weight="700" letter-spacing="2" fill="${estiloLoja.fg}">${escXml(estiloLoja.nome)}</text>

    <!-- Card branco central para foto do produto -->
    <rect x="96" y="344" width="888" height="824" rx="44" fill="#000000" fill-opacity="0.28"/>
    <rect x="90" y="336" width="888" height="824" rx="44" fill="#FFFFFF"/>

    <!-- Titulo do produto (ate 2 linhas) -->
    <text x="540" y="${tituloY1}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="40" font-weight="700" fill="#FFFFFF">${escXml(linhasTit[0])}</text>
    ${linhasTit[1] ? `<text x="540" y="${tituloY2}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="40" font-weight="700" fill="#FFFFFF">${escXml(linhasTit[1])}</text>` : ""}

    <!-- Preco antigo riscado -->
    ${precoAntigoTxt ? `<text x="540" y="1380" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="34" font-weight="600" fill="#FDA4AF" text-decoration="line-through">${escXml(precoAntigoTxt)}</text>` : ""}

    <!-- Pill gigante de preco -->
    <rect x="135" y="${precoBoxY}" width="810" height="168" rx="36" fill="url(#pricePill)"/>
    <text x="540" y="${precoBoxY + 118}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="${precoFontSize}" font-weight="800" fill="#FFFFFF">${escXml(precoAtualTxt)}</text>

    <!-- Cupom (se houver) -->
    ${cupomTxt ? `
      <rect x="230" y="${precoBoxY + 190}" width="620" height="62" rx="18" fill="#1F0A0E" stroke="#FDE047" stroke-width="3" stroke-dasharray="10 6"/>
      <text x="540" y="${precoBoxY + 231}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="30" font-weight="700" fill="#FDE047">${escXml(cupomTxt)}</text>
    ` : ""}

    <!-- Rodape CTA -->
    <line x1="160" y1="1715" x2="920" y2="1715" stroke="#FFFFFF" stroke-opacity="0.2" stroke-width="2"/>
    <text x="540" y="1778" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="34" font-weight="800" fill="#FFFFFF">PEÇA O LINK NO PRIVADO OU NO GRUPO!</text>
    <text x="540" y="1828" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="25" font-weight="400" fill="#FECDD3">Só lojas oficiais  •  Preço sujeito a alteração na loja</text>
  </svg>`;

  const overlays: Array<{ input: Buffer; top: number; left: number }> = [
    { input: fotoRedim, top: 388, left: 144 },
  ];

  if (desc >= 15) {
    const badgeSvg = `<svg width="240" height="86" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="0" width="240" height="86" rx="24" fill="#E11D48"/>
      <text x="120" y="56" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="38" font-weight="800" fill="#FFFFFF">-${desc}% OFF</text>
    </svg>`;
    overlays.push({ input: Buffer.from(badgeSvg), top: 360, left: 716 });
  }

  const out = await sharp(Buffer.from(bgSvg))
    .composite(overlays)
    .png({ compressionLevel: 8 })
    .toBuffer();

  if (cacheStories.size > 40) cacheStories.clear();
  cacheStories.set(cacheKey, { exp: Date.now() + 10 * 60_000, buf: out });
  return out;
}
