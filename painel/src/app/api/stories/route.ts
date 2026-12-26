import { NextResponse } from "next/server";
import { listarOfertasParaStories } from "@/lib/story-arte";

export async function GET() {
  const ofertas = listarOfertasParaStories(8);
  return NextResponse.json({ ofertas });
}
