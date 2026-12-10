# devops-delivery-pipeline

Projeto da disciplina **Integração DevOps** (Engenharia de Software, CEUB, Prof. Danilo Silva).

Uma aplicação Node.js simples (calculadora) usada como base para praticar um fluxo DevOps completo: versionamento no Git, testes automatizados, integração contínua (CI), conteinerização com Docker, orquestração com Docker Compose e entrega contínua (CD) com publicação de imagens versionadas e rollback.

## Equipe

| Integrante         | Função |
|---|---|
| Davi Alves Martins | Desenvolvedor|

## Tecnologias

- Node.js 20 e JavaScript (CommonJS)
- Jest (testes automatizados)
- GitHub Actions (CI e CD)
- Docker e Docker Compose
- PostgreSQL 16
- GitHub Container Registry (GHCR)

## Estrutura do repositório

```
.
├── .github/workflows/
│   ├── ci.yml           
│   ├── cd.yml           
│   └── rollback.yml
|   ├── devsecops.yml     
├── docs/
│   └── rollback.md
├── observabilidade/ 
│   ├── prometheus.yml
│   ├── promtail.yml
│   └── grafana/      
├── src/
│   ├── calculadora.js    
│   └── server.js
|   ├── metrics.js         
├── tests/
│   └── calculadora.test.js
├── .dockerignore
├── .env.example          
├── .gitignore
├── Dockerfile
├── docker-compose.yml
├── package.json
└── package-lock.json
```

## A aplicação

A lógica fica em `src/calculadora.js`, que exporta duas funções: `soma(a, b)` e `subtrai(a, b)`.

Na A2, o `src/server.js` expõe essa lógica em uma página web e em uma API HTTP, sem dependências externas:

| Rota | Descrição |
|---|---|
| `GET /` | Página com a interface da calculadora |
| `GET /health` | Retorna `{"status":"ok","banco":true/false}`; verifica se o PostgreSQL está acessível |
| `GET /api/operacoes` | Lista as operações disponíveis |
| `GET /api/calcular?op=soma&a=2&b=3` | Executa a operação e retorna `{"resultado":5}` |

## Fase 1 (A1): Integração Contínua

- **Testes:** `tests/calculadora.test.js` (Jest) cobre `soma` e `subtrai`.
- **Pipeline de CI:** `.github/workflows/ci.yml` roda a cada `push` e a cada `pull request` na branch `main`. As etapas são: baixar o código, configurar o Node.js 20 (com cache do npm), instalar dependências com `npm ci` e executar `npm test`.
- **Repositório:** o `node_modules` e o `.env` ficam fora do Git (`.gitignore`).
- **Estratégia de ramificação:** [Pull Request]
- **Padrão de commits:** [´feat:´]

## Fase 2 (A2): IaC e Entrega Contínua

### Dockerfile

O `Dockerfile` usa **multi-stage build**: o primeiro estágio instala só as dependências de produção (`npm ci --omit=dev`) e o estágio final copia apenas o necessário (`node_modules`, `package*.json` e `src`). A imagem fica menor e roda com o usuário não-root `node`. O `.dockerignore` evita copiar `node_modules`, `.git`, `.env` e testes para dentro da imagem.

### Orquestração local (Docker Compose)

O `docker-compose.yml` sobe dois serviços:

- **app:** a aplicação Node.js, exposta na porta 3000.
- **db:** PostgreSQL 16, com volume `dbdata` e `healthcheck` (`pg_isready`).

O serviço `app` só inicia depois que o banco está saudável (`depends_on` com `condition: service_healthy`). As credenciais vêm de variáveis de ambiente (`DB_USER`, `DB_PASSWORD`, `DB_NAME`), nunca escritas no código.

### Pipeline de CD

O arquivo `.github/workflows/cd.yml` dispara quando uma tag no formato `v*.*.*` é criada.

```mermaid
flowchart LR
    A[Tag vX.Y.Z] --> B[test<br/>npm ci + npm test]
    B --> C[publish<br/>build + push GHCR]
    C --> D[deploy-homologacao<br/>docker compose + curl]
```

