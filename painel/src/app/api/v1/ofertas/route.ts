import { NextResponse } from "next/server";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { gerarId, type Marca } from "@/lib/db";
import { getDbV4 } from "@/lib/db-v4";
import { parsearTextoOferta } from "@/lib/parser";
import { jaExisteRecente } from "@/lib/coletor";
import { dispararOferta } from "@/lib/disparador";
import { registrarCupomAutomatico } from "@/lib/scraper-og";
import { registrarPrecoHistorico } from "@/lib/db-v3";
import { autenticarApiV1 } from "@/lib/api-tokens";
import { ehChamadaInterna } from "@/lib/segredo-interno";
import { fotoSemPropaganda } from "@/lib/revisar-foto";
import { gerarImagemPublicacao } from "@/lib/imagem-publicacao";
import { ehLojaOficial, linkComTagDoUsuario } from "@/lib/afiliado";
import { credenciaisShopee } from "@/lib/shopee-api";
import { triarTodos } from "@/lib/grupos";

export const dynamic = "force-dynamic";

function salvarFotoEspelhoSegura(dados: Buffer): string {
  const baseDir = process.env.PEGA_DADOS_DIR || "/app/dados";
  const dir = path.join(baseDir, "espelho-imagens");
  fs.mkdirSync(dir, { recursive: true });
  try {
    const limite = Date.now() - 24 * 3600 * 1000;
    for (const nome of fs.readdirSync(dir)) {
      const fp = path.join(dir, nome);
      try {
        if (fs.statSync(fp).mtimeMs < limite) fs.unlinkSync(fp);
      } catch {}
    }
  } catch {}
  const hash = crypto.createHash("sha256").update(dados).digest("hex");
  const arquivo = path.join(dir, `${hash}.jpg`);
  if (!fs.existsSync(arquivo)) fs.writeFileSync(arquivo, dados);
  return `local:espelho-imagens/${hash}.jpg`;
}

export async function GET(req: Request) {
  if (!autenticarApiV1(req).ok) {
    return NextResponse.json({ erro: "Token de API invalido ou ausente. Envie Authorization: Bearer po_live_..." }, { status: 401 });
  }
  const db = getDbV4();
  const ofertas = db.prepare("SELECT * FROM ofertas ORDER BY criado_em DESC LIMIT 50").all();
  return NextResponse.json({ ofertas });
}

export async function POST(req: Request) {
  if (!autenticarApiV1(req).ok) {
    return NextResponse.json({ erro: "Token de API invalido ou ausente. Envie Authorization: Bearer po_live_..." }, { status: 401 });
  }
  const db = getDbV4();
  const body = (await req.json()) as {
    texto?: string;
    marca_id?: string;
    disparar?: boolean;
    origem_label?: string;
    imagem_url?: string;
    imagem_base64?: string;
    criado_em?: string;
  };

  if (!body.texto?.trim()) {
    return NextResponse.json({ erro: "Campo texto obrigatorio." }, { status: 400 });
  }

  const marca = (
    body.marca_id
      ? db.prepare("SELECT * FROM marcas WHERE id = ?").get(body.marca_id)
      : db.prepare("SELECT * FROM marcas ORDER BY criado_em ASC LIMIT 1").get()
  ) as Marca | undefined;

  if (!marca) {
    return NextResponse.json({ erro: "Marca nao encontrada." }, { status: 404 });
  }

  const origemLabel = (body.origem_label || "").trim() || "API / Extensao";
  const ehEspelhoWa = origemLabel.startsWith("WhatsApp · ");

  const parseada = await parsearTextoOferta(body.texto, marca, ehEspelhoWa);

  if (ehEspelhoWa) {
    const lojaAceita = ["amazon", "mercadolivre", "shopee", "magalu"].includes(parseada.loja) && ehLojaOficial(parseada.loja);
    const tagValidaUsuario = linkComTagDoUsuario(parseada.url_afiliado, marca, {
      shopeeApiAtiva: Boolean(credenciaisShopee()),
      urlOriginal: parseada.url_original,
    });
    if (!lojaAceita || !(parseada.preco > 0) || !tagValidaUsuario) {
      return NextResponse.json({ filtrada: true, loja: parseada.loja, preco: parseada.preco }, { status: 200 });
    }
  }

  if (jaExisteRecente(parseada.hash_dedup, parseada.titulo, parseada.url_original)) {
    return NextResponse.json({ duplicada: true, parseada }, { status: 409 });
  }

  let imagem = (body.imagem_url || "").trim() || parseada.imagem_url;

  if (!imagem && ehEspelhoWa && ehChamadaInterna(req.headers) && typeof body.imagem_base64 === "string") {
    const rawB64 = body.imagem_base64.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, "").trim();
    if (rawB64.length > 100 && rawB64.length <= 6_000_000) {
      try {
        const buf = Buffer.from(rawB64, "base64");
        if (buf.length > 0 && buf.length <= 4_500_000) {
          if (await fotoSemPropaganda(buf)) {
            const limpa = await gerarImagemPublicacao(buf);
            imagem = salvarFotoEspelhoSegura(limpa);
          }
        }
      } catch {}
    }
  }

  const id = gerarId("ofr");
  const statusInicial = body.disparar ? "aprovada" : "nova";
  const criadoEm =
    body.criado_em && !Number.isNaN(Date.parse(body.criado_em))
      ? new Date(body.criado_em).toISOString()
      : new Date().toISOString();

  db.prepare(`
    INSERT INTO ofertas (
      id, marca_id, fonte_id, titulo, loja, preco, preco_antigo, desconto_pct,
      cupom, url_original, url_afiliado, imagem_url, hash_dedup, status,
      cliques, exemplo, texto_original, origem_label, criado_em, enviada_em
    ) VALUES (?, ?, 'api_v1', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, NULL)
  `).run(
    id, marca.id, parseada.titulo, parseada.loja, parseada.preco, parseada.preco_antigo,
    parseada.desconto_pct, parseada.cupom, parseada.url_original, parseada.url_afiliado,
    imagem, parseada.hash_dedup, statusInicial, body.texto.trim(), origemLabel, criadoEm
  );

  if (parseada.cupom) registrarCupomAutomatico(parseada.cupom, parseada.loja, parseada.titulo);
  registrarPrecoHistorico(parseada.hash_dedup, parseada.preco);
  if (ehEspelhoWa) {
    try { triarTodos(); } catch {}
  }
  const disparo = body.disparar ? await dispararOferta(id) : null;
  const oferta = db.prepare("SELECT * FROM ofertas WHERE id = ?").get(id);
  return NextResponse.json({ oferta, disparo }, { status: 201 });
}
