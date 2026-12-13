create role scorecard_migrator login;
grant scorecard_migrator to postgres;
create schema scorecard authorization scorecard_migrator;
revoke all on schema scorecard from public, anon, authenticated;
create role scorecard_collector login;
create role grafana_reader login;
alter role scorecard_collector set search_path = scorecard;
alter role grafana_reader set search_path = scorecard;
grant usage on schema scorecard to scorecard_collector, grafana_reader;
set local role scorecard_migrator;
set local search_path = scorecard;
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
grant select on repos, checks_current, checks_history, collector_runs to grafana_reader;
-- Sem linha (ou ids nulos) usa a configuração do ambiente. Lista vazia pausa a coleta.
create table monitoring_selection (
  scope text primary key,
  revision integer not null default 0,
  ids bigint[],
  updated_at timestamptz not null default now()
);
grant select, insert, update on repos, monitoring_selection to scorecard_collector;
grant select, insert, delete on checks_current, checks_history to scorecard_collector;
grant select, insert, update, delete on collector_runs to scorecard_collector;
grant usage on all sequences in schema scorecard to scorecard_collector;
reset role;
