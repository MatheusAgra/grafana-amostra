# Padrão de Infra — 3 degraus de CI/CD

O CITi precisa saber quais projetos ainda dependem de uma pessoa para publicar uma versão. O painel reúne os projetos, explica o que falta em cada um e mostra como a adoção do padrão evolui.

1. **PR com CI verde.** O workflow roda em pull requests, tem sucesso recente e a branch padrão exige checks.
2. **Stage automático.** O push na branch padrão dispara deploy após testes ou build, com sucesso recente registrado no GitHub.
3. **Produção reproduzível.** Existe workflow manual ou guia de deploy com orientações para verificar a saúde e reverter a versão.

O coletor Node 20 lê o GitHub a cada 15 minutos. O Postgres 16 guarda o estado atual e 180 dias de histórico. O Grafana consulta o banco com acesso de leitura. Em demo o coletor gera os dados localmente, sem acessar o GitHub.

## Demonstração em três comandos

Na raiz, com Docker Compose, shell POSIX e OpenSSL instalados, execute uma vez em uma cópia nova.

```sh
sh setup.sh
docker compose up -d --build
grep '^VIEWER_PASSWORD=' .env
```

Abra [o painel](http://localhost:3000/public/infra/index.html) com o usuário **viewer** e a senha exibida. A conta pode levar alguns segundos para ser criada. A senha de **admin** fica em `GF_SECURITY_ADMIN_PASSWORD` no arquivo local `.env`. Mantenha esse arquivo privado. O script preserva arquivos existentes. Para retomar uma instalação, basta o segundo comando. Para parar sem perder o histórico, use `docker compose down`.

A demo tem oito projetos, 60 dias de evolução e quatro indicadores. Espere 75% no primeiro degrau, 63% no segundo (62,5% arredondado), 25% no terceiro e 8 projetos. Os nomes e links de repositórios da demo são ilustrativos.

## Como ler

O link acima abre o **CITi Infra**. Selecione uma linha para ver os motivos, horário da avaliação, branch e link para o repositório real. A busca afeta a lista, enquanto o filtro de projetos também atualiza os indicadores e o gráfico. No celular, toque na inicial da conta para acessar o guia e o [painel nativo do Grafana](http://localhost:3000/d/infra-citi/painel).

- Use **Projeto** para filtrar uma ou mais linhas. A tabela começa por quem precisa de ajuda. Nos detalhes do projeto real, escolha **Abrir no GitHub**.
- Verde significa que cumpre, amarelo indica cumprimento parcial e vermelho indica ausência do requisito. Cinza indica leitura incompleta. Os detalhes explicam cada pendência. No Grafana nativo, consulte **O que falta**.
- O nível conta sucessos consecutivos desde o D1. Se o primeiro e o terceiro passaram e o segundo ficou parcial, o nível é 1. Os percentuais dos cartões avaliam cada degrau separadamente e incluem todos os projetos selecionados no denominador.
- **Stage** mostra a resposta de `/health`. Um traço significa que não foi verificado. A resposta não muda o nível.
- A evolução usa a última avaliação de cada dia em UTC dos projetos selecionados. O período do Grafana afeta o gráfico. Os cartões e a tabela mostram o estado atual. A saúde do coletor é global e mostra também o saldo da API, quando disponível.

## Escolher repositórios pelo painel

1. Entre como **admin** em [Repositórios](http://localhost:3000/public/infra/index.html#repositorios). A senha inicial é o valor local de `GF_SECURITY_ADMIN_PASSWORD`. Se estiver na conta viewer, saia pelo menu da conta e abra o link de novo.
2. Pesquise pelo nome e marque os projetos. **Selecionar resultados** atua sobre a busca atual. **Selecionados** permite revisar a lista inteira depois de limpar a busca.
3. Clique em **Salvar seleção**. O coletor inicia uma rodada ou aguarda a atual terminar, sem executar duas coletas ao mesmo tempo. Confira a última avaliação em **Ver painel** e **Coletor**. Se o painel indicar processamento em andamento, espere a próxima atualização automática da tela.
4. Para pausar, desmarque todos, salve e confirme. Remover projetos preserva o histórico pelo prazo normal de 180 dias. **Restaurar seleção automática** volta a usar as variáveis de ambiente, ou os oito projetos em demo.

A seleção vale para toda a equipe e persiste no Postgres por organização. A conta **viewer** só vê os projetos monitorados. O filtro da visão geral é individual e não altera a coleta.

## Conectar uma organização

A instalação começa em demo. Para conectar o CITi-UFPE no Linux com Python 3, Zenity e xdg-open, execute `python3 scripts/conectar-github.py --janela`. Sem interface gráfica, use `python3 scripts/conectar-github.py` no terminal. Escolha no GitHub os repositórios privados que deseja disponibilizar ao painel e confirme as permissões de leitura. Cole o token somente no campo local oculto. O script verifica o acesso a pelo menos um repositório privado ativo, grava a credencial no .env local e recria apenas o coletor. Na transição da demo, a seleção automática começa vazia. Entre como admin e salve os projetos em **Repositórios**.

Para habilitar o GitHub manualmente ou conectar outra organização, siga estes passos.

1. Crie um [token fine-grained](https://github.com/settings/personal-access-tokens/new) em sua conta, com a organização como proprietária do recurso. Selecione os repositórios aos quais o coletor poderá ter acesso. Conceda apenas leitura de Contents, Metadata, Actions, Deployments e Administration. Caso a organização exija aprovação, aguarde a liberação. A tela só lista repositórios visíveis ao token e não arquivados.
2. No arquivo local `.env`, defina `MODE=github`, `GITHUB_ORG=CITi-UFPE` e `GITHUB_TOKEN` com o token dedicado. Deixe `REPO_TOPIC=` e `REPO_ALLOWLIST=` vazios se quiser começar com zero projetos. Nunca cole a credencial no chat nem no código.
3. Execute `docker compose up -d --force-recreate collector` para aplicar as credenciais. Abra **Repositórios** como admin e escolha os projetos. Depois dessa configuração, salvar as alterações na tela basta. A coleta se repete por padrão 15 minutos após cada rodada.
4. Para voltar à demonstração, defina `MODE=demo` e recrie o coletor da mesma forma. A seleção de demo fica separada da real.

Como alternativa, a seleção automática aceita `REPO_TOPIC=citi-projeto` ou, com topic vazio, `REPO_ALLOWLIST=org/agenda,org/portal,org/recibos`. A seleção manual salva prevalece sobre essas variáveis. Confira [as variáveis](.env.example) para ajustar ambientes, validade de sucessos, frequência e health check. Em caso de falha geral de descoberta, confira **Avaliado em** e **Saúde do coletor** porque a última tabela publicada pode continuar visível.

## Aplicar o padrão neste repositório

Publique os arquivos em um repositório com branch padrão `main`. Abra um PR e aguarde o check **Qualidade**. Em Settings → Rules → Rulesets, crie um ruleset ativo para a branch padrão, exija pull request e checks de status, selecione **Qualidade** e salve. Também é possível configurar a proteção clássica com o mesmo check.

Para stage, configure os secrets de repositório `COOLIFY_WEBHOOK` e `COOLIFY_TOKEN`. Defina a variável `STAGE_URL` com a base da API do Grafana, por exemplo `https://stage.exemplo.org/api`. Em push na main, o job test libera o deploy quando os testes passam e há secrets. O environment stage registra o deployment. Sem secrets o deploy é pulado com aviso. O webhook confirma a aceitação do pedido pelo Coolify. Acompanhe o término no Coolify.

Inclua o próprio projeto na seleção do coletor. Para aparecer no nível 3, ele precisa também de uma execução de PR e um deployment de stage bem-sucedidos dentro de `STALE_DAYS`. Veja o [guia de produção](docs/deploy-producao.md), o [runbook do Coolify](docs/runbook-coolify.md) e os [modelos copiáveis](examples/).

## Desenvolvimento e validação

Com Node 20 na raiz, rode os testes e a compilação.

```sh
cd collector
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

Com os oito projetos da demo selecionados, execute na raiz `node --env-file=.env scripts/verificar-demo.mjs` (Node 20.6+). A verificação usa a API do Grafana como viewer. Confira o consumo com `docker stats --no-stream`.

## Limitações

O painel reconhece padrões em YAML e texto. Não executa os workflows, não acompanha chamadas a workflows externos e não confirma que cada check obrigatório corresponde aos testes esperados. Expressões dinâmicas, workflows inválidos, árvores Git truncadas ou arquivos grandes podem impedir a leitura. O custo de API varia com a quantidade de workflows e deployments. O health check aceita apenas endereços HTTP(S) públicos sem credenciais, query ou fragmento e não segue redirecionamentos. Veja [as decisões e consequências](docs/decisoes.md).
