-- Alteração dez/2026 (2): service tag / código de barras em máquinas e no
-- estoque, e peças (SSD/RAM) registradas por unidade. Rode DEPOIS da
-- alteracao-2026-12-checklists-pecas.sql. O mesmo conteúdo já está no schema.sql.

-- ==================================================================
-- SERVICE TAG / CÓDIGO DE BARRAS (dez/2026)
-- ==================================================================
-- Máquinas e equipamentos do Estoque ganham o campo service_tag (pode ser
-- lido com leitor de código de barras). Em máquinas ele é único: a mesma
-- service tag não pode estar em duas máquinas.
alter table public.maquinas add column if not exists service_tag text not null default '';
alter table public.itens_estoque add column if not exists service_tag text not null default '';
do $$ begin
  alter table public.maquinas add constraint maquinas_service_tag_chk check (char_length(service_tag) <= 100);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.itens_estoque add constraint itens_estoque_service_tag_chk check (char_length(service_tag) <= 100);
exception when duplicate_object then null; end $$;
create unique index if not exists maquinas_service_tag_uidx
  on public.maquinas (upper(btrim(service_tag))) where btrim(service_tag) <> '';
create index if not exists itens_estoque_service_tag_idx on public.itens_estoque (upper(btrim(service_tag)));

-- Peças por unidade: cada SSD / memória RAM é registrado pelo seu código.
-- Entrada e retirada passam a ser feitas só pelas funções abaixo, que
-- gravam o movimento e as unidades juntos (tudo ou nada).
create table if not exists public.pecas_unidades (
  id                   text primary key default gen_random_uuid()::text,
  peca_id              text not null references public.pecas (id) on delete cascade,
  codigo               text not null check (char_length(btrim(codigo)) between 1 and 100),
  status               text not null default 'estoque' check (status in ('estoque', 'retirada')),
  entrada_movimento_id text references public.pecas_movimentos (id) on delete set null,
  saida_movimento_id   text references public.pecas_movimentos (id) on delete set null,
  criado_em            timestamptz not null default now(),
  atualizado_em        timestamptz not null default now()
);
create unique index if not exists pecas_unidades_codigo_uidx on public.pecas_unidades (upper(btrim(codigo)));
create index if not exists pecas_unidades_peca_idx on public.pecas_unidades (peca_id, status);

alter table public.pecas_unidades enable row level security;
revoke all on public.pecas_unidades from anon;
drop policy if exists pecas_unidades_ler on public.pecas_unidades;
create policy pecas_unidades_ler on public.pecas_unidades for select to authenticated
  using ((select public.eh_membro()));
-- Movimentos de peças: só pelas funções (sem insert direto do site).
drop policy if exists pecas_mov_criar on public.pecas_movimentos;

-- Limpa a lista de códigos: tira espaços, vazios e repetidos.
create or replace function public.limpar_codigos(p_codigos text[])
returns text[] language sql immutable as $$
  select coalesce(array_agg(c order by ord), '{}')
  from (select distinct on (upper(btrim(x))) btrim(x) as c, ord
          from unnest(coalesce(p_codigos, '{}')) with ordinality as t(x, ord)
         where btrim(coalesce(x, '')) <> ''
         order by upper(btrim(x)), ord) s;
$$;

-- Entrada: cria a peça se ainda não existir e registra uma unidade por código.
-- Um código que já saiu (retirada) e voltou é reaproveitado.
create or replace function public.entrada_pecas(p_tipo text, p_descricao text, p_codigos text[], p_observacao text default '')
returns text language plpgsql security definer set search_path = public as $$
declare
  cods text[] := public.limpar_codigos(p_codigos);
  v_peca text;
  v_mov text;
  c text;
  u record;
