# Especificação — Painel dos 3 degraus de CI/CD (amostra do Plano da Frente de Infra)

Versão 0.1 — 12/12/2026. Autor: Matheus Agra (aspirante a Tech Lead, frente Infraestrutura e Nuvem, CITi).

Este documento é a especificação completa para construir, de uma vez, a amostra do Plano da Frente. Leia tudo antes de começar. Quando algo não estiver definido aqui, escolha a opção **mais simples** e registre a escolha em `docs/decisoes.md`.

---

## 0. Resumo em uma frase

Um painel em Grafana que mostra, para cada projeto do CITi, se ele cumpre os **3 degraus de CI/CD** do padrão da frente de Infra, alimentado por um pequeno coletor que lê a API do GitHub e grava o resultado num Postgres.

---

## 1. Contexto do produto

### 1.1 O CITi e o problema
- O CITi é uma empresa júnior de tecnologia (UFPE) que entrega projetos de software para clientes.
- Hoje, o deploy de muitos projetos depende de uma pessoa e de passos manuais. Ninguém sabe, olhando de fora, quais projetos têm CI, quais fazem deploy automático e quais estão prontos para produção.
- O Plano da Frente de Infra propõe um **padrão mínimo** para todo projeto. A amostra é a ferramenta que **mede** se o padrão está sendo cumprido.

### 1.2 Os 3 degraus (o padrão que o painel mede)
1. **Degrau 1 — PR com CI verde.** Todo pull request roda lint, testes e build no GitHub Actions, e a branch principal é protegida: nada entra sem CI verde.
2. **Degrau 2 — Deploy automático em stage.** Depois do merge na branch principal, o GitHub Actions roda os testes e, só se passarem, dispara o deploy no ambiente de stage (homologação). No CITi, o stage roda numa VPS com **Coolify**, acionado por um *deploy webhook*. O workflow registra um **GitHub Deployment** com environment `stage`.
3. **Degrau 3 — Produção reproduzível.** A produção fica na conta do cliente. O deploy de produção é feito por um workflow manual (botão `workflow_dispatch`) com environment `production`, **ou** existe um guia de deploy versionado no repositório (`docs/deploy-producao.md`).

### 1.3 Quem usa
- **Tech Leads**: acompanham os projetos em que estão e cobram o padrão tecnicamente.
- **Head de Tech**: visão geral da subárea.
- **Tech Lead da frente de Infra** (dono do painel): mantém as regras.
- Cliente **não** usa.

### 1.4 Princípios
- **Simples e barato.** Roda na mesma VPS dos stages (Hostinger KVM 4, 16 GB, já ~60–70% ocupada). Orçamento de memória do painel inteiro: **até ~1 GB**.
- **Somente leitura no GitHub.** O painel nunca escreve em repositório nenhum.
- **Explicável.** Cada célula "não cumpre" mostra o **motivo** em texto simples.
- **Configuração como código.** Data sources e dashboards do Grafana são provisionados por arquivos versionados, nada criado à mão na interface.
- **O próprio repositório cumpre os 3 degraus** (ver seção 9).

---

## 2. Escopo

### 2.1 Dentro
- Coletor que descobre os repositórios, avalia os 3 degraus e grava o resultado.
- Banco Postgres com o estado atual e o histórico.
- Grafana provisionado com o dashboard.
- **Modo demonstração** com dados fictícios (para a apresentação, sem depender de acesso à organização).
- Repositórios de exemplo (templates de workflow) que mostram o que é "cumprir" cada degrau.
- Documentação em português: README, decisões, runbook de deploy no Coolify.

### 2.2 Fora (não fazer)
- Observabilidade de sistemas (Prometheus, Loki, métricas das aplicações). Fica para uma fase futura.
- Integração com o DocuData (sistema de gestão dos PMs).
- Qualquer escrita no GitHub (abrir issue, comentar, mudar configuração).
- Login social, multi-tenant, permissões finas no Grafana além de admin e viewer.
- Kubernetes, Terraform, filas, microserviços.

---

## 3. Arquitetura

```
GitHub API  ──(leitura, token read-only)──►  Coletor (Node/TS, roda a cada 15 min)
                                                    │
                                                    ▼
                                             Postgres (scorecard)
                                                    │
                                                    ▼
                                         Grafana OSS (dashboard provisionado)
                                                    │
                                                    ▼
                                           Tech Leads / Head (navegador)
```

