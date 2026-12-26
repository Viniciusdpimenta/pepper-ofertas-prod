import {readFile} from "node:fs/promises";

export const dynamic="force-dynamic";
// A prévia é apenas uma amostra estática. Não acessa contas nem dispara mensagens.
export async function GET(){
 const jpg=await readFile("/app/previa-pepper.jpg");
 return new Response(new Uint8Array(jpg),{headers:{
  "Content-Type":"image/jpeg",
  "Content-Disposition":'inline; filename="previa-pepper.jpg"',
  "Cache-Control":"private, no-store",
  "X-Content-Type-Options":"nosniff",
  "X-Robots-Tag":"noindex, nofollow"
 }});
}
