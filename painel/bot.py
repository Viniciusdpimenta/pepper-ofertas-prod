import json
import secrets
import sqlite3
import time
import urllib.request
from pathlib import Path
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

BASE = Path("/opt/pega-ofertas/supervisor")
TOKEN = (BASE / ".telegram-token").read_text().strip()
CHAVE = (BASE / ".gemini.env").read_text().strip().split("=", 1)[1]
MODELO = "gemini-3.5-flash-lite"

def requisicao(url, dados, headers=None, timeout=40):
    req = urllib.request.Request(
        url,
        data=json.dumps(dados).encode(),
        headers={"Content-Type": "application/json", **(headers or {})}
    )
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)

def telegram(metodo, dados):
    r = requisicao(
        f"https://api.telegram.org/bot{TOKEN}/{metodo}",
        dados
    )
    if not r.get("ok"):
        raise RuntimeError("Falha Telegram")
    return r["result"]

def enviar(chat, texto):
    telegram("sendMessage", {
        "chat_id": chat,
        "text": texto[:3900]
    })

ARQ = BASE / "estado-bot.json"
estado = json.loads(ARQ.read_text()) if ARQ.exists() else {}

def salvar():
    tmp = ARQ.with_suffix(".tmp")
    tmp.write_text(json.dumps(estado))
    tmp.replace(ARQ)

from supervisor import ler_relatorio, formatar

def relatorio():
    return ler_relatorio()

def texto_relatorio():
    return formatar(relatorio())

def inteligencia(pergunta):
    hoje = datetime.now(ZoneInfo("America/Cuiaba")).date().isoformat()

    if estado.get("dia_ia") != hoje:
        estado["dia_ia"] = hoje
        estado["consultas_ia"] = 0

    if estado.get("consultas_ia", 0) >= 10:
        return "Limite diario de IA atingido. Use /status."

    estado["consultas_ia"] += 1
    salvar()

    regras = """
Voce e o Pega Supervisor, gerente geral do Pega Ofertas.
Seu proprietario e Vini.
Reuna as competencias de Manager, Commercial e Engineer.
Seja proativo, objetivo e profissional, em portugues brasileiro.
Supervisione operacao comercial, qualidade, tecnologia e seguranca.
Lojas autorizadas: Amazon, Mercado Livre e Shopee.
Canais: WhatsApp e Telegram. Imagens obrigatorias.
Nunca invente vendas, comissoes, precos ou indicadores.
Envios registrados nao significam vendas.
Dados nulos significam informacao indisponivel.
Nunca solicite ou exponha credenciais.
Nunca altere ou interfira no Pepper Ofertas original.
Nesta versao voce recebe indicadores agregados de operacao, qualidade, sincronizacao, backups e infraestrutura. Nao possui acesso direto a logs nem comandos administrativos. Possiveis divergencias exigem verificacao; nao afirme entrega, venda ou correcao sem evidencia.
Nao alegue executar correcoes ou possuir ferramentas inexistentes.
"""

    dados = {
        "systemInstruction": {"parts": [{"text": regras}]},
        "contents": [{
            "parts": [{
                "text": "Dados atuais:\n" +
                json.dumps(relatorio()) +
                "\nPergunta do proprietario:\n" +
                pergunta[:2000]
            }]
        }],
        "generationConfig": {"maxOutputTokens": 700}
    }

    r = requisicao(
        f"https://generativelanguage.googleapis.com/v1beta/models/{MODELO}:generateContent",
        dados,
        {"x-goog-api-key": CHAVE}
    )

    return "\n".join(
        p.get("text", "")
        for c in r.get("candidates", [])
        for p in c.get("content", {}).get("parts", [])
        if not p.get("thought")
    ) or "Resposta indisponivel."

