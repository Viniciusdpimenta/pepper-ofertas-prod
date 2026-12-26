import { getDb } from "./db";
import { identidade } from "./qualidade-pepper";
import { pesoComercial } from "./prioridade-comercial";
import { fotoDaPagina } from "./scraper-og-telegram";
import { fetchSeguro } from "./rede-segura";
import { prepararImagemPublicacao } from "./imagem-publicacao";
import { chaveFotos, conferirComGemini } from "./gemini-fotos";

type ItemFoto={id:string;titulo:string;url_original:string;preco:number;criado_em:string};
const limiteIa=24;
let rodando=false;
let ultima=0;

function bancoFotos(){
 const db=getDb();
 db.exec("CREATE TABLE IF NOT EXISTS pepper_recuperacao_fotos(oferta TEXT PRIMARY KEY, ts INTEGER NOT NULL, resultado TEXT NOT NULL, ia INTEGER NOT NULL DEFAULT 0, ms INTEGER NOT NULL DEFAULT 0)");
 return db;
}

export function resumoFotos(){
 const db=bancoFotos();
 const depois=Date.now()-86400000;
 return {
  limiteIa,
  resultados:db.prepare("SELECT resultado,COUNT(*) AS total,ROUND(AVG(ms)) AS media_ms FROM pepper_recuperacao_fotos WHERE ts>? GROUP BY resultado").all(depois),
  consultasIa:db.prepare("SELECT COALESCE(SUM(ia),0) AS n FROM pepper_recuperacao_fotos WHERE ts>?").get(depois)?.n || 0,
 };
}

export function paginasOficiais(origem:string){
 try{
  const id=identidade(origem);
  if(!id)return [];
  const original=new URL(origem);
  // Um ID de anúncio pode abranger múltiplas variantes. Não usar imagem genérica nesses casos.
  if([...original.searchParams.keys()].some(k=>/varia|sku|modelo|model_id|attributes|item_id|opcao|color|size/i.test(k)))return [];
  const [loja,a,b]=id.split(":");
  const catalogo=/\/(?:p|up)\//i.test(original.pathname);
  let urls:string[];
  if(loja==="amazon")urls=["https://www.amazon.com.br/dp/"+a,"https://www.amazon.com.br/gp/product/"+a];
  else if(loja==="shopee")urls=["https://shopee.com.br/product/"+a+"/"+b,"https://shopee.com.br/opaanlp/"+a+"/"+b];
  else if(loja==="mercadolivre")urls=/^MLBU\d+$/i.test(a)?[original.origin+original.pathname]:[catalogo?"https://www.mercadolivre.com.br/p/MLB"+a:"https://produto.mercadolivre.com.br/MLB-"+a];
  else return [];
  original.search=""; original.hash="";
  return [...new Set([...urls,original.href])].filter(u=>identidade(u)===id).slice(0,2);
 }catch{return []}
}

export function imagemDeCdnOficial(foto:string,origem:string){
 try{
  const u=new URL(foto);
  const loja=identidade(origem).split(":")[0];
  const cdn=loja==="amazon"?/(^|\.)(media-amazon\.com|images-amazon\.com|ssl-images-amazon\.com)$/i
   :loja==="mercadolivre"?/(^|\.)mlstatic\.com$/i :loja==="shopee"?/(^|\.)shopeemobile\.com$/i:null;
  return !!cdn&&cdn.test(u.hostname)&&u.protocol==="https:"&&!u.port&&!u.username&&!u.password&&
   !/\b(?:logo|placeholder|banner|sprite|no.?image)\b/i.test(u.pathname);
 }catch{return false}
}

async function htmlOficial(url:string,sinal:AbortSignal){
 const r=await fetchSeguro(url,{redirect:"manual",signal:sinal,headers:{"Accept":"text/html","Accept-Language":"pt-BR,pt;q=0.9","User-Agent":"Mozilla/5.0"}});
 if(!r.ok||!r.body||identidade(r.url||url)!==identidade(url)){await r.body?.cancel();return ""}
 const tipo=r.headers.get("content-type")||"";
 if(!tipo.includes("text/html")){await r.body.cancel();return ""}
 const leitor=r.body.getReader(),partes:Uint8Array[]=[];
 let n=0;
 try{
  for(;;){
   const atual=await leitor.read();
   if(atual.done)break;
   n+=atual.value.length;
   if(n>2800000){await leitor.cancel();return ""}
   partes.push(atual.value);
  }
 }finally{leitor.releaseLock()}
 return Buffer.concat(partes).toString("utf8");
}

