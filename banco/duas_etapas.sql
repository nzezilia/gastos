-- Verificação em duas etapas também no banco.
-- Rode UMA vez no SQL Editor do Supabase, DEPOIS de ligar a verificação em
-- duas etapas no app (Mais › Segurança). Pode rodar de novo sem problema.
--
-- Por quê: o código pedido na tela protege o app, mas quem tivesse só a sua
-- senha ainda conseguiria ler os dados chamando o banco direto. Com esta regra,
-- se a sua conta tem autenticador ligado, o banco só entrega dados para sessões
-- que já confirmaram o código. Contas sem autenticador continuam como antes.
-- O atalho do Apple Pay não é afetado (ele grava por uma função própria).

create or replace function public.tem_duas_etapas() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified');
$$;
revoke execute on function public.tem_duas_etapas() from public, anon;
grant execute on function public.tem_duas_etapas() to authenticated;

do $$
declare t text;
begin
  foreach t in array array['gastos','entradas','entradas_fixas','recorrentes','contas','meios_pagamento',
    'faturas_pagas','cartoes_adicionais','orcamento','orcamentos_cat','metas','atalho_tokens',
    'plantoes','investimentos','investimentos_saldos']
  loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop policy if exists "exige duas etapas" on public.%I', t);
    execute format($p$create policy "exige duas etapas" on public.%I as restrictive for all to authenticated
      using ((select auth.jwt() ->> 'aal') = 'aal2' or not (select public.tem_duas_etapas()))
      with check ((select auth.jwt() ->> 'aal') = 'aal2' or not (select public.tem_duas_etapas()))$p$, t);
  end loop;
end $$;

-- Confere: cada tabela deve aparecer com a regra "exige duas etapas"
select tablename as tabela, policyname as regra from pg_policies
where schemaname = 'public' and policyname = 'exige duas etapas' order by 1;
