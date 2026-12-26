from diagnostico import diagnosticar
import json
import sqlite3
import shutil
import urllib.request
from pathlib import Path
from datetime import datetime, timezone, timedelta
from zoneinfo import ZoneInfo

BASE = Path("/opt/pega-ofertas")
DIR = BASE / "supervisor"
FUSO = ZoneInfo("America/Cuiaba")

def indicadores_comerciais(db):
    existe = db.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='comercial_decisoes'"
    ).fetchone()
    if not existe:
        return None
    modo = db.execute("SELECT modo FROM comercial_config WHERE id=1").fetchone()
    if not modo:
        return None
    total_24h = db.execute("""
        WITH atuais AS (
            SELECT MAX(seq) AS seq FROM comercial_decisoes
            WHERE modo=? AND julianday(criado_em) >= julianday('now','-1 day')
            GROUP BY oferta_id
        )
        SELECT COUNT(*), COALESCE(SUM(d.aprovada),0)
        FROM atuais a JOIN comercial_decisoes d ON d.seq=a.seq
    """, (modo[0],)).fetchone()
    categorias = db.execute("""
        WITH atuais AS (
            SELECT MAX(seq) AS seq FROM comercial_decisoes
            WHERE julianday(criado_em) >= julianday('now','-7 days') GROUP BY oferta_id
        ), publicados AS (
            SELECT oferta_id, COUNT(*) AS total FROM envios
            WHERE status='enviado' AND julianday(criado_em)>=julianday('now','-7 days')
            GROUP BY oferta_id
        )
        SELECT d.categoria, c.prioridade, c.lista, COUNT(*), SUM(d.aprovada),
            SUM(COALESCE(p.total,0)), SUM(COALESCE(o.cliques,0))
        FROM atuais a JOIN comercial_decisoes d ON d.seq=a.seq
        JOIN comercial_categorias c ON c.id=d.categoria
        LEFT JOIN ofertas o ON o.id=d.oferta_id
        LEFT JOIN publicados p ON p.oferta_id=d.oferta_id
        GROUP BY d.categoria ORDER BY COUNT(*) DESC
    """).fetchall()
    campos = ("categoria", "prioridade", "lista", "avaliadas_7d", "elegiveis_7d", "publicacoes_7d", "cliques_acumulados")
    return {
        "modo": modo[0],
        "periodo_dias": 7,
        "avaliadas_7d": sum(c[3] for c in categorias),
        "elegiveis_7d": sum(c[4] for c in categorias),
        "avaliadas_24h": total_24h[0],
        "elegiveis_24h": total_24h[1],
        "categorias": [dict(zip(campos, c)) for c in categorias],
        "vendas_confirmadas": None,
    }