export async function recuperarProximaFoto(){
 if(rodando||Date.now()-ultima<12000)return;
 ultima=Date.now();
 rodando=true;
 let db:ReturnType<typeof bancoFotos>|undefined;
 let item:ItemFoto|undefined;
 let inicio=Date.now();
 const concluir=(resultado:string)=>{if(item&&db)db.prepare("UPDATE pepper_recuperacao_fotos SET resultado=?,ms=? WHERE oferta=?").run(resultado,Date.now()-inicio,item.id)};
 try{
  db=bancoFotos();
  db.prepare("DELETE FROM pepper_recuperacao_fotos WHERE ts<?").run(Date.now()-14*86400000);
  const recentes=db.prepare("SELECT o.id,o.titulo,o.url_original,o.preco,o.criado_em FROM ofertas o JOIN fontes f ON o.fonte_id=f.id AND f.ativa=1 WHERE o.status='nova' AND o.exemplo=0 AND o.preco>0 AND o.criado_em>=? AND trim(coalesce(o.imagem_url,''))='' AND EXISTS(SELECT 1 FROM grupo_esteira g JOIN grupos_auto a ON a.jid=g.jid AND a.ativo=1 AND a.modo='auto' WHERE g.oferta_id=o.id AND g.status='fila') AND NOT EXISTS(SELECT 1 FROM pepper_recuperacao_fotos r WHERE r.oferta=o.id) ORDER BY o.criado_em DESC LIMIT 25").all(
    new Date(Date.now()-35*60000).toISOString()
  ) as unknown as ItemFoto[];
  item=recentes.sort((a,b)=>pesoComercial(b.titulo,b.preco)-pesoComercial(a.titulo,a.preco)).find(r=>paginasOficiais(r.url_original).length);
  if(!item)return;
  inicio=Date.now();
  if(!db.prepare("INSERT OR IGNORE INTO pepper_recuperacao_fotos(oferta,ts,resultado) VALUES(?,?,'em análise')").run(item.id,inicio).changes)return;
  const origem=item.url_original;
  const timeout=AbortSignal.timeout(5200);
  const resultados=await Promise.allSettled(paginasOficiais(origem).map(async u=>fotoDaPagina(await htmlOficial(u,timeout),u)));
  const urls=[...new Set(resultados.flatMap(r=>r.status==="fulfilled"&&imagemDeCdnOficial(r.value,origem)?[r.value]:[]))];
  if(!urls.length){concluir("loja sem foto");return}
  const chave=await chaveFotos();
  if(chave && Number(resumoFotos().consultasIa)>=limiteIa){concluir("limite diário de IA");return}
  for(const foto of urls.slice(0,1)){
   const bytes=await prepararImagemPublicacao(foto);
   if(!bytes){concluir("imagem retida");continue}
   if(chave){
    db.prepare("UPDATE pepper_recuperacao_fotos SET ia=1 WHERE oferta=?").run(item.id);
    const gv=await conferirComGemini(item.titulo,bytes,chave).catch(()=>"api_indisponivel");
    if(gv!=="aprovada"){concluir(gv==="revisar"?"imagem a revisar":"Gemini indisponível");return}
   }
   const mudancas=db.prepare("UPDATE ofertas SET imagem_url=? WHERE id=? AND url_original=? AND status='nova' AND trim(coalesce(imagem_url,''))='' AND criado_em>=?").run(foto,item.id,origem,new Date(Date.now()-40*60000).toISOString()).changes;
   concluir(mudancas ? (chave?"foto oficial conferida pelo Gemini":"foto oficial conferida") : "oferta já atualizada");
   return;
  }
 }catch{concluir("falha temporária")}
 finally{rodando=false}
}

