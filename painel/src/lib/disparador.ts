import {validarManual,perfil,motivoFaixa,motivoTech,referencias,assinatura,conferir,riscoCupom,type Conferida} from "./achados";
import {bebidaForte,motivoBebida,categoriaExcluida,tipoProduto,textoPepper,impedimento,paraTelegram,falhaAntesDoEnvio} from "./qualidade-pepper";
import { verificarComercial } from "./inteligencia-comercial";
import { prepararImagemPublicacao } from "./imagem-publicacao";
import {
  getConfigOperacao,
  getDb,
  gerarId,
  type Conexao,
  type Marca,
  type Oferta,
} from "./db";
import { formatarMensagemOferta } from "./parser";
import { substituirLinkPorRastreavel, urlPublicaClique } from "./click-tracking";
import { linkComTagDoUsuario, linkDeLojaOficial } from "./afiliado";
import { credenciaisShopee } from "./shopee-api";
import { cabecalhosWhatsapp } from "./segredo-interno";

export interface ResultadoDisparo {
  ok: boolean;
  status: "enviado" | "simulado" | "erro" | "bloqueado";
  detalhe: string;
  mensagem: string;
  enviosCriados: number;
}

/** So link oficial de loja vai pro grupo (nunca pagina de agregador ou site qualquer). */
export function linkDeAgregador(url: string | null | undefined): boolean {
  return !linkDeLojaOficial(url);
}

const MSG_SEM_SUA_TAG =
  "O link dessa oferta nao tem a SUA tag de afiliado (ou e um link curto gerado por outra pessoa). Ela foi bloqueada para nao postar sem a sua comissao. Confira suas tags em Afiliados.";

/** Motivo para bloquear o envio, ou null se o link e de loja oficial e tem a sua tag. */
export function motivoBloqueioLink(oferta: Oferta, marca: Marca | undefined): string | null {
  if (linkDeAgregador(oferta.url_afiliado)) return MSG_LINK_AGREGADOR;
  const comTag = linkComTagDoUsuario(oferta.url_afiliado, marca, {
    shopeeApiAtiva: Boolean(credenciaisShopee()),
    urlOriginal: oferta.url_original,
  });
  return comTag ? null : MSG_SEM_SUA_TAG;
}

const MSG_LINK_AGREGADOR =
  "Essa oferta nao tem link oficial de loja (Amazon, Mercado Livre, Shopee ou AliExpress). Ela foi bloqueada para nao postar link sem a sua comissao.";

/** Texto padrao de quando o modo teste segura um envio. */
export const MSG_MODO_TESTE = "Modo teste ativo: nada foi enviado de verdade (registrado como simulado).";

/** Modo teste ligado? Todo envio pro WhatsApp tem que perguntar isso antes de sair. */
export function emModoTeste(): boolean {
  return getConfigOperacao().modo_teste;
}

/** Fuso das travas. O servidor (ex.: Docker) costuma rodar em UTC; o horario do painel e o do Brasil. */
const FUSO = process.env.PEGA_FUSO || "America/Cuiaba";

/** Hora, minuto e segundo de agora no fuso das travas. */
function relogioNoFuso(): { h: number; m: number; s: number } {
  try {
    const partes = new Intl.DateTimeFormat("en-GB", {
      timeZone: FUSO,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date());
    const v = (t: string) => Number(partes.find((p) => p.type === t)?.value) || 0;
    return { h: v("hour") % 24, m: v("minute"), s: v("second") };
  } catch {
    const d = new Date();
    return { h: d.getHours(), m: d.getMinutes(), s: d.getSeconds() };
  }
}

/** Meia-noite de hoje (no fuso das travas), em ISO, para contar os envios do dia. */
export function inicioDoDiaISO(): string {
  const { h, m, s } = relogioNoFuso();
  const agora = Date.now();
  const desde = ((h * 60 + m) * 60 + s) * 1000 + (agora % 1000);
  return new Date(agora - desde).toISOString();
}

function minutosDe(hhmm: string, padrao: number): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm || "").trim());
  if (!m) return padrao;
  return Math.min(23, Number(m[1])) * 60 + Math.min(59, Number(m[2]));
}

/** Dentro da janela de envio? Aceita janela que vira a meia-noite (ex.: 18:00–02:00). */
export function dentroDaJanela(inicio: string, fim: string): boolean {
  const { h, m } = relogioNoFuso();
  const atual = h * 60 + m;
  const ini = minutosDe(inicio, 0);
  const fi = minutosDe(fim, 23 * 60 + 59);
  if (ini === fi) return true;
  return ini < fi ? atual >= ini && atual < fi : atual >= ini || atual < fi;
}

