import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { carregarClientes, type AuditoriaSalva, type SummaryRowSalvo } from './storage';
import { nomeGrupoNcm4, nomeSubgrupoNcm6, type RankingIcms } from './rankingIcms';

const normNome = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

export function formatarCnpjExibicao(v?: string): string {
  // Aceita letras também (CNPJ alfanumérico). Qualquer entrada com 14 caracteres sai como 00.000.000/0000-00.
  const limpo = (v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (limpo.length === 14) return limpo.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, '$1.$2.$3/$4-$5');
  return (v ?? '').trim();
}

/** CNPJ do cliente cadastrado cujo nome bate com o da apuração. Aceita diferença de maiúsculas, acento e pontuação;
 *  se não bater exatamente, só usa um nome parecido quando for o único candidato. */
export function acharCnpj(clientes: { nome: string; cnpj: string }[], nomeEmpresa: string): string | undefined {
  const alvo = normNome(nomeEmpresa);
  if (!alvo) return undefined;
  const comCnpj = clientes.filter(c => (c.cnpj ?? '').trim() !== '');
  let achado = comCnpj.find(c => normNome(c.nome) === alvo);
  if (!achado) {
    const parecidos = comCnpj.filter(c => { const n = normNome(c.nome); return n.length >= 4 && alvo.length >= 4 && (n.startsWith(alvo) || alvo.startsWith(n)); });
    if (parecidos.length === 1) achado = parecidos[0];
  }
  return achado ? formatarCnpjExibicao(achado.cnpj) : undefined;
}

export function useCnpjPorNome(nomeEmpresa: string | undefined): string | undefined {
  const [cnpj, setCnpj] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (!nomeEmpresa) return;
    let ativo = true;
    carregarClientes().then(lista => { if (ativo) setCnpj(acharCnpj(lista, nomeEmpresa)); });
    return () => { ativo = false; };
  }, [nomeEmpresa]);
  return cnpj;
}

// ─── TIPOS INTERNOS (espelham os de App.tsx) ─────────────────────────────────
interface SimplesSupplierData {
  name: string;
  productName?: string;
  originalValue: number;
  newValue: number;
  economy: number;
  productTotal: number;
}

