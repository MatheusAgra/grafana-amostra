revoke all on all tables in schema scorecard from public, anon, authenticated;
revoke all on all sequences in schema scorecard from public, anon, authenticated;
alter default privileges revoke execute on functions from public;