function contarEnviosHoje(): number {
  const row = getDb()
    .prepare("SELECT COUNT(*) as total FROM envios WHERE status IN ('enviado', 'simulado') AND criado_em >= ?")
    .get(inicioDoDiaISO()) as { total: number };
  return row.total;
}

/** Segundos que ainda faltam para respeitar o intervalo minimo entre envios (0 = pode enviar). */
function segundosParaProximoEnvio(intervaloSeg: number): number {
  if (!(intervaloSeg > 0)) return 0;
  const row = getDb()
    .prepare("SELECT MAX(criado_em) as ultimo FROM envios WHERE status IN ('enviado', 'simulado')")
    .get() as { ultimo: string | null };
  const ultimo = row?.ultimo ? Date.parse(row.ultimo) : 0;
  if (!ultimo) return 0;
  const falta = intervaloSeg * 1000 - (Date.now() - ultimo);
  return falta > 0 ? Math.ceil(falta / 1000) : 0;
}

// Guardar brevemente a mesma imagem já validada pelo envio ao WhatsApp.
const fotosRecentes=new Map<string,{foto:Buffer,ate:number}>();
function guardarFoto(url:string,foto:Buffer){
 if(!url||foto.length>2000000)return;
 const item={foto,ate:Date.now()+90000};
 fotosRecentes.set(url,item);
 if(fotosRecentes.size>4)fotosRecentes.delete(fotosRecentes.keys().next().value!);
 setTimeout(()=>{if(fotosRecentes.get(url)===item)fotosRecentes.delete(url)},90000).unref();
}
async function enviarParaConexao(
  conexao: Conexao,
  mensagem: string,
  imagemUrl: string
): Promise<{ ok: boolean; detalhe: string }> {
  try {
    if(imagemUrl && conexao.tipo!=="telegram" && conexao.tipo!=="whatsapp_baileys" && !await prepararImagemPublicacao(imagemUrl)){
      return {ok:false,detalhe:"Foto retida para revisão."};
    }
    if (conexao.tipo === "telegram") {
      if (!conexao.token || !conexao.destino) {
        return { ok: false, detalhe: "Token ou Chat ID do Telegram nao configurado." };
      }
      const legenda=paraTelegram(mensagem);
      if(!imagemUrl || legenda.length>1024)return {ok:false,detalhe:"Foto ausente ou legenda longa."};
      const pronta=fotosRecentes.get(imagemUrl);
      const foto=(pronta && pronta.ate>Date.now()?pronta.foto:null) || await prepararImagemPublicacao(imagemUrl).catch(()=>null) || await prepararImagemPublicacao(imagemUrl).catch(()=>null);
      if(!foto)return {ok:false,detalhe:"Imagem indisponível após duas tentativas."};
      for(let tentativa=0;tentativa<2;tentativa++){
        const form=new FormData();
        form.append("chat_id",conexao.destino);
        form.append("caption",legenda);
        form.append("photo",new Blob([new Uint8Array(foto)],{type:"image/jpeg"}),"pepper.jpg");
        try{
          const res=await fetch("https://api.telegram.org/bot"+conexao.token+"/sendPhoto",{method:"POST",body:form,signal:AbortSignal.timeout(30000)});
          const d=await res.json().catch(()=>null) as {ok:boolean;parameters?:{retry_after?:number}}|null;
          if(res.ok&&d?.ok)return {ok:true,detalhe:"Enviado via Telegram Bot API."};
          const segundos=Number(d?.parameters?.retry_after);
          if(!tentativa && res.status===429 && d?.ok===false && segundos>0 && segundos<=10){
            await new Promise(r=>setTimeout(r,1000*segundos));continue;
          }
          return {ok:false,detalhe:d?.ok===false?"Telegram recusou o envio (HTTP "+res.status+").":"Telegram sem confirmação. Conferir antes de reenviar."};
        }catch(e){
          const motivo=(e as {cause?:{code?:string}})?.cause?.code;
          console.warn("[Pepper] retorno Telegram",falhaAntesDoEnvio(e)?"antes de conectar":motivo==="ECONNRESET"?"conexão interrompida":e instanceof Error&&e.name==="TimeoutError"?"tempo excedido":"sem confirmação");
          if(!tentativa && falhaAntesDoEnvio(e)){await new Promise(r=>setTimeout(r,1500));continue}
          return {ok:false,detalhe:falhaAntesDoEnvio(e)?"Telegram indisponível antes do envio.":"Telegram sem confirmação. Conferir antes de reenviar."};
        }
      }
      return {ok:false,detalhe:"Telegram indisponível."};
    }

    if (conexao.tipo === "whatsapp_evolution") {
      if (!conexao.endpoint || !conexao.instancia || !conexao.token || !conexao.destino) {
        return { ok: false, detalhe: "Configure URL, instancia, apikey e grupo na Evolution API." };
      }
      const base = conexao.endpoint.replace(/\/+$/, "");
      const url = imagemUrl ? `${base}/message/sendMedia/${encodeURIComponent(conexao.instancia)}` : `${base}/message/sendText/${encodeURIComponent(conexao.instancia)}`;
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: conexao.token,
        },
        body: JSON.stringify(imagemUrl ? { number: conexao.destino, mediatype: "image", media: imagemUrl, caption: mensagem } : { number: conexao.destino, text: mensagem }),
      });
      if (!res.ok) {
        return { ok: false, detalhe: `Evolution API retornou HTTP ${res.status}.` };
      }
      return { ok: true, detalhe: "Enviado via Evolution API." };
    }

    if (conexao.tipo === "whatsapp_zapi") {
      if (!conexao.endpoint || !conexao.destino) {
        return { ok: false, detalhe: "Configure a URL da Z-API e o destino." };
      }
      const res = await fetch(conexao.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(conexao.token ? { "Client-Token": conexao.token } : {}),
        },
        body: JSON.stringify({
          phone: conexao.destino,
          message: mensagem,
        }),
      });
      if (!res.ok) {
        return { ok: false, detalhe: `Z-API retornou HTTP ${res.status}.` };
      }
      return { ok: true, detalhe: "Enviado via Z-API." };
    }

    if (conexao.tipo === "whatsapp_baileys") {
      const base = (conexao.endpoint || process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");
      if (!conexao.destino) {
        return { ok: false, detalhe: "Informe o JID do grupo ou numero destino." };
      }
      const fotoWa = await prepararImagemPublicacao(imagemUrl);
    if (!fotoWa) {
        return { ok: false, detalhe: "Imagem obrigatoria indisponivel." };
    }
    const res = await fetch(`${base}/enviar`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...cabecalhosWhatsapp(conexao.token),
        },
        body: JSON.stringify({
          destino: conexao.destino,
          texto: mensagem,
          imagem_url: imagemUrl,
          imagem_base64: fotoWa.toString("base64"), exigir_imagem: true
        }),
      });
      if (!res.ok) {
        return { ok: false, detalhe: `Servico Baileys retornou HTTP ${res.status}.` };
      }
      return { ok: true, detalhe: "Enviado via WhatsApp QR (Baileys)." };
    }

    if (conexao.tipo === "webhook") {
      if (!conexao.endpoint) {
        return { ok: false, detalhe: "URL do webhook nao configurada." };
      }
      const res = await fetch(conexao.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(conexao.token ? { Authorization: `Bearer ${conexao.token}` } : {}),
        },
        body: JSON.stringify({
          destino: conexao.destino,
          mensagem,
          imagem_url: imagemUrl,
        }),
      });
      if (!res.ok) {
        return { ok: false, detalhe: `Webhook retornou HTTP ${res.status}.` };
      }
      return { ok: true, detalhe: "Enviado via Webhook." };
    }

    return { ok: false, detalhe: "Tipo de conexao desconhecido." };
  } catch (err) {
    return {
      ok: false,
      detalhe: err instanceof Error ? err.message : "Falha na comunicacao externa.",
    };
  }
}

