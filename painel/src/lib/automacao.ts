import { executarRotinasComunidade } from "./comunidade-bot";
import { configComercial, verificarComercial } from "./inteligencia-comercial";
import { formatarMensagemOferta } from "./parser";
import { espelharTelegramDaOferta, INICIO_ESPELHO } from "./disparador";
import { gerarId, getConfigOperacao, type Fonte, type Marca, type Oferta } from "./db";
import { getDbV4, getConfigAutomacao, registrarLogAutomacao, type MonitorPreco } from "./db-v4";
import { registrarPrecoHistorico } from "./db-v3";
import {espelhoAtivo,resumoEspelho} from "./espelho-rapido";
import { coletarFonteRss } from "./coletor";
import { dispararOferta, motivoBloqueioLink } from "./disparador";
import { triarTodos, listarGrupos, motivoDescarte } from "./grupos";
import { extrairMetadadosUrl } from "./scraper-og";
import { converterLinkAfiliado, detectarLoja, extrairHashDedup } from "./afiliado";
import { finalizarLinkAfiliado } from "./shopee-api";

export interface ResultadoMonitor {
  monitor_id: string;
  titulo: string;
  preco_anterior: number;
  preco_atual: number;
  alvo_atingido: boolean;
  oferta_criada_id: string | null;
}

export async function checarMonitor(monitorId: string): Promise<ResultadoMonitor | null> {
  const db = getDbV4();
  const monitor = db
    .prepare("SELECT * FROM monitores_preco WHERE id = ?")
    .get(monitorId) as unknown as MonitorPreco | undefined;
  if (!monitor) return null;

  const agora = new Date().toISOString();
  const meta = await extrairMetadadosUrl(monitor.url);

  const precoDetectado = meta.precoAtual > 0 ? meta.precoAtual : monitor.preco_atual;
  const menorPreco =
    precoDetectado > 0
      ? monitor.menor_preco > 0
        ? Math.min(monitor.menor_preco, precoDetectado)
        : precoDetectado
      : monitor.menor_preco;

  const imagem = meta.imagemUrl || monitor.imagem_url;
  const titulo = monitor.titulo || meta.tituloPagina || "Produto monitorado";
  const alvoAtingido = meta.precoAtual > 0 && monitor.preco_alvo > 0 && precoDetectado <= monitor.preco_alvo;
  const status = alvoAtingido ? "alvo_atingido" : "monitorando";

  db.prepare(`
    UPDATE monitores_preco
    SET titulo = ?, imagem_url = ?, preco_atual = ?, menor_preco = ?, status = ?, ultimo_check = ?
    WHERE id = ?
  `).run(titulo, imagem, precoDetectado, menorPreco, status, agora, monitor.id);

  let ofertaCriadaId: string | null = null;

  if (alvoAtingido) {
    const loja = detectarLoja(monitor.url);
    const hash = extrairHashDedup(monitor.url, titulo);
    registrarPrecoHistorico(hash, precoDetectado);

    const jaExiste = db
      .prepare("SELECT id FROM ofertas WHERE hash_dedup = ? AND criado_em >= ? LIMIT 1")
      .get(hash, new Date(Date.now() - 24 * 3600_000).toISOString()) as { id: string } | undefined;

    if (!jaExiste) {
      const marca = db.prepare("SELECT * FROM marcas LIMIT 1").get() as unknown as Marca | undefined;
      if (marca) {
        const conv = await finalizarLinkAfiliado(
          converterLinkAfiliado(monitor.url, {
            amazon_tag: marca.amazon_tag,
            shopee_id: marca.shopee_id,
            mercadolivre_tag: marca.mercadolivre_tag,
            aliexpress_id: marca.aliexpress_id,
            awin_id: marca.awin_id,
          }),
          monitor.url
        );
        const precoAntigo =
          meta.precoAntigo > precoDetectado
            ? meta.precoAntigo
            : monitor.preco_atual > precoDetectado
            ? monitor.preco_atual
            : 0;
        const desconto =
          precoAntigo > precoDetectado ? Math.round(((precoAntigo - precoDetectado) / precoAntigo) * 100) : 0;

        ofertaCriadaId = gerarId("ofr");
        db.prepare(`
          INSERT INTO ofertas
            (id, marca_id, titulo, loja, url_original, url_afiliado, hash_dedup, preco_antigo, preco, desconto_pct, cupom, imagem_url, texto_original, status, cliques, exemplo, criado_em)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, 'aprovada', 0, 0, ?)
        `).run(
          ofertaCriadaId,
          marca.id,
          titulo,
          loja,
          monitor.url,
          conv.urlAfiliado,
          hash,
          precoAntigo,
          precoDetectado,
          desconto,
          imagem,
          `[Monitor de Preco] ${titulo} atingiu R$ ${precoDetectado.toFixed(2)} (alvo R$ ${monitor.preco_alvo.toFixed(2)})`,
          agora
        );
      }
    }
  }

  return {
    monitor_id: monitor.id,
    titulo,
    preco_anterior: monitor.preco_atual,
    preco_atual: precoDetectado,
    alvo_atingido: alvoAtingido,
    oferta_criada_id: ofertaCriadaId,
  };
}

