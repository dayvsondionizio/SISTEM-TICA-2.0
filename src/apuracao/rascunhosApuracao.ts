import { supabase } from '../supabaseClient';
import { groqChat } from '../groqClient';
import { arquivoDeLinhas, decidir, indexar, exportarExcel, type Decisao } from './motor';
import { carregarRegras } from './regrasBanco';

/** Rascunho da "Fazer Apuração" (tabela icms_apuracao_rascunhos): um por cliente e mês. */
const TABELA = 'icms_apuracao_rascunhos';

export interface ResumoRascunho { id: string; mes: string; nomeArquivo: string; comprasTotal: number | null; atualizadoEm: string; atualizadoPor: string | null; qtdAjustes: number; concluidoEm: string | null }
export interface RascunhoCompleto extends ResumoRascunho { cabecalho: unknown[]; linhas: unknown[][]; ajustes: [number, Record<string, unknown>][]; comprasOrigem: string | null }

const faltaTabela = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|schema cache|could not find the table/i.test(e.message ?? ''));
export class TabelaRascunhoFalta extends Error {}

const faltaColuna = (e: { code?: string; message?: string } | null) => !!e && (e.code === '42703' || /concluido_em/i.test(e.message ?? ''));

export async function listarRascunhos(clienteId: string): Promise<ResumoRascunho[]> {
  const campos = 'id, mes, nome_arquivo, compras_total, atualizado_em, atualizado_por, ajustes';
  const consulta = (c: string) => supabase.from(TABELA).select(c).eq('cliente_id', clienteId).order('atualizado_em', { ascending: false });
  let res = await consulta(`${campos}, concluido_em`);
  // banco ainda sem a coluna concluido_em: lista sem ela
  if (faltaColuna(res.error)) res = await consulta(campos);
  const { data, error } = res as { data: any[] | null; error: { code?: string; message: string } | null };
  if (error) { if (faltaTabela(error)) throw new TabelaRascunhoFalta(); throw new Error(error.message); }
  return (data ?? []).map(r => ({
    id: r.id, mes: r.mes, nomeArquivo: r.nome_arquivo ?? '', comprasTotal: r.compras_total ?? null,
    atualizadoEm: r.atualizado_em, atualizadoPor: r.atualizado_por ?? null, qtdAjustes: Array.isArray(r.ajustes) ? r.ajustes.length : 0,
    concluidoEm: (r as { concluido_em?: string | null }).concluido_em ?? null,
  }));
}

/** Clientes que têm rascunho da Fazer Apuração (id do cliente → meses), para sinalizar na tela inicial. Sem a tabela, volta vazio. */
export async function clientesComRascunho(): Promise<Map<string, string[]>> {
  let res = await supabase.from(TABELA).select('cliente_id, mes, concluido_em');
  if (faltaColuna(res.error)) res = await supabase.from(TABELA).select('cliente_id, mes') as typeof res;
  const { data, error } = res as { data: any[] | null; error: { code?: string; message: string } | null };
  const m = new Map<string, string[]>();
  if (error) return m;
  (data ?? []).filter(r => !(r as { concluido_em?: string | null }).concluido_em)
    .forEach(r => m.set(r.cliente_id, [...(m.get(r.cliente_id) ?? []), r.mes]));
  return m;
}

export async function carregarRascunho(id: string): Promise<RascunhoCompleto> {
  const { data, error } = await supabase.from(TABELA).select('*').eq('id', id).single();
  if (error) throw new Error(error.message);
  return {
    id: data.id, mes: data.mes, nomeArquivo: data.nome_arquivo ?? '', comprasTotal: data.compras_total ?? null,
    atualizadoEm: data.atualizado_em, atualizadoPor: data.atualizado_por ?? null, qtdAjustes: (data.ajustes ?? []).length,
    cabecalho: data.cabecalho ?? [], linhas: data.linhas ?? [], ajustes: data.ajustes ?? [], comprasOrigem: data.compras_origem ?? null, concluidoEm: data.concluido_em ?? null,
  };
}

