# Deploy gratuito no Render e Supabase

O serviço web do Render usa a raiz do repositório, `Render.Dockerfile` e a branch `main`. O nginx recebe HTTPS terminado pelo Render na porta interna 3000. Grafana e coletor escutam em loopback nas portas 3001 e 8080. O acesso ao painel começa em `/public/infra/index.html`. Use `/api/health` para verificar o Grafana.

O serviço pode dormir por inatividade. A coleta recomeça ao iniciar o container. Sessões e alterações locais no Grafana podem ser perdidas. A seleção de projetos e o histórico ficam no schema privado `scorecard` do Supabase. Entre como administrador para selecionar os repositórios. O usuário `viewer` só tem acesso de leitura.

## Alterações de banco

O banco atual já recebeu o bootstrap. Para um projeto vazio, execute `supabase/bootstrap.sql` em uma única transação com o usuário administrativo e defina senhas distintas para os três papéis. Use o pooler de sessão na porta 5432 e TLS com verificação completa.

Adicione arquivos imutáveis em `supabase/migrations/`, como `004_nova_coluna.sql`. O workflow Supabase aplica os arquivos pendentes em ordem alfabética a cada push na main. Cada arquivo é executado em uma transação, sem BEGIN ou COMMIT no arquivo. O histórico com checksums fica em `scorecard.schema_migrations`. Mantenha as migrações locais do Compose em `db/migrations/` atualizadas em paralelo.

Após o sucesso das migrações, o GitHub Actions solicita o deploy da main pelo secret RENDER_DEPLOY_HOOK. Confira a conclusão no Render. Publique primeiro mudanças compatíveis no banco e aguarde o workflow antes de publicar código que dependa delas.

## Credenciais

Guarde a senha do papel scorecard_migrator no secret de Actions `SUPABASE_MIGRATOR_PASSWORD`. No Render, configure `PORT=3000`, as variáveis de coleta do .env.example, `GF_SECURITY_ADMIN_PASSWORD`, `VIEWER_PASSWORD` alfanumérica e as seguintes variáveis do pooler.

- `DATABASE_URL` usa o papel scorecard_collector com o sufixo do projeto e sslmode=verify-full.
- `SCORECARD_HOST` contém host e porta.
- `SCORECARD_USER` contém grafana_reader com o sufixo do projeto.
- `GRAFANA_READER_PASSWORD` contém a senha de leitura.

Restrinja alterações na main a pessoas confiáveis. O código publicado nessa branch tem acesso aos segredos durante o deploy.
