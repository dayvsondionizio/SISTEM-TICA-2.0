import { supabase } from '../supabaseClient';
import { groqChat } from '../groqClient';

/** Rascunho da "Fazer Apuração" (tabela icms_apuracao_rascunhos): um por cliente e mês. */
const TABELA = 'icms_apuracao_rascunhos';

export interface ResumoRascunho { id: string; mes: string; nomeArquivo: string; comprasTotal: number | null; atualizadoEm: string; atualizadoPor: string | null; qtdAjustes: number }
export interface RascunhoCompleto extends ResumoRascunho { cabecalho: unknown[]; linhas: unknown[][]; ajustes: [number, Record<string, unknown>][]; comprasOrigem: string | null }

const faltaTabela = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|schema cache|could not find the table/i.test(e.message ?? ''));
export class TabelaRascunhoFalta extends Error {}

export async function listarRascunhos(clienteId: string): Promise<ResumoRascunho[]> {
  const { data, error } = await supabase.from(TABELA)
    .select('id, mes, nome_arquivo, compras_total, atualizado_em, atualizado_por, ajustes')
    .eq('cliente_id', clienteId).order('atualizado_em', { ascending: false });
  if (error) { if (faltaTabela(error)) throw new TabelaRascunhoFalta(); throw new Error(error.message); }
  return (data ?? []).map(r => ({
    id: r.id, mes: r.mes, nomeArquivo: r.nome_arquivo ?? '', comprasTotal: r.compras_total ?? null,
    atualizadoEm: r.atualizado_em, atualizadoPor: r.atualizado_por ?? null, qtdAjustes: Array.isArray(r.ajustes) ? r.ajustes.length : 0,
  }));
}

/** Clientes que têm rascunho da Fazer Apuração (id do cliente → meses), para sinalizar na tela inicial. Sem a tabela, volta vazio. */
export async function clientesComRascunho(): Promise<Map<string, string[]>> {
  const { data, error } = await supabase.from(TABELA).select('cliente_id, mes');
  const m = new Map<string, string[]>();
  if (error) return m;
  (data ?? []).forEach(r => m.set(r.cliente_id, [...(m.get(r.cliente_id) ?? []), r.mes]));
  return m;
}

export async function carregarRascunho(id: string): Promise<RascunhoCompleto> {
  const { data, error } = await supabase.from(TABELA).select('*').eq('id', id).single();
  if (error) throw new Error(error.message);
  return {
    id: data.id, mes: data.mes, nomeArquivo: data.nome_arquivo ?? '', comprasTotal: data.compras_total ?? null,
    atualizadoEm: data.atualizado_em, atualizadoPor: data.atualizado_por ?? null, qtdAjustes: (data.ajustes ?? []).length,
    cabecalho: data.cabecalho ?? [], linhas: data.linhas ?? [], ajustes: data.ajustes ?? [], comprasOrigem: data.compras_origem ?? null,
  };
}

export async function salvarRascunho(r: { clienteId: string; mes: string; nomeArquivo: string; cabecalho: unknown[]; linhas: unknown[][]; ajustes: [number, Record<string, unknown>][]; comprasTotal: number | null; comprasOrigem: string | null }) {
  const { data: u } = await supabase.auth.getUser();
  const { error } = await supabase.from(TABELA).upsert({
    id: `${r.clienteId}|${r.mes}`, cliente_id: r.clienteId, mes: r.mes, nome_arquivo: r.nomeArquivo,
    cabecalho: r.cabecalho, linhas: r.linhas, ajustes: r.ajustes, compras_total: r.comprasTotal, compras_origem: r.comprasOrigem,
    atualizado_em: new Date().toISOString(), atualizado_por: u.user?.email ?? null,
  }, { onConflict: 'id' });
  if (error) throw new Error(faltaTabela(error) ? 'A tabela de rascunhos da apuração ainda não existe no Supabase.' : `Não foi possível salvar o rascunho: ${error.message}`);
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