- Três containers: `collector`, `postgres`, `grafana`, num `docker-compose.yml`.
- Em produção do CITi, os três rodam como um "Docker Compose resource" no Coolify.
- Decisão registrada: usar **coletor próprio + Postgres** em vez de só o plugin GitHub data source do Grafana, porque o plugin não expõe proteção de branch nem a leitura do conteúdo dos workflows, que são necessários para avaliar os degraus. O plugin pode ser adicionado depois para painéis extras (ex.: PRs abertos).

---

## 4. Stack

| Parte | Escolha | Observação |
|---|---|---|
| Coletor | Node.js 20 LTS + TypeScript | Mesmo ecossistema dos boilerplates do CITi (Node + Next) |
| Cliente GitHub | `@octokit/rest` (+ `@octokit/plugin-throttling` e `@octokit/plugin-retry`) | Respeitar rate limit |
| Leitura de YAML | `yaml` | Para ler os arquivos de workflow |
| Validação de config | `zod` | Falhar cedo se faltar variável |
| Banco | Postgres 16 | Cliente `pg`; migrações em SQL puro numeradas |
| Agendamento | loop interno com intervalo configurável (padrão 15 min) | Sem cron externo |
| Testes | `vitest` | Testes unitários das regras com fixtures |
| Lint/format | ESLint + Prettier | |
| Painel | Grafana OSS (última estável; **fixar a tag** no compose) | Provisionamento por arquivos |
| Container | Dockerfile multi-stage, imagem final `node:20-alpine`, usuário não-root | |
| CI/CD do próprio repo | GitHub Actions | Ver seção 9 |

---

## 5. Configuração (variáveis de ambiente)

Todas documentadas em `.env.example` (sem valores reais).

| Variável | Obrigatória | Exemplo | Uso |
|---|---|---|---|
| `MODE` | sim | `github` ou `demo` | `demo` gera dados fictícios e não chama o GitHub |
| `GITHUB_TOKEN` | se `MODE=github` | — | Token **fine-grained, somente leitura**: Contents, Metadata, Actions, Deployments, Administration (read) |
| `GITHUB_ORG` | se `MODE=github` | `CITi-UFPE` | Organização a varrer |
| `REPO_TOPIC` | não | `citi-projeto` | Só avalia repositórios com esse topic. Se vazio, usa `REPO_ALLOWLIST` |
| `REPO_ALLOWLIST` | não | `org/repo1,org/repo2` | Lista explícita (útil para o piloto) |
| `STAGE_ENV_NAMES` | não | `stage,staging,homologacao` | Nomes aceitos de environment de stage |
| `PROD_ENV_NAMES` | não | `production,producao` | Nomes aceitos de environment de produção |
| `STALE_DAYS` | não | `30` | Deploy de stage mais antigo que isso = "parcial" |
| `INTERVAL_MINUTES` | não | `15` | Frequência da coleta |
| `HEALTHCHECK_ENABLED` | não | `true` | Faz GET em `<environment_url>/health` do último deploy de stage |
| `DATABASE_URL` | sim | `postgres://...` | |
| `GF_SECURITY_ADMIN_PASSWORD` | sim | — | Senha do admin do Grafana |

---

## 6. Regras de negócio (o coração do projeto)

Cada degrau recebe um **status** e um **motivo** (texto curto em português, pensado para um Builder iniciante entender).

Status possíveis:
- `CUMPRE` (verde)
- `PARCIAL` (amarelo)
- `NAO_CUMPRE` (vermelho)
- `SEM_DADOS` (cinza) — quando faltou permissão ou a API falhou. **Nunca** tratar falta de permissão como "não cumpre".

### 6.1 Descoberta de repositórios
- Lista os repositórios da organização com o topic `REPO_TOPIC` (ou a `REPO_ALLOWLIST`).
- Ignora repositórios arquivados.
- A branch avaliada é a **branch padrão** do repositório.

### 6.2 Degrau 1 — PR com CI verde