export async function dispararOferta(
  ofertaId: string,
  ignorarTravas = false,
  opcoes: { conexaoId?: string; semTelegram?: boolean; espelhoWhatsApp?: boolean; publicacaoPareada?: boolean; mensagemPareada?:string; automatico?:boolean } = {}
): Promise<ResultadoDisparo> {
  const db = getDb();
  const oferta = db
    .prepare("SELECT * FROM ofertas WHERE id = ?")
    .get(ofertaId) as Oferta | undefined;
  if (!oferta) {
    return {
      ok: false,
      status: "erro",
      detalhe: "Oferta nao encontrada.",
      mensagem: "",
      enviosCriados: 0,
    };
  }

  const marca = db
    .prepare("SELECT * FROM marcas WHERE id = ?")
    .get(oferta.marca_id) as Marca | undefined;
  if (!marca) {
    return {
      ok: false,
      status: "erro",
      detalhe: "Marca nao encontrada.",
      mensagem: "",
      enviosCriados: 0,
    };
  }

  const cfg = getConfigOperacao();
  const mensagemAnalise = formatarMensagemOferta(oferta, marca.template_mensagem);
  if(bebidaForte(oferta.titulo))return {ok:false,status:"bloqueado",detalhe:motivoBebida,mensagem:"",enviosCriados:0};
  const urlClique = urlPublicaClique(oferta.id, oferta.url_afiliado);
  let mensagem = urlClique === oferta.url_afiliado
    ? mensagemAnalise
    : formatarMensagemOferta({ ...oferta, url_afiliado: urlClique }, marca.template_mensagem);
  // A conexão Telegram usada sem o espelho também precisa validar a oferta.
  const direto=!opcoes.publicacaoPareada&&!opcoes.automatico&&!opcoes.semTelegram &&
    db.prepare("SELECT 1 FROM conexoes WHERE ativa=1 AND tipo='telegram' AND marca_id=? AND (?='' OR id=?)").get(oferta.marca_id,opcoes.conexaoId||"",opcoes.conexaoId||"");
  if(opcoes.publicacaoPareada||opcoes.automatico||direto){
    const motivo=impedimento(oferta);
    if(motivo)return {ok:false,status:"bloqueado",detalhe:motivo,mensagem:"",enviosCriados:0};
    if(opcoes.publicacaoPareada){
      if(!opcoes.mensagemPareada || !opcoes.mensagemPareada.includes(urlClique))return {ok:false,status:"bloqueado",detalhe:"Conferir link pareado",mensagem:"",enviosCriados:0};
      mensagem=paraTelegram(opcoes.mensagemPareada);
    }else{
      const grupos=direto && db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='grupos_auto'").get()
        ? db.prepare("SELECT jid FROM grupos_auto WHERE ativo=1 LIMIT 2").all():[];
      const r=grupos.length===1?await validarManual(oferta,String(grupos[0].jid)):await conferir(oferta,0);
      if(typeof r==="string")return {ok:false,status:"bloqueado",detalhe:r,mensagem:"",enviosCriados:0};
      mensagem=textoPepper(oferta,urlClique,"tg",r.ref,r.fonte);
    }
  }
  const bloqueioLink = motivoBloqueioLink(oferta, marca);
  const decisao = opcoes.publicacaoPareada ? null : verificarComercial(oferta, mensagemAnalise, !bloqueioLink);
  if (decisao && !decisao.aprovada) {
    db.prepare("UPDATE ofertas SET status='descartada' WHERE id=? AND status IN ('nova','aprovada')").run(oferta.id);
    return { ok: false, status: "bloqueado", detalhe: `Inteligência comercial: ${decisao.motivo}`, mensagem, enviosCriados: 0 };
  }
  if (bloqueioLink) {
    return { ok: false, status: "erro", detalhe: bloqueioLink, mensagem, enviosCriados: 0 };
  }

  // Travas de seguranca (anti-ban). Valem no modo teste tambem, senao a simulacao nao mostra o ritmo real.
  if (!ignorarTravas) {
    const bloqueio = checarTravas(oferta.id, mensagem, opcoes.espelhoWhatsApp === true);
    if (bloqueio) return bloqueio;
  }
  const conexoes = db
    .prepare("SELECT * FROM conexoes WHERE marca_id = ? AND ativa = 1")
    .all(marca.id) as unknown as Conexao[];
  const filtradas = conexoes.filter(c => (!opcoes.conexaoId || c.id === opcoes.conexaoId) && (!opcoes.semTelegram || c.tipo !== "telegram"));
  if ((opcoes.conexaoId || opcoes.semTelegram) && !filtradas.length) return { ok: false, status: "erro", detalhe: "Conexao indisponivel.", mensagem, enviosCriados: 0 };

  if (!cfg.modo_teste && filtradas.length === 0) {
    return {
      ok: false,
      status: "erro",
      detalhe: "Nenhum destino: escolha os grupos do WhatsApp na Esteira ou cadastre uma conexao.",
      mensagem,
      enviosCriados: 0,
    };
  }

  if (cfg.modo_teste) {
    const destino = filtradas[0]?.destino || "simulacao-local";
    const canal = filtradas[0]?.tipo || "simulacao";
    const detalhe = cfg.modo_teste
      ? "Modo teste ativo — mensagem gerada e registrada sem disparar para grupos."
      : "Nenhuma conexao ativa vinculada a esta marca.";

    db.prepare(
      "INSERT INTO envios (id, oferta_id, conexao_id, canal, destino, status, detalhe, mensagem, criado_em) VALUES (?, ?, ?, ?, ?, 'simulado', ?, ?, ?)"
    ).run(
      gerarId("env"),
      oferta.id,
      filtradas[0]?.id || null,
      canal,
      destino,
      detalhe,
      mensagem,
      new Date().toISOString()
    );

    db.prepare("UPDATE ofertas SET status = 'enviada', enviada_em = ? WHERE id = ?").run(
      new Date().toISOString(),
      oferta.id
    );

    return {
      ok: true,
      status: "simulado",
      detalhe,
      mensagem,
      enviosCriados: 1,
    };
  }

  let sucessos = 0;
  let ultimoDetalhe = "";

  for (const cnx of filtradas) {
    if(cnx.tipo==="telegram"){
      db.exec("CREATE TABLE IF NOT EXISTS pepper_telegram(oferta TEXT,destino TEXT,criado TEXT,PRIMARY KEY(oferta,destino))");
      const ja=db.prepare("SELECT 1 FROM envios WHERE canal='telegram' AND oferta_id=? AND destino=? AND status IN ('enviado','erro')").get(ofertaId,cnx.destino);
      if(ja || !db.prepare("INSERT OR IGNORE INTO pepper_telegram VALUES(?,?,?)").run(ofertaId,cnx.destino,new Date().toISOString()).changes){
        ultimoDetalhe="Telegram já processado ou pendente de confirmação.";continue;
      }
    }
    const r = await enviarParaConexao(cnx, mensagem, oferta.imagem_url);
    db.prepare(
      "INSERT INTO envios (id, oferta_id, conexao_id, canal, destino, status, detalhe, mensagem, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(
      gerarId("env"),
      oferta.id,
      cnx.id,
      cnx.tipo,
      cnx.destino || cnx.nome,
      r.ok ? "enviado" : "erro",
      r.detalhe,
      mensagem,
      new Date().toISOString()
    );
    if (r.ok) sucessos++;
    ultimoDetalhe = r.detalhe;
  }

  if (sucessos > 0) {
    db.prepare("UPDATE ofertas SET status = 'enviada', enviada_em = ? WHERE id = ?").run(
      new Date().toISOString(),
      oferta.id
    );
  }

  return {
    ok: sucessos > 0,
    status: sucessos > 0 ? "enviado" : "erro",
    detalhe:
      sucessos > 0
        ? `Enviada para ${sucessos} de ${filtradas.length} conexao(oes).`
        : ultimoDetalhe || "Falha ao enviar para as filtradas.",
    mensagem,
    enviosCriados: filtradas.length,
  };
}

