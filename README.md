<p align="center">
  <img src="assets/dyh-icon.svg" alt="DYH — Decode Your Hub" width="88" height="88" />
</p>

<h1 align="center">DYH — Decode Your Hub</h1>

<p align="center">
  <em>Decodifique Seu Núcleo — Mapa visual de arquitetura em Rede Neural, auditoria zero-secret e exportação de contexto <code>CLAUDE.md</code> para IAs de código.</em>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/licença-MIT-blue.svg" alt="Licença MIT" /></a>
  <a href="https://nodejs.org"><img src="https://img.shields.io/badge/node-%3E%3D20.0.0-brightgreen.svg" alt="Node.js >= 20" /></a>
  <a href="https://www.typescriptlang.org"><img src="https://img.shields.io/badge/typescript-5.4+-blue.svg" alt="TypeScript" /></a>
</p>

---

## Preview

<p align="center">
  <img src="assets/preview-neural-alerta.png" alt="Rede Neural destacando trilha de dependência obsoleta e prompt de correção assistida por IA" width="100%" />
  <br />
  <em>Rede Neural destacando trilha de dependência obsoleta e prompt de correção assistida por IA</em>
</p>

<p align="center">
  <img src="assets/preview-neural.png" alt="Topologia completa de um monorepo real — n8n-io/n8n" width="100%" />
  <br />
  <em>Topologia completa de um monorepo real — <code>n8n-io/n8n</code></em>
</p>

<p align="center">
  <img src="assets/preview-radial.png" alt="Modo Radial Clássico com módulos internos expandidos" width="100%" />
  <br />
  <em>Modo Radial Clássico com módulos internos expandidos</em>
</p>

---

O **DYH (Decode Your Hub — Decodifique Seu Núcleo)** é uma ferramenta de código aberto executada 100% no seu computador (sem nuvem, sem login, sem telemetria). Ele analisa repositórios públicos ou privados, identifica os serviços externos e provedores em nuvem utilizados (bancos, autenticação, pagamentos, e-mails, IA, etc.), gera uma ficha estruturada e projeta um **mapa interativo em Rede Neural Artificial** e **Radial Clássico**.

Além da visualização humana, o DYH atua como uma **camada de contexto e proteção para IAs de programação** (Claude Code, Cursor, Copilot, etc.), gerando regras estritas (`CLAUDE.md` / `AGENTS.md`) para reaproveitamento de stack homologada e blindagem contra pacotes obsoletos.

---

## 🌟 Principais Recursos

### 1. Mapa de Arquitetura Interativo (Rede Neural & Radial Clássico)
- **Visualização em Rede Neural Artificial (Feedforward):** modo padrão que organiza o projeto em 4 colunas da esquerda para a direita (`Módulos/Pastas Internas` → `Núcleo do Projeto` → `Categorias` → `Serviços Externos`), com sinapses curvas Bézier, impulsos animados, propagação de ativação no hover/seleção, expansão inline de pacotes locais e Pan & Zoom nativo em SVG.
- **Visualização Radial Clássica:** alternável a qualquer momento no topo do mapa (preferência salva no navegador), mantendo o projeto no centro cercado pelos serviços externos com ícones oficiais (`simple-icons`) e agrupamento inteligente.
- **Regra de Ouro de Obsolescência + Correção com IA:** pacotes descontinuados pelo fornecedor (ex: `aws-sdk` v2, `@google/generative-ai`) geram alertas em vermelho que **nunca** são escondidos. Ao clicar no serviço, a Sidebar mostra o que está acontecendo, qual pacote substituir e um botão **"Copiar prompt para IA corrigir"** pronto para colar no Claude Code, Cursor ou Copilot.
- **Interface Web Completa:** analise novos repositórios públicos, privados ou pastas locais direto pelo botão **`+ Nova Análise`**, remova fichas antigas com **`Excluir`**, verifique se os serviços estão online e copie ou baixe o guia **`CLAUDE.md`** com um clique (**"Copiar Regras para IA (CLAUDE.md)"**).
- **4 Camadas Interativas:** Visão Geral (Camada 1), Foco no Serviço com variáveis `.env` e link oficial (Camada 2), Expansão de Módulos Internos em monorepos (Camada 3) e Explicação das Conexões em frase simples ao clicar em qualquer seta/sinapse (Camada 4).

### 2. Camada para IA de Programação (`CLAUDE.md`)
- Gera arquivos ultracompactos de contexto para agentes de IA sem sobrecarregar a janela de tokens.
- **Consulta Sob Demanda:** instrução rígida para a IA ler apenas o YAML individual de cada serviço (`catalog/<categoria>/<servico>.yaml`) conforme a necessidade de implementação.
- **Stack Homologada (`meu-stack.json`):** garante que a IA priorize ferramentas já validadas pelo usuário antes de propor novas bibliotecas.
- **Proteção Contra Obsolescência:** proibição estrita de sugerir dependências presentes na lista `dependenciasObsoletas` do catálogo.
- **Padronização de `.env.example`:** exige que a IA utilize a nomenclatura exata de variáveis definida no catálogo.