def recomendar_comercial():
    comercial = relatorio().get("inteligencia_comercial")
    if not comercial or comercial["avaliadas_7d"] < 30:
        return "Inteligencia comercial: aguardando 30 ofertas avaliadas em sete dias."
    hoje = datetime.now(ZoneInfo("America/Cuiaba")).date().isoformat()
    if estado.get("dia_ia") == hoje and estado.get("consultas_ia", 0) >= 10:
        return "Cota de IA utilizada. Consulte /status."
    texto = inteligencia(
        "Analise a secao inteligencia_comercial do relatorio. Recomende ajustes "
        "de prioridade dentro das categorias existentes, explicando os dados e incertezas. "
        "Sugira ate duas oportunidades para Openlist se os dados sustentarem. "
        "Leia o periodo explicitamente: avaliadas_24h cobre 24 horas, avaliadas_7d e categorias cobrem 7 dias. "
        "Nao chame o total de 7 dias de numero das ultimas 24 horas. "
        "Cliques sao acumulados e publicacoes sao por destino. Nunca os interprete como vendas. "
        "Em observacao, elegibilidade e uma simulacao. Mantenha a Blacklist e a politica de classes. "
        "Informe quando houver evidencia insuficiente. Sugestoes apenas, sem mudancas automaticas."
    )
    historico = BASE / "comercial/historico-gemini.json"
    anterior = json.loads(historico.read_text()) if historico.exists() else []
    anterior.insert(0, {"detalhe": texto, "criado_em": datetime.now(timezone.utc).isoformat()})
    temporario = historico.with_suffix(".tmp")
    temporario.write_text(json.dumps(anterior[:100], ensure_ascii=False))
    temporario.replace(historico)
    return texto

def rotina():
    dono = estado.get("dono")
    if not dono:
        return

    atual = relatorio().get("estado", "DESCONHECIDO")
    anterior = estado.get("ultimo_estado")

    if atual != anterior:
        if anterior or atual != "NORMAL":
            enviar(dono, texto_relatorio())
        estado["ultimo_estado"] = atual
        salvar()

    agora = datetime.now(ZoneInfo("America/Cuiaba"))
    turno = "noite" if agora.hour >= 22 else "manha" if agora.hour >= 8 else None

    if turno:
        marca = f"{agora.date()}-{turno}"
        if estado.get("ultimo_relatorio") != marca:
            enviar(dono, texto_relatorio())
            estado["ultimo_relatorio"] = marca
            salvar()

    comercial = relatorio().get("inteligencia_comercial") or {}
    semana = agora.strftime("%G-W%V")
    if (agora.hour >= 8 and comercial.get("avaliadas_7d", 0) >= 30
        and comercial.get("modo") != "desativado" and estado.get("semana_comercial") != semana
        and not (estado.get("dia_ia") == agora.date().isoformat() and estado.get("consultas_ia", 0) >= 10)):
        estado["semana_comercial"] = semana
        salvar()
        try:
            enviar(dono, recomendar_comercial())
        except Exception as e:
            print("Analise comercial indisponivel:", type(e).__name__, flush=True)

if __name__ == "__main__":
    bot = telegram("getMe", {})
    if bot.get("username", "").lower() == "pepperofertasbot":
        raise SystemExit("Use um bot exclusivo do supervisor.")

    while True:
        try:
            rotina()

            updates = telegram("getUpdates", {
                "offset": estado.get("offset", 0),
                "timeout": 20,
                "allowed_updates": ["message"]
            })

            for u in updates:
                estado["offset"] = u["update_id"] + 1
                salvar()

                m = u.get("message", {})
                chat = m.get("chat", {})
                texto = m.get("text", "").strip()
                cid = chat.get("id")

                if chat.get("type") != "private" or not texto:
                    continue

                if not estado.get("dono"):
                    arq = BASE / ".pareamento"
                    if arq.exists() and secrets.compare_digest(
                        texto.encode(), arq.read_bytes().strip()
                    ):
                        estado["dono"] = cid
                        salvar()
                        arq.unlink()
                        enviar(cid, "Pega Supervisor conectado! Use /status ou converse comigo.")
                    continue

                if cid != estado["dono"]:
                    continue

                if texto in ("/status", "/relatorio"):
                    enviar(cid, texto_relatorio())
                elif texto == "/comercial":
                    try:
                        enviar(cid, recomendar_comercial())
                    except Exception:
                        enviar(cid, "Analise comercial indisponivel. Consulte /status.")
                elif texto in ("/start", "/ajuda"):
                    enviar(cid, "Sou o Pega Supervisor. Consulte /status, /comercial ou envie sua pergunta.")
                else:
                    try:
                        enviar(cid, inteligencia(texto))
                    except Exception:
                        enviar(cid, "Gemini indisponivel. O monitoramento continua ativo.")

        except Exception as e:
            print("Falha temporaria:", type(e).__name__, flush=True)
            time.sleep(15)
