import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { atualizarComunidadeConfig, getComunidadeConfig, type BotPedido } from "@/lib/comunidade-bot";

export async function GET() {
  const config = getComunidadeConfig();
  const pedidos = getDb()
    .prepare("SELECT id, termo_busca, preco_max, status, criado_em, expira_em, atendido_em FROM bot_pedidos ORDER BY criado_em DESC LIMIT 50")
    .all() as unknown as Partial<BotPedido>[];
  return NextResponse.json({ config, pedidos });
}

export async function PUT(req: Request) {
  try {
    const body = await req.json();
    const config = atualizarComunidadeConfig(body || {});
    return NextResponse.json({ ok: true, config });
  } catch (e) {
    return NextResponse.json(
      { ok: false, erro: e instanceof Error ? e.message : "Erro ao salvar configuracao." },
      { status: 400 }
    );
  }
}
