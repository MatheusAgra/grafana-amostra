-- Sem linha (ou ids nulos) usa a configuração do ambiente. Lista vazia pausa a coleta.
create table monitoring_selection (
  scope text primary key,
  revision integer not null default 0,
  ids bigint[],
  updated_at timestamptz not null default now()
);
