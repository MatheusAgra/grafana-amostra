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
create role grafana_reader login;
grant usage on schema public to grafana_reader;
grant select on repos, checks_current, checks_history, collector_runs to grafana_reader;
