import { NextResponse } from "next/server";
import { gerarStoryPng } from "@/lib/story-arte";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!id || !/^[a-zA-Z0-9_-]{4,64}$/.test(id)) {
    return NextResponse.json({ erro: "ID invalido." }, { status: 400 });
  }
  const url = new URL(req.url);
  const chamada = url.searchParams.get("chamada") || "";
  const download = url.searchParams.get("download") === "1";

  const buf = await gerarStoryPng(id, chamada);
  if (!buf) {
    return NextResponse.json({ erro: "Story indisponivel para esta oferta." }, { status: 404 });
  }
  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, max-age=300",
      ...(download ? { "Content-Disposition": `attachment; filename="pepper-story-${id}.png"` } : {}),
    },
  });
}
