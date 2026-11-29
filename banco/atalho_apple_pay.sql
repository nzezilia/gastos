-- Registro automático de compras feitas com Apple Pay (atalho do iPhone).
-- Rode UMA vez no SQL Editor do Supabase. Pode rodar de novo sem problema.
--
-- Por que existe: o atalho falhava às vezes porque
--   1) usava a "chave de login" do app, que expira em 1 hora;
--   2) o valor chega do iPhone como "R$ 1.234,56" (ou "1,234.56"), que o banco não entende;
--   3) nomes de loja com acento ou "&" quebravam o endereço;
--   4) a data era a do servidor (fuso de Londres): compras após as 21h caíam no dia seguinte;
--   5) quando o atalho rodava duas vezes, a compra entrava em dobro.
-- Aqui o atalho passa a usar uma chave própria, que não expira, e o banco
-- faz a limpeza do valor, da data e das repetições.

-- 1) Chave pessoal do atalho (uma por usuário)
create table if not exists public.atalho_tokens (
  token     text primary key default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  user_id   uuid not null unique default auth.uid() references auth.users(id) on delete cascade,
  criado_em timestamptz not null default now(),
  usado_em  timestamptz
);
-- Se já existia uma tabela atalho_tokens antiga, completa as colunas que faltam
alter table public.atalho_tokens add column if not exists token text;
alter table public.atalho_tokens add column if not exists user_id uuid;
alter table public.atalho_tokens add column if not exists criado_em timestamptz default now();
alter table public.atalho_tokens add column if not exists usado_em timestamptz;
alter table public.atalho_tokens alter column token set default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
alter table public.atalho_tokens alter column user_id set default auth.uid();
alter table public.atalho_tokens enable row level security;
drop policy if exists atalho_tokens_dono on public.atalho_tokens;
create policy atalho_tokens_dono on public.atalho_tokens
  for select using (user_id = auth.uid());

-- 2) Registro de chamadas (serve para não lançar a mesma compra duas vezes)
create table if not exists public.atalho_chamadas (
  id        bigint generated always as identity primary key,
  user_id   uuid not null,
  valor     numeric(12,2) not null,
  descricao text,
  em        timestamptz not null default now()
);
create index if not exists atalho_chamadas_idx on public.atalho_chamadas (user_id, em desc);
alter table public.atalho_chamadas enable row level security;  -- sem política: só as funções abaixo acessam

-- 3) Gera (ou troca) a chave do atalho. Chamado pela tela Ferramentas.
create or replace function public.gerar_token_atalho()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_token text;
begin
  if v_uid is null then
    raise exception 'Entre no app antes de gerar a chave';
  end if;
  delete from atalho_tokens where user_id = v_uid;
  insert into atalho_tokens (user_id) values (v_uid) returning token into v_token;
  return v_token;
end $$;
revoke all on function public.gerar_token_atalho() from public, anon;
grant execute on function public.gerar_token_atalho() to authenticated;

-- 4) Converte "R$ 1.234,56", "1,234.56", "12,3", "-R$ 5,00" etc. em número
create or replace function public.valor_texto(p text)
returns numeric
language plpgsql
immutable
as $$
declare
  s text := regexp_replace(coalesce(p, ''), '[^0-9,.]', '', 'g');
  ult_virg int;
  ult_ponto int;
begin
  if s = '' then return null; end if;
  ult_virg  := case when strpos(s, ',') = 0 then 0 else length(s) - strpos(reverse(s), ',') + 1 end;
  ult_ponto := case when strpos(s, '.') = 0 then 0 else length(s) - strpos(reverse(s), '.') + 1 end;
  if ult_virg > 0 and ult_ponto > 0 then
    -- os dois aparecem: o que vem por último é o separador de centavos
    if ult_virg > ult_ponto then s := replace(replace(s, '.', ''), ',', '.');
    else s := replace(s, ',', '');
    end if;
  elsif ult_virg > 0 then
    -- só vírgula: "1,234" (milhar americano) ou "12,34" (centavos)
    if s ~ '^\d{1,3}(,\d{3})+$' then s := replace(s, ',', '');
    else s := replace(s, ',', '.');
    end if;
  elsif s ~ '^\d{1,3}(\.\d{3})+$' then
    s := replace(s, '.', '');  -- "1.234" = mil duzentos e trinta e quatro
  end if;
  if s !~ '^\d+(\.\d+)?$' then return null; end if;
  return round(s::numeric, 2);
end $$;

-- tira acentos e deixa minúsculo, para comparar nomes
create or replace function public.texto_simples(p text)
returns text
language sql
immutable
as $$
  select lower(translate(coalesce(p, ''),
    'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ',
    'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn'))
$$;

-- valor no formato brasileiro, para a mensagem de confirmação: 1.234,56
create or replace function public.brl_texto(v numeric)
returns text
language sql
immutable
as $$
  select 'R$ ' || translate(to_char(v, 'FM999,999,990.00'), ',.', '.,')
$$;

-- 5) O que o atalho chama. Não precisa de login: a chave identifica você.
create or replace function public.registrar_apple_pay(
  token          text,
  valor          text,
  estabelecimento text default null,
  cartao         text default null,
  meio           text default null,   -- opcional: força o nome do cartão no app
  categoria      text default null,   -- opcional: força a categoria
  teste          boolean default false
)
returns json
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_uid   uuid;
  v_valor numeric;
  v_desc  text;
  v_data  date := (now() at time zone 'America/Sao_Paulo')::date;
  v_cat   text;
  v_meio  text;
  v_meio_hist text;
  v_tem_user_g boolean;
  v_tem_user_m boolean;
  v_filtro text;
  v_cartao text := texto_simples(cartao);
  r record;