Checagens:
- **D1.a Existe workflow de CI em PR:** algum arquivo em `.github/workflows/*.yml|yaml` tem gatilho `pull_request` (ou `pull_request_target`) cobrindo a branch padrão.
- **D1.b Branch protegida exigindo checks:** a branch padrão tem proteção clássica com *required status checks* **ou** um ruleset ativo com a regra `required_status_checks`. Consultar os dois (`GET /repos/{o}/{r}/branches/{b}/protection` e `GET /repos/{o}/{r}/rules/branches/{b}`). Se der 403/404 por permissão nos dois, D1.b = desconhecido.
- **D1.c CI saudável:** entre as últimas 20 execuções desse workflow em PRs, pelo menos 1 concluída com sucesso nos últimos `STALE_DAYS` dias.

Resultado:
- `CUMPRE`: D1.a e D1.b e D1.c.
- `PARCIAL`: D1.a verdadeiro, mas D1.b falso/desconhecido **ou** D1.c falso. Motivo diz qual falta (ex.: "Tem CI, mas a main não está protegida: dá para fazer merge com CI vermelho").
- `NAO_CUMPRE`: D1.a falso. Motivo: "Nenhum workflow roda em pull request".
- `SEM_DADOS`: não foi possível ler os workflows.

### 6.3 Degrau 2 — Deploy automático em stage

Checagens:
- **D2.a Workflow de deploy no merge:** algum workflow tem gatilho `push` na branch padrão **e** contém um passo de deploy reconhecível: referência a `COOLIFY` (ex.: secret `COOLIFY_WEBHOOK`/`COOLIFY_TOKEN`), `railway`, ou um job/step cujo nome contenha `deploy`.
- **D2.b Deploy só depois dos testes:** no mesmo workflow, o job de deploy tem `needs:` apontando para um job de teste/build, **ou** os testes estão em steps anteriores no mesmo job. Heurística simples e documentada.
- **D2.c Registro de deploy em stage:** existe GitHub Deployment com environment em `STAGE_ENV_NAMES`, cujo status mais recente é `success`, criado nos últimos `STALE_DAYS` dias.
- **D2.d (opcional) Stage vivo:** se `HEALTHCHECK_ENABLED` e o último deployment de stage tem `environment_url`, faz `GET <url>/health` com timeout de 5 s. Resultado informativo; **não muda o status do degrau**, aparece numa coluna separada "Stage no ar?".

Resultado:
- `CUMPRE`: D2.a e D2.b e D2.c.
- `PARCIAL`: D2.a verdadeiro e falta D2.b ou D2.c (ex.: "Faz deploy no merge, mas sem esperar os testes", "Último deploy em stage tem mais de 30 dias").
- `NAO_CUMPRE`: D2.a falso. Motivo: "Nenhum deploy automático depois do merge".
- `SEM_DADOS`: falha de leitura.

### 6.4 Degrau 3 — Produção reproduzível

Checagens:
- **D3.a Workflow manual de produção:** algum workflow tem gatilho `workflow_dispatch` e usa `environment:` com nome em `PROD_ENV_NAMES`.
- **D3.b Guia de deploy versionado:** existe `docs/deploy-producao.md` (aceitar também `DEPLOY.md` na raiz) com pelo menos 300 caracteres.
- **D3.c Health check e volta:** o guia ou o workflow menciona `health` **e** `rollback` (ou "reverter"/"versão anterior"). Heurística de texto.

Resultado:
- `CUMPRE`: (D3.a ou D3.b) e D3.c.
- `PARCIAL`: D3.a ou D3.b, sem D3.c. Motivo: "Tem caminho de deploy, mas não explica como conferir e como voltar".
- `NAO_CUMPRE`: nem D3.a nem D3.b. Motivo: "Deploy de produção não está documentado nem automatizado".
- `SEM_DADOS`: falha de leitura.

### 6.5 Nível do projeto
- `nivel_padrao` = quantidade de degraus consecutivos com `CUMPRE`, começando do 1 (0 a 3). Ex.: D1 cumpre, D2 parcial, D3 cumpre → nível 1.

### 6.6 Histórico
- A cada coleta, grava um snapshot por repositório (para o gráfico de evolução).
- Retenção: 180 dias (apagar mais antigos na própria coleta).

---

## 7. Modelo de dados (Postgres)