### 3. Privacidade, Hardening e Zero-Secret Scanning
- **Nenhum valor de variável é salvo:** o detector lê apenas os nomes das chaves em `.env.example`, `.env.sample` e `.env.template`.
- Servidor HTTP local estritamente vinculado a `127.0.0.1`, com CORS restrito apenas a origens locais e proteção contra Path Traversal, Argument Injection e SSRF.
- Credenciais (`GITHUB_TOKEN`) passadas exclusivamente via variáveis de ambiente do processo Git (nunca na linha de comando) e mascaradas em caso de erro.
- O código-fonte dos repositórios analisados nunca é instalado ou executado e é apagado imediatamente após a análise.

---

## 📋 Pré-requisitos

- **Node.js:** Versão 20.0.0 ou superior.
- **Git:** Instalado e configurado no PATH do sistema.

---

## 🚀 Instalação e Configuração

Clone o repositório e instale as dependências usando os workspaces do npm:

```bash
git clone https://github.com/engspindula-png/dyh.git
cd dyh

# Instala dependências de todos os pacotes (@dyh/core e @dyh/web)
npm install

# Compila o projeto TypeScript
npm run build
```

---

## 💻 Uso da Linha de Comando (CLI)

O executável da CLI pode ser utilizado diretamente através do pacote `@dyh/core`:

### 1. Analisar Repositório Público

Você pode analisar pastas locais ou repositórios remotos do GitHub:

```bash
# Analisando uma pasta local
node packages/core/bin/dyh.js analisar fixtures/nextjs-subscription-payments

# Analisando um repositório público remoto
node packages/core/bin/dyh.js analisar https://github.com/vercel/nextjs-subscription-payments
```

A análise gera uma ficha JSON versionada e validada por schema em `~/.dyh/fichas/<dono>__<repo>__<commit>.json`.

### 2. Analisar Repositório Privado (com `GITHUB_TOKEN`)

Para analisar repositórios privados dos quais você possui acesso, defina a variável de ambiente `GITHUB_TOKEN`:

```bash
# Linux / macOS
export GITHUB_TOKEN="ghp_seu_token_aqui"
node packages/core/bin/dyh.js analisar https://github.com/seu-usuario/seu-repo-privado

# Windows (PowerShell)
$env:GITHUB_TOKEN="ghp_seu_token_aqui"
node packages/core/bin/dyh.js analisar https://github.com/seu-usuario/seu-repo-privado
```

> **Garantia de Segurança:** o token é enviado via ambiente interno do Git (nunca na linha de comando), mascarado em qualquer mensagem de erro e nunca gravado na ficha.

### 3. Exportar Contexto e Regras de Sistema para IA (`CLAUDE.md`)

Gera o arquivo de contexto ultracompacto para agentes de IA na raiz do repositório analisado (ou copie/baixe direto pela interface web):

```bash
node packages/core/bin/dyh.js exportar-ia fixtures/nextjs-subscription-payments
```

Você também pode especificar um caminho de saída personalizado com `--saida`:

```bash
node packages/core/bin/dyh.js exportar-ia fixtures/nextjs-subscription-payments --saida ./meu-projeto/CLAUDE.md
```

### 4. Iniciar a Interface Web Completa

Para abrir o mapa visual interativo (Rede Neural & Radial Clássico) e verificar conexões:

```bash
# Inicia o backend (127.0.0.1:4173) e o frontend Vite (127.0.0.1:5173) em paralelo
npm run dev
```

Abra o seu navegador em: **`http://127.0.0.1:5173`**

---

## 📦 Catálogo de Serviços Suportados (33 Serviços)

O catálogo oficial é estruturado em arquivos YAML individuais na pasta `catalog/`, todos validados por schema Zod:

| Categoria | Serviços Catalogados |
| :--- | :--- |
| **Bancos de Dados** | Supabase, Turso (LibSQL), Neon (Postgres Serverless), MongoDB, Upstash (Redis), Cloudflare D1 |
| **Backend / BaaS** | Convex, Firebase, Appwrite, PocketBase |
| **Inteligência Artificial** | Anthropic (Claude), OpenAI, Google Gemini, OpenRouter, Vercel AI SDK, Hugging Face, Together AI |
| **E-mail Transacional** | Resend, SendGrid, Postmark, Mailgun, Amazon SES, SMTP Genérico |
| **Hospedagem & Edge** | Vercel, Netlify, Cloudflare Pages |
| **Autenticação** | Auth0, Clerk |
| **Pagamentos** | Stripe, Mercado Pago, PayPal |
| **Armazenamento de Arquivos** | Amazon S3, Cloudflare R2 |

Para validar todos os arquivos do catálogo automaticamente:

```bash
npm run test:catalogo
```

---

## 🧪 Estrutura do Monorepo

```text
dyh/
├── assets/                 # Ícone oficial SVG (dyh-icon.svg)
├── catalog/                # Catálogo oficial em YAML (33 serviços em 8 categorias)
├── schemas/                # Schemas de validação Zod (ficha, catálogo, estado)
├── packages/
│   ├── core/               # @dyh/core — análise, catálogo, hardening, CLI e API local
│   └── web/                # @dyh/web — interface SPA React + Vite (Rede Neural & Radial)
├── fixtures/               # Gabaritos e repositórios de teste
├── scripts/                # Scripts de teste automatizado e pipeline de validação
├── LICENSE                 # Licença MIT
└── README.md               # Esta documentação
```

---

## 🛡️ Licença

Este projeto é distribuído sob a licença **MIT**. Consulte o arquivo [LICENSE](LICENSE) para obter mais informações.
