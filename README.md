<div align="center">

# 🌶️ Pepper Ofertas

**Plataforma open-source e autônoma de curadoria, validação visual, classificação comercial e distribuição de ofertas para afiliados — com painel Next.js 15, serviço WhatsApp (Baileys), espelhamento Telegram, OCR anti-marca d'água e supervisor via IA.**

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-15.3-black?logo=next.js)](https://nextjs.org/)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22.5-339933?logo=node.js)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript)](https://www.typescriptlang.org/)
[![Docker](https://img.shields.io/badge/Docker-Ready-2496ED?logo=docker)](compose.yml)

</div>

---

## Visão Geral

O **Pepper Ofertas** é uma plataforma self-hosted completa para operar canais e comunidades de ofertas no piloto automático — rodando tanto em **Linux/Docker (VPS em produção)** quanto nativamente em **Windows (`localhost`)** sem necessidade de Docker.

O sistema oferece uma esteira autônoma ponta a ponta: coleta oficial via **Shopee Affiliate Open API**, motor próprio de **prioridade e qualidade comercial**, **OCR local em português (`tesseract.js`)** combinado com **revisão visual por IA (Gemini)** para barrar fotos com marcas d'água ou propaganda de terceiros, **espelhamento rápido de Telegram e WhatsApp**, **bot de comunidade com anti-link e radar de pedidos**, **gerador automático de Stories (1080×1920)** e **supervisor operacional em Python**.

---

## Principais Recursos

### 🔎 Coleta e Curadoria Autônoma
- **Coletor Oficial Shopee (`shopee-coletor.ts`):** consulta a Shopee Affiliate Open API (GraphQL com assinatura SHA-256), gera links curtos oficiais (`s.shopee.com.br`), deduplica produtos e registra histórico de preços.
- **Espelho Rápido (`espelho-rapido.ts` & `telegram-publico.ts`):** monitora canais públicos do Telegram e grupos espelhados de WhatsApp, extrai produto/preço/cupom, limpa links de terceiros e reaplica automaticamente suas tags de afiliado (Amazon, Mercado Livre, Shopee, AliExpress e Awin).
- **Motor de Qualidade e Prioridade Comercial (`qualidade-pepper.ts`, `prioridade-comercial.ts`, `categorias-pepper.ts`):** classifica ofertas em 60+ categorias internas e 14 filtros de grupo, aplica regras de desconto mínimo, bloqueia itens fora de foco/blacklist e alterna categorias na fila para evitar saturação.
- **Achadinhos e Monitoramento de Preço (`achados.ts`):** avalia faixas de preço por nicho, histórico de valores e recência antes de liberar o envio.

### 🖼️ Pipeline de Imagens, OCR e IA
- **Filtro Anti-Propaganda por OCR (`revisar-foto.ts`):** analisa imagens com `sharp` + `tesseract.js` (com fallback automático em Windows e Linux) para detectar marcas d'água, convites de grupos, `@handles` e banners promocionais de concorrentes.
- **Conferência Visual com Gemini (`gemini-fotos.ts`):** integração opcional com Google Gemini para validar se a foto corresponde ao produto do título e está limpa para publicação.
- **Recuperação Automática de Fotos (`recuperar-fotos.ts` & `foto-espelho.ts`):** busca imagens limpas diretamente em páginas/CDNs oficiais das lojas quando a foto original é rejeitada.
- **Card Fallback & Gerador de Stories (`card-sem-foto.ts` & `story-arte.ts`):** gera cards promocionais limpos e artes verticais **1080×1920 PNG** prontas para WhatsApp Status e Instagram Stories.

### 💬 Distribuição, Comunidade e Segurança
- **Microserviço WhatsApp Baileys (`whatsapp/`):** conexão por QR Code com múltiplas instâncias, fila anti-ban com janelas de horário e limites diários, modo simulação (teste) e proteção contra disparo sem tag própria.
- **Bot de Comunidade & Anti-Link (`comunidade-bot.ts`):** moderação automática contra links externos não autorizados nos grupos e atendimento a pedidos de membros com busca em ofertas das últimas 24h + radar de alertas quando o produto aparecer.
- **API REST v1 + Extensão Chrome (`painel/extensao-chrome/`):** endpoints autenticados via Bearer Token (`po_live_...`) para integração com n8n/Make e captura em 1 clique diretamente do navegador.
- **Supervisor Operacional (`painel/supervisor.py` & `painel/bot.py`):** auditoria periódica de saúde dos containers, integridade e backup automático do SQLite, métricas comerciais de 7 dias e bot exclusivo no Telegram com consultas em linguagem natural via Gemini.
- **Hardening de Produção:** autenticação obrigatória em `/api`, proteção SSRF contra IPs internos (`rede-segura.ts`), rotação/invalidação de sessões (`auth.ts`), segredo interno entre processos (`segredo-interno.ts`) e configuração Nginx com rate-limit em `/api/auth`.

---

## Arquitetura do Repositório

```text
pepper-ofertas-prod/
├── painel/                  # Aplicação Next.js 15 (App Router, React 19, SQLite nativo, Sharp, Tesseract.js)
│   ├── src/app/             # Telas do painel, vitrine pública, redirecionador de cliques e APIs REST
│   ├── src/lib/             # Motores de coleta, afiliado, qualidade, OCR, Gemini, comunidade e disparo
│   ├── extensao-chrome/     # Extensão Chrome Manifest V3 para captura em 1 clique
│   ├── bot.py               # Bot Telegram do supervisor operacional (Python)
│   ├── supervisor.py        # Monitor de saúde, integridade SQLite e relatório comercial (Python)
│   └── Dockerfile.vps       # Imagem Docker otimizada para produção
├── whatsapp/                # Microserviço dedicado WhatsApp via Baileys (TypeScript / tsx, porta 4320)
├── launchers/               # Scripts Windows (.bat / .ps1) para rodar localmente sem Docker
├── proxy/                   # Exemplo de configuração Nginx com TLS e rate-limiting
├── docs-vps/                # Taxonomia de categorias e critérios comerciais de curadoria
└── compose.yml              # Topologia Docker Compose de referência (painel + whatsapp isolados)
```

---

## Pré-requisitos

- **Node.js `>= 22.5`** (utiliza `node:sqlite` nativo)
- **npm** (incluso no Node.js)
- **Docker & Docker Compose** (opcional, recomendado para deploy em VPS Linux)
- **Python `>= 3.11`** (opcional, apenas se utilizar `supervisor.py` / `bot.py`)

---

## Como Executar Localmente (Desenvolvimento ou Windows)

### 1. Clone o repositório e instale as dependências

```bash
git clone https://github.com/Viniciusdpimenta/pepper-ofertas-prod.git
cd pepper-ofertas-prod

# Dependências do painel Next.js
cd painel && npm install

# Dependências do serviço WhatsApp (Baileys)
cd ../whatsapp && npm install
```

### 2. Inicie o painel e o serviço WhatsApp

No diretório `painel/`:

```bash
# Modo desenvolvimento (painel + serviços integrados)
npm run tudo
```

Ou para build e execução em produção local:

```bash
cd painel
npm run build
npm run producao
```

Acesse o painel em **`http://127.0.0.1:3000`** e conclua o assistente inicial (criação da conta local, cadastro das tags de afiliado, conexão do WhatsApp via QR Code e configuração das fontes).

> **Usuários Windows:** a pasta `launchers/` traz scripts `.bat` e `.ps1` (`INICIAR-PEPPER.bat`, `STATUS-PEPPER.bat`, `PARAR-PEPPER.bat`) para subir e monitorar painel + WhatsApp em segundo plano usando caminhos relativos ao repositório.

---

## Deploy em Produção (Docker + Nginx)

1. Copie e ajuste `compose.yml` e `proxy/default.conf`, substituindo `seu-dominio.com` pelo seu domínio em `PEGA_HOSTS_PERMITIDOS` e `server_name`.
2. Construa as imagens e suba os containers isolados:

```bash
docker build -f painel/Dockerfile.vps -t pega-ofertas-painel:latest ./painel
docker compose up -d
```

3. Configure TLS/HTTPS na frente do painel (Nginx em `proxy/default.conf` ou Caddy) encaminhando para `127.0.0.1:13000`.

---

## Variáveis de Ambiente Principais

| Variável | Onde usar | Descrição |
|---|---|---|
| `PEGA_DADOS_DIR` | Painel / WhatsApp | Diretório persistente do SQLite, `segredo-interno` e chaves locais |
| `PEGA_FUSO` / `TZ` | Painel / WhatsApp | Fuso horário das janelas de envio e limites diários (ex.: `America/Sao_Paulo`) |
| `PEGA_HOSTS_PERMITIDOS` | Painel | Lista de hosts aceitos pelo servidor (ex.: `localhost,127.0.0.1,seu-dominio.com`) |
| `NEXT_PUBLIC_APP_URL` | Painel | URL base pública do painel e da vitrine |
| `WHATSAPP_URL` | Painel | Endereço interno do serviço Baileys (padrão: `http://127.0.0.1:4320`) |
| `WHATSAPP_TOKEN` | WhatsApp | Token compartilhado com o painel (lido automaticamente de `segredo-interno` se omitido) |
| `GEMINI_API_KEY` | Painel | Chave opcional da API Google Gemini para conferência visual de fotos (também configurável na UI) |
| `TESSDATA_PREFIX` | Painel | Diretório opcional com arquivos `.traineddata` locais para OCR offline |
| `PEGA_PUBLIC_CLICK_BASE_URL` | Painel | Domínio HTTPS opcional para links rastreáveis de cliques (`/ir/[id]`) |

> ⚠️ **Segurança:** nunca versione arquivos `.env`, `dados/`, `estado-whatsapp/`, `segredo-interno`, bancos `.db` ou certificados `.pem`/`.key`. Todas as credenciais de afiliado (Shopee AppID/Secret, Awin, Telegram, Gemini) são armazenadas localmente no diretório de dados e mascaradas na interface.

---

## API REST (`/api/v1`)

Gere um token pessoal em **Conexões → Tokens de API** (`Authorization: Bearer po_live_...`):

- `GET /api/v1/status` — Saúde do sistema e contadores operacionais
- `GET /api/v1/grupos` — Instâncias e grupos WhatsApp conectados
- `POST /api/v1/ofertas` — Parseia, aplica sua tag de afiliado e cadastra/dispara uma oferta
- `POST /api/v1/disparar` — Envia uma oferta existente para destinos específicos respeitando travas anti-ban
- `GET / POST /api/v1/cupons` — Lista ou cadastra cupons promocionais
- `POST /api/v1/bot-pedido` — Integração do bot de pedidos da comunidade

Exemplo de envio via `curl`:

```bash
curl -X POST https://seu-dominio.com/api/v1/ofertas \
  -H "Authorization: Bearer SEU_TOKEN_PO_LIVE" \
  -H "Content-Type: application/json" \
  -d '{"texto": "SSD 1TB R$ 349 https://www.amazon.com.br/dp/B0BBWH1R8H", "disparar": false}'
```

---

## Política de Segurança e Uso Responsável

- **Self-hosted e sob sua responsabilidade:** o software executa na sua própria infraestrutura com seus dados, sessões e credenciais.
- **Proteções integradas:** bloqueio de SSRF para faixas de rede privadas/loopback, validação de origem/Host, rate-limit em autenticação e bloqueio de disparos caso a URL não contenha a sua tag de afiliado.
- **Respeito a terceiros:** fontes externas vêm desabilitadas por padrão e exigem aceite explícito dos termos (`painel/TERMOS.md`).

---

## Contribuindo

Contribuições são muito bem-vindas!

1. Faça um fork do projeto e crie uma branch (`git checkout -b feat/minha-melhoria`).
2. Rode a verificação de tipos antes de abrir o PR:
   ```bash
   cd painel && npm run typecheck
   cd ../whatsapp && npm run typecheck
   ```
3. Abra um Pull Request descrevendo o problema resolvido, o comportamento esperado e como testar.

---

## Licença

Distribuído sob a licença **MIT** por **Vinícius Pimenta (`Viniciusdpimenta`)**. Veja o arquivo [LICENSE](LICENSE) para mais detalhes.
