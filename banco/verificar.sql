-- Verificação do banco (só LÊ, não muda nada).
-- Rode no SQL Editor do Supabase e mande o resultado de cada bloco.
-- O SQL Editor mostra só o resultado do último bloco: rode um bloco por vez
-- (selecione o trecho e toque em Run).

-- 1) Toda tabela tem a segurança por linha (RLS) ligada? Esperado: true em todas.
select tablename, rowsecurity as rls_ligado
from pg_tables where schemaname = 'public' order by tablename;

-- 2) Quais regras existem? Cada tabela de dados precisa de uma regra com user_id = auth.uid().
--    Regra com "true" ou sem auth.uid() deixa qualquer conta logada ver tudo.
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies where schemaname = 'public' order by tablename, policyname;

-- 3) Quais tabelas têm a coluna user_id e as colunas mais novas (compra_id, limite, cor)?
select table_name, string_agg(column_name, ', ' order by column_name) as colunas
from information_schema.columns
where table_schema = 'public'
  and column_name in ('user_id', 'compra_id', 'limite', 'cor', 'titular', 'base_em', 'conta')
group by table_name order by table_name;

-- 4) Funções do app (para guardar no repositório).
select p.proname as funcao, pg_get_functiondef(p.oid) as definicao
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' order by p.proname;

-- 5) Teste do leitor de valores do atalho. Esperado: true em todas as colunas.
select valor_texto('R$ 1.234,56') = 1234.56 as brl,
       valor_texto('1,234.56')    = 1234.56 as americano,
       valor_texto('12,3')        = 12.30   as centavos,
       valor_texto('1.234')       = 1234    as milhar,
       valor_texto('-R$ 5,00')    = 5.00    as negativo,
       valor_texto('abc') is null           as invalido;