1. **test:** instala as dependências e roda os testes. Se falhar, nada é publicado.
2. **publish:** constrói a imagem e publica no GitHub Container Registry (`ghcr.io/davi-alves-martins/devops-delivery-pipeline`), com as tags semânticas `X.Y.Z` e `X.Y`.
3. **deploy-homologacao:** ambiente de homologação simulado. Gera o `.env` a partir dos secrets, sobe o `docker compose` e valida a aplicação com `curl` (com novas tentativas enquanto o app inicia). Se algo falhar, uma etapa de diagnóstico mostra o estado dos containers e o log do app.

### Gestão de segredos

Os valores sensíveis ficam em **Settings → Secrets and variables → Actions**:

| Secret | Uso |
|---|---|
| `DB_USER` | Usuário do PostgreSQL |
| `DB_PASSWORD` | Senha do PostgreSQL |
| `DB_NAME` | Nome do banco |

No repositório existe apenas o `.env.example`, com valores fictícios. O `.env` real está no `.gitignore`.

### Versionamento semântico e rollback

As imagens e releases seguem o formato `MAJOR.MINOR.PATCH`, e cada versão fica guardada no GHCR. O workflow `.github/workflows/rollback.yml` (execução manual em **Actions → Rollback → Run workflow**) recebe uma versão, baixa a imagem correspondente e sobe o container para validar o retorno. A simulação está documentada em [`docs/rollback.md`](docs/rollback.md).

Resultado da simulação: [As versões v1.0.0 - v1.0.2 vieram com erros devido a falta de servidor. Mas a versão v1.0.3 está rodando perfeitamente.]

## Como executar

### Pré-requisitos

- Node.js 20 ou superior
- Docker e Docker Compose (apenas para a execução em containers)

### Testes

```bash
npm ci
npm test
```

### Aplicação sem Docker

```bash
npm ci
npm start
```

Acesse http://localhost:3000. Sem o PostgreSQL rodando, a página mostra "Banco de dados: indisponível", o que é esperado.

### Aplicação com Docker Compose (app + banco)

```bash
cp .env.example .env
# edite o .env e defina uma senha em DB_PASSWORD
docker compose up --build
```

Acesse http://localhost:3000. Para encerrar: `docker compose down`.

### Publicar uma nova versão

```bash
git tag v1.0.0
git push origin v1.0.0
```

Também é possível criar a versão em **Releases → Draft a new release**. A criação da tag dispara o pipeline de CD.

## Análise de riscos e post-mortem simplificado

Durante a A2, as primeiras versões (`v1.0.0` a `v1.0.3`) tiveram o deploy reprovado. Esse histórico foi mantido como evidência.

| # | Problema | Causa | Solução |
|---|---|---|---|
| 1 | Container do banco `unhealthy` | Secrets ausentes ou com valor vazio, e o PostgreSQL não inicia sem senha | Cadastro correto dos secrets `DB_USER`, `DB_PASSWORD` e `DB_NAME` |
| 2 | `curl: Couldn't connect to server` | A aplicação original era apenas um módulo de funções, sem servidor web e sem script `start` | Criação do `src/server.js` e do script `start` no `package.json` |
| 3 | Edições do `cd.yml` sem efeito | Tags criadas em commits anteriores às correções (o workflow usado é o do commit da tag) | Criação de novas tags já apontando para o commit corrigido |
| 4 | `curl: Connection reset by peer` | O `curl` tentou antes de o Node terminar de iniciar, e `--retry-connrefused` não cobre esse erro | Uso de `--retry-all-errors` com várias tentativas |
| 5 | Build da imagem falhou com `"/app/node_modules": not found` | Na imagem Node 24, o `npm ci --omit=dev` não cria `node_modules` quando o projeto não tem dependências de produção | `mkdir -p node_modules` no estágio de dependências |
| 6 | Trivy reprovou a imagem (CVEs do `node-tar`) | O npm embutido na imagem base carregava uma biblioteca vulnerável | Remoção do npm da imagem final, `apk upgrade` e início do app direto com `node` (o pipeline barrou a imagem antes da publicação) |

### Riscos e limitações conhecidos

- **Banco de dados:** a aplicação apenas verifica se o PostgreSQL está acessível. Ainda não grava nem lê dados dele.
- **Deploy simulado:** a homologação roda dentro do runner do GitHub, e não em um servidor persistente.
- **Segredos:** a segurança depende de manter os secrets restritos e de nunca versionar o `.env`.

