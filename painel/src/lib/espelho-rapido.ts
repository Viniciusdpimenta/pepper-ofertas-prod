import {getConfigAutomacao,getDbV4} from "./db-v4";
import type {Fonte} from "./db";
import {coletarFonteRss} from "./coletor";
import {rodadaDeEnvios} from "./grupos";
import {dentroDaJanela} from "./disparador";
import {getConfigOperacao} from "./db";

type Canal={inicio:number;post:number;ate:number;falhas:number};
const agenda=new Map<string,Canal>();
const ocupados=new Set<string>();
let proximo=0,ultimoTick=0,novas=0,erros=0,acordar=false;
export function resumoEspelho(){
 const resumo={novas,erros};novas=0;erros=0;
 return resumo;
}
export function espelhoAtivo(){
 return ultimoTick>0 && Date.now()-ultimoTick<6000;
}
function avisar(){
 if(acordar)return;
 acordar=true;
 setImmediate(()=>{
   acordar=false;
   rodadaDeEnvios(true).catch(()=>console.warn("[Pepper] Falha ao antecipar rodada"));
 });
}
export function periodoCanal(post:number,agora:number){
 return post>0 && agora-post<15*60_000 ? 15_000 : 35_000;
}
// Uma partida por segundo, no máximo três leituras em paralelo.
// A maior espera vencida vem primeiro. Canais movimentados não monopolizam o piloto.
export function tickEspelho(){
 const agora=Date.now();
 const db=getDbV4();
 if(db.prepare("SELECT valor FROM configuracoes WHERE chave='pepper_espelho_rapido'").get()?.valor!=="1"){ultimoTick=0;return;}
 const cfg=getConfigAutomacao();
 if(!cfg.ativo||!cfg.coletar_rss||cfg.intervalo_minutos!==1){ultimoTick=0;return;}
 const op=getConfigOperacao();
 if(!dentroDaJanela(op.horario_inicio,op.horario_fim)){ultimoTick=0;return;}
 if(agora<proximo||ocupados.size>=5){ultimoTick=agora;return;}
 const canais=db.prepare("SELECT * FROM fontes WHERE ativa=1 AND tipo='rss' AND (url LIKE 'https://t.me/%' OR url LIKE 'https://telegram.me/%' OR url LIKE 'http://t.me/%' OR url LIKE 'http://telegram.me/%')").all() as unknown as Fonte[];
 let escolhido:Fonte|undefined,maisAntigo=Infinity;
 for(const f of canais){
   if(ocupados.has(f.id))continue;
   if(!agenda.has(f.id)){
     const inicio=Date.parse(String(f.ultima_coleta||""))||0;
     agenda.set(f.id,{inicio:Math.min(agora,inicio),post:0,ate:0,falhas:0});
   }
   const c=agenda.get(f.id)!;
   const vence=Math.max(c.ate,c.inicio+periodoCanal(c.post,agora));
   if(vence<=agora && vence<maisAntigo){escolhido=f;maisAntigo=vence}
 }
 ultimoTick=agora;
 if(!escolhido)return;
 const f=escolhido,c=agenda.get(f.id)!;
 c.inicio=agora;
 ocupados.add(f.id);
 proximo=agora+600;
 const falha=()=>{
   erros++;
   c.ate=Date.now()+Math.min(900_000,60_000*2**Math.min(4,c.falhas++));
 };
 void coletarFonteRss(f,{aoInserir:avisar,aoLer:(post)=>{if(post>0&&post<=Date.now()+60000)c.post=post;}})
   .then(r=>{
     novas+=r.novas;
     if(r.erro){falha();return}
     c.falhas=0;
   },falha)
   .finally(()=>ocupados.delete(f.id));
}
