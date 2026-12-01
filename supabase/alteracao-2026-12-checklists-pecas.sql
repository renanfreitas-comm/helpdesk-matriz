-- Alteração dez/2026: checklists de máquinas, termo de responsabilidade e
-- estoque de peças (SSD/RAM). O mesmo conteúdo já está no schema.sql;
-- este arquivo é só para rodar a mudança isolada no SQL Editor.

-- ==================================================================
-- MÁQUINAS: CHECKLISTS DE MANUTENÇÃO / CONFIGURAÇÃO E TERMO (dez/2026)
-- ==================================================================
-- checklist (jsonb), preenchido pelo pop-up da tela de Máquinas:
--   { "manutencao":   { "diagnostico": "...", "laudo": "...",
--                       "resolucao": "formatacao|troca_peca|ajuste|limpeza|outro",
--                       "resolucaoDescricao": "...",
--                       "formatacao": { "formatar": true, "configurar": true,
--                                       "nable_dominio": true, "firmware": true } },
--     "configuracao": { "formatacao": true, "configuracao": true, "nable_dominio": true } }
-- tipo_destino: 'backoffice' ou 'loja'. Máquina de backoffice só pode ir
-- para "Entregue" com o termo de responsabilidade (PDF/JPEG) anexado.
alter table public.maquinas add column if not exists tipo_destino text not null default '';
alter table public.maquinas add column if not exists checklist jsonb not null default '{}'::jsonb;
alter table public.maquinas add column if not exists termo_path text;
alter table public.maquinas add column if not exists termo_nome text;
do $$ begin
  alter table public.maquinas add constraint maquinas_tipo_destino_chk
    check (tipo_destino in ('', 'backoffice', 'loja'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.maquinas add constraint maquinas_termo_chk
    check (char_length(coalesce(termo_path, '')) <= 500 and char_length(coalesce(termo_nome, '')) <= 300
           and pg_column_size(checklist) <= 20000);
exception when duplicate_object then null; end $$;

-- O que ainda falta para a máquina poder ser marcada como Entregue.
create or replace function public.maquina_pendencias(m public.maquinas)
returns text[] language plpgsql stable set search_path = public as $$
declare
  c jsonb := coalesce(m.checklist, '{}'::jsonb);
  p text[] := '{}';
begin
  if m.status = 'manutencao' then
    if btrim(coalesce(c #>> '{manutencao,diagnostico}', '')) = '' then p := p || 'Diagnóstico técnico'::text; end if;
    if btrim(coalesce(c #>> '{manutencao,laudo}', '')) = '' then p := p || 'Laudo'::text; end if;
    if btrim(coalesce(c #>> '{manutencao,resolucao}', '')) = '' then p := p || 'Resolução do problema'::text;
    elsif c #>> '{manutencao,resolucao}' = 'formatacao' then
      if coalesce(c #>> '{manutencao,formatacao,formatar}', '') <> 'true' then p := p || 'Formatar'::text; end if;
      if coalesce(c #>> '{manutencao,formatacao,configurar}', '') <> 'true' then p := p || 'Configurar'::text; end if;
      if coalesce(c #>> '{manutencao,formatacao,nable_dominio}', '') <> 'true' then p := p || 'Conferir N-able e domínio'::text; end if;
      if coalesce(c #>> '{manutencao,formatacao,firmware}', '') <> 'true' then p := p || 'Verificar integridade do firmware'::text; end if;
    end if;
  elsif m.status = 'ativa' then
    if coalesce(c #>> '{configuracao,formatacao}', '') <> 'true' then p := p || 'Formatação'::text; end if;
    if coalesce(c #>> '{configuracao,configuracao}', '') <> 'true' then p := p || 'Configuração'::text; end if;
    if coalesce(c #>> '{configuracao,nable_dominio}', '') <> 'true' then p := p || 'Conferir N-able e domínio'::text; end if;
    if m.tipo_destino = '' then p := p || 'Tipo da máquina (Backoffice ou Loja)'::text;
    elsif m.tipo_destino = 'backoffice' and btrim(coalesce(m.termo_path, '')) = '' then
      p := p || 'Termo de responsabilidade anexado (PDF ou JPEG)'::text;
    end if;
  end if;
  return p;
end $$;

create or replace function public.tg_maquina_checklist()
returns trigger language plpgsql set search_path = public as $$
declare pend text[];
begin
  if auth.uid() is null then return new; end if;   -- migração/SQL Editor
  if btrim(coalesce(new.termo_path, '')) = '' then
    new.termo_path := null; new.termo_nome := null;
  elsif new.termo_path not like new.id || '/%' then
    raise exception 'Termo de responsabilidade inválido para esta máquina.';
  end if;
  if new.armazenamento = 'entregue' and (
       tg_op = 'INSERT'
       or old.armazenamento is distinct from 'entregue'
       or old.status is distinct from new.status
       or old.checklist is distinct from new.checklist
       or old.tipo_destino is distinct from new.tipo_destino
       or old.termo_path is distinct from new.termo_path) then
    pend := public.maquina_pendencias(new);
    if coalesce(array_length(pend, 1), 0) > 0 then
      raise exception 'Checklist incompleto. Falta: %', array_to_string(pend, ', ');
    end if;
  end if;
  return new;
end $$;
drop trigger if exists maquinas_checklist on public.maquinas;
create trigger maquinas_checklist before insert or update on public.maquinas
  for each row execute function public.tg_maquina_checklist();

-- Storage: termos de responsabilidade em "termos/<id da máquina>/<arquivo>".
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('termos', 'termos', false, 10485760, array['application/pdf', 'image/jpeg'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists termos_ler on storage.objects;
drop policy if exists termos_enviar on storage.objects;
drop policy if exists termos_excluir on storage.objects;
create policy termos_ler on storage.objects for select to authenticated
  using (bucket_id = 'termos' and (select public.eh_membro()));
create policy termos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'termos' and (select public.eh_membro()));
create policy termos_excluir on storage.objects for delete to authenticated
  using (bucket_id = 'termos' and (select public.eh_membro()));

-- ==================================================================
-- ESTOQUE DE PEÇAS: SSD E MEMÓRIA RAM (dez/2026)
-- ==================================================================
-- pecas: o saldo de cada peça. O saldo só muda por um movimento
-- (entrada ou retirada) — ninguém edita o número na mão.
-- pecas_movimentos: entradas e retiradas. Na retirada, o responsável é
-- sempre quem está logado (preenchido pelo banco) e o centro de custo é
-- obrigatório, só números (ex.: 9915). Movimentos não são editados nem
-- apagados.
create table if not exists public.pecas (
  id              text primary key default gen_random_uuid()::text,
  tipo            text not null check (tipo in ('ssd', 'ram')),
  descricao       text not null check (char_length(btrim(descricao)) between 1 and 200),
  saldo           integer not null default 0 check (saldo >= 0),
  criado_por_uid  uuid,
  criado_por_nome text,
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now()
);
create unique index if not exists pecas_tipo_descricao_uidx on public.pecas (tipo, lower(btrim(descricao)));

create table if not exists public.pecas_movimentos (
  id               text primary key default gen_random_uuid()::text,
  peca_id          text not null references public.pecas (id) on delete cascade,
  tipo             text not null check (tipo in ('entrada', 'saida')),
  quantidade       integer not null check (quantidade between 1 and 10000),
  centro_custo     text not null default '' check (centro_custo ~ '^[0-9]{0,10}$'),
  chamado          text not null default '' check (char_length(chamado) <= 50),
  observacao       text not null default '' check (char_length(observacao) <= 1000),
  responsavel_uid  uuid,
  responsavel_nome text,
  criado_em        timestamptz not null default now(),
  constraint pecas_mov_centro_custo_saida check (tipo <> 'saida' or centro_custo ~ '^[0-9]{1,10}$')
);
create index if not exists pecas_movimentos_peca_idx on public.pecas_movimentos (peca_id, criado_em desc);
create index if not exists pecas_movimentos_data_idx on public.pecas_movimentos (criado_em desc);

drop trigger if exists pecas_regras on public.pecas;
create trigger pecas_regras before insert or update on public.pecas
  for each row execute function public.tg_autoria();

create or replace function public.tg_pecas_saldo()
returns trigger language plpgsql as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' then
    new.saldo := 0;                     -- o saldo inicial vem da primeira entrada
  else
    new.tipo := old.tipo;
    if coalesce(current_setting('hd.mov_peca', true), '') <> 'sim' then
      new.saldo := old.saldo;           -- só um movimento altera o saldo
    end if;
  end if;
  return new;
end $$;
drop trigger if exists pecas_saldo on public.pecas;
create trigger pecas_saldo before insert or update on public.pecas
  for each row execute function public.tg_pecas_saldo();

create or replace function public.tg_pecas_movimento()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    new.responsavel_uid := auth.uid();
    new.responsavel_nome := public.meu_nome();
    new.criado_em := now();
  end if;
  new.centro_custo := btrim(new.centro_custo);

  perform set_config('hd.mov_peca', 'sim', true);
  if new.tipo = 'entrada' then
    update pecas set saldo = saldo + new.quantidade where id = new.peca_id;
  else
    update pecas set saldo = saldo - new.quantidade
     where id = new.peca_id and saldo >= new.quantidade;
    if not found then
      perform set_config('hd.mov_peca', '', true);
      raise exception 'Saldo insuficiente para esta retirada.';
    end if;
  end if;
  perform set_config('hd.mov_peca', '', true);
  return new;
end $$;
drop trigger if exists pecas_movimentos_regras on public.pecas_movimentos;
create trigger pecas_movimentos_regras before insert on public.pecas_movimentos
  for each row execute function public.tg_pecas_movimento();

alter table public.pecas            enable row level security;
alter table public.pecas_movimentos enable row level security;
revoke all on public.pecas, public.pecas_movimentos from anon;

drop policy if exists pecas_ler on public.pecas;
drop policy if exists pecas_criar on public.pecas;
drop policy if exists pecas_editar on public.pecas;
drop policy if exists pecas_excluir on public.pecas;
create policy pecas_ler on public.pecas for select to authenticated
  using ((select public.eh_membro()));
create policy pecas_criar on public.pecas for insert to authenticated
  with check ((select public.eh_membro()));
create policy pecas_editar on public.pecas for update to authenticated
  using ((select public.eh_membro())) with check ((select public.eh_membro()));
create policy pecas_excluir on public.pecas for delete to authenticated
  using ((select public.eh_admin()));

drop policy if exists pecas_mov_ler on public.pecas_movimentos;
drop policy if exists pecas_mov_criar on public.pecas_movimentos;
create policy pecas_mov_ler on public.pecas_movimentos for select to authenticated
  using ((select public.eh_membro()));
create policy pecas_mov_criar on public.pecas_movimentos for insert to authenticated
  with check ((select public.eh_membro()));

-- Tempo real nas tabelas novas.
do $$
declare t text;
begin
  foreach t in array array['pecas', 'pecas_movimentos'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
select 'Help Desk Matriz: checklists de máquinas e estoque de peças aplicados ✓' as resultado;