export async function salvarRascunho(r: { clienteId: string; mes: string; nomeArquivo: string; cabecalho: unknown[]; linhas: unknown[][]; ajustes: [number, Record<string, unknown>][]; comprasTotal: number | null; comprasOrigem: string | null }) {
  const { data: u } = await supabase.auth.getUser();
  const linha = {
    id: `${r.clienteId}|${r.mes}`, cliente_id: r.clienteId, mes: r.mes, nome_arquivo: r.nomeArquivo,
    cabecalho: r.cabecalho, linhas: r.linhas, ajustes: r.ajustes, compras_total: r.comprasTotal, compras_origem: r.comprasOrigem,
    atualizado_em: new Date().toISOString(), atualizado_por: u.user?.email ?? null,
  };
  // salvar de novo reabre o rascunho: se o mês já tinha sido concluído antes, volta a aparecer nas listas
  let { error } = await supabase.from(TABELA).upsert({ ...linha, concluido_em: null }, { onConflict: 'id' });
  if (faltaColuna(error)) ({ error } = await supabase.from(TABELA).upsert(linha, { onConflict: 'id' }));
  if (error) throw new Error(faltaTabela(error) ? 'A tabela de rascunhos da apuração ainda não existe no Supabase.' : `Não foi possível salvar o rascunho: ${error.message}`);
}

/** Baixa a planilha da sistemática (layout da analista) do mês guardado: usa a decisão final gravada ao finalizar. */
export async function baixarPlanilhaDoRascunho(id: string, clienteId: string, clienteNome: string) {
  const r = await carregarRascunho(id);
  const arq = arquivoDeLinhas(r.nomeArquivo, r.cabecalho, r.linhas, r.mes);
  const temFinal = r.linhas.length > 0 && (r.linhas[0] as unknown[]).length > 19;
  // rascunhos antigos (sem a decisão final gravada): refaz pelas regras atuais + ajustes guardados
  const idx = temFinal ? null : indexar((await carregarRegras(clienteId)).mem);
  const ajustes = new Map(r.ajustes);
  const dec = new Map<number, Decisao>();
  arq.itens.forEach((it, i) => {
    const linha = r.linhas[i] as unknown[];
    const d: Decisao = temFinal
      ? { incluir: linha[19] === 1, aliq: Number(linha[20]) || 20.5, credSn: 0, origem: 'manual', motivo: '' }
      : { ...decidir(it, idx!), ...(ajustes.get(it.id) as Partial<Decisao> | undefined) };
    dec.set(it.id, d);
  });
  exportarExcel(`${clienteNome} ${r.mes.replace('/', '-')}.xlsx`, arq.cabecalho, arq.itens, dec);
}

/** O relatório do mês foi salvo no histórico: o rascunho sai das listas, mas a planilha continua guardada para baixar. */
export async function marcarRascunhoConcluido(clienteId: string, mes: string) {
  await supabase.from(TABELA).update({ concluido_em: new Date().toISOString() }).eq('id', `${clienteId}|${mes}`);
}

export async function excluirRascunho(id: string) {
  const { error } = await supabase.from(TABELA).delete().eq('id', id);
  if (error && !faltaTabela(error)) throw new Error(`Não foi possível excluir o rascunho: ${error.message}`);
}

/** Lê o total de compras para comercialização num print do Questor (mesma leitura da Nova Apuração). */
export async function lerComprasDoPrint(file: File): Promise<number> {
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  const prompt = `Aja como um transcritor OCR especializado em matrizes fiscais. Encontre estritamente as linhas cuja natureza de operação comece com 1.102, 1.403, 2.102 ou 2.403 (e também seus derivados como 1.102.001, 1.403.001 etc).
Extraia o código e o valor exato formatado na coluna "Vlr Contábil" (na extrema direita da linha).
Não tente realizar nenhum cálculo ou soma. Sua resposta DEVE SER UNICAMENTE, OBRIGATORIAMENTE E ESTRITAMENTE um array JSON puro. Exemplo válido:
[
  {"cfop": "1.102", "valor": 519544.17},
  {"cfop": "1.102.001", "valor": 61796.88}
]
NENHUMA PALAVRA OU EXPLICAÇÃO DEVE SER ESCRITA NA RESPOSTA ALÉM DO ARRAY JSON.`;
  const response = await groqChat({
    model: 'qwen/qwen3.8-27b',
    messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: `data:${file.type};base64,${base64}` } }] }],
    temperature: 0, max_tokens: 500,
  });
  if (!response.ok) { const e = await response.json().catch(() => ({})); throw new Error(e.error?.message || `Erro ${response.status}`); }
  const data = await response.json();
  const match = String(data.choices?.[0]?.message?.content ?? '').match(/\[.*\]/s);
  if (!match) throw new Error('A IA não conseguiu ler as linhas do relatório.');
  return (JSON.parse(match[0]) as { valor?: number }[]).reduce((s, c) => s + (c.valor || 0), 0);
}