/** Trava anti-ban (limite diario + janela de horario + intervalo entre envios). Devolve o bloqueio ou null. */
export function checarTravas(ofertaId: string, mensagem: string, ignorarIntervalo = false): ResultadoDisparo | null {
  const db = getDb();
  const cfg = getConfigOperacao();
  const bloquear = (destino: string, detalhe: string): ResultadoDisparo => {
    db.prepare(
      "INSERT INTO envios (id, oferta_id, conexao_id, canal, destino, status, detalhe, mensagem, criado_em) VALUES (?, ?, NULL, 'sistema', ?, 'bloqueado', ?, ?, ?)"
    ).run(gerarId("env"), ofertaId, destino, detalhe, mensagem, new Date().toISOString());
    return { ok: false, status: "bloqueado", detalhe, mensagem, enviosCriados: 1 };
  };
  if (cfg.limite_diario > 0 && contarEnviosHoje() >= cfg.limite_diario) {
    return bloquear("limite", `Limite diario de ${cfg.limite_diario} envios atingido.`);
  }
  if (!dentroDaJanela(cfg.horario_inicio, cfg.horario_fim)) {
    return bloquear("horario", `Fora da janela de envio (${cfg.horario_inicio}–${cfg.horario_fim}).`);
  }
  const falta = ignorarIntervalo ? 0 : segundosParaProximoEnvio(cfg.intervalo_segundos);
  if (falta > 0) {
    // Nao grava no historico: o relogio tenta de novo sozinho e isso encheria o log.
    return {
      ok: false,
      status: "bloqueado",
      detalhe: `Intervalo de ${cfg.intervalo_segundos}s entre envios: faltam ${falta}s.`,
      mensagem,
      enviosCriados: 0,
    };
  }
  return null;
}