begin
  if not public.eh_membro() then raise exception 'Você não tem permissão para fazer isso.'; end if;
  if p_tipo not in ('ssd', 'ram') then raise exception 'Tipo de peça inválido.'; end if;
  if btrim(coalesce(p_descricao, '')) = '' then raise exception 'Informe a peça (modelo / capacidade).'; end if;
  if coalesce(array_length(cods, 1), 0) = 0 then raise exception 'Bipe ou digite pelo menos um código.'; end if;
  if array_length(cods, 1) > 500 then raise exception 'No máximo 500 códigos por entrada.'; end if;

  foreach c in array cods loop
    select * into u from pecas_unidades where upper(btrim(codigo)) = upper(c) for update;
    if found and u.status = 'estoque' then
      raise exception 'O código % já está no estoque.', c;
    end if;
  end loop;

  select id into v_peca from pecas
   where tipo = p_tipo and lower(btrim(descricao)) = lower(btrim(regexp_replace(p_descricao, '\s+', ' ', 'g')));
  if v_peca is null then
    insert into pecas (tipo, descricao) values (p_tipo, btrim(regexp_replace(p_descricao, '\s+', ' ', 'g')))
    returning id into v_peca;
  end if;

  insert into pecas_movimentos (peca_id, tipo, quantidade, observacao)
  values (v_peca, 'entrada', array_length(cods, 1), left(coalesce(p_observacao, ''), 1000))
  returning id into v_mov;

  foreach c in array cods loop
    update pecas_unidades
       set peca_id = v_peca, status = 'estoque', entrada_movimento_id = v_mov,
           saida_movimento_id = null, atualizado_em = now()
     where upper(btrim(codigo)) = upper(c);
    if not found then
      insert into pecas_unidades (peca_id, codigo, entrada_movimento_id) values (v_peca, c, v_mov);
    end if;
  end loop;
  return v_mov;
end $$;

-- Retirada: o técnico bipa os códigos; o responsável é quem está logado e
-- o centro de custo (só números) é obrigatório. Gera um movimento por peça.
create or replace function public.retirar_pecas(p_codigos text[], p_centro_custo text,
                                                p_chamado text default '', p_observacao text default '')
returns integer language plpgsql security definer set search_path = public as $$
declare
  cods text[] := public.limpar_codigos(p_codigos);
  cc text := btrim(coalesce(p_centro_custo, ''));
  c text;
  u record;
  g record;
  v_mov text;
begin
  if not public.eh_membro() then raise exception 'Você não tem permissão para fazer isso.'; end if;
  if cc !~ '^[0-9]{1,10}$' then raise exception 'Centro de custo inválido: use só números (ex.: 9915).'; end if;
  if coalesce(array_length(cods, 1), 0) = 0 then raise exception 'Bipe ou digite pelo menos um código.'; end if;

  foreach c in array cods loop
    select * into u from pecas_unidades where upper(btrim(codigo)) = upper(c) for update;
    if not found then raise exception 'Código % não encontrado no estoque.', c; end if;
    if u.status <> 'estoque' then raise exception 'O código % já foi retirado.', c; end if;
  end loop;

  for g in
    select peca_id, array_agg(id) as ids, count(*)::int as qtd
      from pecas_unidades
     where upper(btrim(codigo)) = any (select upper(x) from unnest(cods) x)
     group by peca_id
  loop
    insert into pecas_movimentos (peca_id, tipo, quantidade, centro_custo, chamado, observacao)
    values (g.peca_id, 'saida', g.qtd, cc, left(btrim(coalesce(p_chamado, '')), 50), left(coalesce(p_observacao, ''), 1000))
    returning id into v_mov;
    update pecas_unidades set status = 'retirada', saida_movimento_id = v_mov, atualizado_em = now()
     where id = any (g.ids);
  end loop;
  return array_length(cods, 1);
end $$;

revoke execute on function public.entrada_pecas(text, text, text[], text) from public, anon;
revoke execute on function public.retirar_pecas(text[], text, text, text) from public, anon;
grant execute on function public.entrada_pecas(text, text, text[], text) to authenticated;
grant execute on function public.retirar_pecas(text[], text, text, text) to authenticated;

do $$ begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'pecas_unidades') then
    alter publication supabase_realtime add table public.pecas_unidades;
  end if;
end $$;

notify pgrst, 'reload schema';
select 'Help Desk Matriz: service tag e peças por unidade aplicados ✓' as resultado;
