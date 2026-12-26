import {recuperarProximaFoto} from "./lib/recuperar-fotos";
import {tickEspelho} from "./lib/espelho-rapido";
import { tickPilotoAutomatico } from "./lib/automacao";
import { getDbGrupos, rodadaDeEnvios } from "./lib/grupos";
import { religarLinksSemLoja } from "./lib/religar-links";

// Prepara grupos/nichos e liga as fontes por nicho na primeira vez
try {
  getDbGrupos();
} catch {
  /* banco ainda nao pronto: tenta no proximo uso */
}

const g = globalThis as typeof globalThis & {
  __pilotoTimer?: ReturnType<typeof setInterval>;
  __enviosTimer?: ReturnType<typeof setInterval>;
  __linksTimer?: ReturnType<typeof setInterval>;
};

const espelho=globalThis as typeof globalThis & {__agendaEspelho?:ReturnType<typeof setInterval>};
if(!espelho.__agendaEspelho){
  espelho.__agendaEspelho=setInterval(()=>{
    try{tickEspelho()}catch{console.warn("[Pepper] Falha no relógio dos canais")}
  },1000);
}

// Busca de ofertas: no ritmo que a pessoa configurou
if (!g.__pilotoTimer) {
  g.__pilotoTimer = setInterval(() => {
    tickPilotoAutomatico().catch(e=>console.error("[Pepper] falha de rotina",e instanceof Error?e.name:"erro"));
  }, 10_000);
}

// Envio: relogio proprio, cada grupo no ritmo dele (nao espera a busca terminar)
if (!g.__enviosTimer) {
  g.__enviosTimer = setInterval(() => {
    rodadaDeEnvios()
      .then((r) => {
        if (r.postadas) console.log(`[envios] ${r.notas.join(" | ")}`);
      })
      .catch(e=>console.error("[Pepper] falha de rotina",e instanceof Error?e.name:"erro"));
  }, 2_000);
}

// Ofertas que cairam por link (encurtador novo, vitrine do ML): tenta de novo e devolve pra esteira
if (!g.__linksTimer) {
  g.__linksTimer = setInterval(() => {
    religarLinksSemLoja().catch(e=>console.error("[Pepper] falha de rotina",e instanceof Error?e.name:"erro"));
  }, 60_000);
}

// A recuperação fica separada do ciclo de publicação.
const imagens=globalThis as typeof globalThis & {__recuperarFotos?:ReturnType<typeof setInterval>};
if(!imagens.__recuperarFotos){
 imagens.__recuperarFotos=setInterval(()=>{void recuperarProximaFoto()},12000);
}