const WA_URL = (process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");
const enviosGrupoRecentes = new Set<string>();

export interface ResultadoDisparoGrupos {
  ok: boolean;
  status: "enviado" | "simulado" | "erro" | "bloqueado";
  detalhe: string;
  enviados: number;
  total: number;
  mensagem: string;
  imagem_url: string;
  resultados: { destino: string; ok: boolean; erro?: string; ignorado_duplicado?: boolean }[];
}

/** Posta a oferta direto nos grupos do WhatsApp (QR/Baileys). Usado pelo botao da Esteira e pelo Piloto. */
export async function dispararOfertaEmGrupos(
  ofertaId: string,
  destinosBrutos: string[],
  opcoes: { instancia?: string; mensagemCustom?: string; ignorarTravas?: boolean; conferencia?:Conferida } = {}
): Promise<ResultadoDisparoGrupos | null> {
  const db = getDb();
  const oferta = db.prepare("SELECT * FROM ofertas WHERE id = ?").get(ofertaId) as Oferta | undefined;
  if (!oferta) return null;
  const marca = db.prepare("SELECT * FROM marcas WHERE id = ?").get(oferta.marca_id) as Marca | undefined;
  const templatePadrao =
    marca?.template_mensagem || "🔥 *{{titulo}}*\n\n💰 {{bloco_preco}}\n{{bloco_cupom}}\n\n🛒 {{link}}";
  const destinos = Array.from(new Set(destinosBrutos.map((d) => d.trim()).filter(Boolean)));
  let ver=opcoes.conferencia;
  // Uma oferta enviada aos grupos cadastrados usa a mesma legenda do piloto.
  // O caminho de mensagens livres e destinos avulsos permanece separado.
  if(!ver && db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='grupos_auto'").get()){
    const registrado=db.prepare("SELECT 1 FROM grupos_auto WHERE jid=?");
    const grupos=destinos.filter(jid=>!!registrado.get(jid));
    if(grupos.length){
      const negar=(detalhe:string):ResultadoDisparoGrupos=>({ok:false,status:"bloqueado",detalhe,mensagem:"",imagem_url:oferta.imagem_url||"",total:destinos.length,enviados:0,resultados:[]});
      if(oferta.status==="descartada"||oferta.exemplo)return negar("Oferta descartada ou de exemplo.");
      if(!oferta.imagem_url?.trim())return negar("Aguardando foto do produto.");
      if(opcoes.mensagemCustom?.trim())return negar("Use a mensagem conferida para enviar a este grupo.");
      const revisao=await validarManual(oferta,grupos[0]);
      if(typeof revisao==="string")return negar(revisao);
      ver=revisao;
    }
  }
  const mensagemAnalise=ver?textoPepper(oferta,oferta.url_afiliado,"wa",ver.ref,ver.fonte):opcoes.mensagemCustom?.trim() || formatarMensagemOferta(oferta, templatePadrao);
  const mensagem = substituirLinkPorRastreavel(mensagemAnalise, oferta.id, oferta.url_afiliado);
  const base = {
    mensagem,
    imagem_url: oferta.imagem_url || "",
    total: destinos.length,
  };
  const bloqueioLink = motivoBloqueioLink(oferta, marca);
  if(ver && (ver.id!==oferta.id || ver.ate<=Date.now() || assinatura(oferta)!==ver.assinatura || impedimento(oferta) || mensagem.length>1024)){
    return {...base,ok:false,status:"bloqueado",detalhe:"Revalidar oferta ou legenda.",enviados:0,resultados:[]};
  }
  const decisao = verificarComercial(oferta, mensagemAnalise, !bloqueioLink);
  if (decisao && !decisao.aprovada) {
    db.prepare("UPDATE ofertas SET status='descartada' WHERE id=? AND status IN ('nova','aprovada')").run(oferta.id);
    return { ...base, ok: false, status: "bloqueado", detalhe: `Inteligência comercial: ${decisao.motivo}`, enviados: 0, resultados: [] };
  }
  if (bloqueioLink) {
    return { ...base, ok: false, status: "erro", detalhe: bloqueioLink, enviados: 0, resultados: [] };
  }

  if (!opcoes.ignorarTravas) {
    const bloqueio = checarTravas(oferta.id, mensagem);
    if (bloqueio) return { ...base, ok: false, status: "bloqueado", detalhe: bloqueio.detalhe, enviados: 0, resultados: [] };
  }

  const resultados: ResultadoDisparoGrupos["resultados"] = [];
  // Com as travas ligadas, um disparo pra varios grupos nao passa do limite do dia.
  const limiteDiario = getConfigOperacao().limite_diario;
  const vagas = opcoes.ignorarTravas || limiteDiario === 0
    ? destinos.length
    : Math.max(0, limiteDiario - contarEnviosHoje());
  let usados = 0;
  const modoTeste = getConfigOperacao().modo_teste;
  for (const destino of destinos) {
    const regraAtual=()=>{
      const p=perfil(destino);
      if(bebidaForte(oferta.titulo))return motivoBebida;
      const jogo=categoriaExcluida(oferta.titulo,p);
      if(oferta.preco>3000){
        const dados=ver?null:referencias();
        const faixa=motivoFaixa(oferta,ver?.ref??dados!(oferta),ver?.parcial??dados?.(oferta,true));
        if(faixa)return faixa;
      }
      if(jogo||tipoProduto(oferta.titulo)!=="tech"||(!p.descontoTech&&!p.quedaTech))return jogo;
      if(ver)return motivoTech(oferta,p,ver.ref,ver.parcial);
      const dados=referencias();
      return motivoTech(oferta,p,dados(oferta),dados(oferta,true));
    };
    const excluida=regraAtual();
    if(excluida){resultados.push({destino,ok:false,erro:excluida});continue}
    if (usados >= vagas) {
      resultados.push({ destino, ok: false, erro: "Limite diario de envios atingido." });
      continue;
    }
    // Com as travas ligadas, o intervalo entre envios vale entre um grupo e outro tambem
    if (!opcoes.ignorarTravas && usados > 0) {
      const falta = segundosParaProximoEnvio(getConfigOperacao().intervalo_segundos);
      if (falta > 0) {
        resultados.push({ destino, ok: false, erro: `Intervalo entre envios: tente esse grupo daqui a ${falta}s.` });
        continue;
      }
    }
    // Modo teste: registra como simulado e nao manda nada pro WhatsApp (vale pro clique manual tambem)
    if (modoTeste) {
      db.prepare(
        "INSERT INTO envios (id, oferta_id, conexao_id, canal, destino, status, detalhe, mensagem, criado_em) VALUES (?, ?, NULL, 'whatsapp_baileys', ?, 'simulado', ?, ?, ?)"
      ).run(gerarId("env"), oferta.id, destino, MSG_MODO_TESTE, mensagem, new Date().toISOString());
      usados++;
      resultados.push({ destino, ok: true });
      continue;
    }
    const chave = `${oferta.id}::${destino}`;
    db.exec("CREATE TABLE IF NOT EXISTS pepper_pausa(jid TEXT PRIMARY KEY,desde TEXT NOT NULL); CREATE TABLE IF NOT EXISTS pepper_reservas(oferta TEXT,destino TEXT,criado TEXT,PRIMARY KEY(oferta,destino))");
    if(db.prepare("SELECT 1 FROM envios WHERE oferta_id=? AND destino=? AND status='enviado' LIMIT 1").get(oferta.id,destino)){
      resultados.push({destino,ok:true,ignorado_duplicado:true});
      continue;
    }
    if (!opcoes.ignorarTravas) {
      const normTit = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 42);
      const chaveTit = normTit(oferta.titulo || "");
      if (chaveTit.length >= 16) {
        const recentesTit = db.prepare(
          "SELECT o.titulo FROM envios e JOIN ofertas o ON o.id = e.oferta_id WHERE e.destino = ? AND e.canal = 'whatsapp_baileys' AND e.status = 'enviado' AND e.criado_em >= ? ORDER BY e.criado_em DESC LIMIT 180"
        ).all(destino, new Date(Date.now() - 6 * 3600_000).toISOString()) as unknown as Array<{ titulo: string }>;
        if (recentesTit.some((r) => normTit(r.titulo || "") === chaveTit)) {
          resultados.push({ destino, ok: true, ignorado_duplicado: true });
          continue;
        }
      }
    }
    if (enviosGrupoRecentes.has(chave)) {
      resultados.push({ destino, ok: false, erro:"Envio em andamento." });
      continue;
    }
    enviosGrupoRecentes.add(chave);
    try {
      const fotoGrupo = await prepararImagemPublicacao(oferta.imagem_url);
    if (!fotoGrupo) {
        resultados.push({
            destino, ok: false,
            erro: "Imagem obrigatoria indisponivel."
        });
        continue;
    }
    const fresca=ver?db.prepare("SELECT * FROM ofertas WHERE id=?").get(ofertaId) as unknown as Oferta:undefined;
    if(ver && (!fresca||fresca.status==="descartada"||fresca.imagem_url!==oferta.imagem_url||regraAtual() || ver.ate<=Date.now() || riscoCupom(oferta) || assinatura(fresca)!==ver.assinatura)){
      enviosGrupoRecentes.delete(chave);resultados.push({destino,ok:false,erro:"Oferta mudou após a conferência."});continue;
    }
    const reserva=db.prepare("INSERT OR IGNORE INTO pepper_reservas VALUES(?,?,?)").run(oferta.id,destino,new Date().toISOString());
    if(!reserva.changes){
      resultados.push({destino,ok:false,erro:"Envio pendente de confirmação."});
      continue;
    }
    const res = await fetch(`${WA_URL}/enviar`, {
        signal: AbortSignal.timeout(100000),
        method: "POST",
        headers: { "Content-Type": "application/json", ...cabecalhosWhatsapp() },
        body: JSON.stringify({
          destino,
          texto: mensagem,
          ...(opcoes.instancia ? { instancia: opcoes.instancia } : {}),
          ...(oferta.imagem_url ? {
            imagem_url: oferta.imagem_url,
            imagem_base64: fotoGrupo.toString("base64"), exigir_imagem: true
          } : {}),
        }),
      });
      const d = (await res.json().catch(() => ({}))) as { ok?: boolean; erro?: string };
      const ok = Boolean(res.ok && d.ok);
      if(ok)guardarFoto(oferta.imagem_url,fotoGrupo);
      if(res.status===503 && /desconectado|reconecte/i.test(d.erro||"")){
        db.prepare("DELETE FROM pepper_reservas WHERE oferta=? AND destino=?").run(oferta.id,destino);
        db.prepare("INSERT OR IGNORE INTO pepper_pausa VALUES(?,?)").run(destino,new Date().toISOString());
      }
      if (ok) usados++;
      resultados.push({ destino, ok, erro: d.erro });
      db.prepare(
        "INSERT INTO envios (id, oferta_id, conexao_id, canal, destino, status, detalhe, mensagem, criado_em) VALUES (?, ?, NULL, 'whatsapp_baileys', ?, ?, ?, ?, ?)"
      ).run(
        gerarId("env"),
        oferta.id,
        destino,
        ok ? "enviado" : "erro",
        ok ? "Enviado direto para grupo via WhatsApp QR." : d.erro || "Falha no envio.",
        mensagem,
        new Date().toISOString()
      );
    } catch (e) {
      enviosGrupoRecentes.delete(chave);
      if(db.prepare("SELECT 1 FROM pepper_reservas WHERE oferta=? AND destino=?").get(ofertaId,destino)){
        db.prepare("INSERT INTO envios(id,oferta_id,conexao_id,canal,destino,status,detalhe,mensagem,criado_em) VALUES(?,?,NULL,'whatsapp_baileys',?,'erro',?,?,?)").run(gerarId("env"),ofertaId,destino,"Envio sem confirmação. Conferir no grupo.",mensagem,new Date().toISOString());
      }
      resultados.push({
        destino,
        ok: false,
        erro: "WhatsApp nao respondeu. Ele esta conectado? (rode npm run tudo)",
      });
    } finally { enviosGrupoRecentes.delete(chave); }
  }

  const enviados = resultados.filter((r) => r.ok && !r.ignorado_duplicado).length;
  if (enviados > 0) {
    db.prepare("UPDATE ofertas SET status = 'enviada', enviada_em = ? WHERE id = ?").run(
      new Date().toISOString(),
      oferta.id
    );
  }
  const primeiroErro = resultados.find((r) => !r.ok)?.erro;
  return {
    ...base,
    ok: resultados.some((r) => r.ok),
    status: enviados > 0 ? (modoTeste ? "simulado" : "enviado") : "erro",
    detalhe:
      enviados > 0
        ? modoTeste
          ? `${MSG_MODO_TESTE} ${enviados} de ${destinos.length} grupo(s).`
          : `Enviada em ${enviados} de ${destinos.length} grupo(s).`
        : primeiroErro || "WhatsApp nao respondeu. Ele esta conectado?",
    enviados,
    resultados,
  };
}


