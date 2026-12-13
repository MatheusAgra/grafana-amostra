# Operar no Coolify

## Criar

1. Selecione o projeto, ambiente e servidor da frente. Crie um recurso a partir do repositório Git com build pack Docker Compose, branch main, raiz do projeto e arquivo `/docker-compose.yml`. O recurso precisa do checkout para montar os arquivos do Grafana e construir o coletor.
2. Desative o deploy automático nativo por push para que a publicação aguarde os testes do GitHub Actions. Mantenha uma única instância do coletor.
3. Cadastre as variáveis de [.env.example](../.env.example) no recurso. Gere quatro senhas distintas com `openssl rand -hex 20` para Postgres, leitor, administrador e viewer. Use senhas alfanuméricas. Em `DATABASE_URL`, informe a URL completa `postgres://collector:SENHA@postgres:5432/scorecard` substituindo SENHA pela do Postgres. Marque as credenciais como secretas. Não envie o .env ao Git.
4. Comece com `MODE=demo` para validar. Em uma instalação real, preencha os dados de GitHub conforme o [README](../README.md) e defina `MODE=github`. Mantenha o acesso anônimo desativado.
5. Atribua um domínio HTTPS ao serviço grafana na porta interna 3000. Defina GRAFANA_ROOT_URL com a URL pública completa, por exemplo `https://infra.exemplo.org/`. Preserve o Host original no proxy e encaminhe também `/infra-api/` para a mesma porta 3000. Mantenha as portas 3001 do Grafana, 8080 do coletor e 5432 do Postgres internas. O bind local padrão é 127.0.0.1:3000. Escolha outro GRAFANA_PORT se houver conflito na VPS. Confirme persistência de pgdata e gfdata e configure backups.
6. Clique em Deploy. Verifique a saúde do Postgres, o log JSON de coleta e o acesso ao domínio. Teste `/api/health` e abra `/public/infra/index.html` com viewer. Se o painel não carregar, confira as montagens, as senhas do leitor e os logs de provisionamento. Em demo devem aparecer oito linhas. Em modo real, entre como admin em Repositórios, marque os projetos, salve e confira a última coleta. O token precisa de acesso à organização e aos repositórios escolhidos.

## Atualizar

Para stage, copie a URL do webhook de deploy e cadastre os secrets de repositório descritos no README. Use um token do Coolify com escopo mínimo para publicar. Em produção use os secrets separados e o [procedimento manual](deploy-producao.md). Após mudar variáveis recrie o serviço afetado. Para trocar senhas de contas já criadas, altere primeiro no Grafana ou Postgres e sincronize os valores no Coolify. Mudar apenas o valor inicial não altera contas persistidas. A senha de grafana_reader é reaplicada na inicialização do coletor.

## Remover

Desative os gatilhos, revogue os tokens exclusivos deste recurso e faça backup verificável dos dois volumes. Remova o domínio e pare o recurso. Remova o recurso preservando os volumes até o responsável confirmar que não será necessário restaurar. Exclua dados persistentes apenas após essa confirmação. Retire os secrets correspondentes do GitHub.
