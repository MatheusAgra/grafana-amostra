# Deploy de produção de [projeto]

Substitua os campos entre colchetes e salve este guia em docs/deploy-producao.md.

## Pré-requisitos

Peça acesso a [conta do cliente] e ao ambiente production. Confira os secrets de produção, a versão atual [SHA], a aprovação de [responsável], os testes em stage e o backup de [banco e arquivos].

## Publicação e health check

1. Confirme que [recurso no provedor] aponta para a branch e a revisão aprovadas.
2. Abra Actions → Produção → Run workflow e aguarde a aprovação.
3. Acompanhe o deploy em [provedor]. Confira a versão publicada.
4. Execute `curl -fsS https://[domínio]/health`. Espere [resposta saudável] com HTTP 200. Teste [fluxo principal] e confira os erros em [logs].

## Rollback

Se a verificação falhar, avise [responsável], pause novas publicações e selecione a versão anterior em [local do rollback]. Se houver migrações incompatíveis, siga [procedimento de restauração]. Repita as verificações e registre o resultado em [canal da equipe].
