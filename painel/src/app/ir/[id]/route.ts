import { NextResponse } from "next/server";
import { detectarLoja } from "@/lib/afiliado";
import { getDb, type Oferta } from "@/lib/db";

type Contexto = { params: Promise<{ id: string }> };

const lojasPermitidas = new Set(["amazon", "mercadolivre", "shopee"]);
const rastreadorDePreview = /(?:telegrambot|facebookexternalhit|facebot|twitterbot|discordbot|slackbot|linkedinbot|googlebot|bingbot|crawler|spider|preview)/i;

function localizarDestino(id: string): Oferta | null {
  if (!/^[A-Za-z0-9._~-]{1,128}$/.test(id)) return null;
  const oferta = getDb().prepare("SELECT * FROM ofertas WHERE id = ?").get(id) as Oferta | undefined;
  if (!oferta || !lojasPermitidas.has(oferta.loja)) return null;

  try {
    const destino = new URL(oferta.url_afiliado);
    if (destino.protocol !== "https:" || destino.username || destino.password || destino.port) return null;
    if (detectarLoja(destino.toString()) !== oferta.loja) return null;
    return oferta;
  } catch {
    return null;
  }
}

async function redirecionar(req: Request, context: Contexto, contarClique: boolean) {
  const { id } = await context.params;
  const oferta = localizarDestino(id);
  if (!oferta) return new NextResponse(null, { status: 404, headers: { "Cache-Control": "no-store" } });

  const userAgent = req.headers.get("user-agent") || "";
  if (contarClique && !rastreadorDePreview.test(userAgent)) {
    getDb().prepare("UPDATE ofertas SET cliques = cliques + 1 WHERE id = ?").run(id);
  }

  const resposta = NextResponse.redirect(oferta.url_afiliado, { status: 302 });
  resposta.headers.set("Cache-Control", "no-store");
  resposta.headers.set("Referrer-Policy", "no-referrer");
  resposta.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  return resposta;
}

export async function GET(req: Request, context: Contexto) {
  return redirecionar(req, context, true);
}

export async function HEAD(req: Request, context: Contexto) {
  return redirecionar(req, context, false);
}
