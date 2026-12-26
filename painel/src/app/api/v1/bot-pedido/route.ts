import { NextResponse } from "next/server";
import { ehChamadaInterna } from "@/lib/segredo-interno";
import { listarConfigParaWhatsapp, processarPedidoBot } from "@/lib/comunidade-bot";

export async function GET(req: Request) {
  if (!ehChamadaInterna(req.headers)) {
    return NextResponse.json({ erro: "Nao autorizado." }, { status: 401 });
  }
  return NextResponse.json(listarConfigParaWhatsapp());
}

export async function POST(req: Request) {
  if (!ehChamadaInterna(req.headers)) {
    return NextResponse.json({ erro: "Nao autorizado." }, { status: 401 });
  }
  try {
    const body = (await req.json()) as {
      grupo_jid?: string;
      usuario_jid?: string;
      usuario_nome?: string;
      texto?: string;
    };
    const r = await processarPedidoBot({
      grupoJid: String(body.grupo_jid || ""),
      usuarioJid: String(body.usuario_jid || ""),
      usuarioNome: String(body.usuario_nome || ""),
      texto: String(body.texto || ""),
    });
    return NextResponse.json(r);
  } catch (e) {
    return NextResponse.json(
      { ok: false, erro: e instanceof Error ? e.message : "Erro ao processar pedido." },
      { status: 500 }
    );
  }
}
