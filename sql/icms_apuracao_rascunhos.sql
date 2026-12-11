-- Rascunhos da "Fazer Apuração": a planilha crua + ajustes da analista + valor de compras, para continuar depois.
-- Tabela NOVA e separada: não altera icms_auditorias, icms_rascunhos, icms_clientes nem icms_regras_apuracao.
-- Um rascunho por cliente e mês (id = cliente_id|MM/AAAA). Pode rodar mais de uma vez.

create table if not exists public.icms_apuracao_rascunhos (
  id              text primary key,
  cliente_id      text not null,
  mes             text not null,
  nome_arquivo    text,
  cabecalho       jsonb not null,
  linhas          jsonb not null,                 -- linhas da planilha crua do Questor
  ajustes         jsonb not null default '[]'::jsonb, -- decisões alteradas pela analista (Manter/Trocar/alíquota)
  compras_total   numeric,                        -- compras para comercialização (print ou digitado)
  compras_origem  text,
  atualizado_em   timestamptz not null default now(),
  atualizado_por  text
);

create index if not exists icms_apuracao_rascunhos_cliente on public.icms_apuracao_rascunhos (cliente_id);

alter table public.icms_apuracao_rascunhos enable row level security;

drop policy if exists "rasc_apur_select" on public.icms_apuracao_rascunhos;
create policy "rasc_apur_select" on public.icms_apuracao_rascunhos for select to authenticated using (true);
drop policy if exists "rasc_apur_insert" on public.icms_apuracao_rascunhos;
create policy "rasc_apur_insert" on public.icms_apuracao_rascunhos for insert to authenticated with check (true);
drop policy if exists "rasc_apur_update" on public.icms_apuracao_rascunhos;
create policy "rasc_apur_update" on public.icms_apuracao_rascunhos for update to authenticated using (true) with check (true);
-- rascunho pode ser apagado (ao finalizar o mês ou pelo botão Excluir)
drop policy if exists "rasc_apur_delete" on public.icms_apuracao_rascunhos;
create policy "rasc_apur_delete" on public.icms_apuracao_rascunhos for delete to authenticated using (true);

-- (dez/2026) marca quando o relatório do mês foi salvo no histórico: o rascunho sai das listas, mas a planilha continua guardada para baixar
alter table public.icms_apuracao_rascunhos add column if not exists concluido_em timestamptz;
