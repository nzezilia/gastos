-- Verificação do banco (só LÊ, não muda nada). Rode no SQL Editor do Supabase
-- e copie a célula do resultado.
select json_build_object(
  'rls', (select json_agg(json_build_object('t', tablename, 'rls', rowsecurity)) from pg_tables where schemaname = 'public'),
  'regras', (select json_agg(json_build_object('t', tablename, 'nome', policyname, 'cmd', cmd, 'quem', roles, 'usando', qual, 'checa', with_check)) from pg_policies where schemaname = 'public'),
  'colunas', (select json_agg(json_build_object('t', table_name, 'c', column_name)) from information_schema.columns where table_schema = 'public' and column_name in ('user_id','compra_id','limite','cor','titular','base_em','conta')),
  'funcoes', (select json_agg(json_build_object('f', p.proname, 'anon_pode', has_function_privilege('anon', p.oid, 'execute'))) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'),
  'teste_valor', valor_texto('R$ 1.234,56') = 1234.56 and valor_texto('1,234.56') = 1234.56 and valor_texto('12,3') = 12.30 and valor_texto('1.234') = 1234 and valor_texto('abc') is null
) as resultado;
