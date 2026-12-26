import { getDb, gerarId, type Oferta } from "./db";
import { cabecalhosWhatsapp } from "./segredo-interno";
import { prepararImagemPublicacao } from "./imagem-publicacao";
import { moeda, normal, tituloLimpo } from "./qualidade-pepper";
import { classificarComercial, motivoForaDoFoco, pesoComercial } from "./prioridade-comercial";

const WA_URL = (process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");

export interface ComunidadeConfig {
  id: number;
  mensagens_diarias_ativas: number;
  hora_mensagem_diaria: number;
  top5_ativo: number;
  hora_top5: number;
  bot_pedidos_ativo: number;
  antilink_ativo: number;
  link_convite_grupo: string;
  nome_bot: string;
  indice_rotacao: number;
  ultimo_dia_diaria: string;
  ultimo_dia_top5: string;
}

export interface BotPedido {
  id: string;
  grupo_jid: string;
  usuario_jid: string;
  usuario_nome: string;
  termo_bruto: string;
  termo_busca: string;
  preco_max: number;
  status: string;
  oferta_atendida_id: string;
  criado_em: string;
  expira_em: string;
  atendido_em: string;
}

let tabelasCriadas = false;

export function garantirTabelasComunidade() {
  if (tabelasCriadas) return;
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS comunidade_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      mensagens_diarias_ativas INTEGER NOT NULL DEFAULT 1,
      hora_mensagem_diaria INTEGER NOT NULL DEFAULT 10,
      top5_ativo INTEGER NOT NULL DEFAULT 1,
      hora_top5 INTEGER NOT NULL DEFAULT 20,
      bot_pedidos_ativo INTEGER NOT NULL DEFAULT 1,
      antilink_ativo INTEGER NOT NULL DEFAULT 1,
      link_convite_grupo TEXT NOT NULL DEFAULT '',
      nome_bot TEXT NOT NULL DEFAULT '@PepperTech',
      indice_rotacao INTEGER NOT NULL DEFAULT 0,
      ultimo_dia_diaria TEXT NOT NULL DEFAULT '',
      ultimo_dia_top5 TEXT NOT NULL DEFAULT ''
    );
    INSERT OR IGNORE INTO comunidade_config (id) VALUES (1);

    CREATE TABLE IF NOT EXISTS bot_pedidos (
      id TEXT PRIMARY KEY,
      grupo_jid TEXT NOT NULL,
      usuario_jid TEXT NOT NULL,
      usuario_nome TEXT NOT NULL DEFAULT '',
      termo_bruto TEXT NOT NULL,
      termo_busca TEXT NOT NULL,
      preco_max REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'ativo',
      oferta_atendida_id TEXT NOT NULL DEFAULT '',
      criado_em TEXT NOT NULL,
      expira_em TEXT NOT NULL,
      atendido_em TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_bot_pedidos_status ON bot_pedidos(status, expira_em);
    CREATE INDEX IF NOT EXISTS idx_bot_pedidos_user ON bot_pedidos(usuario_jid, criado_em);
  `);
  tabelasCriadas = true;
}

export function getComunidadeConfig(): ComunidadeConfig {
  garantirTabelasComunidade();
  const db = getDb();
  return db.prepare("SELECT * FROM comunidade_config WHERE id = 1").get() as unknown as ComunidadeConfig;
}

export function atualizarComunidadeConfig(patch: Partial<ComunidadeConfig>): ComunidadeConfig {
  garantirTabelasComunidade();
  const atual = getComunidadeConfig();
  const novo = {
    mensagens_diarias_ativas: patch.mensagens_diarias_ativas !== undefined ? (patch.mensagens_diarias_ativas ? 1 : 0) : atual.mensagens_diarias_ativas,
    hora_mensagem_diaria: patch.hora_mensagem_diaria !== undefined ? Math.max(7, Math.min(22, Math.floor(Number(patch.hora_mensagem_diaria) || 10))) : atual.hora_mensagem_diaria,
    top5_ativo: patch.top5_ativo !== undefined ? (patch.top5_ativo ? 1 : 0) : atual.top5_ativo,
    hora_top5: patch.hora_top5 !== undefined ? Math.max(8, Math.min(22, Math.floor(Number(patch.hora_top5) || 20))) : atual.hora_top5,
    bot_pedidos_ativo: patch.bot_pedidos_ativo !== undefined ? (patch.bot_pedidos_ativo ? 1 : 0) : atual.bot_pedidos_ativo,
    antilink_ativo: patch.antilink_ativo !== undefined ? (patch.antilink_ativo ? 1 : 0) : atual.antilink_ativo,
    link_convite_grupo: patch.link_convite_grupo !== undefined ? String(patch.link_convite_grupo || "").trim().slice(0, 240) : atual.link_convite_grupo,
    nome_bot: patch.nome_bot !== undefined ? (String(patch.nome_bot || "@PepperTech").trim().slice(0, 40) || "@PepperTech") : atual.nome_bot,
  };
  getDb().prepare(`
    UPDATE comunidade_config SET
      mensagens_diarias_ativas = ?, hora_mensagem_diaria = ?,
      top5_ativo = ?, hora_top5 = ?,
      bot_pedidos_ativo = ?, antilink_ativo = ?,
      link_convite_grupo = ?, nome_bot = ?
    WHERE id = 1
  `).run(
    novo.mensagens_diarias_ativas, novo.hora_mensagem_diaria,
    novo.top5_ativo, novo.hora_top5,
    novo.bot_pedidos_ativo, novo.antilink_ativo,
    novo.link_convite_grupo, novo.nome_bot
  );
  return getComunidadeConfig();
}

export function listarConfigParaWhatsapp() {
  const cfg = getComunidadeConfig();
  const grupos = getDb()
    .prepare("SELECT jid FROM grupos_auto WHERE ativo = 1")
    .all() as unknown as Array<{ jid: string }>;
  return {
    grupos_ativos: grupos.map((g) => g.jid).filter(Boolean),
    antilink_ativo: Boolean(cfg.antilink_ativo),
    bot_pedidos_ativo: Boolean(cfg.bot_pedidos_ativo),
    nome_bot: cfg.nome_bot || "@PepperTech",
  };
}

function nomeLojaBonito(loja: string): string {
  const m: Record<string, string> = {
    amazon: "Amazon",
    mercadolivre: "Mercado Livre",
    shopee: "Shopee",
    magalu: "Magalu",
  };
  return m[loja] || loja;
}

function dataHoraCuiaba(agora = Date.now()): { dia: string; hora: number } {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Cuiaba",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(new Date(agora)).map((p) => [p.type, p.value]));
  return {
    dia: `${parts.year}-${parts.month}-${parts.day}`,
    hora: Number(parts.hour) % 24,
  };
}

function mencaoTexto(usuarioJid: string): string {
  const num = usuarioJid.split("@")[0].split(":")[0].replace(/\D+/g, "");
  return num ? `@${num}` : "";
}

async function enviarWhatsappComunidade(params: {
  destino: string;
  instancia?: string;
  texto: string;
  mentions?: string[];
  imagemUrl?: string;
}): Promise<boolean> {
  try {
    let imagemBase64: string | undefined;
    if (params.imagemUrl) {
      const buf = await prepararImagemPublicacao(params.imagemUrl);
      if (buf) imagemBase64 = buf.toString("base64");
    }
    const res = await fetch(`${WA_URL}/enviar`, {
      signal: AbortSignal.timeout(45_000),
      method: "POST",
      headers: { "Content-Type": "application/json", ...cabecalhosWhatsapp() },
      body: JSON.stringify({
        destino: params.destino,
        texto: params.texto,
        ...(params.instancia ? { instancia: params.instancia } : {}),
        ...(params.mentions && params.mentions.length ? { mentions: params.mentions } : {}),
        ...(imagemBase64 ? { imagem_base64: imagemBase64, imagem_url: params.imagemUrl } : {}),
      }),
    });
    return res.ok;
  } catch (e) {
    console.warn("[comunidade] erro ao enviar WA:", e instanceof Error ? e.message : String(e));
    return false;
  }
}

const STOPWORDS = new Set([
  "oi", "ola", "bom", "dia", "boa", "tarde", "noite", "pessoal", "galera", "gente", "to", "ta", "tou", "estou", "esta", "vc", "voce", "vcs", "gostaria", "poderia", "pode", "consegue", "se", "eu", "meu", "minha", "procurar", "olhar", "saber", "tipo", "uns", "umas", "muito", "bem",
  "quero", "queria", "preciso", "precisando", "procurando", "procuro", "busco", "buscar", "busca",
  "acha", "achar", "encontra", "encontrar", "manda", "mandar", "posta", "postar", "ver", "tem",
  "me", "mim", "pra", "para", "por", "favor", "pfv", "obrigado", "obrigada", "valeu",
  "uma", "um", "uns", "umas", "de", "do", "da", "dos", "das", "no", "na", "nos", "nas",
  "em", "com", "sem", "que", "qual", "algum", "alguma", "algo", "aqui", "ai", "esse", "essa",
  "oferta", "ofertas", "promocao", "promocoes", "promo", "desconto", "barato", "barata",
  "preco", "bom", "boa", "legal", "melhor", "valor", "reais", "real", "rs",
  "pepper", "peppertech", "pepperofertas", "pepperbot", "robo", "bot", "avisa", "avisar", "quando", "cair"
]);

export function extrairPedidoDaMensagem(texto: string): {
  termoBusca: string;
  tokens: string[];
  precoMax: number;
} {
  let limpo = (texto || "")
    .normalize("NFKC")
    .replace(/@pepper\w*/gi, " ")
    .replace(/@\d{6,20}\b/g, " ")
    .replace(/!buscar\b/gi, " ")
    .replace(/https?:\/\/\S+/gi, " ");

  let precoMax = 0;
  const mPreco = limpo.match(
    /(?:at[eé]|abaixo\s+de|menos\s+de|no\s+m[aá]ximo|max(?:imo)?|limite)\s*(?:de\s*)?(?:r\$\s*)?(\d{1,5}(?:[.,]\d{1,2})?)\s*(?:reais)?/i
  );
  if (mPreco) {
    const val = Number(mPreco[1].replace(".", "").replace(",", "."));
    if (Number.isFinite(val) && val > 0 && val < 50000) precoMax = val;
    limpo = limpo.replace(mPreco[0], " ");
  }

  const norm = normal(limpo).replace(/[^a-z0-9]+/g, " ").trim();
  const rawTokens = norm.split(/\s+/).filter(Boolean);
  const tokens: string[] = [];
  for (const tk of rawTokens) {
    if (tk.length < 2) continue;
    if (STOPWORDS.has(tk)) continue;
    if (/^\d+$/.test(tk) && tk.length <= 2) continue;
    if (!tokens.includes(tk)) tokens.push(tk);
  }

  const termoBusca = tokens.slice(0, 6).join(" ");
  return { termoBusca, tokens: tokens.slice(0, 6), precoMax };
}

function singularBasico(tk: string): string {
  if (tk.length >= 5 && tk.endsWith("oes")) return tk.slice(0, -3) + "ao";
  if (tk.length >= 4 && tk.endsWith("s") && !tk.endsWith("ss") && !tk.endsWith("is")) return tk.slice(0, -1);
  return tk;
}

export function tituloCombinaComPedido(titulo: string, tokens: string[]): number {
  if (!tokens.length) return 0;
  const t = " " + normal(titulo).replace(/[^a-z0-9]+/g, " ").trim() + " ";
  let hits = 0;
  for (const tk of tokens) {
    const s = singularBasico(tk);
    if (t.includes(` ${tk} `) || t.includes(` ${s} `) || (s.length >= 4 && t.includes(` ${s}`))) {
      hits++;
    }
  }
  const minimo = tokens.length <= 2 ? tokens.length : Math.ceil(tokens.length * 0.7);
  return hits >= minimo ? hits / tokens.length : 0;
}

export function buscarOfertasRecentes24h(tokens: string[], precoMax = 0, limite = 3): Oferta[] {
  if (!tokens.length) return [];
  const db = getDb();
  const corte = new Date(Date.now() - 24 * 3600_000).toISOString();
  const candidatas = db.prepare(`
    SELECT * FROM ofertas
    WHERE criado_em >= ?
      AND status IN ('enviada', 'nova', 'aprovada')
      AND preco > 0
      AND TRIM(COALESCE(url_afiliado, '')) != ''
      AND loja IN ('amazon', 'mercadolivre', 'shopee', 'magalu')
    ORDER BY criado_em DESC
    LIMIT 600
  `).all(corte) as unknown as Oferta[];

  const scored: Array<{ o: Oferta; score: number }> = [];
  const vistas = new Set<string>();
  for (const o of candidatas) {
    if (precoMax > 0 && o.preco > precoMax) continue;
    if (motivoForaDoFoco(o.titulo)) continue;
    const match = tituloCombinaComPedido(o.titulo, tokens);
    if (match <= 0) continue;
    const chave = (o.hash_dedup || o.url_original || o.id).toLowerCase();
    if (vistas.has(chave)) continue;
    vistas.add(chave);
    const bonusEnviada = o.status === "enviada" ? 20 : 0;
    const bonusFoto = o.imagem_url ? 10 : 0;
    const bonusDesc = Math.min(25, Number(o.desconto_pct || 0) * 0.4);
    scored.push({
      o,
      score: match * 50 + bonusEnviada + bonusFoto + bonusDesc + pesoComercial(o.titulo, o.preco),
    });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limite).map((x) => x.o);
}

const rateLimitUsuario = new Map<string, number[]>();

export async function processarPedidoBot(entrada: {
  grupoJid: string;
  usuarioJid: string;
  usuarioNome?: string;
  texto: string;
}): Promise<{ ok: boolean; acao: string }> {
  const cfg = getComunidadeConfig();
  if (!cfg.bot_pedidos_ativo) return { ok: false, acao: "desativado" };

  const grupoJid = (entrada.grupoJid || "").trim();
  const usuarioJid = (entrada.usuarioJid || "").trim();
  if (!grupoJid || !usuarioJid) return { ok: false, acao: "invalido" };

  // Anti-spam: max 2 pedidos por usuario a cada 5 min
  const agora = Date.now();
  const hist = (rateLimitUsuario.get(usuarioJid) || []).filter((t) => agora - t < 5 * 60_000);
  if (hist.length >= 2) return { ok: false, acao: "rate_limit" };
  hist.push(agora);
  rateLimitUsuario.set(usuarioJid, hist);

  const grupoRow = getDb()
    .prepare("SELECT instancia FROM grupos_auto WHERE jid = ? AND ativo = 1 LIMIT 1")
    .get(grupoJid) as { instancia?: string } | undefined;
  const instancia = grupoRow?.instancia || "principal";
  const tag = mencaoTexto(usuarioJid);
  const nomeBot = cfg.nome_bot || "@PepperTech";

  const parsed = extrairPedidoDaMensagem(entrada.texto || "");
  if (!parsed.tokens.length) {
    const msgAjuda =
      `Oi ${tag}! 🌶️ Me diga qual produto você procura — por exemplo:\n` +
      `• *${nomeBot} vestido midi até 120*\n` +
      `• *${nomeBot} tênis feminino*\n` +
      `• *${nomeBot} air fryer*\n\n` +
      `Eu procuro nas ofertas reais das últimas 24h e, se ainda não tiver saído, fico vigiando por 7 dias e te marco assim que baixar o preço!`;
    await enviarWhatsappComunidade({ destino: grupoJid, instancia, texto: msgAjuda, mentions: [usuarioJid] });
    return { ok: true, acao: "ajuda" };
  }

  const db = getDb();
  const matches = buscarOfertasRecentes24h(parsed.tokens, parsed.precoMax, 3);
  const nowIso = new Date(agora).toISOString();
  const expiraIso = new Date(agora + 7 * 24 * 3600_000).toISOString();

  if (matches.length > 0) {
    const primeira = matches[0];
    if (matches.length === 1) {
      const loja = nomeLojaBonito(primeira.loja);
      const linhas = [
        `🎯 ${tag} achei essa oferta recente pra você! 🌶️`,
        "",
        `🛍️ *${tituloLimpo(primeira.titulo)}*`,
        `💰 *${moeda(primeira.preco)}*${primeira.cupom ? " com cupom" : ""}`,
      ];
      if (primeira.cupom) linhas.push(`🎟️ Cupom *${primeira.cupom}* · confira se aplica no carrinho`);
      linhas.push("⚠️ Preço e estoque sujeitos a alteração na loja.", "", `🛒 ${loja}`, primeira.url_afiliado);
      await enviarWhatsappComunidade({
        destino: grupoJid,
        instancia,
        texto: linhas.join("\n"),
        mentions: [usuarioJid],
        imagemUrl: primeira.imagem_url || undefined,
      });
    } else {
      const nums = ["1️⃣", "2️⃣", "3️⃣"];
      const blocos = matches.map((o, idx) => {
        const cup = o.cupom ? ` · Cupom: *${o.cupom}*` : "";
        return `${nums[idx]} *${tituloLimpo(o.titulo)}*\n💰 *${moeda(o.preco)}* · ${nomeLojaBonito(o.loja)}${cup}\n🔗 ${o.url_afiliado}`;
      });
      const texto = [
        `🎯 ${tag} separei *${matches.length} ofertas recentes* das últimas 24h pra você! 🌶️`,
        "",
        ...blocos,
        "",
        "⚠️ Preços e estoques sujeitos a alteração nas lojas.",
      ].join("\n");
      await enviarWhatsappComunidade({
        destino: grupoJid,
        instancia,
        texto,
        mentions: [usuarioJid],
      });
    }

    db.prepare(`
      INSERT INTO bot_pedidos (id, grupo_jid, usuario_jid, usuario_nome, termo_bruto, termo_busca, preco_max, status, oferta_atendida_id, criado_em, expira_em, atendido_em)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'atendido', ?, ?, ?, ?)
    `).run(
      gerarId("ped"), grupoJid, usuarioJid, (entrada.usuarioNome || "").slice(0, 60),
      (entrada.texto || "").slice(0, 200), parsed.termoBusca, parsed.precoMax,
      primeira.id, nowIso, expiraIso, nowIso
    );
    return { ok: true, acao: "atendido_imediato" };
  }

  // Sem oferta nas ultimas 24h -> cadastrar no Radar 7 dias (max 5 ativos por usuario)
  const ativosUser = db
    .prepare("SELECT COUNT(*) as n FROM bot_pedidos WHERE usuario_jid = ? AND status = 'ativo'")
    .get(usuarioJid) as { n: number };
  if (ativosUser.n >= 5) {
    await enviarWhatsappComunidade({
      destino: grupoJid,
      instancia,
      texto: `🌶️ ${tag}, você já tem 5 alertas ativos no Radar! Assim que algum sair (ou expirar), pode pedir novos produtos.`,
      mentions: [usuarioJid],
    });
    return { ok: true, acao: "limite_radar" };
  }

  db.prepare(`
    INSERT INTO bot_pedidos (id, grupo_jid, usuario_jid, usuario_nome, termo_bruto, termo_busca, preco_max, status, oferta_atendida_id, criado_em, expira_em, atendido_em)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'ativo', '', ?, ?, '')
  `).run(
    gerarId("ped"), grupoJid, usuarioJid, (entrada.usuarioNome || "").slice(0, 60),
    (entrada.texto || "").slice(0, 200), parsed.termoBusca, parsed.precoMax,
    nowIso, expiraIso
  );

  const faixa = parsed.precoMax > 0 ? ` até *${moeda(parsed.precoMax)}*` : "";
  const confirmacao =
    `🔎 Anotei, ${tag}! 🌶️\n` +
    `Não saiu oferta de *${parsed.termoBusca}*${faixa} nas últimas 24h, mas já deixei salvo no meu *Radar por 7 dias*.\n` +
    `Assim que aparecer em promoção real na Amazon, Mercado Livre, Shopee ou Magalu, eu posto aqui no grupo e te marco na hora!`;
  await enviarWhatsappComunidade({
    destino: grupoJid,
    instancia,
    texto: confirmacao,
    mentions: [usuarioJid],
  });
  return { ok: true, acao: "cadastrado_radar" };
}

export async function verificarRadarPedidos(): Promise<number> {
  const cfg = getComunidadeConfig();
  if (!cfg.bot_pedidos_ativo) return 0;
  const db = getDb();
  const agoraIso = new Date().toISOString();

  db.prepare("UPDATE bot_pedidos SET status = 'expirado' WHERE status = 'ativo' AND expira_em <= ?").run(agoraIso);

  const pedidos = db
    .prepare("SELECT * FROM bot_pedidos WHERE status = 'ativo' ORDER BY criado_em ASC LIMIT 40")
    .all() as unknown as BotPedido[];
  if (!pedidos.length) return 0;

  const corte = new Date(Date.now() - 2 * 3600_000).toISOString();
  const ofertasRecentes = db.prepare(`
    SELECT * FROM ofertas
    WHERE criado_em >= ?
      AND status = 'enviada'
      AND preco > 0
      AND TRIM(COALESCE(url_afiliado, '')) != ''
      AND loja IN ('amazon', 'mercadolivre', 'shopee', 'magalu')
    ORDER BY criado_em DESC
    LIMIT 120
  `).all(corte) as unknown as Oferta[];
  if (!ofertasRecentes.length) return 0;

  let atendidos = 0;
  for (const p of pedidos) {
    if (atendidos >= 3) break;
    const tokens = p.termo_busca.split(/\s+/).filter(Boolean);
    if (!tokens.length) continue;
    const achada = ofertasRecentes.find((o) => {
      if (o.criado_em < p.criado_em) return false;
      if (p.preco_max > 0 && o.preco > p.preco_max) return false;
      if (motivoForaDoFoco(o.titulo)) return false;
      return tituloCombinaComPedido(o.titulo, tokens) > 0;
    });
    if (!achada) continue;

    const grupoRow = db
      .prepare("SELECT instancia FROM grupos_auto WHERE jid = ? AND ativo = 1 LIMIT 1")
      .get(p.grupo_jid) as { instancia?: string } | undefined;
    if (!grupoRow) continue;

    const tag = mencaoTexto(p.usuario_jid);
    const loja = nomeLojaBonito(achada.loja);
    const linhas = [
      `🎯 ${tag} saiu a oferta que você pediu no Radar! 🌶️`,
      "",
      `🛍️ *${tituloLimpo(achada.titulo)}*`,
      `💰 *${moeda(achada.preco)}*${achada.cupom ? " com cupom" : ""}`,
    ];
    if (achada.cupom) linhas.push(`🎟️ Cupom *${achada.cupom}* · confira se aplica no carrinho`);
    linhas.push("⚠️ Preço e estoque sujeitos a alteração na loja.", "", `🛒 ${loja}`, achada.url_afiliado);

    const ok = await enviarWhatsappComunidade({
      destino: p.grupo_jid,
      instancia: grupoRow.instancia || "principal",
      texto: linhas.join("\n"),
      mentions: [p.usuario_jid],
      imagemUrl: achada.imagem_url || undefined,
    });
    if (ok) {
      db.prepare("UPDATE bot_pedidos SET status = 'atendido', oferta_atendida_id = ?, atendido_em = ? WHERE id = ?")
        .run(achada.id, new Date().toISOString(), p.id);
      atendidos++;
    }
  }
  return atendidos;
}

export function montarMensagemDiaria(cfg: ComunidadeConfig): string {
  const nomeBot = cfg.nome_bot || "@PepperTech";
  const link = (cfg.link_convite_grupo || "").trim();
  const idx = ((cfg.indice_rotacao || 0) % 4 + 4) % 4;

  if (idx === 0) {
    return (
      `🌶️ *Tá gostando dos achadinhos da Pepper Ofertas?*\n\n` +
      `Você pode *adicionar suas amigas e família* direto aqui no grupo${link ? " ou encaminhar nosso link de convite" : ""} para todo mundo economizar junto! 💕` +
      (link ? `\n👉 ${link}` : "")
    );
  }
  if (idx === 1) {
    return (
      `🔎 *Procurando algum produto específico?*\n\n` +
      `Vestido, tênis, bolsa, perfume, panela, celular... Marque *${nomeBot}* aqui no chat dizendo o que procura (ex.: \`${nomeBot} vestido midi até 120\`).\n\n` +
      `Nosso robô busca nas ofertas reais das últimas 24h e, se ainda não tiver saído, fica vigiando por 7 dias e te marca assim que baixar o preço! 🌶️`
    );
  }
  if (idx === 2) {
    return (
      `🔕 *Dica rápida para aproveitar melhor o grupo!*\n\n` +
      `As mensagens estão te incomodando? Ative o *Silenciar notificações* do grupo para ter uma experiência mais agradável — assim o celular não fica apitando e você entra sempre que quiser garimpar promoções reais! 🌶️`
    );
  }
  return (
    `🛡️ *Compre com tranquilidade na Pepper Ofertas!*\n\n` +
    `Todos os links publicados aqui abrem direto nos sites e apps oficiais da *Amazon, Mercado Livre, Shopee e Magalu*.\n\n` +
    `🔎 Quer que eu procure algum item específico pra você? É só marcar *${nomeBot}* aqui no chat!`
  );
}

