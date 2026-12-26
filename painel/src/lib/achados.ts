import {normalizarTotal,categoriaExcluida,tipoProduto,descontoSuficiente,hora,idade,recencia,impedimento,identidade,condicoes,normal,type Produto} from "./qualidade-pepper";
import {extrairPrecos,extrairCupom} from "./parser";
import {categoriaPepper} from "./categorias-pepper";
import {pesoComercial} from "./prioridade-comercial";
import { getDb } from "./db";
import { cabecalhosWhatsapp } from "./segredo-interno";
import { extrairMetadadosUrl } from "./scraper-og";
import { extrairHashDedup } from "./afiliado";

export const padrao = { picos:true, meses:[1,2,11,12], duplas:true, semJogos:false, descontoTech:0, quedaTech:0, termos:"papelaria, estojo, caderno, caneta, garrafa, organizador, suporte de celular", alvo:50, loja:"" };
export type Perfil = typeof padrao;
export function bancoAchados(){
  const db=getDb();
  db.exec(`CREATE TABLE IF NOT EXISTS pepper_reservas(oferta TEXT,destino TEXT,criado TEXT,PRIMARY KEY(oferta,destino)); CREATE TABLE IF NOT EXISTS pepper_perfil(jid TEXT PRIMARY KEY, dados TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS pepper_pausa(jid TEXT PRIMARY KEY,desde TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS pepper_revisao(jid TEXT,oferta TEXT,motivo TEXT, PRIMARY KEY(jid,oferta));`);
  return db;
}
export function perfil(jid:string):Perfil{
  const row=bancoAchados().prepare("SELECT dados FROM pepper_perfil WHERE jid=?").get(jid);
  const p:Perfil=row ? {...padrao,...JSON.parse(String(row.dados))} : {...padrao};

  delete (p as Perfil & {queda?:number}).queda;
  return p;
}
type Instancia={id:string,estado:string};
export async function conexoes(){
  try{
    const base=(process.env.WHATSAPP_URL||"http://127.0.0.1:4320").replace(/\/+$/,"");
    const r=await fetch(base+"/status",{headers:cabecalhosWhatsapp(),cache:"no-store",signal:AbortSignal.timeout(5000)});
    if(!r.ok) return null;
    const s=await r.json() as {estado:string,instancias?:Instancia[]};
    return (id:string)=>id ? !!s.instancias?.some(i=>i.id===id && i.estado==="conectado") :
      s.estado==="conectado" || !!s.instancias?.some(i=>i.estado==="conectado");
  }catch{return null}
}
function limpar(s:string){return s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase()}
export type Item={id:string,fonte_id?:string|null,titulo:string,loja:string,preco:number,preco_antigo?:number|null,hash_dedup:string,url_original:string,url_afiliado:string,criado_em:string,cupom:string,texto_original:string};
export function buscado(o:Item,p:Perfil){
  if(o.preco<=0 || o.preco>p.alvo || (p.loja && o.loja!==p.loja)) return false;
  const titulo=limpar(o.titulo);
  return limpar(p.termos).split(",").some(t=>t.trim().length>=2 && titulo.includes(t.trim()));
}
// Agregadores usam IDs próprios, por isso agrupamos o histórico pelo produto na loja.
function chave(o:Pick<Item,"url_original">){
 try{
  const u=new URL(o.url_original);
  if(u.protocol!=="https:" || u.username || u.password || !/^(?:(?:www|produto)\.)?(?:amazon|mercadolivre|shopee|magazineluiza|magazinevoce|magalu)\.com\.br$/.test(u.hostname))return "";
  const id=extrairHashDedup(u.origin+u.pathname.replace(/^\/opaanlp\//,"/product/"));
  if(!/^(amazon:[A-Z0-9]{10}|mercadolivre:MLBU?\d+|shopee:\d+|magalu:[a-z0-9]{6,14})$/.test(id))return "";
  const variantes=["variation","variation_id","model_id","attributes","extraParams","attribute_combinations"].map(k=>u.searchParams.get(k)||"");
  return id+"|"+variantes.join("|");
 }catch{return ""}
}
export function referencias(){
 const db=getDb();
 const porHash=new Map<string,string>();
 for(const r of db.prepare("SELECT DISTINCT hash_dedup,url_original FROM ofertas WHERE exemplo=0 AND criado_em>=datetime('now','-31 days')").all()){
   const h=String(r.hash_dedup),k=chave({url_original:String(r.url_original)});
   porHash.set(h,porHash.has(h)&&porHash.get(h)!==k?"":k);
 }
 const itens=new Map<string,Map<string,number>>();
 for(const r of db.prepare("SELECT hash_dedup,date(criado_em,'-4 hours') dia,min(preco) valor FROM historico_precos WHERE preco>0 AND date(criado_em,'-4 hours')>=date('now','-4 hours','-30 days') GROUP BY hash_dedup,dia").all()){
   const k=porHash.get(String(r.hash_dedup));
   if(!k)continue;
   const dias=itens.get(k)||new Map<string,number>(),dia=String(r.dia);
   dias.set(dia,Math.min(dias.get(dia)??Infinity,Number(r.valor)));
   itens.set(k,dias);
 }
 return (o:Item,parcial=false)=>{
   const mapa=itens.get(chave(o));
   if(!mapa || (!parcial && mapa.size<3))return 0;
   const dia=new Date(Date.parse(o.criado_em)-14400000);
   if(!Number.isFinite(dia.getTime()))return 0;
   const corte=dia.toISOString().slice(0,10);
   const valores=[...mapa].filter(([d])=>d<corte).map(([,v])=>v).sort((a,b)=>a-b);
   if(parcial)return valores.length<3?(valores[0]||0):0;
   return valores.length>=3?valores[Math.floor((valores.length-1)/2)]:0;
 }
}
// Uma referência observada tem prioridade sobre o "de" do anúncio.
// Com um ou dois dias de dados, o preço anterior só serve para vetar uma falsa queda.
export function motivoTech(o:Item,p:Pick<Perfil,"descontoTech"|"quedaTech">,ref:number,parcial=0){
 if((!p.descontoTech&&!p.quedaTech)||tipoProduto(o.titulo)!=="tech")return "";
 if(ref>0)return !p.quedaTech||descontoSuficiente(o.preco,ref,p.quedaTech)?"":"Tech • queda menor que "+p.quedaTech+"% no histórico";
 if(!p.descontoTech)return "";
 if(parcial>0 && o.preco>=parcial)return "Tech • preço igual ou maior que o já observado";
 const anterior=Number(o.preco_antigo);
 const lido=extrairPrecos(o.texto_original||"");
 if(!(anterior>0)||lido.precoAntigo!==anterior||lido.preco!==o.preco)return "Tech • sem histórico ou preços de e por identificados";
 return descontoSuficiente(o.preco,anterior,p.descontoTech)?"":"Tech • desconto anunciado menor que "+p.descontoTech+"%";
}
// Regra da Pepper para todas as categorias, aplicada também ao envio manual.
// Nunca usar desconto_pct arredondado. Uma observação isolada não comprova queda.
export function motivoFaixa(o:Item,ref:number,parcial=0){
 if(o.preco<=3000)return "";
 if(o.preco>5000)return "Acima do teto de R$ 5.000 da Pepper";
 if(ref>0)return descontoSuficiente(o.preco,ref,30)?"":"Queda inferior a 30% no histórico acima de R$ 3.000";
 if(parcial>0 && o.preco>=parcial)return "Preço igual ou maior que o já observado acima de R$ 3.000";
 const anterior=Number(o.preco_antigo);
 const lido=extrairPrecos(o.texto_original||"");
 if(!(anterior>0)||lido.precoAntigo!==anterior||lido.preco!==o.preco)
   return "Sem referência para confirmar 30% acima de R$ 3.000";
 return descontoSuficiente(o.preco,anterior,30)?"":"Desconto anunciado inferior a 30% acima de R$ 3.000";
}
export function avaliarPreco(o:Item,ref:number){
 const base=ref||Number(o.preco_antigo)||0;
 const poupanca=Math.max(0,base-o.preco);
 const desconto=base>0?poupanca/base:0;
 // A economia em reais tem peso limitado para não deixar itens caros dominarem a fila.
 const valor=(desconto*70+30*poupanca/(poupanca+150))*(ref?1:0.5);
 return {valor,poupanca,desconto,categoria:categoriaPepper(o.titulo)};
}
function mesmaPagina(titulo:string,pagina:string){
 const palavras=(s:string)=>limpar(s).match(/[a-z0-9]+/g)||[];
 const tokens=new Set(palavras(pagina));
 const relevantes=[...new Set(palavras(titulo).filter(t=>t.length>=3 || /^\d{2}$/.test(t)))];
 const modelos=relevantes.filter(t=>t.length>=5 && /[a-z]/.test(t) && /\d/.test(t));
 if(modelos.some(t=>!tokens.has(t)))return false;
 if(/\btv\b/.test(limpar(titulo)) && (!tokens.has("tv")||relevantes.some(t=>/^\d{2}$/.test(t)&&!tokens.has(t))))return false;
 return relevantes.filter(t=>tokens.has(t)).length>=2;
}
export type Conferida={id:string,ref:number,parcial?:number,fonte:boolean,assinatura:string,ate:number};
export function assinatura(o:Produto){
 return JSON.stringify([o.titulo,o.preco,o.preco_antigo,o.cupom,o.url_original,o.url_afiliado,o.texto_original,o.criado_em]);
}
// A validade do preço da fonte só depende das condições e da idade da oferta.
export function verificarFonte(o:Item){
 const raw=normalizarTotal(o.texto_original||"");
 // Retirar apenas o código identificado após a palavra cupom. Preservar "exclusivo" em condições reais.
 const semCodigo=o.cupom && extrairCupom(raw)===o.cupom.toUpperCase()
   ? raw.replace(/(\b(?:cupom|c[oó]digo)(?:[ \t]+promocional)?[ \t]*[:\-]?[ \t]*["'*]?)([A-Za-z0-9_-]{4,22})\b/gi,
       (inteiro,prefixo:string,codigo:string)=>codigo.toUpperCase()===o.cupom.toUpperCase()?prefixo+"#":inteiro)
   : raw;
 const cond=normal(semCodigo.replace(/https?:\/\/\S+/gi,"").replace(/[*_~]/g,""));
 if(/r\$\s*\d+\.\d{1,2}(?!\d)|r\$\s*[\d.]+,\d{3}/i.test(cond)||!/r\$\s*\d/i.test(cond))return false;
 if(idade(o)>=(o.cupom ? 900000 : hora))return false;
 if(condicoes(o).some(c=>c!=="Pagamento via Pix"))return false;
 if(/a cada|gaste|pague apenas o frete|compre \d|valor minimo|brinde|em compras|limitado a|resgat|reembolso|por quilo|por kg|assinatura|no app|voucher|cashback|assinant|recorrente|regional|exclusiv|clube|cartao|progressivo|moedas|frete pago|a partir de|por unidade|cada unidade|esgotad|expirad|encerrad|s[oó] para|sem estoque|compra minima|preco por|loja oficial do app/.test(cond))return false;
 const parse=extrairPrecos(raw);
 if(parse.preco!==o.preco || !(o.preco>0))return false;
 const condSemFrete=cond
   .replace(/\bfrete gratis\s+(?:acima de|a partir de)\s*:?\s*r\$\s*[\d.,]*\d/gi," ")
   .replace(/^[^\p{L}\p{N}]*o nosso adm [a-z]{2,24} conferiu manualmente o cupom e a oferta\s*$/gmu," ");
 const totalExplicito=/\bpor\s*:?\s*r\$\s*\d/.test(condSemFrete);
 const precoUnico=(condSemFrete.match(/r\$/g)||[]).length===1 && !/parcel|\d+\s*x\s*(?:de\s*)?r\$|\br\$\s*[\d.,]+\s*(?:off|de desconto)/i.test(condSemFrete);
 const cupomConfirmado=!!o.cupom && extrairCupom(raw)===o.cupom.toUpperCase() && /\b(?:cupom|codigo)(?:[ \t]+promocional)?[ \t]*[:\-]?[ \t]*["']?#/i.test(condSemFrete);
 const unicoComCupom=precoUnico && cupomConfirmado;
 if(o.cupom&&!totalExplicito&&!unicoComCupom)return false;
 if(/parcel|\d+\s*x\s*(?:de\s*)?r\$/.test(condSemFrete)&&!totalExplicito)return false;
 const pixNoPreco=/(?:r\$\s*[\d.,]+[^\d\n]{0,22}\bpix\b|\bpix\b[^\d\n]{0,22}r\$\s*[\d.,]+)/.test(condSemFrete);
 const pixSeparado=!o.cupom && condSemFrete.split("\n").filter(l=>/\bpix\b/.test(l)).length===1 &&
   condSemFrete.split("\n").some(l=>/^[^\p{L}\p{N}]*(?:(?:obs|observacao):\s*)?pagamento (?:no|via|por|em) pix[.!\s]*$/u.test(l.trim()));
 if(/\bpix\b/.test(condSemFrete)&&!pixNoPreco&&!pixSeparado)return false;
 const mencoesCupom=(condSemFrete.match(/\b(?:cupom|codigo)\b/g)||[]).length;
 const mencaoDuplaSegura=mencoesCupom===2 && cupomConfirmado && !/\bcupons\b|\bou\s+cupom\b/.test(condSemFrete) && /\bcom\s+cupom\b/.test(condSemFrete);
 if(!o.cupom && /\b(?:cupom|cupons|use o codigo)\b/.test(condSemFrete))return false;
 if(o.cupom && (extrairCupom(raw)!==o.cupom.toUpperCase() || (mencoesCupom!==1 && !mencaoDuplaSegura)))return false;
 const links=raw.match(/https?:\/\/[^\s]+/gi)||[];
 const produtos=links.filter(u=>
   /^https?:\/\/(?:[\w-]+\.)*(?:shopee\.com\.br|mercadolivre\.com(?:\.br)?|amazon\.com\.br|link\.amazon|amzlink\.to|meli\.la|amzn\.to|shope\.ee|magazineluiza\.com\.br|magazinevoce\.com\.br|magalu\.com\.br|magazineluiza\.onelink\.me|divulgador\.magalu\.com|magalu\.lu)\//i.test(u) &&
   !/^https?:\/\/(?:www\.)?amazon\.com\.br\/amazonprime(?:[/?#]|$)/i.test(u)
 );
 if(new Set(produtos).size===1)return !identidade(produtos[0])||identidade(produtos[0])===identidade(o.url_original);
 const unicos=[...new Set(links)];
 const selva=unicos.length===1?unicos[0].match(/^https:\/\/selvapromo\.com\.br\/(mercadolivre|amazon|shopee)\/[A-Za-z0-9_-]+\/?$/i):null;
 if(selva && selva[1].toLowerCase()===o.loja && identidade(o.url_original).startsWith(o.loja+":"))return true;
 const amznDiv=unicos.length===1 && o.loja==="amazon" && /^https:\/\/amzn\.divulgador\.link\/[A-Za-z0-9_-]+\/?$/i.test(unicos[0]);
 if(amznDiv && identidade(o.url_original).startsWith("amazon:"))return true;
 const fafaMag=unicos.length===1 && o.loja==="magalu" && /^https:\/\/pcdofafa\.com\.br\/p\/magalu\/[A-Za-z0-9_-]+\/?$/i.test(unicos[0]);
 if(fafaMag && identidade(o.url_original).startsWith("magalu:"))return true;
 const plLinks=unicos.filter(u=>!/^https?:\/\/(?:promoloucas\.com\/grupos(?:\?r=[a-z0-9_-]+)?|t\.me\/promoloucas)\/?$/i.test(u));
 const plOk=plLinks.length===1 && o.loja==="amazon" && /^https:\/\/promoloucas\.com\/p\/[A-Za-z0-9_-]+\/?$/i.test(plLinks[0]);
 return Boolean(plOk && identidade(o.url_original).startsWith("amazon:"));
}
export function fonteConfiavel(o:Item,agora=Date.now()){
 if(!o.fonte_id||!verificarFonte(o))return false;
 if(o.fonte_id==="api_v1"){
   const row=getDb().prepare("SELECT origem_label FROM ofertas WHERE id=?").get(o.id) as {origem_label?:string}|undefined;
   if(String(row?.origem_label||"").startsWith("WhatsApp · "))return true;
 }
 const fonte=getDb().prepare("SELECT url FROM fontes WHERE id=? AND ativa=1").get(o.fonte_id);
 const url=String(fonte?.url||"");
 if(/^https:\/\/(?:t|telegram)\.me\//i.test(url))return true;
 if(/^https:\/\/open-api\.affiliate\.shopee\.com\.br\/graphql/i.test(url)){
   const sku=identidade(o.url_original);
   const m=sku.match(/^shopee:\d+:(\d+)$/);
   const linhas=(o.texto_original||"").split("\n");
   return Boolean(!o.cupom && idade(o,agora)<hora && o.loja==="shopee" && m
     && o.hash_dedup===`shopee:${m[1]}`
     && linhas.length===3
     && linhas[0].startsWith(o.titulo+" — ")
     && linhas[2]===o.url_original);
 }
 const site=url.match(/^https:\/\/www\.(pechinchou|promobit)\.com\.br\//i)?.[1]?.toLowerCase();
 if(!site||o.cupom||!o.hash_dedup?.startsWith(site+":")||idade(o,agora)>=hora)return false;
 const linhas=o.texto_original.split("\n");
 return linhas.length===3&&linhas[0].startsWith(o.titulo+" — ")&&linhas[2]===o.url_original&&!!identidade(o.url_original);
}
export function riscoCupom(o:Item){
 if(!o.cupom)return "";
 const c=getDb().prepare("SELECT status,reportes_expirado,validade,valor_minimo FROM cupons WHERE codigo=? COLLATE NOCASE AND loja=? ORDER BY reportes_expirado DESC,criado_em DESC LIMIT 1").get(o.cupom,o.loja);
 if(!c||c.status!=="ativo"||Number(c.reportes_expirado)>0)return "Cupom ausente, encerrado ou reportado";
 const prazo=String(c.validade||"").trim();
 if(prazo){
   const fim=Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(prazo)?prazo+"T23:59:59.999-04:00":prazo);
   if(!Number.isFinite(fim)||fim<=Date.now())return "Cupom vencido ou data inválida";
 }
 if(Number(c.valor_minimo)>o.preco)return "Conferir compra mínima do cupom";
 return "";
}
export async function conferir(o:Item,ref:number,reconexao=false,regra?:Perfil):Promise<Conferida|string>{
 const erro=impedimento(o)||riscoCupom(o);
 if(erro)return erro;
 if(o.preco>3000){
   const dados=regra?null:referencias();
   if(dados)ref=dados(o);
   const motivo=motivoFaixa(o,ref,dados&&!ref?dados(o,true):0);
   if(motivo)return motivo;
 }
 const consulta=await extrairMetadadosUrl(o.url_original,o.cupom).catch(()=>null);
 // Tela de verificação da própria loja não comprova nem desmente o preço.
 // Não seguir a verificação nem incluir seu endereço na mensagem.
 const verificacao=o.loja==="mercadolivre" && /^https:\/\/www\.mercadolivre\.com\.br\/gz\/account-verification\/?(?:[?#]|$)/i.test(consulta?.destino||"");
 const meta=verificacao?null:consulta;
 if(consulta?.indisponivel)return "Produto indisponível";
 if(meta?.destino && identidade(meta.destino)!==identidade(o.url_original))return "Destino não confirma o mesmo produto";
 if(consulta?.precoAtual && Math.abs(consulta.precoAtual-o.preco)>0.009)return "Preço diferente na loja";
 if(o.preco>3000 && !ref && meta?.precoLista && !descontoSuficiente(o.preco,meta.precoLista,30))
   return "Desconto inferior a 30% na loja acima de R$ 3.000";
 if(regra?.descontoTech && !ref && tipoProduto(o.titulo)==="tech" && meta?.precoLista && !descontoSuficiente(o.preco,meta.precoLista,regra.descontoTech))return "Tech • desconto menor na loja";
 const fonte=!meta?.precoEstruturado || !meta.precoAtual || (!!o.cupom && !meta.codigoVisto);
 if(fonte){
  if(reconexao || !fonteConfiavel(o))return "Preço sem confirmação suficiente";
  if(meta?.tituloPagina && meta.tituloPagina.split(/\s+/).length>=4 && !mesmaPagina(o.titulo,meta.tituloPagina))return "Conferir modelo na loja";
 }else{
  if(!meta || !meta.destino||identidade(meta.destino)!==identidade(o.url_original)||!mesmaPagina(o.titulo,meta.tituloPagina))return "Produto ou modelo divergente";
  if(o.cupom&&!meta.codigoVisto)return "Código não confirmado na loja";

 }
 const ate=Math.min(Date.now()+90000,Date.parse(o.criado_em)+(fonte?(o.cupom?900000:hora):6*hora));
 return {id:o.id,ref,fonte,assinatura:assinatura(o),ate};
}
export function campanha(p:Perfil,agora=Date.now()){
 const local=new Intl.DateTimeFormat("en-GB",{timeZone:"America/Cuiaba",day:"2-digit",month:"2-digit"}).format(new Date(agora));
 const [dia,mes]=local.split("/").map(Number);
 return !!p.picos && (p.meses.includes(mes) || (p.duplas&&dia===mes));
}
// Janela móvel por grupo. Cada vaga só é ocupada após a confirmação do WhatsApp.
// O histórico persistido mantém o ritmo inclusive após uma reinicialização.
export function ritmo(jid:string,minutos:number,agora=Date.now(),lote=15){
 const intervalo=Math.max(1,minutos)*60;
 const especial=minutos<=2 && campanha(perfil(jid),agora);
 const limite=minutos>2?1:Math.min(Math.max(1,lote),especial?15:10);
 const inicio=new Date(agora-intervalo*1000).toISOString();
 const usadas=Number(getDb().prepare("SELECT COUNT(*) n FROM envios WHERE destino=? AND canal='whatsapp_baileys' AND status IN ('enviado','simulado') AND criado_em>?").get(jid,inicio)?.n||0);
 return {intervalo,campanha:especial,limite,usadas,livres:Math.max(0,limite-usadas)};
}
export function motivoLocal(o:Item,p:Perfil,ref:number,parcial:number){
 return categoriaExcluida(o.titulo,p)||impedimento(o)||riscoCupom(o)||motivoTech(o,p,ref,parcial)||motivoFaixa(o,ref,parcial);
}

// Um clique escolhe o item, sem dispensar a conferência usada na seleção automática.
export async function validarManual(o:Item,jid:string):Promise<Conferida|string>{
 const db=bancoAchados(),p=perfil(jid);
 const dados=referencias(),ref=dados(o),parcial=ref?0:dados(o,true);
 const erro=motivoLocal(o,p,ref,parcial);
 if(erro)return erro;
 const pendencia=db.prepare("SELECT motivo FROM pepper_revisao WHERE jid=? AND oferta=?").get(jid,o.id);
 const reconexao=pendencia?.motivo==="Loja não confirmou após reconexão"||pendencia?.motivo==="Revalidar após reconexão"||!!db.prepare("SELECT 1 FROM pepper_pausa WHERE jid=?").get(jid);
 const ver=await conferir(o,ref,reconexao,p);
 if(typeof ver==="string")return ver;
 return {...ver,parcial};
}

export async function* selecionar(jid:string,instancia:string,desde:string,limite:number,pico=false):AsyncGenerator<Conferida>{
  const db=bancoAchados();
  const p=perfil(jid);
  const online=await conexoes();
  // Uma falha na consulta de status interrompe esta rodada. Só uma desconexão confirmada exige revalidar a fila.
  if(!online || limite<1)return;
  if(!online(instancia)){
    db.prepare("INSERT OR IGNORE INTO pepper_pausa VALUES(?,?)").run(jid,new Date().toISOString());
    return;
  }
  const pausa=db.prepare("SELECT desde FROM pepper_pausa WHERE jid=?").get(jid);
  if(pausa){
    db.prepare(`INSERT OR IGNORE INTO pepper_revisao SELECT x.jid,x.oferta_id,'Revalidar após reconexão' FROM grupo_esteira x WHERE x.jid=? AND x.status='fila'`).run(jid);
    db.prepare("DELETE FROM pepper_pausa WHERE jid=?").run(jid);
  }
  const itens=db.prepare(`SELECT o.id,o.fonte_id,o.preco,o.preco_antigo,o.loja,o.titulo,o.hash_dedup,o.url_original,o.url_afiliado,o.criado_em,o.cupom,o.texto_original,CASE WHEN r.motivo='Revalidar após reconexão' THEN r.motivo END AS revisao FROM grupo_esteira x JOIN ofertas o ON o.id=x.oferta_id
    LEFT JOIN pepper_revisao r ON r.jid=x.jid AND r.oferta=o.id
    WHERE x.jid=? AND x.status='fila' AND o.status!='descartada' AND o.criado_em>=? AND trim(o.imagem_url)<>''
    AND (r.motivo IS NULL OR r.motivo IN ('Revalidar após reconexão','Histórico insuficiente','Queda abaixo da preferência'))
    AND NOT EXISTS(SELECT 1 FROM pepper_reservas z WHERE z.oferta=o.id AND z.destino=x.jid) AND NOT EXISTS(SELECT 1 FROM envios e WHERE e.oferta_id=o.id AND e.destino=x.jid AND e.status='enviado')
    ORDER BY o.criado_em DESC`).all(jid,[desde,new Date(Date.now()-6*hora).toISOString()].sort().pop()!) as unknown as (Item & {revisao?:string})[];
  if(!itens.length)return;
  const referencia=referencias(),agora=Date.now();
  const recentes=db.prepare("SELECT o.titulo,o.preco FROM envios e JOIN ofertas o ON o.id=e.oferta_id WHERE e.destino=? AND e.status='enviado' AND e.canal='whatsapp_baileys' ORDER BY e.criado_em DESC LIMIT 10").all(jid);
  const categorias=recentes.map(o=>categoriaPepper(String(o.titulo)));
  const enviados=new Set(db.prepare("SELECT o.url_original FROM envios e JOIN ofertas o ON o.id=e.oferta_id WHERE e.destino=? AND e.canal='whatsapp_baileys' AND e.status='enviado' AND e.criado_em>=?").all(jid,new Date(agora-24*hora).toISOString()).map(r=>identidade(String(r.url_original))).filter(Boolean));
  const candidatos=itens.map(o=>{
    const ref=referencia(o),a=avaliarPreco(o,ref);
    const repetida=categorias.length>=3 && categorias.slice(0,3).every(c=>c===a.categoria);
    const qualidade=(ref?a.valor:Math.min(6,a.valor))-(repetida?15:0)+pesoComercial(o.titulo,o.preco);
    return {o,ref,qualidade,tempo:recencia(idade(o,agora))};
  }).sort((a,b)=>a.tempo-b.tempo||b.qualidade-a.qualidade||b.o.criado_em.localeCompare(a.o.criado_em));
  const gravar=db.prepare("INSERT OR REPLACE INTO pepper_revisao VALUES(?,?,?)");
  let consultas=0;
  let indice=0;
  const programados=new Set<string>();
  type Resultado={o:Item & {revisao?:string}; parcial:number; conferencia:Conferida|string|null};
  const pendentes:Promise<Resultado>[]=[];
  function adiantar(){
    const maxConsultas=Math.max(5,Math.min(15,limite+2));
    while(pendentes.length<Math.min(2,limite) && consultas<maxConsultas && indice<candidatos.length){
      const {o,ref}=candidatos[indice++];
      if(pico && idade(o)>600000)continue;
      if(categoriaExcluida(o.titulo,p))continue;
      const produto=identidade(o.url_original);
      if(enviados.has(produto)){gravar.run(jid,o.id,"Mesmo produto enviado nas últimas 24 h");continue}
      if(produto && programados.has(produto))continue;
      const parcial=ref?0:referencia(o,true);
      const motivo=motivoLocal(o,p,ref,parcial);
      if(motivo){gravar.run(jid,o.id,motivo);continue}
      if(produto)programados.add(produto);
      consultas++;
      pendentes.push(conferir(o,ref,!!o.revisao,p)
        .then(conferencia=>({o,parcial,conferencia}))
        .catch(()=>({o,parcial,conferencia:null})));
    }
  }
  let prontas=0;
  adiantar();
  while(pendentes.length && prontas<limite){
    const {o,parcial,conferencia}=await pendentes.shift()!;
    if(typeof conferencia==="string"){
      gravar.run(jid,o.id,o.revisao && conferencia==="Preço sem confirmação suficiente"?"Loja não confirmou após reconexão":conferencia);
    }else if(conferencia){
      if(o.revisao)db.prepare("DELETE FROM pepper_revisao WHERE jid=? AND oferta=?").run(jid,o.id);
      prontas++;
      if(prontas<limite)adiantar();
      yield {...conferencia,parcial};
    }
    if(prontas<limite)adiantar();
  }
}
