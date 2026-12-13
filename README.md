# Painel dos três degraus de CI/CD

[![CI](https://github.com/MatheusAgra/grafana-amostra/actions/workflows/ci.yml/badge.svg)](https://github.com/MatheusAgra/grafana-amostra/actions/workflows/ci.yml)

Esta é a amostra do Plano da Frente de Infraestrutura e Nuvem de **Matheus Agra** para o PFTL 2026, Processo de Formação de Tech Leads do CITi, empresa júnior do CIn/UFPE.

[Anexo 1 · Do kickoff ao repasse: o caminho de deploy do CITi](https://docs.google.com/document/d/14fjMIpMn_5NRrgXENpWbfMhxLKh0KIt4Yel9bT57JUo/edit)<br>
[Anexo 2 · Painel dos três degraus de CI/CD](https://docs.google.com/document/d/1l_7mbkxHtQUwik25IK3hdoh113RHKMpsS3yqF3k2LWs/edit)

> [!NOTE]
> Por enquanto, o painel roda **somente em demonstração**, com projetos e números fictícios. A conexão com o CITi-UFPE já está implementada e aguarda a aprovação da credencial de leitura (token) pela organização.

[Rodar a demonstração em três comandos](#rodar-a-demonstração) · [Como ler o painel](#como-ler-o-painel) · [Conectar uma organização](#conectar-uma-organização)

## Por que existe

**Quais projetos ainda dependem de uma pessoa para publicar uma versão?**

O painel automatiza a parte do guia que o GitHub consegue mostrar. Ele indica o que falta em cada projeto e acompanha a evolução da integração e da entrega contínuas (CI/CD). Uma pessoa ainda precisa seguir o guia para conferir tarefas como restaurar um backup ou retirar acessos.

1. **PR com CI verde e branch protegida.** A proposta de alteração (pull request ou PR) passa por verificações automáticas e a linha principal de desenvolvimento (branch) exige aprovação dessas verificações.
2. **Deploy automático em stage.** Após os testes, a nova versão é publicada no ambiente de homologação (stage) e o GitHub guarda um registro da publicação (deployment).
3. **Produção reproduzível.** Uma rotina de automação (workflow) acionada manualmente ou um guia explica como publicar, verificar se a aplicação responde (health check) e voltar à versão anterior (rollback).

O **nível de 0 a 3** conta os degraus cumpridos em sequência desde o primeiro. Se o projeto cumpre o primeiro e o terceiro, mas o segundo está parcial, fica no nível 1.

## Como funciona

```mermaid
flowchart LR
    A["GitHub (só leitura)"] --> B["Coletor Node.js / TypeScript"]
    B --> C["Postgres"]
    C --> D["Grafana (usuário só de leitura)"]
    D --> E["Tela CITi Infra"]
```

O plugin do GitHub para Grafana não lê a proteção da branch nem o conteúdo dos workflows. Por isso fiz um coletor próprio em Node.js 20, que consulta essas informações e aplica as regras do guia. Escolhi Postgres 16 em vez de SQLite porque o Grafana já oferece suporte ao Postgres e pode consultar o histórico com um usuário restrito à leitura.

## Rodar a demonstração

A demonstração gera os dados localmente, sem consultar o GitHub. Com Docker Compose, um terminal compatível com POSIX e OpenSSL instalados, execute na raiz de uma cópia nova do repositório.

```sh
sh setup.sh
docker compose up -d --build
grep '^VIEWER_PASSWORD=' .env
```

Abra o [CITi Infra](http://localhost:3000/public/infra/index.html) com o usuário **viewer** e a senha exibida. A criação da conta pode levar alguns segundos. Selecione uma linha com o status **Parcial** para ver o que falta.

**Exemplo fictício da demonstração.** Os quatro cartões mostram 8 projetos avaliados, 75% no primeiro degrau, 63% no segundo (62,5% arredondado) e 25% no terceiro. O gráfico simula 60 dias de evolução. Nomes e links são ilustrativos.

O script preserva o arquivo local `.env` se ele já existir. Mantenha esse arquivo privado. Para retomar a instalação, repita o segundo comando. Para parar sem apagar o histórico, use `docker compose down`.

## Como ler o painel

- **Projetos.** A tabela começa pelos níveis mais baixos. Selecione uma linha para ver motivos, branch e horário da avaliação. Em projetos reais, use **Abrir no GitHub**.
- **Cores.** Verde indica que cumpre, amarelo que cumpre em parte, vermelho que o requisito está ausente e cinza que faltam dados. No [Grafana nativo](http://localhost:3000/d/infra-citi/painel), veja **O que falta**. No celular, toque na inicial da conta para acessar o guia e o Grafana.
- **Filtros.** A busca afeta só a lista. O filtro de projetos também atualiza os cartões e o gráfico. Cada cartão avalia um degrau separadamente e inclui todos os projetos selecionados no cálculo.
- **Stage.** A resposta de `/health` indica disponibilidade. Um traço significa que a verificação não foi feita. O resultado não altera o nível.
- **Evolução.** O gráfico usa a última avaliação diária de cada projeto selecionado em horário universal (UTC). O período escolhido afeta o gráfico. Os cartões e a tabela mostram o estado atual.
- **Saúde do coletor.** Mostra a última coleta global e, quando disponível, o saldo de consultas à interface do GitHub (API). Se a descoberta de repositórios falhar, a tabela anterior pode continuar visível. Confira também **Avaliado em**.

## Escolher repositórios pelo painel (admin)

1. Entre como **admin** em [Repositórios](http://localhost:3000/public/infra/index.html#repositorios). A senha inicial fica em `GF_SECURITY_ADMIN_PASSWORD` no `.env` local. Se estiver como **viewer**, saia pelo menu da conta e reabra o link.
2. Busque pelo nome e marque os projetos. **Selecionar resultados** atua sobre a busca atual. Limpe a busca e abra **Selecionados** para revisar a lista completa.
3. Clique em **Salvar seleção**. O coletor inicia uma rodada assim que a anterior terminar. Confira **Ver painel** e **Coletor**. Se a coleta ainda estiver em andamento, aguarde a atualização automática da tela.
4. Para pausar, desmarque todos, salve e confirme. O histórico permanece pelo prazo de 180 dias. **Restaurar seleção automática** recupera a configuração do ambiente ou a lista fictícia completa na demonstração.

O Postgres salva a seleção por organização para toda a equipe. A conta **viewer** só vê os projetos monitorados. O filtro individual da visão geral não altera a coleta.

## Conectar uma organização

Crie um [token fine-grained](https://github.com/settings/personal-access-tokens/new), uma credencial que limita o acesso por repositório e permissão. Escolha a organização como proprietária do recurso e selecione os repositórios. Conceda **somente leitura** de Contents, Metadata, Actions, Deployments e Administration. Aguarde a aprovação se a organização exigir. O painel lista apenas repositórios acessíveis e não arquivados.

### Assistente para o CITi-UFPE

No Linux com Python 3, Zenity e xdg-open, execute `python3 scripts/conectar-github.py --janela`. Sem interface gráfica, use `python3 scripts/conectar-github.py`.

Cole o token somente no campo local oculto. O assistente verifica o acesso a pelo menos um repositório privado ativo, salva a credencial no `.env` local e recria apenas o coletor. Ao sair da demonstração, a seleção automática começa vazia. Entre como **admin** e salve os projetos em **Repositórios**.

### Configuração manual

1. No `.env` local, defina `MODE=github`, informe a organização em `GITHUB_ORG` e a credencial em `GITHUB_TOKEN`. Nunca cole o token no chat nem no código.
2. Deixe `REPO_TOPIC` e `REPO_ALLOWLIST` vazios para começar sem projetos. Para seleção automática, use uma etiqueta do GitHub em `REPO_TOPIC` ou deixe a etiqueta vazia e liste pares `organização/repositório` separados por vírgulas em `REPO_ALLOWLIST`. A seleção manual salva no painel tem prioridade.
3. Execute `docker compose up -d --force-recreate collector`. Depois disso, basta salvar as mudanças na tela. Por padrão, uma nova coleta começa 15 minutos após o fim da anterior.
4. Para voltar à demonstração, defina `MODE=demo` e recrie o coletor com o mesmo comando. As seleções real e fictícia ficam separadas.

Veja em [.env.example](.env.example) como ajustar os ambientes, a validade dos sucessos, a frequência e o health check.

## Aplicar o padrão neste repositório

1. **CI.** Use `main` como branch padrão. Abra um PR e aguarde a verificação **Qualidade** do [workflow de CI](.github/workflows/ci.yml). Em **Settings → Rules → Rulesets**, crie um conjunto de regras (ruleset) ativo para a branch padrão. Exija PR e verificações de status, selecione **Qualidade** e salve. A proteção clássica também aceita essa verificação.
2. **Stage.** Cadastre `COOLIFY_WEBHOOK` e `COOLIFY_TOKEN` como segredos do repositório. Defina `STAGE_URL` com a base da API do Grafana, por exemplo `https://stage.exemplo.org/api`. Quando a `main` recebe alterações, o deploy depende da aprovação dos testes. Sem os segredos, o workflow pula o deploy com um aviso. O ambiente `stage` registra o deployment. A chamada automática ao Coolify (webhook) confirma apenas que o pedido foi aceito. Confira a conclusão no Coolify.
3. **Produção.** Use o [workflow manual](.github/workflows/deploy-production.yml) e siga o [guia de produção](docs/deploy-producao.md) para verificar a publicação e reverter a versão se necessário.

Para avaliar o próprio repositório, inclua-o na seleção quando ele estiver acessível ao coletor. O nível 3 exige também uma execução de CI em PR e um deployment de stage bem-sucedidos dentro do prazo de `STALE_DAYS`.

## Desenvolvimento e validação

Com Node.js 20, comece na raiz do repositório. Os comandos instalam as dependências, verificam o estilo e os tipos, executam os testes e compilam o coletor.

```sh
cd collector
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

Para validar a demonstração, restaure a seleção fictícia completa. Na raiz, com Node.js 20.6 ou superior, execute `node --env-file=.env scripts/verificar-demo.mjs`. O script consulta a API do Grafana como **viewer**. Confira o consumo dos serviços com `docker stats --no-stream`.

## Limitações

- **O coletor lê texto.** Ele analisa arquivos de configuração YAML e guias, sem executar workflows nem seguir chamadas a workflows externos. Também não confirma se cada verificação obrigatória corresponde aos testes esperados.
- **Os nomes são pistas.** Para identificar testes, compilação e deploy, o coletor procura termos como `test`, `build` e `deploy` nos nomes das tarefas (jobs) e nos passos. Nomes diferentes ou ambíguos podem levar a classificações incorretas.
- **Falha de leitura nunca prova descumprimento.** O degrau afetado fica **Sem dados**. Se há CI e apenas a proteção da branch não pôde ser confirmada, o primeiro degrau fica **Parcial**, com o motivo indicado.
- **A leitura pode ser incompleta.** Expressões dinâmicas, workflows inválidos, listagens de arquivos truncadas ou arquivos grandes podem impedir a análise. O consumo da API varia com a quantidade de workflows e deployments.
- **O health check tem alcance limitado.** Só aceita endereços HTTP ou HTTPS públicos, sem credenciais, parâmetros de consulta ou fragmentos. Não segue redirecionamentos.

## Decisões

- [Decisões técnicas e consequências](docs/decisoes.md)
- [Guia de deploy em produção](docs/deploy-producao.md)
- [Operação no Coolify](docs/runbook-coolify.md)
- [Modelos de workflows e guia de produção](examples/)
