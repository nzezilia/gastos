-- Cópia da função que já está no Supabase (exportada em 28/11/2026), guardada
-- aqui para poder recriar o banco. Não precisa rodar.
-- Lança as despesas fixas (tabela recorrentes) do mês; não duplica se rodar de novo.

CREATE OR REPLACE FUNCTION public.lancar_fixos(p_mes date DEFAULT NULL::date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_base date := coalesce(p_mes, (now() at time zone 'America/Sao_Paulo')::date);
  v_ini date := v_base - (extract(day from v_base)::int - 1);
  v_fim date := (v_ini + interval '1 month')::date - 1;
  n int;
begin
  insert into gastos (user_id, data, valor, categoria, tipo, descricao, meio_pagamento,
                      parcelas, parcela_numero, recompensa, origem, recorrente_id, mes_ref)
  select r.user_id,
         v_ini + (least(r.dia, extract(day from v_fim)::int) - 1),
         r.valor, r.categoria, 'fixo', r.descricao, r.meio_pagamento,
         1, 1, 0, 'manual', r.id, v_ini
  from recorrentes r
  where r.ativo
    and (auth.uid() is null or r.user_id = auth.uid())
  on conflict (recorrente_id, mes_ref) where recorrente_id is not null do nothing;
  get diagnostics n = row_count;
  perform public.lancar_entradas_fixas(p_mes);
  return n;
end
$function$;