def verificar():
    agora = datetime.now(timezone.utc)
    local = agora.astimezone(FUSO)
    inicio = local.replace(hour=0, minute=0, second=0,
                           microsecond=0).astimezone(timezone.utc)
    r = {
        "agente": "Pega Supervisor",
        "modelo": "gemini-3.5-flash-lite",
        "verificado_em": agora.isoformat(),
        "data_local": local.date().isoformat(),
        "alertas": []
    }
    alertas = r["alertas"]

    try:
        with urllib.request.urlopen(
            "http://127.0.0.1:13000/api/auth", timeout=10
        ) as resposta:
            r["painel"] = resposta.status == 200
    except Exception:
        r["painel"] = False

    if not r["painel"]:
        alertas.append("Painel sem resposta")

    try:
        infra = json.loads(Path(
            "/run/pega-supervisor-infra/infra.json"
        ).read_text())
        idade = (agora - datetime.fromisoformat(
            infra["verificado_em"])).total_seconds()
        if abs(idade) > 360:
            raise ValueError("Desatualizado")
        r["infraestrutura"] = infra
        for nome in ("painel", "whatsapp"):
            s = infra[nome]
            if s["status"] != "running":
                alertas.append(nome + " fora de operacao")
            if s.get("oom"):
                alertas.append(nome + " com falha de memoria")

        wa = infra["whatsapp_conexao"]
        if wa.get("http") != 200:
            alertas.append("Conexao WhatsApp nao verificada")
        elif not wa.get("conectadas", 0):
            alertas.append("WhatsApp sem conexao confirmada")
    except Exception:
        alertas.append("Diagnostico da infraestrutura indisponivel")

    disco = shutil.disk_usage(BASE)
    r["disco_livre_gb"] = round(disco.free / 1024**3, 1)

    if r["disco_livre_gb"] < 5:
        alertas.append("Pouco espaco em disco")

    try:
        db = sqlite3.connect(
            (BASE / "dados/pega-oferta.db").as_uri() + "?mode=ro",
            uri=True, timeout=5
        )

        def valor(sql, params=()):
            return db.execute(sql, params).fetchone()[0]

        r["banco"] = valor("PRAGMA quick_check(1)") == "ok"

        r["indicadores_acumulados"] = {
            "ofertas_cadastradas": valor("SELECT COUNT(*) FROM ofertas"),
            "ofertas_novas": valor("SELECT COUNT(*) FROM ofertas WHERE status='nova'"),
            "envios_registrados": valor("SELECT COUNT(*) FROM envios WHERE status='enviado'"),
            "erros_registrados": valor("SELECT COUNT(*) FROM envios WHERE status='erro'"),
            "simulacoes": valor("SELECT COUNT(*) FROM envios WHERE status='simulado'")
        }

        hoje = inicio.isoformat()

        r["hoje"] = {
            "ofertas_coletadas": valor(
                "SELECT COUNT(*) FROM ofertas WHERE exemplo=0 AND julianday(criado_em)>=julianday(?)",
                (hoje,)),
            "envios": valor(
                "SELECT COUNT(*) FROM envios WHERE status='enviado' AND julianday(criado_em)>=julianday(?)",
                (hoje,)),
            "erros": valor(
                "SELECT COUNT(*) FROM envios WHERE status='erro' AND julianday(criado_em)>=julianday(?)",
                (hoje,)),
            "whatsapp": valor(
                "SELECT COUNT(*) FROM envios WHERE status='enviado' AND lower(canal) LIKE '%whatsapp%' AND julianday(criado_em)>=julianday(?)",
                (hoje,)),
            "telegram": valor(
                "SELECT COUNT(*) FROM envios WHERE status='enviado' AND lower(canal) LIKE '%telegram%' AND julianday(criado_em)>=julianday(?)",
                (hoje,))
        }

        filtro = " FROM ofertas WHERE exemplo=0 AND status IN ('nova','aprovada')"

        r["qualidade"] = {
            "pendentes": valor("SELECT COUNT(*)" + filtro),
            "sem_imagem": valor("SELECT COUNT(*)" + filtro + " AND TRIM(COALESCE(imagem_url,''))=''"),
            "sem_link": valor("SELECT COUNT(*)" + filtro + " AND TRIM(COALESCE(url_afiliado,''))=''"),
            "preco_invalido": valor("SELECT COUNT(*)" + filtro + " AND COALESCE(preco,0)<=0")
        }

        r["sincronizacao"] = {
            "candidatos_revisao": valor("""
                SELECT COUNT(DISTINCT w.oferta_id)
                FROM envios w
                WHERE w.status='enviado'
                AND lower(w.canal) LIKE '%whatsapp%'
                AND julianday(w.criado_em)>=julianday(?)
                AND julianday(w.criado_em)<=julianday(?)
                AND NOT EXISTS (
                    SELECT 1 FROM envios t
                    WHERE t.oferta_id=w.oferta_id
                    AND t.status='enviado'
                    AND lower(t.canal) LIKE '%telegram%'
                    AND julianday(t.criado_em)>=julianday(?)
                )
            """, (hoje, (agora-timedelta(minutes=10)).isoformat(), hoje))
        }

        r["fontes_ativas"] = valor(
            "SELECT COUNT(*) FROM fontes WHERE ativa=1")

        r["fila_grupos"] = valor(
            "SELECT COUNT(*) FROM grupo_esteira WHERE status='fila'")

        r["ultima_automacao_min"] = valor("""
            SELECT ROUND((julianday('now') -
            MAX(julianday(criado_em)))*1440)
            FROM automacao_log
        """)


        try:
            r["diagnostico"] = diagnosticar(db)

            if r["diagnostico"]["ofertas_preco_invalido"]:
                alertas.append("Oferta com preco invalido requer revisao")

            if r["diagnostico"]["divergencias_vps"]:
                alertas.append("Possiveis divergencias recentes de publicacao")

        except Exception:
            alertas.append("Diagnostico detalhado indisponivel")

        if not r["banco"]:
            alertas.append("Integridade do banco requer atencao")
        else:
            try:
                pasta = BASE / "backups/supervisor-sqlite"
                destino = pasta / f"banco-{local.date()}.sqlite"
                if not destino.exists():
                    tmp = destino.with_suffix(".tmp")
                    copia = sqlite3.connect(tmp)
                    try:
                        db.backup(copia, pages=128)
                        assert copia.execute(
                            "PRAGMA integrity_check"
                        ).fetchone()[0] == "ok"
                    finally:
                        copia.close()
                    tmp.replace(destino)

                r["backup_sqlite"] = "OK"

                for antigo in pasta.glob("banco-????-??-??.sqlite"):
                    if antigo.stat().st_mtime < agora.timestamp()-7*86400:
                        antigo.unlink()
            except Exception:
                r["backup_sqlite"] = "FALHA"
                alertas.append("Falha no backup diario")

        r["inteligencia_comercial"] = indicadores_comerciais(db)
        db.close()

    except Exception:
        r.setdefault("banco", False)
        alertas.append("Falha na consulta comercial")


    try:
        r["guardian"] = json.loads(
            (BASE / "guardian/resultado.json").read_text()
        )
        if r["guardian"]["estado"] != "ATIVO":
            alertas.append("Guardian requer revisao")
        idade_guardian = (
            datetime.now(timezone.utc) -
            datetime.fromisoformat(
                r["guardian"]["verificado_em"]
            )
        ).total_seconds()
        if idade_guardian > 360:
            alertas.append("Guardian desatualizado")
    except Exception:
        alertas.append("Guardian indisponivel")

    r["estado"] = "ATENCAO" if alertas else "NORMAL"

    destino = DIR / "relatorio.json"
    tmp = destino.with_suffix(".tmp")
    tmp.write_text(json.dumps(r, indent=2, ensure_ascii=False))
    tmp.replace(destino)
    return r