## Fase 3 (A3): DevSecOps e Observabilidade

### Arquitetura da solução

```mermaid
flowchart LR
    U[Usuário] --> APP[app Node.js :3000]
    APP --> DB[(PostgreSQL)]
    PROM[Prometheus :9090] -- coleta /metrics --> APP
    PT[Promtail] -- logs dos containers --> LOKI[Loki :3100]
    PROM --> G[Grafana :3001]
    LOKI --> G
```

A aplicação expõe métricas em `GET /metrics` (formato Prometheus) e escreve logs estruturados em JSON na saída padrão. O Prometheus coleta as métricas a cada 5 segundos, o Promtail envia os logs dos containers ao Loki, e o Grafana exibe tudo em um dashboard provisionado automaticamente.

### Pipeline DevSecOps

```mermaid
flowchart LR
    C[Commit / Tag vX.Y.Z] --> T[Testes Jest]
    C --> S1[SAST: CodeQL]
    C --> S2[Dependências: npm audit + Trivy]
    C --> S3[Imagem: Trivy]
    T --> P[Build e publicação no GHCR]
    S1 --> P
    S2 --> P
    S3 --> P
    P --> D[Deploy de homologação]
    D --> G[Dashboard no Grafana]
```

| Etapa | Ferramenta | O que verifica |
|---|---|---|
| SAST | CodeQL | Vulnerabilidades no código-fonte |
| Dependências | `npm audit` e Trivy | Bibliotecas vulneráveis, segredos expostos e configurações inseguras do Dockerfile |
| Imagem | Trivy | Vulnerabilidades HIGH e CRITICAL no sistema base e nas bibliotecas da imagem |

O workflow `devsecops.yml` roda a cada push e pull request na `main` e é reutilizado pelo `cd.yml`. Se qualquer etapa de segurança falhar, a imagem **não é publicada**.

### Dashboard (Grafana)

| Indicador | Métrica |
|---|---|
| Latência (p95) | `http_request_duration_seconds` |
| Taxa de erros | `http_requests_total` com `status=~"5.."` |
| Tráfego | `http_requests_total` |
| Consumo de recursos | `process_cpu_seconds_total` e `process_resident_memory_bytes` |
| Logs | Loki (`{service="app"}`) |

Rotas para gerar dados de teste: `/api/lento` (latência alta) e `/api/falha` (erro 500).

### Execução local

```bash
cp .env.example .env
docker compose up --build -d
```

| Serviço | Endereço |
|---|---|
| Aplicação | http://localhost:3000 |
| Grafana | http://localhost:3001 (usuário `admin`, senha `admin`) |
| Prometheus | http://localhost:9090 |

Para gerar tráfego e ver o dashboard reagir:

```bash
for i in $(seq 1 60); do
  curl -s "http://localhost:3000/api/calcular?op=soma&a=2&b=3" > /dev/null
  curl -s http://localhost:3000/api/lento > /dev/null
  curl -s http://localhost:3000/api/falha > /dev/null
  sleep 0.5
done
```

### Riscos adicionais e lições aprendidas

- **Cadeia de suprimentos:** em março de 2026 o Trivy e o `trivy-action` foram comprometidos (tags adulteradas). O pipeline usa as versões indicadas como seguras no aviso oficial (`trivy-action` v0.35.0 e Trivy v0.69.3). Como melhoria, fixar as actions por hash de commit.
- **Imagem base:** o Node 20 chegou ao fim de vida, e a imagem foi atualizada para o Node 24. O npm foi removido da imagem final, pois só o Node é necessário para executar o app.
- **Credenciais do Grafana:** o padrão `admin/admin` serve apenas para o laboratório. Em produção, defina `GRAFANA_PASSWORD` como secret.
- **Observabilidade:** o dashboard cobre latência, erros, tráfego e recursos, mas não há alertas configurados.
- **Banco de dados:** a aplicação apenas verifica se o PostgreSQL está acessível. Ainda não grava nem lê dados dele.

### Evidências

Versão final que passou em todo o pipeline: [PREENCHER: ex. v1.1.0]. Os prints da execução do DevSecOps, do CD e do dashboard estão em [PREENCHER: pasta `docs/` ou link].