begin
  select t.user_id into v_uid from atalho_tokens t where t.token = trim(registrar_apple_pay.token);
  if v_uid is null then
    return json_build_object('ok', false, 'mensagem', 'Não anotei: chave do atalho inválida. Gere uma nova no app (Mais → Apple Pay automático) e cole no atalho.');
  end if;

  v_valor := abs(valor_texto(valor));
  if v_valor is null or v_valor = 0 then
    return json_build_object('ok', false, 'mensagem', 'Não anotei: valor não reconhecido (' || coalesce(nullif(valor, ''), 'vazio') || '). Se foi um teste manual, está tudo certo: a conexão funciona.');
  end if;

  v_desc := nullif(left(regexp_replace(trim(coalesce(estabelecimento, '')), '\s+', ' ', 'g'), 120), '');

  select exists(select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'gastos' and column_name = 'user_id')
    into v_tem_user_g;
  select exists(select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'meios_pagamento' and column_name = 'user_id')
    into v_tem_user_m;
  v_filtro := case when v_tem_user_g then ' and user_id = $2' else '' end;

  -- Categoria e cartão: usa o que você escolheu da última vez para a mesma loja
  if v_desc is not null then
    execute 'select categoria, meio_pagamento from gastos
             where lower(trim(descricao)) = lower($1)' || v_filtro ||
            ' order by (origem = ''manual'') desc nulls last, data desc limit 1'
      into v_cat, v_meio_hist
      using v_desc, v_uid;
  end if;
  v_cat := coalesce(nullif(trim(categoria), ''), v_cat, 'Outros');

  -- Cartão: 1) o que o atalho mandar em "meio"; 2) nome do cartão da Wallet
  -- parecido com um cartão cadastrado; 3) o usado da última vez nessa loja
  v_meio := nullif(trim(meio), '');
  if v_meio is null and v_cartao <> '' then
    for r in execute
      'select nome from meios_pagamento where true' ||
      case when v_tem_user_m then ' and user_id = $1' else '' end ||
      ' order by (nome ~* ''^cart'') desc, length(nome) desc'
      using v_uid
    loop
      continue when length(texto_simples(regexp_replace(r.nome, '^(cart[aã]o|conta)\s+', '', 'i'))) < 3;
      if v_cartao like '%' || texto_simples(regexp_replace(r.nome, '^(cart[aã]o|conta)\s+', '', 'i')) || '%'
         or texto_simples(r.nome) like '%' || v_cartao || '%' then
        v_meio := r.nome;
        exit;
      end if;
    end loop;
  end if;
  v_meio := coalesce(v_meio, v_meio_hist, nullif(trim(cartao), ''), 'Apple Pay');

  -- Os lançamentos só aceitam cartões cadastrados: se for um cartão novo, cadastra
  if not teste then
    begin
      if v_tem_user_m then
        execute 'insert into meios_pagamento (user_id, nome)
                 select $1, $2 where not exists (select 1 from meios_pagamento where user_id = $1 and nome = $2)'
          using v_uid, v_meio;
      else
        insert into meios_pagamento (nome)
        select v_meio where not exists (select 1 from meios_pagamento m where m.nome = v_meio);
      end if;
    exception when unique_violation then null;
    end;
  end if;

  if teste then
    return json_build_object('ok', true, 'teste', true, 'valor', v_valor, 'descricao', v_desc,
      'categoria', v_cat, 'meio_pagamento', v_meio, 'data', v_data,
      'mensagem', 'Teste OK: ' || brl_texto(v_valor) || ' em ' || coalesce(v_desc, '?') || ' (' || v_cat || ', ' || v_meio || ')');
  end if;

  -- Mesma compra chegando de novo em até 3 minutos? Ignora.
  -- A trava faz uma segunda chamada simultânea esperar a primeira terminar.
  perform pg_advisory_xact_lock(hashtext(v_uid::text));
  if exists (select 1 from atalho_chamadas c
             where c.user_id = v_uid and c.valor = v_valor
               and c.descricao is not distinct from v_desc
               and c.em > now() - interval '3 minutes') then
    return json_build_object('ok', true, 'duplicado', true, 'mensagem', 'Já registrado agora há pouco');
  end if;

  if v_tem_user_g then
    insert into gastos (user_id, data, valor, categoria, tipo, descricao, meio_pagamento, parcelas, parcela_numero, recompensa, origem)
    values (v_uid, v_data, v_valor, v_cat, 'variavel', v_desc, v_meio, 1, 1, 0, 'apple_pay');
  else
    insert into gastos (data, valor, categoria, tipo, descricao, meio_pagamento, parcelas, parcela_numero, recompensa, origem)
    values (v_data, v_valor, v_cat, 'variavel', v_desc, v_meio, 1, 1, 0, 'apple_pay');
  end if;

  insert into atalho_chamadas (user_id, valor, descricao) values (v_uid, v_valor, v_desc);
  delete from atalho_chamadas where em < now() - interval '30 days';
  update atalho_tokens set usado_em = now() where user_id = v_uid;

  return json_build_object('ok', true, 'mensagem',
    'Anotado: ' || brl_texto(v_valor) || coalesce(' em ' || v_desc, '') || ' · ' || v_cat);
end $$;
revoke all on function public.registrar_apple_pay(text, text, text, text, text, text, boolean) from public;
grant execute on function public.registrar_apple_pay(text, text, text, text, text, text, boolean) to anon, authenticated;

-- 6) Libera a leitura da chave pelo app e avisa a API das tabelas novas.
--    (Projetos novos do Supabase não liberam tabelas novas automaticamente.)
grant select on public.atalho_tokens to authenticated;
notify pgrst, 'reload schema';
