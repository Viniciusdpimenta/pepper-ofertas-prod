import { NextResponse } from "next/server";
import { chaveFotos, salvarChaveFotos, removerChaveFotos } from "@/lib/gemini-fotos";
import { resumoFotos } from "@/lib/recuperar-fotos";
import { cardSemFoto } from "@/lib/card-sem-foto";

export const dynamic="force-dynamic";

export async function GET(req:Request){
 if(new URL(req.url).searchParams.get("preview")==="1"){
  const img=await cardSemFoto({titulo:"Kit de potes herméticos com 6 peças",preco:39.90,loja:"Mercado Livre",exemplo:true});
  return new Response(new Uint8Array(img),{headers:{"Content-Type":"image/jpeg","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
 }
 return NextResponse.json({gemini:!!await chaveFotos(),...resumoFotos()},{headers:{"Cache-Control":"private, no-store"}});
}

export async function POST(req:Request){
 const dados=await req.json().catch(()=>({}));
 if(dados.acao==="remover"){
  await removerChaveFotos();
  return NextResponse.json({ok:true});
 }
 const chave=typeof dados.chave==="string"?dados.chave.trim():"";
 const erro=await salvarChaveFotos(chave);
 if(erro)return NextResponse.json({erro},{status:400});
 return NextResponse.json({ok:true});
}