export function montarResumoTop5Hoje(cfg: ComunidadeConfig): string | null {
  const db = getDb();
  const corte = new Date(Date.now() - 14 * 3600_000).toISOString();
  const enviadas = db.prepare(`
    SELECT o.* FROM envios e
    JOIN ofertas o ON o.id = e.oferta_id
    WHERE e.canal = 'whatsapp_baileys'
      AND e.status = 'enviado'
      AND e.criado_em >= ?
      AND o.preco > 0
      AND TRIM(COALESCE(o.url_afiliado, '')) != ''
    ORDER BY e.criado_em DESC
    LIMIT 300
  `).all(corte) as unknown as Oferta[];

  if (enviadas.length < 3) return null;

  const candidatas = enviadas
    .filter((o) => !motivoForaDoFoco(o.titulo))
    .map((o) => {
      const cat = classificarComercial(o.titulo).categoria;
      const peso = pesoComercial(o.titulo, o.preco);
      const desc = Number(o.desconto_pct || 0);
      const bonusFoco = ["Moda feminina", "Calçados", "Acessórios", "Beleza", "Casa", "Cozinha", "Eletroportáteis"].includes(cat) ? 15 : 0;
      return { o, cat, score: peso * 3 + bonusFoco + Math.min(40, desc) };
    })
    .sort((a, b) => b.score - a.score);

  const selecionadas: Oferta[] = [];
  const vistas = new Set<string>();
  const porCat = new Map<string, number>();

  for (const item of candidatas) {
    if (selecionadas.length >= 5) break;
    const chave = (item.o.hash_dedup || item.o.id).toLowerCase();
    if (vistas.has(chave)) continue;
    const countCat = porCat.get(item.cat) || 0;
    if (countCat >= 2) continue;
    vistas.add(chave);
    porCat.set(item.cat, countCat + 1);
    selecionadas.push(item.o);
  }
  if (selecionadas.length < 3) return null;

  const nums = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣"];
  const blocos = selecionadas.map((o, i) => {
    const desc = o.desconto_pct && o.desconto_pct >= 15 ? ` (${o.desconto_pct}% OFF)` : "";
    return `${nums[i]} *${tituloLimpo(o.titulo)}*\n💰 *${moeda(o.preco)}*${desc} · ${nomeLojaBonito(o.loja)}\n🔗 ${o.url_afiliado}`;
  });

  return [
    `🔥 *TOP ${selecionadas.length} ACHADINHOS DE HOJE — PEPPER OFERTAS* 🌶️`,
    "Pra quem trabalhou o dia todo e não conseguiu acompanhar tudo, separei os maiores destaques de hoje:",
    "",
    ...blocos,
    "",
    "⚠️ Preços e estoques sujeitos a alteração nas lojas.",
    `🔎 Procurando algo específico? Marque *${cfg.nome_bot || "@PepperTech"}* aqui no chat!`,
  ].join("\n");
}