def ler_relatorio():
    try:
        r = json.loads((DIR / "relatorio.json").read_text())
        idade = (datetime.now(timezone.utc) -
                 datetime.fromisoformat(r["verificado_em"])).total_seconds()
        if idade > 360:
            r["estado"] = "ATENCAO"
            r.setdefault("alertas", []).append("Monitoramento desatualizado")
        return r
    except Exception:
        return {"estado": "ATENCAO",
                "alertas": ["Monitoramento indisponivel"]}

def formatar(r):
    h = r.get("hoje", {})
    q = r.get("qualidade", {})
    a = r.get("indicadores_acumulados", {})
    infra = r.get("infraestrutura", {})
    wa = infra.get("whatsapp_conexao", {})
    conectado = "Nao confirmado"

    if wa.get("conectadas", 0):
        conectado = "Conectado"
    elif wa.get("desconectadas", 0):
        conectado = "Desconectado"

    linhas = [
        "PEGA SUPERVISOR",
        "",
        "Estado: " + r.get("estado", "Desconhecido"),
        "Data: " + r.get("data_local", "Indisponivel"),
        "",
        "OPERACAO DE HOJE",
        f"Ofertas coletadas: {h.get('ofertas_coletadas', 'N/D')}",
        f"Publicacoes registradas: {h.get('envios', 'N/D')}",
        f"WhatsApp: {h.get('whatsapp', 'N/D')}",
        f"Telegram: {h.get('telegram', 'N/D')}",
        f"Erros: {h.get('erros', 'N/D')}",
        "",
        "QUALIDADE E FILA",
        f"Ofertas pendentes: {q.get('pendentes', 'N/D')}",
        f"Sem imagem: {q.get('sem_imagem', 'N/D')}",
        f"Sem link: {q.get('sem_link', 'N/D')}",
        f"Preco invalido: {q.get('preco_invalido', 'N/D')}",
        f"Sincronizacao a revisar: {r.get('sincronizacao', {}).get('candidatos_revisao', 'N/D')}",
        "",
        "INFRAESTRUTURA",
        f"Painel: {'Online' if r.get('painel') else 'Nao confirmado'}",
        f"WhatsApp: {conectado}",
        f"Fontes ativas: {r.get('fontes_ativas', 'N/D')}",
        f"Backup SQLite: {r.get('backup_sqlite', 'N/D')}",
        f"Disco livre: {r.get('disco_livre_gb', 'N/D')} GB",
        "",
        f"Total historico de envios: {a.get('envios_registrados', 'N/D')}",
        "Envios nao representam vendas confirmadas."
    ]


    d = r.get("diagnostico", {})

    linhas += [
        "",
        "DIAGNOSTICO DETALHADO",
        "Envios desde criacao do container: " +
            str(d.get("publicacoes_desde_criacao_container", "N/D")),
        "Divergencias recentes a revisar: " +
            str(d.get("divergencias_vps", "N/D")),
        "Pendentes acima de 24h: " +
            str(d.get("pendentes_acima_24h", "N/D")),
        "Ultimo envio registrado: " +
            str(d.get("ultimo_envio", "N/D"))
    ]


    g = r.get("guardian", {})
    linhas += [
        "",
        "GUARDIAN COMERCIAL",
        "Estado: " + str(g.get("estado", "N/D")),
        "Ofertas bloqueadas automaticamente: " +
            str(g.get("total_bloqueadas", "N/D"))
    ]

    comercial = r.get("inteligencia_comercial")
    if comercial:
        linhas += [
            "", "INTELIGENCIA COMERCIAL (7 dias)",
            f"Modo: {comercial['modo']}",
            f"Ultimas 24h: {comercial['avaliadas_24h']} avaliadas, {comercial['elegiveis_24h']} elegiveis",
            f"Ultimos 7 dias: {comercial['avaliadas_7d']} avaliadas, {comercial['elegiveis_7d']} elegiveis",
            "Vendas confirmadas: indisponiveis"
        ]
        for c in comercial["categorias"][:8]:
            linhas.append(
                f"{c['categoria']}: {c['avaliadas_7d']} avaliadas (7 dias), "
                f"{c['publicacoes_7d']} publicacoes, {c['cliques_acumulados']} cliques acumulados"
            )

    if r.get("alertas"):
        linhas += ["", "ALERTAS"] + r["alertas"]

    return "\n".join(linhas)

if __name__ == "__main__":
    print(formatar(verificar()))