export async function executarCicloAutomacao(forcar = false) {
  const db = getDbV4();
  const cfg = getConfigAutomacao();
  const op = getConfigOperacao();

  if (!forcar && !cfg.ativo) {
    return { executado: false, motivo: "Piloto automatico desligado." };
  }

  let ofertasColetadas = 0;
  let monitoresChecados = 0;
  let alertasDisparados = 0;
  let enviosFeitos = 0;
  const notas: string[] = [];

  if (cfg.coletar_rss) {
    try {
      const fontes = db
        .prepare("SELECT * FROM fontes WHERE ativa = 1 AND tipo = 'rss'")
        .all() as unknown as Fonte[];
      // Não deixar uma loja lenta atrasar os canais espelhados. No máximo três leituras concorrentes.
      const telegram=(f:Fonte)=>/^(?:https?:\/\/)?(?:www\.)?(?:t|telegram)\.me\//i.test(f.url);
      const rapido=!forcar&&espelhoAtivo();
      const atendida=(f:Fonte)=>rapido && /^https?:\/\/(?:t|telegram)\.me\//i.test(f.url);
      const canais=fontes.filter(f=>telegram(f)&&!atendida(f));
      if(!forcar){
        const fluxo=resumoEspelho();
        ofertasColetadas+=fluxo.novas;
        if(fluxo.erros)notas.push("Falhas de leitura do espelho "+fluxo.erros);
      }
      const ler=async(f:Fonte)=>{
        try{
          const res=await coletarFonteRss(f);
          if(res.erro)notas.push((res.erro.startsWith("Promobit limitou")?"Limite temporário em ":"Falha na coleta de ")+f.nome.slice(0,60));
          ofertasColetadas+=res.novas||0;
        }catch{notas.push("Erro na coleta de "+f.nome.slice(0,60))}
      };
      async function proximo(){
        for(let f=canais.shift(); f; f=canais.shift())await ler(f);
      }
      await Promise.all([proximo(),proximo(),proximo()]);
      for(const f of fontes){
        if(telegram(f))continue;
        // Os demais feeds têm intervalos próprios. Uma limitação não deve gerar novas consultas a cada minuto.
        if(!forcar && f.ultima_coleta && Date.now()-Date.parse(f.ultima_coleta)<Math.max(1,Number(f.intervalo_min)||1)*60000)continue;
        await ler(f);
      }
      notas.push(`RSS: +${ofertasColetadas}`);
    } catch {
      notas.push("RSS: erro na coleta");
    }
  }

  if (cfg.checar_monitores) {
    const monitores = db
      .prepare("SELECT id FROM monitores_preco WHERE ativo = 1 LIMIT 12")
      .all() as unknown as Array<{ id: string }>;
    for (const m of monitores) {
      try {
        const res = await checarMonitor(m.id);
        monitoresChecados++;
        if (res?.oferta_criada_id) alertasDisparados++;
      } catch {
        /* proximo */
      }
    }
    notas.push(`Monitores: ${monitoresChecados} checados, ${alertasDisparados} alertas`);
  }

  try {
    if (configComercial().modo !== "desativado") {
      const pendentes = db.prepare(`
        SELECT o.* FROM ofertas o WHERE o.exemplo=0 AND o.status IN ('nova','aprovada')
        AND o.criado_em>=? AND NOT EXISTS (SELECT 1 FROM comercial_decisoes d WHERE d.oferta_id=o.id)
        ORDER BY o.criado_em DESC LIMIT 80
      `).all(new Date(Date.now() - 86400000).toISOString()) as unknown as Oferta[];
      const marcas = new Map((db.prepare("SELECT * FROM marcas").all() as unknown as Marca[]).map(m => [m.id,m]));
      for (const o of pendentes) {
        const marca = marcas.get(o.marca_id);
        if (marca) verificarComercial(o, formatarMensagemOferta(o, marca.template_mensagem), !motivoBloqueioLink(o,marca));
      }
    }
  } catch {
    notas.push("Inteligência comercial: avaliação da coleta indisponível");
  }

  // Ofertas novas ja entram na esteira de cada grupo (fila ou descartada). O envio roda no proprio relogio.
  triarTodos();


  
    // Recupera espelhos pendentes de envios reais do WhatsApp.
    const pendente = db.prepare(
        "SELECT o.id FROM ofertas o JOIN envios w ON w.oferta_id = o.id " +
        "WHERE w.canal = 'whatsapp_baileys' AND w.status = 'enviado' " +
        "AND w.criado_em >= ? AND o.status != 'descartada' " +
        "AND o.criado_em >= ? " +
        "AND EXISTS (SELECT 1 FROM conexoes c WHERE c.marca_id = o.marca_id " +
        "AND c.ativa = 1 AND c.tipo = 'telegram' AND c.destino != '' " +
        "AND NOT EXISTS (SELECT 1 FROM envios e WHERE e.oferta_id = o.id " +
        "AND e.canal = 'telegram' AND e.destino = c.destino " +
        "AND e.status IN ('enviado','erro'))) " +
        "GROUP BY o.id ORDER BY MIN(w.criado_em) ASC LIMIT 1"
    ).get(
        new Date(Math.max(Date.parse(INICIO_ESPELHO),Date.now()-120000)).toISOString(),
        new Date(Date.now() - Math.min(6, Number(op.expirar_ofertas_horas) || 24) * 3600000).toISOString()
    ) as { id: string } | undefined;

    if (pendente) {
        enviosFeitos += await espelharTelegramDaOferta(pendente.id);
    }

    // Conexoes antigas (Telegram, webhook, Evolution...) continuam recebendo o que voce aprovar
  const temConexao = db.prepare("SELECT 1 FROM conexoes WHERE ativa = 1 AND tipo != 'telegram' LIMIT 1").get();
  if (cfg.disparar_aprovadas && temConexao) {
    const aprovadas = db
      .prepare("SELECT id FROM ofertas WHERE status = 'aprovada' ORDER BY criado_em DESC LIMIT 20")
      .all() as unknown as Array<{ id: string }>;
    let viaConexao = 0;
    for (const o of aprovadas) {
      if (viaConexao >= 3) break;
      const r = await dispararOferta(o.id, false, { semTelegram: true,automatico:true });
      if (r.ok) {
        viaConexao++;
        continue;
      }
      if (r.status === "bloqueado" && r.detalhe.startsWith("Inteligência comercial:")) continue;
      // Link sem loja oficial ou sem a sua tag: essa oferta nunca vai sair, entao nao trava as outras
      if (r.status === "erro" && /link oficial|SUA tag/i.test(r.detalhe)) {
        db.prepare("UPDATE ofertas SET status = 'nova' WHERE id = ?").run(o.id);
        continue;
      }
      break; // trava anti-ban ou conexao fora: tenta no proximo ciclo
    }
    enviosFeitos += viaConexao;
    notas.push(`Conexões: ${viaConexao}`);
  }

  try {
    const com = await executarRotinasComunidade();
    if (com.diaria) notas.push("Mensagem diária: 1");
    if (com.top5) notas.push("Top 5 do dia: 1");
    if (com.radar > 0) notas.push(`Radar pedidos: ${com.radar}`);
  } catch (e) {
    console.warn("[comunidade] falha na rotina:", e instanceof Error ? e.message : String(e));
  }

  const detalhe = notas.join(" | ") || "Ciclo concluido sem pendencias.";
  registrarLogAutomacao({
    ofertas_coletadas: ofertasColetadas,
    monitores_checados: monitoresChecados,
    alertas_disparados: alertasDisparados,
    envios_feitos: enviosFeitos,
    detalhe,
  });

  return {
    executado: true,
    ofertas_coletadas: ofertasColetadas,
    monitores_checados: monitoresChecados,
    alertas_disparados: alertasDisparados,
    envios_feitos: enviosFeitos,
    detalhe,
  };
}

let cicloEmAndamento = false;
let ultimoInicio=0;

/** Chamado pelo agendador do servidor: roda o ciclo so quando o intervalo do Piloto venceu. */
export async function tickPilotoAutomatico() {
  if (cicloEmAndamento) return;
  const cfg = getConfigAutomacao();
  if (!cfg.ativo) return;
  const ultimo=ultimoInicio || (cfg.ultimo_ciclo ? Date.parse(cfg.ultimo_ciclo) : 0);
  if (Date.now() - (ultimo || 0) < cfg.intervalo_minutos * 60_000) return;
  cicloEmAndamento = true;
  ultimoInicio=Date.now();
  try {
    const out = await executarCicloAutomacao(false);
    if (out.executado) console.log(`[piloto] Ciclo concluido: ${out.detalhe}`);
  } catch (e) {
    console.error("[piloto] Falha no ciclo:", e);
  } finally {
    cicloEmAndamento = false;
  }
}