export async function executarRotinasComunidade(): Promise<{ diaria: boolean; top5: boolean; radar: number }> {
  garantirTabelasComunidade();
  const cfg = getComunidadeConfig();
  const db = getDb();
  const { dia, hora } = dataHoraCuiaba();

  const grupo = db
    .prepare("SELECT jid, instancia FROM grupos_auto WHERE ativo = 1 AND modo = 'auto' LIMIT 1")
    .get() as { jid?: string; instancia?: string } | undefined;

  let diaria = false;
  let top5 = false;

  if (grupo?.jid) {
    if (cfg.mensagens_diarias_ativas && hora === cfg.hora_mensagem_diaria && cfg.ultimo_dia_diaria !== dia) {
      // Marca antes de enviar para evitar envio duplicado em corrida
      const upd = db
        .prepare("UPDATE comunidade_config SET ultimo_dia_diaria = ?, indice_rotacao = indice_rotacao + 1 WHERE id = 1 AND ultimo_dia_diaria <> ?")
        .run(dia, dia);
      if (upd.changes) {
        const msg = montarMensagemDiaria(cfg);
        diaria = await enviarWhatsappComunidade({
          destino: grupo.jid,
          instancia: grupo.instancia || "principal",
          texto: msg,
        });
      }
    }

    if (cfg.top5_ativo && hora === cfg.hora_top5 && cfg.ultimo_dia_top5 !== dia) {
      const msgTop5 = montarResumoTop5Hoje(cfg);
      if (msgTop5) {
        const upd = db
          .prepare("UPDATE comunidade_config SET ultimo_dia_top5 = ? WHERE id = 1 AND ultimo_dia_top5 <> ?")
          .run(dia, dia);
        if (upd.changes) {
          top5 = await enviarWhatsappComunidade({
            destino: grupo.jid,
            instancia: grupo.instancia || "principal",
            texto: msgTop5,
          });
        }
      }
    }
  }

  const radar = await verificarRadarPedidos();
  return { diaria, top5, radar };
}
