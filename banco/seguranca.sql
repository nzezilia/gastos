-- Fecha as funções que lançam fixos para quem não está logado.
-- Rode UMA vez no SQL Editor do Supabase. Pode rodar de novo sem problema.
--
-- Por quê: lancar_fixos roda com poderes de administrador e, quando ninguém
-- está logado, lança os fixos de TODOS os usuários. Como toda função nova do
-- Supabase vem liberada para "anon" (visitante sem login), qualquer pessoa com
-- a chave pública do app podia chamá-la, inclusive para meses futuros.
-- Depois disto, só quem está logado chama (e só lança os próprios fixos).
-- Tarefas agendadas no próprio banco (pg_cron) continuam funcionando.

do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as assinatura
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('lancar_fixos', 'lancar_entradas_fixas', 'novo_usuario_meios')
  loop
    execute format('revoke execute on function %s from public, anon', f.assinatura);
    execute format('grant execute on function %s to authenticated', f.assinatura);
  end loop;
end $$;

-- Confere: anon deve aparecer como false
select p.proname, has_function_privilege('anon', p.oid, 'execute') as anon_pode
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('lancar_fixos', 'lancar_entradas_fixas', 'novo_usuario_meios');
