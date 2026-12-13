# Publicar o painel em produção

## Antes de publicar

Tenha acesso ao recurso Compose no Coolify, ao domínio HTTPS e ao environment **production** no GitHub. Separe os volumes e as credenciais de stage e produção. Configure os secrets `PRODUCTION_WEBHOOK` e `PRODUCTION_TOKEN` no environment de produção. Restrinja a execução à main e habilite a aprovação de um responsável. Siga o [runbook](runbook-coolify.md) na primeira instalação.

Registre o SHA atual, confirme que o novo commit passou na CI e em stage e faça backup do Postgres e do volume do Grafana. Confira as migrações antes de atualizar.

## Publicação

1. Confirme que a branch do recurso no Coolify é main e aponta para a revisão aprovada. O webhook publica a revisão configurada no recurso.
2. No GitHub, abra Actions → Produção → Run workflow. Selecione main e solicite a execução. Aprove a publicação no environment.
3. Acompanhe o build e os três serviços no Coolify até a conclusão. O sucesso da chamada HTTP confirma somente o disparo.
4. Faça o health check com `curl -fsS https://painel.exemplo.org/api/health`, trocando o domínio pelo real. Espere HTTP 200 e `database` igual a `ok`. Essa resposta verifica o Grafana. Entre como viewer e confira também a última coleta, a lista esperada de projetos e a ausência de erros na consulta SQL.

## Rollback

Se a aplicação não iniciar ou a coleta parar de atualizar, suspenda novas publicações. Use a opção de rollback para a versão anterior no Coolify se disponível. Caso contrário, reverta o commit por PR, valide a CI e repita o deploy manual. Verifique o SHA nos logs do Coolify. Se a migração for incompatível, pare o coletor e restaure o backup anterior em um volume separado antes de redirecionar o serviço. Preserve o volume atual para investigar as diferenças. Repita o health check, valide a coleta e registre a ocorrência.