const fmtBRL = (v: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

// ─── PADRÃO VISUAL · CONTADOR DE PADARIAS ────────────────────────────────────
// Paleta: papel off-white, tinta quase-preta, dourado de destaque, bloco escuro.
// Tipografia: Newsreader (serif, títulos/números) + IBM Plex Sans (corpo/tabelas).
const INK = '#13264F';
const GOLD = '#8C6F12';
const GOLD_LIGHT = '#E0C25E';
const POSITIVE = '#3F6B4A';
const NEGATIVE = '#A33B3B';

const thCls = 'py-3 pr-3 text-left text-[10px] uppercase tracking-wider text-[#646C7D] font-medium';
const thClsRight = 'py-3 pl-3 text-right text-[10px] uppercase tracking-wider text-[#646C7D] font-medium';
const rowCls = (idx: number) => `border-b border-[#EFE8DC] ${idx % 2 === 0 ? 'bg-[#F8F5F0]' : 'bg-transparent'}`;

// ─── RELATÓRIO ICMS (idêntico ao PrintableReport de App.tsx) ─────────────────
interface IcmsReportProps {
  data: SimplesSupplierData[];
  summaryTable: SummaryRowSalvo[];
  fileName: string;
  mes?: string;
  wheatPrintData?: any;
  ranking?: RankingIcms | null;
  cnpj?: string;
}

export function PrintableIcmsReport({ data, summaryTable, fileName, mes, wheatPrintData, ranking, cnpj }: IcmsReportProps) {
  const companyName = fileName.replace('AUDITORIA_', '').split('.')[0].replace(/_/g, ' ').toUpperCase();

  const totalSimples    = round(summaryTable.find(r => r.label.toUpperCase().includes('SIMPLES NACIONAL'))?.icmsAntecipado || 0);
  const totalNormal     = round(summaryTable.find(r =>
    r.label.toUpperCase() === 'NORMAL' ||
    (r.label.toUpperCase().includes('NORMAL') && !r.label.toUpperCase().includes('SIMPLES') && !r.label.toUpperCase().includes('PROJEÇÃO'))
  )?.icmsAntecipado || 0);
  const totalProjected  = round(summaryTable.find(r => r.label.includes('Projeção (Normal)'))?.icmsAntecipado || 0);
  const pagoRow = summaryTable.find(r => r.label.includes('Real'));
  const totalPagoReal   = pagoRow ? round(pagoRow.icmsAntecipado) : round(totalNormal + totalSimples);
  const totalProjetadoIdeal = round(totalPagoReal - totalSimples + totalProjected);
  const totalDiff       = round(totalPagoReal - totalProjetadoIdeal);

  const wheatQuestorTotal = wheatPrintData?.questorTotal ?? 0;
  const wheatFaltaPontos = wheatPrintData?.isConfirmed && !wheatPrintData.isOk && wheatPrintData.percentage !== null
    ? Math.max(0, round(7 - wheatPrintData.percentage))
    : 0;
  const wheatFaltaValor = wheatPrintData?.isConfirmed && !wheatPrintData.isOk
    ? Math.max(0, round(wheatQuestorTotal * 0.07 - wheatPrintData.selectedTotal))
    : 0;

  return (
    <div className="bg-[#EAE3D8] py-12 print:p-0 print:bg-white text-[#13264F] font-report">
      <div className="max-w-[210mm] mx-auto space-y-12 print:space-y-0 shadow-2xl print:shadow-none">

        {/* Página 1: Capa */}
        <div className="min-h-[297mm] bg-[#13264F] text-[#FBF8F3] flex flex-col justify-between p-16 break-after-page">
          <div className="flex items-start justify-between">
            <img src="/marca-branca.png" alt="Contador de Padarias" className="h-10 w-auto" />
            <p className="text-[10px] tracking-[0.3em] uppercase text-[#D6CBB8]">Relatório Estratégico Tributário</p>
          </div>
          <div className="space-y-4 max-w-2xl">
            <h1 className="font-display text-[56px] leading-[1.05]">Impacto</h1>
            <h1 className="font-display text-[56px] leading-[1.05]">Tributário</h1>
            <p className="font-display italic text-xl text-[#E0C25E] mt-6 pb-4 border-b border-white/15 inline-block max-w-lg leading-snug">
              nas Compras de Fornecedores do Simples Nacional
            </p>
          </div>
          <div className="text-right">
            <p className="text-lg font-medium text-[#D6CBB8]">
              Análise estratégica para empresa <span className="text-[#FBF8F3] font-semibold">{companyName}</span>
            </p>
            {cnpj && <p className="text-sm font-medium text-[#D6CBB8] mt-1">CNPJ {cnpj}</p>}
            {mes && <p className="text-base font-medium text-[#E0C25E] mt-1">{mes}</p>}
          </div>
        </div>

        {/* Página 2: Introdução */}
        <div className="min-h-[297mm] bg-[#FBF8F3] p-16 flex flex-col justify-center break-after-page">
          <p className="font-display italic text-2xl text-[#4A556B] mb-10">Prezado(a) cliente,</p>
          <div className="space-y-7 text-[15px] leading-[1.8] text-[#4A556B] max-w-2xl">
            <p>
              Gostaríamos de compartilhar algumas informações importantes relacionadas aos fornecedores que você está adquirindo insumos ou mercadorias para revenda, os quais são optantes pelo regime tributário do Simples Nacional.
            </p>
            <p>
              Conforme mencionado anteriormente, quando sua empresa adquire produtos tributados de ICMS de fornecedores do Simples Nacional no estado de Pernambuco, a carga tributária média do ICMS aumenta de{' '}
              <span className="font-semibold text-[#13264F]">5,5% para 25,5%</span>, devido à sistemática de panificação à qual sua empresa é optante.
            </p>
            <p>
              Com base nessa informação, preparamos uma planilha contendo a lista dos fornecedores do Simples Nacional e os respectivos produtos tributados de ICMS que você está adquirindo. É importante ressaltar que o objetivo dessa lista é proporcionar uma maior transparência e auxiliá-lo(a) na análise das condições comerciais oferecidas pelos fornecedores.
            </p>
          </div>
        </div>

        {/* Página 3: Ranking do ICMS antecipado por grupo (só quando a apuração guardou o ranking) */}
        {ranking && <PaginaRankingIcms ranking={ranking} nomeEmpresa={companyName} cnpj={cnpj} mes={mes} quebra />}

        {/* Página 3+: Tabela */}
        <div className="min-h-[297mm] bg-[#FBF8F3] p-14 break-after-page">
          <h2 className="font-display text-2xl text-[#13264F] mb-6">Fornecedores do Simples Nacional</h2>
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="border-b border-[#13264F]">
                <th className={thCls}>Nome do Fornec do Simples Nacional</th>
                <th className={thCls}>Nome do Produto</th>
                <th className={thClsRight}>Valor Total Prod Período</th>
                <th className={thClsRight}>Valor do ICMS a Pagar</th>
                <th className={thClsRight}>Valor de ICMS que teria pago (Reg Normal)</th>
                <th className={thClsRight}>Diferença</th>
              </tr>
            </thead>
            <tbody>
              {data.map((item, idx) => (
                <tr key={idx} className={rowCls(idx)}>
                  <td className="py-3 pr-3 font-medium text-[#13264F]">{item.name}</td>
                  <td className="py-3 pr-3 text-[#4A556B]">{item.productName}</td>
                  <td className="py-3 pr-3 text-right tabular-nums text-[#4A556B]">{fmtBRL(item.productTotal)}</td>
                  <td className="py-3 pr-3 text-right tabular-nums font-medium text-[#13264F]">{fmtBRL(item.originalValue)}</td>
                  <td className="py-3 pr-3 text-right tabular-nums font-medium text-[#8C6F12]">{fmtBRL(item.newValue)}</td>
                  <td className="py-3 pl-3 text-right tabular-nums font-semibold text-[#13264F]">{fmtBRL(item.economy)}</td>
                </tr>
              ))}
              <tr className="border-t-2 border-[#13264F] font-semibold text-[12px]">
                <td colSpan={2} className="py-4 pr-3 text-right uppercase tracking-wide text-[10px] text-[#4A556B]">Total</td>
                <td className="py-4 pr-3 text-right tabular-nums">{fmtBRL(data.reduce((a, b) => a + b.productTotal, 0))}</td>
                <td className="py-4 pr-3 text-right tabular-nums">{fmtBRL(data.reduce((a, b) => a + b.originalValue, 0))}</td>
                <td className="py-4 pr-3 text-right tabular-nums text-[#8C6F12]">{fmtBRL(data.reduce((a, b) => a + b.newValue, 0))}</td>
                <td className="py-4 pl-3 text-right tabular-nums">{fmtBRL(data.reduce((a, b) => a + b.economy, 0))}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Página: Conclusão */}
        <div className="min-h-[297mm] bg-[#FBF8F3] px-16 py-14 flex flex-col justify-center break-after-page">
          <div className="space-y-6 text-[15px] leading-[1.8] text-[#4A556B] max-w-2xl">
            <p>
              Ao adquirir produtos tributados de ICMS de fornecedores enquadrados no Simples Nacional (conforme tabela), o valor total de ICMS gerado foi de{' '}
              <span className="font-semibold text-[#13264F]">{fmtBRL(totalSimples)}</span>.
            </p>
            <p>
              No entanto, se tivéssemos adquirido os mesmos produtos de fornecedores do Regime Normal de apuração, o ICMS seria de apenas{' '}
              <span className="font-semibold text-[#13264F]">{fmtBRL(totalProjected)}</span>.
            </p>
            <p className="font-display italic text-[28px] leading-snug" style={{ color: NEGATIVE }}>
              Isso destaca uma diferença notável de {fmtBRL(totalDiff)}.
            </p>
            <p>
              Considerando o cenário global da empresa, o valor total pago de ICMS (Normal + Simples Nacional) foi de{' '}
              <span className="font-semibold text-[#13264F]">{fmtBRL(totalPagoReal)}</span>, enquanto o valor ideal projetado seria de{' '}
              <span className="font-semibold text-[#13264F]">{fmtBRL(totalProjetadoIdeal)}</span>.
            </p>

            {wheatPrintData?.isConfirmed && (
              <p className="border-l-2 border-[#D3AF37] pl-6 py-1 text-[#4A556B] break-inside-avoid">
                A título de Validação Técnica da Sistemática de Panificação, registramos um montante total de compras para comercialização de{' '}
                <span className="font-semibold whitespace-nowrap text-[#13264F]">{fmtBRL(wheatPrintData.questorTotal || 0)}</span>, no qual identificamos{' '}
                <span className="font-semibold whitespace-nowrap text-[#13264F]">{fmtBRL(wheatPrintData.selectedTotal)}</span> em aquisições validadas pelo analista como insumos de panificação (trigo/pré-misturas), alcançando o índice de{' '}
                <span className="font-display italic font-semibold ml-2" style={{ color: GOLD, fontSize: '1.4em' }}>
                  {wheatPrintData.percentage ? wheatPrintData.percentage.toFixed(2).replace('.', ',') : '0,00'}%
                </span>{' '}
                neste mês. {wheatFaltaPontos > 0 ? (
                  <>Faltaram <span className="font-semibold" style={{ color: NEGATIVE }}>{wheatFaltaPontos.toFixed(2).replace('.', ',')} pontos percentuais</span> para atingir a meta de 7% — o equivalente a aproximadamente{' '}
                    <span className="font-semibold" style={{ color: NEGATIVE }}>{fmtBRL(wheatFaltaValor)}</span>{' '}
                    a mais em compras de insumos de panificação, mantida a mesma base de compras. </>
                ) : null}
                O enquadramento definitivo na sistemática é apurado ao final do semestre.
              </p>
            )}

            <p>
              Recomendamos que você verifique cuidadosamente os produtos listados na planilha e considere a possibilidade de negociar melhores condições com seus fornecedores. É possível que, ao estabelecer uma comunicação clara e transparente, seja viável obter descontos financeiros no boleto ou outras vantagens que possam equilibrar as contas e evitar uma operação onerosa.
            </p>
          </div>
        </div>

        {/* Página: Encerramento */}
        <div className="min-h-[297mm] bg-[#FBF8F3] p-16 flex flex-col justify-center">
          <div className="space-y-8 text-[15px] leading-[1.8] text-[#4A556B] max-w-2xl">
            <p>
              Caso necessite de suporte adicional para entender os aspectos tributários e as possibilidades de negociação, estamos à disposição para fornecer orientações personalizadas e auxiliá-lo(a) na busca por soluções que otimizem sua gestão financeira.
            </p>
            <p>
              Agradecemos pela confiança em nossos serviços e estamos comprometidos em ajudá-lo(a) a alcançar a eficiência tributária e a lucratividade sustentável em seu negócio.
            </p>
            <div className="pt-16 break-inside-avoid flex items-center gap-4">
              <img src="/marca-azul.png" alt="Contador de Padarias" className="h-7 w-auto" />
              <p className="font-display italic text-lg text-[#13264F]">Atenciosamente,</p>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}

// ─── RELATÓRIO TRIGO (idêntico ao bloco wheat de App.tsx) ────────────────────
interface TrigoReportProps {
  nomeEmpresa?: string;
  cnpj?: string;
  mesReferencia?: string;
  wheatPrintData: {
    selectedTotal: number;
    questorTotal: number | null;
    isOk: boolean;
    percentage: number | null;
    selectedItems: { description: string; supplier: string; ncm?: string; value: number }[];
  };
}

export function PrintableTrigoReport({ nomeEmpresa, cnpj, mesReferencia, wheatPrintData }: TrigoReportProps) {
  const questorTotal = wheatPrintData.questorTotal ?? 0;
  const faltaPontos = wheatPrintData.isOk || wheatPrintData.percentage === null
    ? 0
    : Math.max(0, round(7 - wheatPrintData.percentage));
  const faltaParaMeta = wheatPrintData.isOk
    ? 0
    : Math.max(0, round(questorTotal * 0.07 - wheatPrintData.selectedTotal));

  return (
    <div className="print:block p-14 bg-[#FBF8F3] min-h-screen text-[#13264F] font-report">
      <div className="max-w-[210mm] mx-auto">

        <div className="flex items-center justify-between border-b border-[#13264F] pb-6 mb-10">
          <div>
            <h1 className="font-display text-[30px] text-[#13264F] leading-tight">
              Validação Técnica <span className="text-[#959BA8]">–</span>{' '}
              <span className="italic" style={{ color: GOLD }}>Sistemática de Panificação</span>
            </h1>
            <p className="text-[14px] text-[#4A556B] font-medium mt-1">Relatório de auditoria e verificação da regra dos 7%</p>
            {nomeEmpresa && (
              <p className="text-[15px] font-semibold text-[#13264F] mt-3">
                {nomeEmpresa}
                {cnpj && <span className="text-[13px] font-normal text-[#646C7D] ml-2">CNPJ {cnpj}</span>}
              </p>
            )}
            {mesReferencia && <p className="text-[12px] text-[#646C7D] mt-0.5">Período de referência: {mesReferencia}</p>}
          </div>
          <img src="/marca-azul.png" alt="Contador de Padarias" className="h-8 w-auto shrink-0" />
        </div>

        <div className="grid grid-cols-2 gap-10 mb-12 pb-10 border-b border-[#E2D9CB]">
          <div>
            <p className="text-[10px] uppercase tracking-[0.2em] text-[#646C7D] font-medium mb-2">Total Validado</p>
            <p className="font-display text-[38px] leading-none tabular-nums" style={{ color: GOLD }}>
              {fmtBRL(wheatPrintData.selectedTotal)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] uppercase tracking-[0.2em] text-[#646C7D] font-medium mb-2">Total Compras Comercialização</p>
            <p className="font-display text-[38px] text-[#13264F] leading-none tabular-nums">
              {wheatPrintData.questorTotal ? fmtBRL(wheatPrintData.questorTotal) : 'Não informado'}
            </p>
          </div>
        </div>

        <div className="flex items-start justify-between gap-10 mb-8">
          <div>
            <p className="text-lg font-medium text-[#13264F] mb-2">% Trigo Apurado no Mês:</p>
            <p className="font-display font-semibold text-[42px] leading-none tabular-nums" style={{ color: wheatPrintData.isOk ? POSITIVE : NEGATIVE }}>
              {wheatPrintData.percentage ? `${wheatPrintData.percentage.toFixed(2).replace('.', ',')}%` : '0,00%'}
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className="text-[10px] uppercase tracking-[0.2em] text-[#646C7D] font-medium mb-2">Meta de Referência</p>
            <p className="font-display text-[28px] text-[#13264F] leading-none tabular-nums">7,00%</p>
          </div>
        </div>

        <p className="text-[12px] text-[#4A556B] leading-relaxed mb-14">
          {wheatPrintData.isOk
            ? 'Resultado parcial do mês. O enquadramento definitivo na sistemática de panificação é apurado ao final do semestre.'
            : <>
                Resultado parcial do mês, abaixo da meta de referência. O enquadramento definitivo é apurado ao final do semestre
                {faltaPontos > 0 && (
                  <>, mas faltaram <span className="font-semibold" style={{ color: NEGATIVE }}>{faltaPontos.toFixed(2).replace('.', ',')} pontos percentuais</span> para atingir os 7% neste mês — o equivalente a aproximadamente{' '}
                    <span className="font-semibold" style={{ color: NEGATIVE }}>{fmtBRL(faltaParaMeta)}</span>
                    {' '}a mais em compras de insumos de panificação (farinha e pré-misturas), mantida a mesma base de compras. Recomendamos reforçar essas compras no próximo mês para compensar a diferença</>
                )}.
              </>}
        </p>

        <h3 className="text-[11px] uppercase tracking-[0.2em] text-[#646C7D] font-medium mb-4 pb-3 border-b border-[#13264F]">
          Itens Classificados como Panificação (Marcados com ✓)
        </h3>
        <table className="w-full text-left text-[12px] border-collapse">
          <thead>
            <tr className="border-b border-[#13264F]">
              <th className={thCls}>Descrição do Produto (NCM 1101/1901)</th>
              <th className={thCls}>Fornecedor</th>
              <th className={thClsRight}>Valor Total</th>
            </tr>
          </thead>
          <tbody>
            {wheatPrintData.selectedItems.map((item, i) => (
              <tr key={i} className={rowCls(i)}>
                <td className="py-3 pr-3 font-medium text-[#13264F]">
                  {item.description}
                  {item.ncm && <span className="font-normal text-[#959BA8] text-[11px] ml-2">NCM: {item.ncm}</span>}
                </td>
                <td className="py-3 pr-3 text-[#4A556B]">{item.supplier}</td>
                <td className="py-3 pl-3 text-right tabular-nums font-medium text-[#13264F]">{fmtBRL(item.value)}</td>
              </tr>
            ))}
            {wheatPrintData.selectedItems.length === 0 && (
              <tr>
                <td colSpan={3} className="py-10 text-center text-[#959BA8] font-medium">Nenhum item marcado pelo analista.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── OVERLAY MULTI-MÊS ───────────────────────────────────────────────────────
interface PrintOverlayMultiProps {
  auditorias: AuditoriaSalva[];
  modo: 'icms' | 'trigo';
  onDone: () => void;
}

export function PrintOverlayMulti({ auditorias, modo, onDone }: PrintOverlayMultiProps) {
  const rnd = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

  const sorted = [...auditorias].sort((a, b) => {
    const toNum = (r: string) => { const [m, y] = r.split('/'); return parseInt(y||'0')*100+parseInt(m||'0'); };
    return toNum(a.mesReferencia) - toNum(b.mesReferencia);
  });

  const empresa = sorted[0]?.nomeEmpresa ?? '';
  const cnpjEmpresa = useCnpjPorNome(empresa);
  const periodoInicio = sorted[0]?.mesReferencia ?? '';
  const periodoFim = sorted[sorted.length - 1]?.mesReferencia ?? '';
  const periodo = periodoInicio === periodoFim ? periodoInicio : `${periodoInicio} a ${periodoFim}`;

  // Resultado da sistemática de panificação no período (enquadramento real, apurado no semestre)
  const totalQuestorTrigo = rnd(sorted.reduce((acc, a) => acc + (a.trigoQuestorTotal ?? 0), 0));
  const totalSelectedTrigo = rnd(sorted.reduce((acc, a) => acc + (a.trigoSelectedTotal ?? 0), 0));
  const totalPctTrigo = totalQuestorTrigo > 0 ? (totalSelectedTrigo / totalQuestorTrigo) * 100 : null;
  const totalOkTrigo = totalPctTrigo !== null && totalPctTrigo >= 7;
  const faltaPontosTotal = totalPctTrigo !== null && totalPctTrigo < 7 ? rnd(7 - totalPctTrigo) : 0;

  // O veredito (aprovado/reprovado) só é real quando a seleção é um semestre fechado (Jan-Jun ou Jul-Dez).
  // Qualquer outro recorte (2, 3, 4, 5 meses, ou 6 meses fora desse alinhamento) é apenas um checkpoint parcial.
  const mesesInfo = sorted.map(a => {
    const [m, y] = a.mesReferencia.split('/');
    return { m: parseInt(m || '0'), y: parseInt(y || '0') };
  });
  const isSemestreCompleto = mesesInfo.length === 6
    && mesesInfo[0].m % 6 === 1
    && mesesInfo.every((mo, i) => mo.y === mesesInfo[0].y && mo.m === mesesInfo[0].m + i);

  // Totais consolidados
  const totalSimples = rnd(sorted.reduce((acc, a) => {
    const ativos = a.fornecedores.filter(f => !f.descartado);
    return acc + ativos.reduce((s, f) => s + f.icmsPago, 0);
  }, 0));
  const totalProjetado = rnd(sorted.reduce((acc, a) => {
    const ativos = a.fornecedores.filter(f => !f.descartado);
    return acc + ativos.reduce((s, f) => s + f.icmsProjetado, 0);
  }, 0));
  const totalEconomia = rnd(sorted.reduce((acc, a) => {
    const ativos = a.fornecedores.filter(f => !f.descartado);
    return acc + ativos.reduce((s, f) => s + f.economia, 0);
  }, 0));
  const totalNormal = rnd(sorted.reduce((acc, a) => {
    const normalRow = (a.summaryTable ?? []).find(r =>
      r.label.toUpperCase() === 'NORMAL' ||
      (r.label.toUpperCase().includes('NORMAL') && !r.label.toUpperCase().includes('SIMPLES') && !r.label.toUpperCase().includes('PROJEÇÃO'))
    );
    return acc + (normalRow?.icmsAntecipado ?? 0);
  }, 0));
  const totalPagoReal = rnd(totalNormal + totalSimples);
  const totalProjetadoIdeal = rnd(totalNormal + totalProjetado);
  const totalDiff = rnd(totalPagoReal - totalProjetadoIdeal);

  const MESES_NOMES = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];

  useEffect(() => {
    const originalTitle = document.title;

    // Monta label do período baseado na quantidade e posição dos meses
    const getPeriodoLabel = () => {
      const n = sorted.length;
      const ano = sorted[0]?.mesReferencia?.split('/')[1] ?? '';
      const primeiroMes = parseInt(sorted[0]?.mesReferencia?.split('/')[0] ?? '1');

      if (n === 6) {
        const sem = primeiroMes <= 6 ? '1º' : '2º';
        return `${sem} SEMESTRE ${ano}`;
      }
      if (n === 3) {
        const tri = Math.ceil(primeiroMes / 3);
        return `${tri}º TRIMESTRE ${ano}`;
      }
      if (n === 2) {
        const bi = Math.ceil(primeiroMes / 2);
        return `${bi}º BIMESTRE ${ano}`;
      }
      // Qualquer outra quantidade: usa o intervalo
      const fim = sorted[sorted.length - 1]?.mesReferencia ?? '';
      return sorted[0]?.mesReferencia === fim
        ? `${sorted[0]?.mesReferencia?.replace('/', '-')}`
        : `${sorted[0]?.mesReferencia?.replace('/', '-')} a ${fim.replace('/', '-')}`;
    };

    const tipoLabel = modo === 'trigo' ? 'SISTEMATICA PANIFICACAO % TRIGO CONSOLIDADO' : 'IMPACTO TRIBUTARIO CONSOLIDADO COMPRAS FOR SN';
    document.title = `${tipoLabel} - ${empresa} ${getPeriodoLabel()}`;

    let t: ReturnType<typeof setTimeout>;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        t = setTimeout(() => { window.print(); }, 800);
      });
    });
    const handleAfterPrint = () => { document.title = originalTitle; onDone(); };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => { clearTimeout(t); window.removeEventListener('afterprint', handleAfterPrint); document.title = originalTitle; };
  }, []);

  const contentIcms = (
    <div className="bg-[#EAE3D8] py-12 print:p-0 print:bg-white text-[#13264F] font-report">
      <div className="max-w-[210mm] mx-auto space-y-12 print:space-y-0 shadow-2xl print:shadow-none">

        {/* Capa */}
        <div className="min-h-[297mm] bg-[#13264F] text-[#FBF8F3] flex flex-col justify-between p-16 break-after-page">
          <div className="flex items-start justify-between">
            <img src="/marca-branca.png" alt="Contador de Padarias" className="h-10 w-auto" />
            <p className="text-[10px] tracking-[0.3em] uppercase text-[#D6CBB8]">Relatório Estratégico Tributário Consolidado</p>
          </div>
          <div className="space-y-3 max-w-2xl">
            <h1 className="font-display text-[46px] leading-[1.08]">Impacto</h1>
            <h1 className="font-display text-[46px] leading-[1.08]">Tributário</h1>
            <h1 className="font-display italic text-[46px] leading-[1.08]" style={{ color: GOLD_LIGHT }}>Consolidado</h1>
            <p className="font-display italic text-xl text-[#E0C25E] mt-6 pb-4 border-b border-white/15 inline-block max-w-lg leading-snug">
              nas Compras de Fornecedores do Simples Nacional
            </p>
            <p className="text-base text-[#D6CBB8] font-medium mt-2">Período: {periodo}</p>
          </div>
          <div className="text-right">
            <p className="text-lg font-medium text-[#D6CBB8]">
              Análise estratégica para empresa <span className="text-[#FBF8F3] font-semibold">{empresa}</span>
            </p>
            {cnpjEmpresa && <p className="text-sm font-medium text-[#D6CBB8] mt-1">CNPJ {cnpjEmpresa}</p>}
          </div>
        </div>

        {/* Introdução */}
        <div className="min-h-[297mm] bg-[#FBF8F3] p-16 flex flex-col justify-center break-after-page">
          <p className="font-display italic text-2xl text-[#4A556B] mb-10">Prezado(a) cliente,</p>
          <div className="space-y-7 text-[15px] leading-[1.8] text-[#4A556B] max-w-2xl">
            <p>
              Apresentamos o relatório consolidado referente ao período de <span className="font-semibold text-[#13264F]">{periodo}</span>, contemplando {sorted.length} {sorted.length === 1 ? 'mês' : 'meses'} de apuração.
            </p>
            <p>
              Quando sua empresa adquire produtos tributados de ICMS de fornecedores do Simples Nacional no estado de Pernambuco, a carga tributária média do ICMS aumenta de{' '}
              <span className="font-semibold text-[#13264F]">5,5% para 25,5%</span>, devido à sistemática de panificação à qual sua empresa é optante.
            </p>
            <p>
              No período analisado, o total de ICMS gerado pelas compras do Simples Nacional foi de{' '}
              <span className="font-semibold text-[#13264F]">{fmtBRL(totalSimples)}</span>, enquanto o valor projetado caso fossem fornecedores do Regime Normal seria de apenas{' '}
              <span className="font-semibold text-[#13264F]">{fmtBRL(totalProjetado)}</span>.
            </p>
            <div className="bg-[#13264F] p-8 max-w-md">
              <p className="text-[10px] uppercase tracking-[0.2em] text-[#D6CBB8] mb-2">Economia potencial total</p>
              <p className="font-display italic text-[32px] leading-none" style={{ color: GOLD_LIGHT }}>{fmtBRL(totalDiff)}</p>
              <p className="text-[13px] text-[#D6CBB8] mt-3">{sorted.length} meses analisados</p>
            </div>
          </div>
        </div>

        {/* Resumo por mês */}
        <div className="min-h-[297mm] bg-[#FBF8F3] p-14 break-after-page">
          <h2 className="font-display text-2xl text-[#13264F] mb-6">Resumo por Mês</h2>
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-[#13264F]">
                <th className={thCls}>Mês</th>
                <th className={thClsRight}>ICMS Pago (Simples)</th>
                <th className={thClsRight}>ICMS Projetado</th>
                <th className={thClsRight}>Teria Economizado</th>
                <th className="py-3 pl-3 text-center text-[10px] uppercase tracking-wider text-[#646C7D] font-medium">% Trigo</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((a, idx) => {
                const ativos = a.fornecedores.filter(f => !f.descartado);
                const eco = rnd(ativos.reduce((s, f) => s + f.economia, 0));
                const pago = rnd(ativos.reduce((s, f) => s + f.icmsPago, 0));
                const proj = rnd(ativos.reduce((s, f) => s + f.icmsProjetado, 0));
                const pct = a.percentualSistematica;
                return (
                  <tr key={a.id} className={rowCls(idx)}>
                    <td className="py-3 pr-3 font-medium text-[#13264F]">{a.mesReferencia}</td>
                    <td className="py-3 pr-3 text-right tabular-nums text-[#13264F]">{fmtBRL(pago)}</td>
                    <td className="py-3 pr-3 text-right tabular-nums text-[#4A556B]">{fmtBRL(proj)}</td>
                    <td className="py-3 pr-3 text-right tabular-nums font-semibold" style={{ color: GOLD }}>{fmtBRL(eco)}</td>
                    <td className="py-3 pl-3 text-center tabular-nums">
                      {pct !== null && pct !== undefined
                        ? <span className="font-bold" style={{ color: pct >= 7 ? POSITIVE : NEGATIVE }}>{pct.toFixed(2).replace('.', ',')}%</span>
                        : <span className="text-[#959BA8]">—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-[#13264F] font-semibold text-[12px]">
                <td className="py-4 pr-3 uppercase tracking-wide text-[10px] text-[#4A556B]">TOTAL / MÉDIA</td>
                <td className="py-4 pr-3 text-right tabular-nums">{fmtBRL(totalSimples)}</td>
                <td className="py-4 pr-3 text-right tabular-nums">{fmtBRL(totalProjetado)}</td>
                <td className="py-4 pr-3 text-right tabular-nums" style={{ color: GOLD }}>{fmtBRL(totalEconomia)}</td>
                <td className="py-4 pl-3 text-center tabular-nums">
                  {(() => {
                    const totalQuestorAll = sorted.reduce((acc, a) => acc + (a.trigoQuestorTotal ?? 0), 0);
                    const totalSelectedAll = sorted.reduce((acc, a) => acc + (a.trigoSelectedTotal ?? 0), 0);
                    if (!totalQuestorAll) return <span className="text-[#959BA8]">—</span>;
                    const media = rnd((totalSelectedAll / totalQuestorAll) * 100);
                    return <span className="font-bold" style={{ color: media >= 7 ? POSITIVE : NEGATIVE }}>{media.toFixed(2).replace('.', ',')}%</span>;
                  })()}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Detalhe por mês */}
        {sorted.map(a => {
          const ativos = a.fornecedores.filter(f => !f.descartado);
          const data: SimplesSupplierData[] = ativos.map(f => ({
            name: f.nome, productName: f.produto, productTotal: f.valorTotal,
            originalValue: f.icmsPago, newValue: f.icmsProjetado, economy: f.economia,
          }));
          return (
            <div key={a.id} className="bg-[#FBF8F3] p-14 break-after-page">
              <div className="flex items-baseline gap-3 mb-5 pb-4 border-b border-[#13264F]">
                <h2 className="font-display text-xl text-[#13264F]">{a.mesReferencia}</h2>
                <span className="text-[13px] text-[#646C7D]">Fornecedores do Simples Nacional</span>
                {a.percentualSistematica !== null && a.percentualSistematica !== undefined && (
                  <span
                    className="ml-auto text-[13px] font-bold"
                    style={{ color: a.regra7pctAtendida ? POSITIVE : NEGATIVE }}
                  >
                    {a.percentualSistematica.toFixed(2).replace('.', ',')}%
                  </span>
                )}
              </div>
              <table className="w-full border-collapse text-[11px]">
                <thead>
                  <tr className="border-b border-[#13264F]">
                    <th className={thCls}>Fornecedor</th>
                    <th className={thCls}>Produto</th>
                    <th className={thClsRight}>Valor Total</th>
                    <th className={thClsRight}>ICMS Pago</th>
                    <th className={thClsRight}>ICMS Projetado</th>
                    <th className={thClsRight}>Economia</th>
                  </tr>
                </thead>
                <tbody>
                  {data.map((item, idx) => (
                    <tr key={idx} className={rowCls(idx)}>
                      <td className="py-2 pr-3 font-medium text-[#13264F]">{item.name}</td>
                      <td className="py-2 pr-3 text-[#4A556B]">{item.productName}</td>
                      <td className="py-2 pr-3 text-right tabular-nums text-[#4A556B]">{fmtBRL(item.productTotal)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums font-medium text-[#13264F]">{fmtBRL(item.originalValue)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums font-medium" style={{ color: GOLD }}>{fmtBRL(item.newValue)}</td>
                      <td className="py-2 pl-3 text-right tabular-nums font-semibold text-[#13264F]">{fmtBRL(item.economy)}</td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-[#13264F] font-semibold text-[11px]">
                    <td colSpan={2} className="py-3 pr-3 text-right uppercase tracking-wide text-[10px] text-[#4A556B]">Total {a.mesReferencia}</td>
                    <td className="py-3 pr-3 text-right tabular-nums">{fmtBRL(data.reduce((s,i)=>s+i.productTotal,0))}</td>
                    <td className="py-3 pr-3 text-right tabular-nums">{fmtBRL(data.reduce((s,i)=>s+i.originalValue,0))}</td>
                    <td className="py-3 pr-3 text-right tabular-nums" style={{ color: GOLD }}>{fmtBRL(data.reduce((s,i)=>s+i.newValue,0))}</td>
                    <td className="py-3 pl-3 text-right tabular-nums">{fmtBRL(data.reduce((s,i)=>s+i.economy,0))}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          );
        })}

        {/* Conclusão consolidada */}
        <div className="min-h-[297mm] bg-[#FBF8F3] px-16 py-14 flex flex-col justify-center break-after-page">
          <h2 className="font-display text-2xl text-[#13264F] mb-8">Conclusão do Período</h2>
          <div className="space-y-6 text-[15px] leading-[1.8] text-[#4A556B] max-w-2xl">
            <p>
              No período de <span className="font-semibold text-[#13264F]">{periodo}</span>, o ICMS gerado exclusivamente pelas compras de fornecedores do <span className="font-semibold text-[#13264F]">Simples Nacional</span> foi de{' '}
              <span className="font-semibold text-[#13264F]">{fmtBRL(totalSimples)}</span>.
            </p>
            <p>
              Se esses mesmos produtos tivessem sido adquiridos de fornecedores do <span className="font-semibold text-[#13264F]">Regime Normal</span>, o ICMS projetado seria de apenas{' '}
              <span className="font-semibold text-[#13264F]">{fmtBRL(totalProjetado)}</span>.
            </p>
            <div className="bg-[#13264F] p-8 max-w-md">
              <p className="text-[10px] uppercase tracking-[0.2em] text-[#D6CBB8] mb-2">Diferença acumulada no período</p>
              <p className="font-display italic text-[32px] leading-none" style={{ color: GOLD_LIGHT }}>{fmtBRL(totalDiff)}</p>
              <p className="text-[13px] text-[#D6CBB8] mt-3">{sorted.length} {sorted.length === 1 ? 'mês analisado' : 'meses analisados'}</p>
            </div>
            <p>
              Considerando o cenário global da empresa, o valor total pago de ICMS (Normal + Simples Nacional) foi de{' '}
              <span className="font-semibold text-[#13264F]">{fmtBRL(totalPagoReal)}</span>, enquanto o valor ideal projetado seria de{' '}
              <span className="font-semibold text-[#13264F]">{fmtBRL(totalProjetadoIdeal)}</span>.
            </p>
            <p>
              Recomendamos a análise dos fornecedores listados e a busca por condições comerciais mais favoráveis, como descontos financeiros ou migração para fornecedores do Regime Normal.
            </p>
          </div>
        </div>

        {/* Encerramento */}
        <div className="min-h-[297mm] bg-[#FBF8F3] p-16 flex flex-col justify-center">
          <div className="space-y-8 text-[15px] leading-[1.8] text-[#4A556B] max-w-2xl">
            <p>Caso necessite de suporte adicional, estamos à disposição para fornecer orientações personalizadas e auxiliá-lo(a) na busca por soluções que otimizem sua gestão financeira.</p>
            <p>Agradecemos pela confiança em nossos serviços e estamos comprometidos em ajudá-lo(a) a alcançar a eficiência tributária e a lucratividade sustentável em seu negócio.</p>
            <div className="pt-16 flex items-center gap-4">
              <img src="/marca-azul.png" alt="Contador de Padarias" className="h-7 w-auto" />
              <p className="font-display italic text-lg text-[#13264F]">Atenciosamente,</p>
            </div>
          </div>
        </div>

      </div>
    </div>
  );

  const contentTrigo = (
    <div className="print:block p-14 bg-[#FBF8F3] min-h-screen text-[#13264F] font-report">
      <div className="max-w-[210mm] mx-auto space-y-16">

        {/* Cabeçalho */}
        <div className="flex items-center justify-between border-b border-[#13264F] pb-6">
          <div>
            <h1 className="font-display text-[28px] text-[#13264F] leading-tight">
              Validação Técnica <span className="text-[#959BA8]">—</span>{' '}
              <span className="italic" style={{ color: GOLD }}>Sistemática de Panificação</span>
            </h1>
            <p className="text-[15px] font-semibold text-[#13264F] mt-1">
              {empresa}
              {cnpjEmpresa && <span className="text-[13px] font-normal text-[#646C7D] ml-2">CNPJ {cnpjEmpresa}</span>}
            </p>
            <p className="text-[13px] text-[#4A556B] font-medium">Relatório consolidado · Período: {periodo} · {sorted.length} meses</p>
          </div>
          <img src="/marca-azul.png" alt="Contador de Padarias" className="h-8 w-auto shrink-0" />
        </div>

        {/* Resultado do período — veredito real só quando é um semestre fechado */}
        <div className="pb-10 border-b border-[#E2D9CB]">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-lg font-medium text-[#13264F] mb-2">
                {isSemestreCompleto ? 'Resultado da Regra dos 7% no Semestre:' : '% Trigo Apurado no Período Selecionado:'}
              </p>
              <p className="font-display font-semibold text-[42px] leading-none tabular-nums" style={{ color: totalPctTrigo === null ? INK : totalOkTrigo ? POSITIVE : NEGATIVE }}>
                {totalPctTrigo !== null ? `${totalPctTrigo.toFixed(2).replace('.', ',')}%` : '—'}
              </p>
            </div>
            <div className="text-right">
              {isSemestreCompleto && totalPctTrigo !== null && (
                totalOkTrigo
                  ? <span className="font-display italic font-semibold text-[36px]" style={{ color: POSITIVE }}>APROVADO</span>
                  : <span className="font-display italic font-semibold text-[36px]" style={{ color: NEGATIVE }}>REPROVADO</span>
              )}
              {!isSemestreCompleto && (
                <>
                  <p className="text-[10px] uppercase tracking-[0.2em] text-[#646C7D] font-medium mb-2">Meta de Referência</p>
                  <p className="font-display text-[28px] text-[#13264F] leading-none tabular-nums">7,00%</p>
                </>
              )}
            </div>
          </div>
          {isSemestreCompleto ? (
            !totalOkTrigo && faltaPontosTotal > 0 && (
              <p className="text-[12px] text-[#4A556B] leading-relaxed mt-4">
                Faltaram <span className="font-semibold" style={{ color: NEGATIVE }}>{faltaPontosTotal.toFixed(2).replace('.', ',')} pontos percentuais</span> para atingir os 7% no semestre — o equivalente a aproximadamente{' '}
                <span className="font-semibold" style={{ color: NEGATIVE }}>{fmtBRL(rnd(totalQuestorTrigo * 0.07 - totalSelectedTrigo))}</span>{' '}
                a mais em compras de insumos de panificação, mantida a mesma base de compras do período.
              </p>
            )
          ) : (
            <p className="text-[12px] text-[#4A556B] leading-relaxed mt-4">
              Resultado parcial do período selecionado ({sorted.length} {sorted.length === 1 ? 'mês' : 'meses'}). O enquadramento definitivo na sistemática de panificação é apurado ao final do semestre completo.
              {!totalOkTrigo && faltaPontosTotal > 0 && (
                <> Faltaram <span className="font-semibold" style={{ color: NEGATIVE }}>{faltaPontosTotal.toFixed(2).replace('.', ',')} pontos percentuais</span> para atingir os 7% neste período — o equivalente a aproximadamente{' '}
                  <span className="font-semibold" style={{ color: NEGATIVE }}>{fmtBRL(rnd(totalQuestorTrigo * 0.07 - totalSelectedTrigo))}</span>{' '}
                  a mais em compras de insumos de panificação, mantida a mesma base de compras.</>
              )}
            </p>
          )}
        </div>

        {/* Tabela resumo por mês */}
        <div>
          <h2 className="font-display text-xl text-[#13264F] mb-5">Resumo por Mês</h2>
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-[#13264F]">
                <th className={thCls}>Mês</th>
                <th className={thClsRight}>Total Compras</th>
                <th className={thClsRight}>Trigo Validado</th>
                <th className={thClsRight}>% Trigo</th>
                <th className={thClsRight}>Falta p/ Meta</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((a, idx) => {
                const pct = a.percentualSistematica;
                const temTrigo = a.trigoItens && a.trigoItens.length > 0;
                const faltaPontosMes = pct !== null && pct !== undefined && pct < 7 ? round(7 - pct) : 0;
                return (
                  <tr key={a.id} className={rowCls(idx)}>
                    <td className="py-3 pr-3 font-medium text-[#13264F]">{a.mesReferencia}</td>
                    <td className="py-3 pr-3 text-right tabular-nums text-[#4A556B]">
                      {a.trigoQuestorTotal ? fmtBRL(a.trigoQuestorTotal) : <span className="text-[#959BA8]">—</span>}
                    </td>
                    <td className="py-3 pr-3 text-right tabular-nums font-medium" style={{ color: GOLD }}>
                      {temTrigo ? fmtBRL(a.trigoSelectedTotal ?? 0) : <span className="text-[#959BA8]">—</span>}
                    </td>
                    <td className="py-3 pr-3 text-right tabular-nums">
                      {pct !== null && pct !== undefined
                        ? <span className="font-bold" style={{ color: pct >= 7 ? POSITIVE : NEGATIVE }}>{pct.toFixed(2).replace('.', ',')}%</span>
                        : <span className="text-[#959BA8]">—</span>}
                    </td>
                    <td className="py-3 pl-3 text-right tabular-nums">
                      {pct === null || pct === undefined
                        ? <span className="text-[#959BA8]">—</span>
                        : faltaPontosMes > 0
                          ? <span className="font-medium" style={{ color: NEGATIVE }}>{faltaPontosMes.toFixed(2).replace('.', ',')} p.p.</span>
                          : <span className="text-[#959BA8]">—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-[#13264F] font-semibold text-[12px]">
                <td className="py-4 pr-3 uppercase tracking-wide text-[10px] text-[#4A556B]">TOTAL</td>
                <td className="py-4 pr-3 text-right tabular-nums">{totalQuestorTrigo > 0 ? fmtBRL(totalQuestorTrigo) : <span className="text-[#959BA8]">—</span>}</td>
                <td className="py-4 pr-3 text-right tabular-nums" style={{ color: GOLD }}>{totalSelectedTrigo > 0 ? fmtBRL(totalSelectedTrigo) : <span className="text-[#959BA8]">—</span>}</td>
                <td className="py-4 pr-3 text-right tabular-nums">
                  {totalPctTrigo !== null
                    ? <span className="font-bold" style={{ color: totalOkTrigo ? POSITIVE : NEGATIVE }}>{totalPctTrigo.toFixed(2).replace('.', ',')}%</span>
                    : <span className="text-[#959BA8]">—</span>}
                </td>
                <td className="py-4 pl-3 text-right tabular-nums">
                  {totalPctTrigo === null
                    ? <span className="text-[#959BA8]">—</span>
                    : faltaPontosTotal > 0
                      ? <span className="font-bold" style={{ color: NEGATIVE }}>{faltaPontosTotal.toFixed(2).replace('.', ',')} p.p.</span>
                      : <span className="text-[#959BA8]">—</span>}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Detalhe por mês */}
        {sorted.map(a => {
          const itens = a.trigoItens ?? [];
          const semItens = itens.length === 0;
          return (
            <div key={a.id} className="break-inside-avoid">
              <div className={`flex items-baseline gap-3 pb-3 border-b border-[#E2D9CB] ${semItens ? 'mb-5' : 'mb-4'}`}>
                <h3 className="font-display text-lg text-[#13264F]">{a.mesReferencia}</h3>
                {a.percentualSistematica !== null && a.percentualSistematica !== undefined && (
                  <span className="text-[13px] font-bold" style={{ color: a.regra7pctAtendida ? POSITIVE : NEGATIVE }}>
                    {a.percentualSistematica.toFixed(2).replace('.', ',')}%
                  </span>
                )}
              </div>
              {semItens ? (
                <div>
                  <p className="text-[10px] uppercase tracking-[0.2em] text-[#646C7D] font-medium mb-1">Total Compras</p>
                  <p className="font-display text-xl text-[#13264F] tabular-nums">{a.trigoQuestorTotal ? fmtBRL(a.trigoQuestorTotal) : '—'}</p>
                </div>
              ) : (
                <>
                  <div className="flex gap-10 mb-5">
                    <div>
                      <p className="text-[10px] uppercase tracking-[0.2em] text-[#646C7D] font-medium mb-1">Total Compras</p>
                      <p className="font-display text-xl text-[#13264F] tabular-nums">{a.trigoQuestorTotal ? fmtBRL(a.trigoQuestorTotal) : '—'}</p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-[0.2em] font-medium mb-1" style={{ color: GOLD }}>Trigo Validado</p>
                      <p className="font-display text-xl tabular-nums" style={{ color: GOLD }}>{fmtBRL(a.trigoSelectedTotal ?? 0)}</p>
                    </div>
                  </div>
                  <table className="w-full text-left text-[11px] border-collapse">
                    <thead>
                      <tr className="border-b border-[#13264F]">
                        <th className={thCls}>Produto</th>
                        <th className={thCls}>Fornecedor</th>
                        <th className={thClsRight}>Valor</th>
                      </tr>
                    </thead>
                    <tbody>
                      {itens.map((item, i) => (
                        <tr key={i} className="border-b border-[#EFE8DC]">
                          <td className="py-2 pr-3 font-medium text-[#13264F]">
                            {item.description}
                            {item.ncm && <span className="font-normal text-[#959BA8] ml-2">NCM: {item.ncm}</span>}
                          </td>
                          <td className="py-2 pr-3 text-[#4A556B]">{item.supplier}</td>
                          <td className="py-2 pl-3 text-right tabular-nums font-medium text-[#13264F]">{fmtBRL(item.value)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </div>
          );
        })}

      </div>
    </div>
  );

  const content = (
    <>
      <style>{`
        @media print {
          body > *:not(#print-overlay-root) { display: none !important; }
          #print-overlay-root { display: block !important; position: static !important; overflow: visible !important; }
        }
      `}</style>
      <div id="print-overlay-root" style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'white', overflowY: 'auto' }}>
        <button
          onClick={onDone}
          className="print:hidden font-report"
          style={{ position: 'fixed', top: 16, right: 16, zIndex: 10000, background: INK, color: '#FBF8F3', fontSize: 12, fontWeight: 600, padding: '8px 16px', borderRadius: 4, border: 'none', cursor: 'pointer', letterSpacing: '0.02em' }}
        >
          ✕ Fechar prévia
        </button>
        {modo === 'icms' ? contentIcms : contentTrigo}
      </div>
    </>
  );

  return createPortal(content, document.body);
}

// ─── OVERLAY DE IMPRESSÃO (usado no DetalheAuditoria) ────────────────────────
interface PrintOverlayProps {
  auditoria: AuditoriaSalva;
  modo: 'icms' | 'trigo';
  onDone: () => void;
  incluirTrigo?: boolean;
  incluirRanking?: boolean;
}

export function PrintOverlay({ auditoria, modo, onDone, incluirTrigo = true, incluirRanking = false }: PrintOverlayProps) {
  const cnpjEmpresa = useCnpjPorNome(auditoria.nomeEmpresa);

  // monta dados de fornecedores ativos → formato SimplesSupplierData
  const rnd = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
  const ativos = auditoria.fornecedores.filter(f => !f.descartado);
  const data: SimplesSupplierData[] = ativos.map(f => ({
    name: f.nome,
    productName: f.produto,
    productTotal: f.valorTotal,
    originalValue: f.icmsPago,
    newValue: f.icmsProjetado,
    economy: f.economia,
  }));

  // Recalcula summaryTable com base nos fornecedores ATIVOS (após descartes)
  const originalTable: SummaryRowSalvo[] = auditoria.summaryTable ?? [];
  const normalRow = originalTable.find(r => r.label.toUpperCase() === 'NORMAL' || (r.label.toUpperCase().includes('NORMAL') && !r.label.toUpperCase().includes('SIMPLES') && !r.label.toUpperCase().includes('PROJEÇÃO')));
  const totalSimplesAtivo = rnd(ativos.reduce((a, f) => a + f.icmsPago, 0));
  const totalSimplesValor = rnd(ativos.reduce((a, f) => a + f.valorTotal, 0));
  const totalProjetadoAtivo = rnd(ativos.reduce((a, f) => a + f.icmsProjetado, 0));
  const totalNormalIcms = normalRow?.icmsAntecipado ?? 0;
  const totalNormalValor = normalRow?.valorTotal ?? 0;
  const origPagoRow = originalTable.find(r => r.label.includes('Real'));
  const totalPagoReal = origPagoRow ? origPagoRow.icmsAntecipado : rnd(totalNormalIcms + totalSimplesAtivo);
  const totalPagoValor = origPagoRow ? origPagoRow.valorTotal : rnd(totalNormalValor + totalSimplesValor);
  const totalProjetadoIdeal = rnd(totalPagoReal - totalSimplesAtivo + totalProjetadoAtivo);

  const summaryTable: SummaryRowSalvo[] = [
    ...(normalRow ? [normalRow] : []),
    { label: 'Simples Nacional', valorTotal: totalSimplesValor, icmsAntecipado: totalSimplesAtivo },
    { label: 'Projeção (Normal)', valorTotal: totalSimplesValor, icmsAntecipado: totalProjetadoAtivo },
    { label: 'Total ICMS Pago (Real)', valorTotal: totalPagoValor, icmsAntecipado: totalPagoReal },
    { label: 'Total ICMS Projetado (Cenário Ideal)', valorTotal: totalPagoValor, icmsAntecipado: totalProjetadoIdeal },
    { label: 'Diferença (Economia)', valorTotal: 0, icmsAntecipado: rnd(totalPagoReal - totalProjetadoIdeal) },
  ];

  const wheatForIcms = incluirTrigo && auditoria.trigoItens && auditoria.trigoItens.length > 0
    ? {
        isConfirmed: true,
        questorTotal: auditoria.trigoQuestorTotal,
        selectedTotal: auditoria.trigoSelectedTotal ?? 0,
        isOk: auditoria.regra7pctAtendida ?? false,
        percentage: auditoria.percentualSistematica,
        selectedItems: auditoria.trigoItens,
      }
    : undefined;

  const wheatForTrigo = auditoria.trigoItens && auditoria.trigoItens.length > 0
    ? {
        questorTotal: auditoria.trigoQuestorTotal ?? null,
        selectedTotal: auditoria.trigoSelectedTotal ?? 0,
        isOk: auditoria.regra7pctAtendida ?? false,
        percentage: auditoria.percentualSistematica,
        selectedItems: auditoria.trigoItens,
      }
    : null;

  useEffect(() => {
    const mes = auditoria.mesReferencia?.replace('/', '-') ?? '';
    const empresa = auditoria.nomeEmpresa ?? '';
    const tipoLabel = modo === 'trigo' ? 'SISTEMATICA PANIFICACAO % TRIGO' : 'IMPACTO TRIBUTARIO COMPRAS FOR SN';
    const originalTitle = document.title;
    document.title = `${tipoLabel} - ${empresa} ${mes}`;

    let t: ReturnType<typeof setTimeout>;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        t = setTimeout(() => {
          window.print();
        }, 800);
      });
    });

    const handleAfterPrint = () => { document.title = originalTitle; onDone(); };
    window.addEventListener('afterprint', handleAfterPrint);

    return () => {
      clearTimeout(t);
      window.removeEventListener('afterprint', handleAfterPrint);
      document.title = originalTitle;
    };
  }, []);

  const content = (
    <>
      {/* CSS inline: esconde tudo EXCETO o overlay durante impressão.
          O overlay é portado direto para body, então body > #print-overlay-root funciona. */}
      <style>{`
        @media print {
          body > *:not(#print-overlay-root) { display: none !important; }
          #print-overlay-root { display: block !important; position: static !important; overflow: visible !important; }
        }
      `}</style>

      <div
        id="print-overlay-root"
        style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'white', overflowY: 'auto' }}
      >
        {/* botão fechar — some na impressão */}
        <button
          onClick={onDone}
          className="print:hidden font-report"
          style={{
            position: 'fixed', top: 16, right: 16, zIndex: 10000,
            background: INK, color: '#FBF8F3', fontSize: 12,
            fontWeight: 600, padding: '8px 16px', borderRadius: 4,
            border: 'none', cursor: 'pointer', letterSpacing: '0.02em',
          }}
        >
          ✕ Fechar prévia
        </button>

        {modo === 'icms' && (
          <PrintableIcmsReport
            data={data}
            summaryTable={summaryTable}
            fileName={auditoria.nomeEmpresa}
            mes={auditoria.mesReferencia}
            wheatPrintData={wheatForIcms}
            ranking={incluirRanking ? auditoria.rankingIcms : undefined}
            cnpj={cnpjEmpresa}
          />
        )}

        {modo === 'trigo' && wheatForTrigo && (
          <PrintableTrigoReport
            nomeEmpresa={auditoria.nomeEmpresa}
            cnpj={cnpjEmpresa}
            mesReferencia={auditoria.mesReferencia}
            wheatPrintData={wheatForTrigo}
          />
        )}
      </div>
    </>
  );

  // Portal: renderiza como filho direto de body para o CSS @media print funcionar
  return createPortal(content, document.body);
}

// ─── PÁGINA: ICMS ANTECIPADO POR GRUPO DE PRODUTOS ───────────────────────────
const fmtPct1 = (v: number) => `${v.toFixed(1).replace('.', ',')}%`;

export function PaginaRankingIcms({ ranking, nomeEmpresa, cnpj, mes, quebra }: { ranking: RankingIcms; nomeEmpresa: string; cnpj?: string; mes?: string; quebra?: boolean }) {
  const { totalIcms, totalCompras } = ranking;
  // Os nomes são resolvidos agora, pelo código do NCM: apurações salvas antes de um nome existir também ganham o nome novo.
  const grupos = ranking.grupos.map(g => ({
    ...g,
    nome: nomeGrupoNcm4(g.codigo, g.nome),
    subgrupos: g.subgrupos.map(s => ({ ...s, nome: nomeSubgrupoNcm6(s.codigo, s.nome) })),
  }));
  const maxIcms = grupos[0]?.icms || 1;
  const pctTotal = (v: number) => (totalIcms > 0 ? (v / totalIcms) * 100 : 0);
  const top10Icms = grupos.reduce((a, g) => a + g.icms, 0);
  const taxas = grupos.filter(g => g.compras > 0).map(g => ({ nome: g.nome, taxa: (g.icms / g.compras) * 100 }));
  const maior = taxas.length ? taxas.reduce((a, b) => (b.taxa > a.taxa ? b : a)) : null;
  const outras = maior ? taxas.filter(x => x !== maior).map(x => x.taxa) : [];
  const doisMaiores = grupos.length >= 2 ? pctTotal(grupos[0].icms + grupos[1].icms) : null;

  return (
        <div className={`min-h-[297mm] print:h-[296mm] print:min-h-0 print:overflow-hidden bg-[#FBF8F3] px-14 py-10${quebra ? ' break-after-page' : ''}`}>

          <div className="flex items-start justify-between border-b border-[#13264F] pb-5 mb-5">
            <div>
              <h1 className="font-display text-[30px] leading-tight">
                ICMS antecipado por <span className="italic" style={{ color: GOLD }}>grupo de produtos</span>
              </h1>
              <p className="text-[13px] text-[#4A556B] font-medium mt-2">
                {nomeEmpresa}
                {cnpj && <span className="font-normal text-[#646C7D] ml-2">CNPJ {cnpj}</span>}
                {mes ? ` · ${mes}` : ''}
              </p>
            </div>
            <img src="/marca-azul.png" alt="Contador de Padarias" className="h-8 w-auto shrink-0" />
          </div>

          <p className="text-[13px] leading-relaxed text-[#4A556B] mb-4">
            Os {grupos.length} grupos abaixo concentram <span className="font-semibold text-[#13264F]">{fmtPct1(pctTotal(top10Icms))}</span> do ICMS antecipado das compras do mês,
            de um total de <span className="font-semibold text-[#13264F]">{fmtBRL(totalIcms)}</span>. Os três maiores estão abertos por tipo de produto.
          </p>

          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="border-b border-[#13264F]">
                <th className="py-2 pr-2 text-center text-[9px] uppercase tracking-wider text-[#646C7D] font-medium w-7">#</th>
                <th className="py-2 pr-3 text-left text-[9px] uppercase tracking-wider text-[#646C7D] font-medium">Grupo de produtos</th>
                <th className="py-2 pl-3 text-right text-[9px] uppercase tracking-wider text-[#646C7D] font-medium">Compras (R$)</th>
                <th className="py-2 pl-3 text-right text-[9px] uppercase tracking-wider text-[#646C7D] font-medium">ICMS (R$)</th>
                <th className="py-2 pl-3 text-right text-[9px] uppercase tracking-wider text-[#646C7D] font-medium">% do total</th>
                <th className="py-2 pl-3 w-16" />
              </tr>
            </thead>
            <tbody>
              {grupos.map((g, i) => (
                <React.Fragment key={g.codigo}>
                  <tr className="border-b border-[#EFE8DC]">
                    <td className="py-[5px] pr-2 text-center text-[#646C7D]">{i + 1}</td>
                    <td className="py-[5px] pr-3 font-medium">{g.nome}</td>
                    <td className="py-[5px] pl-3 text-right tabular-nums">{fmtBRL(g.compras)}</td>
                    <td className="py-[5px] pl-3 text-right tabular-nums font-semibold">{fmtBRL(g.icms)}</td>
                    <td className="py-[5px] pl-3 text-right tabular-nums">{fmtPct1(pctTotal(g.icms))}</td>
                    <td className="py-[5px] pl-3">
                      <div className="h-[5px] w-full bg-[#EFE8DC]"><div className="h-full" style={{ width: `${Math.max(2, (g.icms / maxIcms) * 100)}%`, background: '#D3AF37' }} /></div>
                    </td>
                  </tr>
                  {g.subgrupos.map(s => (
                    <tr key={g.codigo + s.codigo} className="border-b border-[#F3EEE7] text-[#646C7D]">
                      <td />
                      <td className="py-[2px] pr-3 pl-4 text-[10px]"><span style={{ color: GOLD }}>›</span>&nbsp;&nbsp;{s.nome}</td>
                      <td className="py-[2px] pl-3 text-right tabular-nums text-[10px]">{fmtBRL(s.compras)}</td>
                      <td className="py-[2px] pl-3 text-right tabular-nums text-[10px]">{fmtBRL(s.icms)}</td>
                      <td className="py-[2px] pl-3 text-right tabular-nums text-[10px]">{fmtPct1(pctTotal(s.icms))}</td>
                      <td />
                    </tr>
                  ))}
                </React.Fragment>
              ))}
              {ranking.demaisQtd > 0 && (
                <tr className="border-b border-[#EFE8DC]">
                  <td />
                  <td className="py-[5px] pr-3 text-[#4A556B]">Demais {ranking.demaisQtd} grupos</td>
                  <td className="py-[5px] pl-3 text-right tabular-nums">{fmtBRL(ranking.demaisCompras)}</td>
                  <td className="py-[5px] pl-3 text-right tabular-nums">{fmtBRL(ranking.demaisIcms)}</td>
                  <td className="py-[5px] pl-3 text-right tabular-nums">{fmtPct1(pctTotal(ranking.demaisIcms))}</td>
                  <td />
                </tr>
              )}
              <tr className="border-t-2 border-[#13264F] font-semibold">
                <td />
                <td className="py-[7px] pr-3">Total</td>
                <td className="py-[7px] pl-3 text-right tabular-nums">{fmtBRL(totalCompras)}</td>
                <td className="py-[7px] pl-3 text-right tabular-nums">{fmtBRL(totalIcms)}</td>
                <td className="py-[7px] pl-3 text-right tabular-nums">100,0%</td>
                <td />
              </tr>
            </tbody>
          </table>

          {doisMaiores !== null && (
            <div className="mt-5 bg-[#13264F] text-[#FBF8F3] px-6 py-4 break-inside-avoid">
              <p className="text-[9px] uppercase tracking-[0.25em] text-[#959BA8] mb-2">Onde está o imposto</p>
              <p className="text-[13px] leading-relaxed">
                {grupos[0].nome} ({fmtPct1(pctTotal(grupos[0].icms))}) e {grupos[1].nome} ({fmtPct1(pctTotal(grupos[1].icms))}) respondem por {fmtPct1(doisMaiores)} do ICMS antecipado.
                {maior && outras.length > 0 && (
                  <> Em relação ao valor comprado, a maior carga entre os grupos do topo é a de {maior.nome}: {fmtBRL(maior.taxa)} de ICMS a cada R$ 100,00 comprados, contra {fmtBRL(Math.min(...outras))} a {fmtBRL(Math.max(...outras))} nos demais.</>
                )}
              </p>
            </div>
          )}

          <p className="mt-3 text-[10px] italic leading-relaxed text-[#959BA8]">
            Valores da coluna "Valor do ICMS antecipado" da planilha, somando todas as compras do mês (fornecedores do regime Normal e do Simples Nacional).
            Os grupos seguem o NCM informado na nota fiscal; a soma de todos os {ranking.totalGrupos} grupos fecha no total acima.
          </p>
        </div>
  );
}

export function PrintableRankingIcms({ ranking, nomeEmpresa, cnpj, mes }: { ranking: RankingIcms; nomeEmpresa: string; cnpj?: string; mes?: string }) {
  return (
    <div className="bg-[#EAE3D8] py-12 print:p-0 print:bg-white text-[#13264F] font-report">
      <div className="max-w-[210mm] mx-auto shadow-2xl print:shadow-none">
        <PaginaRankingIcms ranking={ranking} nomeEmpresa={nomeEmpresa} cnpj={cnpj} mes={mes} />
      </div>
    </div>
  );
}

export function PrintOverlayRanking({ ranking, nomeEmpresa, mes, onDone }: { ranking: RankingIcms; nomeEmpresa: string; mes?: string; onDone: () => void }) {
  const cnpj = useCnpjPorNome(nomeEmpresa);
  useEffect(() => {
    const originalTitle = document.title;
    document.title = `RANKING ICMS POR GRUPO - ${nomeEmpresa} ${(mes ?? '').replace('/', '-')}`.trim();
    let t: ReturnType<typeof setTimeout>;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => { t = setTimeout(() => { window.print(); }, 800); });
    });
    const handleAfterPrint = () => { document.title = originalTitle; onDone(); };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => { clearTimeout(t); window.removeEventListener('afterprint', handleAfterPrint); document.title = originalTitle; };
  }, []);

  return createPortal(
    <>
      <style>{`
        @media print {
          body > *:not(#print-overlay-root) { display: none !important; }
          #print-overlay-root { display: block !important; position: static !important; overflow: visible !important; }
        }
      `}</style>
      <div id="print-overlay-root" style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'white', overflowY: 'auto' }}>
        <button
          onClick={onDone}
          className="print:hidden font-report"
          style={{ position: 'fixed', top: 16, right: 16, zIndex: 10000, background: INK, color: '#FBF8F3', fontSize: 12, fontWeight: 600, padding: '8px 16px', borderRadius: 4, border: 'none', cursor: 'pointer', letterSpacing: '0.02em' }}
        >
          ✕ Fechar prévia
        </button>
        <PrintableRankingIcms ranking={ranking} nomeEmpresa={nomeEmpresa} cnpj={cnpj} mes={mes} />
      </div>
    </>,
    document.body,
  );
}
