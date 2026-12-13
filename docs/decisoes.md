# Decisões de implementação

## 1. Coletor próprio

O painel precisa relacionar proteção de branch, conteúdo de YAML e histórico. O plugin GitHub isolado não cobre essas leituras. O coletor usa Octokit com retry, throttling e cache de ETags em memória para respostas pequenas. A coleta é sequencial para limitar memória e concorrência. O intervalo começa ao final de cada ciclo. A árvore Git da branch padrão distingue arquivos ausentes de erros ao acessar seu conteúdo. Uma árvore truncada gera estado desconhecido. Um projeto com três workflows, um guia, um CI e um deployment recente normalmente usa cerca de 10 leituras. Muitas tentativas de deploy sem sucesso podem elevar o custo.

## 2. Postgres e histórico

SQLite reduziria o número de processos, mas o Grafana tem suporte nativo a Postgres e podemos conceder SELECT a um usuário separado. O custo é manter um volume e um serviço adicionais. O coletor aplica SQL numerado na inicialização e substitui o conjunto atual numa transação com os snapshots. Uma falha de gravação preserva o estado anterior.

IDs negativos identificam a demo. A primeira coleta gera 59 dias anteriores e o ponto atual. Reinícios acrescentam apenas a nova coleta. A evolução considera os projetos atualmente selecionáveis e o último snapshot por projeto em cada dia UTC. Histórico e registro de coletas expiram em 180 dias.

## 3. Evidências de automação

Interpretar integralmente GitHub Actions exigiria resolver scripts, expressões e workflows externos. Usamos os filtros de branch e procuramos nomes de jobs ou passos com deploy e referências a Coolify ou Railway. O job precisa depender diretamente de um job de teste, CI ou build, ou ter teste ou build antes do passo de deploy. Palavras como test, vitest, jest e build indicam essas tarefas. A instalação com npm ci sozinha não basta. Quando só o job identifica o deploy, consideramos o último passo como publicação. Nomes podem enganar a heurística.

Para stage, percorremos os deployments do mais novo ao mais antigo, procurando sucesso recente no último status de cada registro. A saúde usa só a URL do mais novo, com limite de cinco segundos e HTTP 2xx. Para produção, procuramos health e rollback, reverter ou versão anterior juntos no mesmo guia válido ou workflow manual de produção. Comentários também contam. Ainda cabe ao Tech Lead revisar se as instruções funcionam.

## 4. Ausência de evidência

Um erro de API não prova descumprimento. Falha de leitura gera SEM_DADOS nos degraus afetados. Se as duas consultas de proteção falharem, um CI identificado fica parcial por proteção desconhecida, conforme a regra do D1. Os motivos são mensagens fixas para não revelar dados internos. Uma falha geral fica registrada em collector_runs.

## 5. Acesso e operação

O Compose publica apenas Grafana em localhost. O script local gera senhas com OpenSSL e o processo de inicialização do Grafana cria viewer via API local e define o painel inicial. Assim mantemos três serviços. A conta viewer é criada uma vez. O painel de regras fica no próprio Grafana para funcionar sem link externo. Acesso anônimo vem desligado. No Coolify, o proxy acessa a porta interna do Grafana.

## 6. Interface CITi Infra

A interface em `grafana/infra` é servida no mesmo domínio pelo diretório estático do Grafana. Abra `/public/infra/index.html`. Os arquivos visuais são públicos e não incluem dados nem senhas. O login usa a sessão do Grafana e as consultas usam a API de dados com a fonte scorecard. O dashboard provisionado segue disponível em `/d/infra-citi/painel`. A tela consulta os dados a cada minuto e também permite atualização manual, sem forçar uma coleta no GitHub.

A identidade visual segue a aplicação CITi Tracking indicada como referência. O cabeçalho mostra a parte CITi do logotipo. DM Sans, Manrope e os ícones Lucide são servidos localmente com suas licenças. A ilustração dos três degraus está em layers.svg.

## 7. Seleção compartilhada de repositórios

O catálogo da organização fica restrito ao administrador do servidor Grafana. O Nginx no container do Grafana encaminha somente /infra-api/ ao coletor. O coletor valida o cookie da sessão pela API interna do Grafana e confere a origem e o formato das alterações. O navegador não recebe o token do GitHub. O usuário SQL grafana_reader continua sem permissão de escrita.

O coletor lista as páginas de metadados, desconsidera arquivados e só lê workflows, proteção e deployments dos projetos escolhidos. O catálogo depende dos repositórios visíveis à credencial. A seleção pelo ID acompanha renomeações dentro da mesma organização. Cada alteração confere a revisão anterior para evitar sobrescrever outra sessão. IDs nulos significam modo automático e uma lista vazia pausa as avaliações. O serviço usa uma instância do coletor. Se o administrador salvar enquanto uma coleta estiver rodando, o processo inicia uma nova rodada assim que a atual terminar.
