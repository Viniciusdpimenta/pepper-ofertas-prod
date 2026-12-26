"use client";
import {useState,useEffect} from "react";
import {categoriasPepper} from "@/lib/categorias-pepper";
import type {Perfil} from "@/lib/achados";
type Dados={rastreio:boolean,ultimaHora:{recebidas:number,enviadas:number,semFoto:number,tech:number,preco:number,jogos:number},ritmo:{intervalo:number,campanha:boolean,limite:number,usadas:number,livres:number},pub:{wa:number,tg:number},canais:Array<{nome:string,atraso:boolean,ultima:string,ultimo:string,leituras:number,lidas:number,novas:number,filtradas:number,duplicadas:number,semPreco:number,semFoto:number,falhas:number}>,horas:number,metricas:{coincidencias:number,mediana:number|null,wa:number,tg:number,pendentes:number,cliques:number},id:string,p:Perfil,fontes:{nome:string}[],grupos:{id:string,nome:string,estado:string,fila:number,pendentes:number,bloqueadas:number}[],resultados:{id:string,titulo:string,preco:number,loja:string,cupom:string,pix:boolean,ref:number,revisao:string,alvo:boolean,categoria:string,valor:number,poupanca:number,desconto:number,especial:boolean}[]};
const horario=(v:string)=>v?new Date(v).toLocaleString("pt-BR",{timeZone:"America/Cuiaba",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"}):"—";
const moeda=(v:number)=>v.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
export default function Achadinhos(){
 const [d,set]=useState<Dados>();
 const [aviso,msg]=useState("");
 const [limite,mostrar]=useState(40);
 const [categoria,filtrar]=useState("");
 const [aba,trocar]=useState(0);
 const [ocupado,busy]=useState(false);
 async function carregar(id="",salvar=false){
 busy(true);msg("");
 try{
 const r=await fetch("/api/achadinhos?grupo="+encodeURIComponent(id),salvar?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,p:d?.p})}:{cache:"no-store"});
 if(!r.ok)throw Error();
 if(salvar){await carregar(id);return}
 mostrar(40);set(await r.json());msg("Dados atualizados");
 }catch{msg("Falha ao atualizar. Confira os valores e tente novamente.")}finally{busy(false)}
 }
 useEffect(()=>{void carregar()},[]);
 if(!d)return <p>{aviso||"Buscando ofertas…"}</p>;
 const p=d.p;
 const mudar=(v:Partial<Perfil>)=>set({...d,p:{...p,...v}});
 const itens=d.resultados.filter(o=>!categoria||o.categoria===categoria);
 const listas=[itens.filter(o=>!o.revisao),itens.filter(o=>o.alvo),itens.filter(o=>o.revisao),itens.filter(o=>o.especial).sort((a,b)=>b.valor-a.valor)];
 return <div className="space-y-5">
 <header className="hero-pega p-6"><h1 className="display text-3xl font-bold">Achadinhos</h1><p className="mt-2">{listas[0].length} sem restrição de categoria ou revisão · {listas[1].length} no seu alvo · últimas {d.horas} h</p></header>
 <section className="caixa p-5 space-y-3"><h2 className="font-bold">Entrega e coleta</h2>
 {d.grupos.map(g=><div key={g.id} className="flex flex-wrap gap-3 items-center"><strong>{g.nome}</strong><span className={g.estado==="Conectado"?"selo selo-ok":"selo selo-erro"}>{g.estado}</span>{g.fila} prontas · {g.pendentes} pendentes · {g.bloqueadas} bloqueadas</div>)}
 <div className="rounded-2xl border border-linha-forte p-4 space-y-2">
   <h3 className="font-bold">Publicações na última hora</h3>
   <p className="font-semibold">{d.pub.wa} no WhatsApp · {d.pub.tg} dessas também no Telegram</p>
   <h3 className="font-bold mt-3">Ofertas recebidas na última hora</h3>
   <p>{d.ultimaHora.recebidas} recebidas · {d.ultimaHora.enviadas} já publicadas no grupo</p>
   <p className="text-sm text-tinta-2">Na fila, {d.ultimaHora.semFoto} sem foto, {d.ultimaHora.preco} com preço pendente e {d.ultimaHora.tech} retidas pela regra de computadores, peças e linha gamer. Jogos e assinaturas excluídos do grupo • {d.ultimaHora.jogos}.</p>
 </div>
 <details className="rounded-2xl border border-linha-forte p-4">
  <summary className="cursor-pointer font-semibold">Canais espelhados · {d.canais.filter(c=>c.novas>0).length} de {d.canais.length} com ofertas novas na última hora</summary>
  <p className="text-sm text-tinta-2 my-3">Atividade registrada nos últimos 60 minutos. A coleta abrange todos os grupos. Uma oferta nova ainda precisa passar pela revisão de envio.</p>
  <div className="overflow-x-auto">
   <table className="text-sm w-full text-left whitespace-nowrap"><thead><tr>{["Canal","Última leitura","Último post","Lidos","Novas","Repetidos","Filtrados","Sem preço","Sem foto ao entrar","Falhas"].map(h=><th className="p-2" key={h}>{h}</th>)}</tr></thead>
   <tbody>{d.canais.map((c,i)=><tr key={i} className="border-t border-linha-forte"><th className="p-2 font-medium">{c.nome}</th><td className="p-2"><span className={c.atraso?"selo selo-erro":""}>{horario(c.ultima)}</span></td><td className="p-2">{horario(c.ultimo)}</td>{[c.lidas,c.novas,c.duplicadas,c.filtradas,c.semPreco,c.semFoto,c.falhas].map((n,k)=><td key={k} className="p-2 text-right tabular-nums">{c.leituras?n:"—"}</td>)}</tr>)}</tbody></table>
  </div>
  <p className="mt-2 text-xs text-tinta-2">Horários de Cuiabá. Lidos conta só os posts novos. Sem preço e sem foto são detalhes dos totais. Um traço indica ausência de registro.</p>
 </details>
 <p>Últimas 24 h no grupo selecionado · {d.metricas.wa} ofertas distintas no WhatsApp · {d.metricas.tg} também no Telegram · {d.metricas.pendentes} envios sem confirmação no WhatsApp</p>
 <p className="text-sm text-tinta-2">{d.metricas.coincidencias} ofertas com mesmo produto, preço e cupom em dois ou mais canais nas últimas 24 h. A repetição não confirma a validade.</p>
 {d.metricas.mediana!==null&&<p>Da postagem original no Telegram até o WhatsApp · mediana de {Math.floor(d.metricas.mediana/60)} min {d.metricas.mediana%60} s nas últimas 24 h</p>}
 <p className="text-sm text-tinta-2">{!d.rastreio&&<strong>Os cliques nos links enviados aos grupos não são medidos. </strong>}{d.metricas.cliques} cliques acumulados em links rastreáveis de todos os grupos e da vitrine. Links diretos das lojas ficam fora da contagem.</p>
 <p>{d.fontes.length?"Coleta atrasada ou sem registro — "+d.fontes.map(f=>f.nome).join(", "):"Fontes periódicas em dia"}</p>
 <button disabled={ocupado} className="btn-secundario" onClick={()=>carregar(d.id)}>Atualizar dados</button></section>
 <form className="caixa p-5 space-y-4" onSubmit={e=>{e.preventDefault();void carregar(d.id,true)}}>
 <h2 className="font-bold">Preferências do grupo</h2>
 <select aria-label="Grupo" className="campo" value={d.id} disabled={ocupado} onChange={e=>carregar(e.target.value)}>{d.grupos.map(g=><option key={g.id} value={g.id}>{g.nome}</option>)}</select>
 <fieldset className="rounded-xl border border-current/15 p-4 space-y-3">
 <legend className="px-2 font-bold">Ritmo de campanha</legend>
 <div className="flex items-center gap-3 flex-wrap"><span className={d.ritmo.campanha?"selo selo-ok":"selo"}>{d.ritmo.campanha?"Campanha":"Normal"} · até {d.ritmo.limite} em {d.ritmo.intervalo/60} min</span><span className="text-sm">{d.ritmo.usadas} envios na janela atual · {d.ritmo.livres} vagas</span></div>
 <label className="block"><input type="checkbox" checked={p.picos} onChange={e=>mudar({picos:e.target.checked})}/> Acelerar automaticamente nos meses selecionados</label>
 <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">{["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"].map((nome,i)=><button key={nome} type="button" disabled={!p.picos} aria-pressed={p.meses.includes(i+1)} className={(p.meses.includes(i+1)?"btn-primario":"btn-secundario")+" disabled:opacity-50"} onClick={()=>mudar({meses:p.meses.includes(i+1)?p.meses.filter(m=>m!==i+1):[...p.meses,i+1]})}>{nome}</button>)}</div>
 <label className="block"><input type="checkbox" disabled={!p.picos} checked={p.duplas} onChange={e=>mudar({duplas:e.target.checked})}/> Incluir datas com dia e mês iguais, como 9/9 e 11/11</label>
 <p className="text-sm text-tinta-2">O automático pode enviar até 10 ofertas por janela de 1 ou 2 minutos e até 15 em campanha, respeitando o lote do grupo. Em intervalos maiores, envia uma por vez. Cada oferta precisa de foto, preço e link conferidos. Horário de Cuiabá.</p>
 </fieldset>
 <p className="text-sm text-tinta-2">O teto é de R$ 5.000. Acima de R$ 3.000, o desconto mínimo é de 30% sobre o histórico ou, sem histórico suficiente, sobre o valor anterior anunciado. Os filtros adicionais ficam em Meus Grupos. {d.p.quedaTech||d.p.descontoTech?<span>Computadores, peças e linha gamer • {d.p.quedaTech?d.p.quedaTech+"% abaixo do histórico":"sem mínimo com histórico"}. Sem histórico, {d.p.descontoTech?d.p.descontoTech+"% sobre o preço anterior anunciado":"sem mínimo"}.</span>:null} Ofertas recentes têm preferência. Sem confirmação da loja, a Pepper identifica o preço da fonte por até uma hora ou por 15 minutos com cupom.</p>
 <label className="block">Valor máximo só para a aba “No alvo” (R$)
 <input required className="campo w-full" type="number" min={0.01} max={150000} step=".01" value={p.alvo||""} onChange={e=>mudar({alvo:Number(e.target.value)})}/></label>
 <label className="block">Produtos para acompanhar, separados por vírgula<textarea className="campo w-full" maxLength={500} value={p.termos} onChange={e=>mudar({termos:e.target.value})}/></label>
 <select className="campo" aria-label="Loja da busca" value={p.loja} onChange={e=>mudar({loja:e.target.value})}>{["","shopee","amazon","mercadolivre","aliexpress"].map((v,i)=><option key={v} value={v}>{["Todas as lojas","Shopee","Amazon","Mercado Livre","AliExpress"][i]}</option>)}</select>
 <div><button className="btn-primario" disabled={ocupado||!d.id}>Salvar preferências</button> <span role="status">{aviso}</span></div></form>
 <label className="block font-semibold">Categoria das ofertas
 <select className="campo w-full" value={categoria} onChange={e=>{filtrar(e.target.value);mostrar(40)}}>
 <option value="">Todas as categorias</option>
 {["Principais","Especializadas"].map((nome,i)=><optgroup key={nome} label={nome}>{categoriasPepper.slice(i*30,i*30+30).map(c=><option key={c} value={c}>{c} ({d.resultados.filter(o=>o.categoria===c).length})</option>)}</optgroup>)}
 <option value="Descobertas">Descobertas</option></select></label>
 <nav className="flex flex-wrap gap-2">{["Achadinhos","No alvo","Revisar","Oportunidades"].map((t,i)=><button key={t} onClick={()=>{trocar(i);mostrar(40)}} className={i===aba?"btn-primario":"btn-secundario"}>{t} · {listas[i].length}</button>)}</nav>
 {aba===3 && <p className="text-sm">Ofertas com economia anunciada ou observada no histórico. O envio depende das regras de preço e categoria.</p>}
 <p className="text-sm">Ofertas captadas pelas fontes. Confira o frete para o CEP e as condições na loja. <a className="underline" href="/fila">Abrir grupos</a></p>
 {!listas[aba].length&&<p>Nenhuma oferta nesta seleção.</p>}
 {listas[aba].slice(0,limite).map(o=><article className="caixa p-4" key={o.id}><strong>{o.titulo}</strong><p className="text-tinta-2">{o.categoria} · {o.loja} {o.pix?"· menciona Pix":""} {o.cupom?"· cupom "+o.cupom:""}</p><strong className="text-fogo text-xl">{moeda(o.preco)}</strong> {o.ref>0&&" · histórico "+moeda(o.ref)} {o.poupanca>0&&<p className="text-sm">{o.ref?"Economia sobre o histórico":"Economia anunciada, sem histórico"} · {moeda(o.poupanca)} ({(100*o.desconto).toLocaleString("pt-BR",{maximumFractionDigits:1})}%)</p>} {o.revisao&&<span className="selo selo-alerta">{o.revisao}</span>}</article>)}
 {listas[aba].length>limite && <button className="btn-secundario" onClick={()=>mostrar(n=>n+40)}>Mostrar mais ofertas ({listas[aba].length-limite} restantes)</button>}
 </div>
}