```sql
-- 001_init.sql
create table repos (
  id            bigint primary key,          -- id do GitHub
  full_name     text not null unique,
  default_branch text not null,
  html_url      text not null,
  archived      boolean not null default false,
  last_seen_at  timestamptz not null
);

create table checks_current (
  repo_id       bigint primary key references repos(id),
  d1_status     text not null, d1_reason text not null,
  d2_status     text not null, d2_reason text not null,
  d3_status     text not null, d3_reason text not null,
  stage_up      boolean,                      -- null = não verificado
  stage_url     text,
  nivel_padrao  smallint not null,
  evaluated_at  timestamptz not null
);

create table checks_history (
  id            bigserial primary key,
  repo_id       bigint not null references repos(id),
  d1_status text not null, d2_status text not null, d3_status text not null,
  nivel_padrao  smallint not null,
  evaluated_at  timestamptz not null
);
create index on checks_history (evaluated_at);

create table collector_runs (
  id            bigserial primary key,
  started_at    timestamptz not null,
  finished_at   timestamptz,
  repos_count   int,
  ok            boolean,
  error         text,
  rate_limit_remaining int
);
```

- Criar um usuário de banco **somente leitura** para o Grafana (`grafana_reader`) com `SELECT` nas tabelas.

---

## 8. Dashboard (Grafana)

Provisionar em `grafana/provisioning/` (data source Postgres com o usuário somente leitura) e `grafana/dashboards/padrao-infra.json`.

Título: **"Padrão de Infra — 3 degraus de CI/CD"**. Idioma da interface do painel: português.

Painéis, de cima para baixo:
1. **Cabeçalho (texto):** uma linha explicando os 3 degraus e um link para o padrão.
2. **Stats (4 cards):** % de projetos que cumprem D1; % D2; % D3; nº de projetos avaliados.
3. **Tabela principal:** uma linha por projeto. Colunas: Projeto (link para o GitHub), Degrau 1, Degrau 2, Degrau 3 (células coloridas pelo status, com o **motivo no tooltip** ou numa coluna "O que falta"), Nível (0–3), Stage no ar?, Avaliado em. Ordenar por nível crescente (quem precisa de ajuda aparece primeiro).
4. **Evolução (time series):** % de projetos em cada nível ao longo do tempo (a partir de `checks_history`).
5. **Saúde do coletor (pequeno):** última coleta, ok/erro, rate limit restante.

Variáveis do dashboard: filtro por repositório (multi-select).

Acesso: admin com senha via env; habilitar usuário viewer simples. Sem acesso anônimo por padrão (configurável).

---

## 9. O repositório da amostra também cumpre os 3 degraus (dogfooding)

- **Degrau 1:** `.github/workflows/ci.yml` em `pull_request`: install, lint, typecheck, `vitest run`, build da imagem Docker. README explica como proteger a `main` exigindo esse check.
- **Degrau 2:** `.github/workflows/deploy-stage.yml` em `push` na `main`: job `test` → job `deploy` com `needs: test`, que chama o deploy webhook do Coolify (`curl --fail -X POST "$COOLIFY_WEBHOOK" -H "Authorization: Bearer $COOLIFY_TOKEN"`, ambos como secrets) e cria um GitHub Deployment com environment `stage` (usar a API ou uma action conhecida). Se os secrets não existirem, o job pula com aviso, sem falhar.
- **Degrau 3:** `docs/deploy-producao.md` com: pré-requisitos, passo a passo, como conferir o health check, como voltar à versão anterior. E `.github/workflows/deploy-production.yml` com `workflow_dispatch` e `environment: production`.

Resultado esperado: quando o painel avalia o próprio repositório, ele aparece **nível 3**.

---

## 10. Modo demonstração

- `MODE=demo` não chama o GitHub. Gera 8 projetos fictícios com nomes neutros (ex.: `projeto-agenda`, `projeto-recibos`, `projeto-portal`…) cobrindo todos os casos: nível 0, 1, 2 e 3, um com `SEM_DADOS`, um com stage fora do ar.
- Gera 60 dias de histórico mostrando uma melhora gradual (para o gráfico de evolução contar uma história: "o padrão sendo adotado").
- Os motivos fictícios usam os mesmos textos das regras reais.
- Deve ser possível alternar entre demo e github só mudando `MODE` e reiniciando.

---

## 11. Repositórios de exemplo

Pasta `examples/` com três workflows prontos para copiar, comentados em português:
- `examples/degrau-1-ci.yml`
- `examples/degrau-2-deploy-stage-coolify.yml`
- `examples/degrau-3-deploy-producao.yml`
- `examples/deploy-producao.md` (modelo do guia)

Esses arquivos são, na prática, o **template do padrão** que o CITi pode adotar.

---

## 12. Requisitos não funcionais

