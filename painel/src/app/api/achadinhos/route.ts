import {motivoFaixa,motivoTech,ritmo,bancoAchados,buscado,perfil,conexoes,referencias,avaliarPreco,type Item} from "@/lib/achados";
import {categoriaExcluida,impedimento} from "@/lib/qualidade-pepper";
import {listarGrupos,separarFila} from "@/lib/grupos";
import {getConfigOperacao} from "@/lib/db";
export const dynamic="force-dynamic";
export async function GET(req:Request){
 const grupos=listarGrupos();
 const id=new URL(req.url).searchParams.get("grupo")||grupos[0]?.jid||"";
 const db=bancoAchados();
 const online=await conexoes();
 const p=perfil(id);
 const fontes=db.prepare(`SELECT nome,ultima_coleta FROM fontes WHERE ativa=1 AND tipo='rss' AND
 (ultima_coleta IS NULL OR datetime(ultima_coleta) IS NULL OR datetime(ultima_coleta)<datetime('now','-'||max(15,intervalo_min*3)||' minutes'))`).all();
 const horas=Math.min(6,getConfigOperacao().expirar_ofertas_horas||6);
 const desde=new Date(Date.now()-86400000).toISOString();
 const metricas=db.prepare("SELECT count(DISTINCT w.oferta_id) wa,count(DISTINCT t.oferta_id) tg FROM envios w LEFT JOIN envios t ON t.oferta_id=w.oferta_id AND t.canal='telegram' AND t.status='enviado' AND t.criado_em>=w.criado_em WHERE w.canal='whatsapp_baileys' AND w.destino=? AND w.status='enviado' AND w.criado_em>=?").get(id,desde);
 const tempos=db.prepare("SELECT round((julianday(e.criado_em)-julianday(o.criado_em))*86400) segundos FROM envios e JOIN ofertas o ON e.oferta_id=o.id JOIN fontes f ON f.id=o.fonte_id WHERE e.destino=? AND e.status='enviado' AND e.canal='whatsapp_baileys' AND e.criado_em>=? AND f.url LIKE 'https://t.me/%' AND o.criado_em<=e.criado_em ORDER BY segundos").all(id,desde).map(r=>Number(r.segundos));
 const mediana=tempos.length?Math.round((tempos[Math.floor((tempos.length-1)/2)]+tempos[Math.floor(tempos.length/2)])/2):null;
 const coincidencias=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pepper_sinais'").get()?db.prepare("SELECT count(*) n FROM (SELECT produto,centavos,cupom FROM pepper_sinais WHERE instante>=? GROUP BY produto,centavos,cupom HAVING count(DISTINCT fonte)>=2)").get(Date.now()-86400000)?.n:0;
 const pendentes=db.prepare("SELECT count(*) n FROM pepper_reservas z WHERE z.destino=? AND z.criado>=? AND NOT EXISTS (SELECT 1 FROM envios e WHERE e.destino=z.destino AND e.oferta_id=z.oferta AND e.status='enviado')").get(id,desde)?.n;
 const ultimaHora=db.prepare(`SELECT COUNT(*) recebidas,
   COUNT(CASE WHEN x.status='enviada' THEN 1 END) enviadas,
   COUNT(CASE WHEN x.status='fila' AND trim(coalesce(o.imagem_url,''))='' THEN 1 END) semFoto,
   COUNT(CASE WHEN x.status='fila' AND r.motivo LIKE 'Tech • %' THEN 1 END) tech,
   COUNT(CASE WHEN x.status='fila' AND r.motivo LIKE 'Preço %' THEN 1 END) preco,
   COUNT(CASE WHEN x.status='descartada' AND x.motivo LIKE 'Jogos e assinaturas%' THEN 1 END) jogos
   FROM ofertas o LEFT JOIN grupo_esteira x ON x.oferta_id=o.id AND x.jid=?
   LEFT JOIN pepper_revisao r ON r.oferta=o.id AND r.jid=x.jid
   WHERE o.exemplo=0 AND o.criado_em>=?`).get(id,new Date(Date.now()-3600000).toISOString());
 const cliques=db.prepare("SELECT coalesce(sum(cliques),0) n FROM ofertas WHERE exemplo=0").get()?.n;
 const itens=db.prepare(`SELECT o.id,o.titulo,o.loja,o.preco,o.preco_antigo,o.hash_dedup,o.url_original,o.url_afiliado,o.criado_em,o.cupom,o.texto_original,CASE WHEN z.oferta IS NOT NULL AND NOT EXISTS (SELECT 1 FROM envios e WHERE e.oferta_id=o.id AND e.destino=z.destino AND e.status='enviado') THEN 'Envio sem confirmação • conferir no grupo' ELSE r.motivo END AS motivo
 FROM ofertas o LEFT JOIN pepper_reservas z ON z.oferta=o.id AND z.destino=? LEFT JOIN pepper_revisao r ON r.oferta=o.id AND r.jid=?
 WHERE o.exemplo=0 AND o.status!='descartada' AND o.preco>0 AND o.criado_em>=?
 ORDER BY o.criado_em DESC`).all(id,id,new Date(Date.now()-Math.min(24,horas)*3600000).toISOString()) as unknown as (Item&{motivo:string})[];
 const referencia=referencias();
 const resultados=itens.map(o=>{
 const ref=referencia(o);
 const a=avaliarPreco(o,ref);
 const motivo=["Histórico insuficiente","Queda abaixo da preferência"].includes(o.motivo)?"":o.motivo;
 const especial=a.poupanca>0;
 const revisao=categoriaExcluida(o.titulo,p)||motivo||impedimento(o)||motivoTech(o,p,ref,referencia(o,true))||motivoFaixa(o,ref,referencia(o,true));
 return {id:o.id,titulo:o.titulo,preco:o.preco,loja:o.loja,cupom:o.cupom,pix:/\bpix\b/i.test(o.texto_original),ref,revisao,...a,especial:especial&&!revisao,alvo:buscado(o,p)};
 });
 function resumoFila(jid:string){
   const f=separarFila(jid,referencia);
   return {fila:f.fila.length,pendentes:f.pendentes.length,bloqueadas:f.bloqueadas.length};
 }
 const g=grupos.find(g=>g.jid===id);
 const inicio=Date.now()-3600000;
 const fluxo=db.prepare("SELECT 1 FROM sqlite_master WHERE name='pepper_fluxo' AND type='table'").get()
  ? db.prepare("SELECT fonte,COUNT(*) leituras,SUM(lidas) lidas,SUM(novas) novas,SUM(duplicadas) duplicadas,SUM(filtradas) filtradas,SUM(sem_preco) semPreco,SUM(sem_foto) semFoto,SUM(falha) falhas,MAX(ultimo) ultimo FROM pepper_fluxo WHERE instante>=? GROUP BY fonte").all(inicio) : [];
 const canais=db.prepare("SELECT id,nome,ultima_coleta FROM fontes WHERE ativa=1 AND tipo='rss' AND (url LIKE 'https://t.me/%' OR url LIKE 'https://telegram.me/%') ORDER BY nome COLLATE NOCASE").all().map(f=>{
   const linha=fluxo.find(l=>l.fonte===f.id);
   const atraso=!f.ultima_coleta||Date.now()-Date.parse(String(f.ultima_coleta))>240000;
   return {nome:f.nome,ultima:f.ultima_coleta,leituras:0,lidas:0,novas:0,duplicadas:0,filtradas:0,semPreco:0,semFoto:0,falhas:0,ultimo:"",...linha,atraso};
 });
 const pub=db.prepare("SELECT count(*) wa,coalesce(sum(exists(select 1 from envios t where t.oferta_id=w.oferta_id and t.canal='telegram' and t.status='enviado' and t.criado_em>=w.criado_em)),0) tg FROM envios w WHERE w.canal='whatsapp_baileys' AND w.destino=? AND w.status='enviado' AND w.criado_em>=?").get(id,new Date(inicio).toISOString());
 return Response.json({id,p,canais,pub,ritmo:ritmo(id,g?.intervalo_envio_min||1,Date.now(),g?.por_ciclo||1),horas,ultimaHora,rastreio:!!process.env.PEGA_PUBLIC_CLICK_BASE_URL,metricas:{...metricas,pendentes,cliques,mediana,coincidencias},fontes,resultados,grupos:grupos.map(g=>({id:g.jid,nome:g.nome||"Grupo",estado:!online?"Sem resposta":online(g.instancia)?"Conectado":"Desconectado",...resumoFila(g.jid)}))},{headers:{"Cache-Control":"private, no-store"}});
}
export async function POST(req:Request){
 const body=await req.json().catch(()=>null);
 const p=body?.p;
 const valido=(v:number)=>Number.isFinite(v)&&v>0&&v<=150000;
 if(!p||!listarGrupos().some(g=>g.jid===body.id)||!valido(p.alvo)||typeof p.termos!=="string"||p.termos.length>500||!["","amazon","mercadolivre","shopee","aliexpress"].includes(p.loja))return Response.json({erro:"Confira o alvo e a loja."},{status:400});
 const anterior=perfil(body.id);
 const {picos=anterior.picos,meses=anterior.meses,duplas=anterior.duplas}=p;
 if(typeof picos!=="boolean"||typeof duplas!=="boolean"||!Array.isArray(meses)||meses.length>12||meses.some((n:unknown)=>typeof n!=="number"||!Number.isInteger(n)||n<1||n>12))return Response.json({erro:"Confira os meses de campanha."},{status:400});
 const db=bancoAchados();
 db.prepare("INSERT OR REPLACE INTO pepper_perfil VALUES(?,?)").run(body.id,JSON.stringify({picos,duplas,meses:[...new Set(meses)],semJogos:anterior.semJogos,descontoTech:anterior.descontoTech,quedaTech:anterior.quedaTech,termos:p.termos,alvo:p.alvo,loja:p.loja}));
 db.prepare("DELETE FROM pepper_revisao WHERE jid=? AND motivo IN ('Histórico insuficiente','Queda abaixo da preferência')").run(body.id);
 return Response.json({ok:true});
}