// PEGA_ESPELHO_SINCRONIZADO
export const INICIO_ESPELHO = "2026-12-11T01:26:50.183Z";

const espelhosEmAndamento = new Set<string>();

export async function espelharTelegramDaOferta(ofertaId: string) {
    if (espelhosEmAndamento.has(ofertaId) || emModoTeste()) return 0;

    espelhosEmAndamento.add(ofertaId);

    try {
        const db = getDb();

        const oferta = db.prepare(
            "SELECT marca_id FROM ofertas WHERE id = ? AND status != 'descartada' AND exemplo = 0"
        ).get(ofertaId) as { marca_id: string } | undefined;

        if (!oferta) return 0;

        const wa = db.prepare(
            "SELECT criado_em AS ultimo,mensagem FROM envios WHERE oferta_id = ? AND canal = 'whatsapp_baileys' AND status = 'enviado' AND criado_em >= ? ORDER BY criado_em DESC LIMIT 1"
        ).get(ofertaId, INICIO_ESPELHO) as { ultimo: string | null;mensagem:string };

        if (!wa?.ultimo || Date.now()-Date.parse(wa.ultimo)>120000) return 0;

        const conexoes = db.prepare(
            "SELECT id, destino FROM conexoes WHERE marca_id = ? AND ativa = 1 AND tipo = 'telegram' AND destino != ''"
        ).all(oferta.marca_id) as Array<{ id: string; destino: string }>;

        let enviados = 0;

        for (const c of conexoes) {
            const anterior = db.prepare(
                "SELECT 1 FROM envios WHERE oferta_id = ? AND canal = 'telegram' AND destino = ? AND status IN ('enviado','erro')"
            ).get(ofertaId, c.destino);

            if (anterior) continue;

            const recente =
                Date.now() - Date.parse(wa.ultimo) <= 120000;

            const r = await dispararOferta(ofertaId, false, {
                conexaoId: c.id,
                espelhoWhatsApp: recente,
                publicacaoPareada: true, mensagemPareada:wa.mensagem
            });

            if (r.status === "enviado") enviados++;

            console.log("[pega-sync]", ofertaId, r.status);
        }

        return enviados;
    } finally {
        espelhosEmAndamento.delete(ofertaId);
    }
}