- **Memória:** coletor ≤ 150 MB; Grafana ≤ 512 MB; Postgres ≤ 256 MB. Definir `mem_limit` no compose.
- **Rate limit do GitHub:** usar throttling; usar ETag/`If-None-Match` quando possível; registrar `rate_limit_remaining` em `collector_runs`. Com ~30 repositórios, uma coleta deve gastar bem menos de 1.000 requisições.
- **Resiliência:** erro em um repositório não derruba a coleta dos outros (vira `SEM_DADOS` com motivo).
- **Segurança:** token só de leitura; nenhum segredo em código, log ou no banco; logs sem conteúdo de arquivos; container não-root; Postgres não exposto para fora da rede do compose.
- **Logs:** JSON em stdout (`level`, `msg`, `repo`, `durationMs`).
- **Tempo de subida:** `docker compose up` com `MODE=demo` deve mostrar o painel com dados em menos de 2 minutos.

---

## 13. Estrutura de pastas

```
painel-3-degraus/
├── collector/
│   ├── src/
│   │   ├── index.ts            # loop de coleta
│   │   ├── config.ts           # zod
│   │   ├── github/             # cliente e chamadas
│   │   ├── rules/
│   │   │   ├── degrau1.ts
│   │   │   ├── degrau2.ts
│   │   │   ├── degrau3.ts
│   │   │   └── workflow-parser.ts
│   │   ├── demo/seed.ts
│   │   └── db/                 # pg + migrações
│   ├── test/                   # fixtures de workflows reais e falsos
│   ├── Dockerfile
│   └── package.json
├── db/migrations/001_init.sql
├── grafana/
│   ├── provisioning/datasources/postgres.yml
│   ├── provisioning/dashboards/dashboards.yml
│   └── dashboards/padrao-infra.json
├── examples/                   # template do padrão (seção 11)
├── docs/
│   ├── decisoes.md             # ADRs curtos
│   ├── deploy-producao.md      # degrau 3 do próprio repo
│   └── runbook-coolify.md      # como subir no Coolify
├── .github/workflows/          # seção 9
├── docker-compose.yml
├── .env.example
└── README.md
```

---

## 14. Testes obrigatórios

- Regras dos 3 degraus com fixtures (YAML de workflow + respostas falsas da API) cobrindo **todo** status de cada degrau, inclusive `SEM_DADOS` por 403.
- Parser de workflow: gatilhos `pull_request`, `push` com e sem filtro de branch, `workflow_dispatch`, `needs:` em string e em lista.
- Cálculo do nível (0–3).
- Seed do modo demo gera todos os casos.

---

## 15. Documentação obrigatória (em português simples)

- **README.md:** o que é, por que existe (problema do CITi), os 3 degraus, como rodar em demo (3 comandos), como apontar para a organização, como ler o painel, limitações conhecidas.
- **docs/decisoes.md:** ADRs curtos (contexto, decisão, alternativas, consequências) para: coletor próprio × só plugin; Postgres × SQLite; heurísticas do degrau 2 e 3; `SEM_DADOS` em vez de "não cumpre".
- **docs/runbook-coolify.md:** passo a passo para subir no Coolify como Docker Compose, configurar variáveis, conferir que funcionou, atualizar e remover.

---

## 16. Critérios de aceite

1. `docker compose up` com `MODE=demo` sobe tudo e o painel mostra os 8 projetos fictícios, os 4 stats e o gráfico de evolução.
2. Com `MODE=github` e um token válido, avalia pelo menos 3 repositórios reais (um de cada nível) com motivos corretos.
3. Todos os testes passam no CI do próprio repositório.
4. O próprio repositório aparece nível 3 quando avaliado.
5. Nenhum segredo commitado; `.env.example` completo.
6. Consumo de memória dentro dos limites da seção 12.

---

## 17. Ordem sugerida de construção

1. Estrutura, compose, Postgres e migração.
2. Grafana provisionado lendo uma tabela com dados fixos (provar o caminho ponta a ponta).
3. Modo demo (seed) → painel completo funcionando.
4. Parser de workflow + regras + testes.
5. Cliente GitHub real + coleta.
6. Workflows do próprio repositório (dogfooding) + exemplos.
7. Documentação.

Se o tempo acabar, **parar depois do passo 3** ainda gera uma amostra apresentável; os passos 4 e 5 transformam a demonstração em ferramenta real.
