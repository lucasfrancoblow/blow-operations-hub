// Página 1 do relatório (02/12/2026): operação do dia anterior — Pipe por SDR/closer
// (lag time, On time, SQL, agendadas, realizadas, ganhos) e 3C Plus (ligações e tempo
// dos agentes). Cada fonte falha sozinha: o bloco some e vira aviso, sem inventar número.

import { calcularLag, resumirLag, type LagDoLead, type ResumoLag } from "@/lib/lag-time";
import { isOutbound, loadLeadsRecentesData } from "@/lib/leads-recentes";
import { coletarPipeRun } from "@/lib/relatorio-comercial/coleta";
import { porDono, type Janela } from "@/lib/relatorio-comercial/calculo";
import { fetchCallsRange, isThreeCPlusConfigured } from "@/lib/threecplus-client";
import {
  linhaDeLigacao,
  relatorioAgentes,
  resumirLigacoes,
  type ResumoLigacoes,
  type TempoAgente,
} from "@/lib/threecplus-reports";
import { ETAPAS } from "./tipos";
import type { Periodo } from "./periodo";

export interface LinhaPessoa {
  nome: string;
  leads: number;
  lag: ResumoLag | null;
  sql: number;
  agendada: number;
  realizada: number;
  ganhos: number;
  perdidos: number;
}

export interface Operacao {
  lagGeral: ResumoLag | null;
  pessoas: LinhaPessoa[] | null;
  ligacoes: ResumoLigacoes | null;
  agentes: TempoAgente[] | null;
  avisos: string[];
}

const idsDa = (m: string) =>
  Object.entries(ETAPAS)
    .filter(([, v]) => v.metrica === m)
    .map(([id]) => Number(id));

function erro(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

function somarDia(iso: string, dias: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export async function coletarOperacao(periodo: Periodo, hoje: string): Promise<Operacao> {
  const janela: Janela = { from: periodo.from, to: periodo.to };
  const avisos: string[] = [];
  const com3c = isThreeCPlusConfigured();
  const ateLigacoes = somarDia(periodo.to, 1) > hoje ? hoje : somarDia(periodo.to, 1);

  const [leadsR, ligR, agentesR, pipeR] = await Promise.allSettled([
    loadLeadsRecentesData({ from: periodo.from, to: periodo.to }),
    com3c
      ? fetchCallsRange(periodo.from, ateLigacoes)
      : Promise.reject(new Error("THREECPLUS_API_KEY ausente")),
    com3c ? relatorioAgentes(janela) : Promise.reject(new Error("THREECPLUS_API_KEY ausente")),
    coletarPipeRun(janela),
  ]);

  // Lag por lead (precisa dos leads do PipeRun e das ligações da 3C).
  let lagPorLead: Map<number, LagDoLead> | null = null;
  let donoDoLead = new Map<number, string>();
  if (leadsR.status === "fulfilled" && leadsR.value && ligR.status === "fulfilled") {
    const leads = leadsR.value.leads.filter((l) => !isOutbound(l.pipelineName));
    donoDoLead = new Map(leads.map((l) => [l.id, l.ownerName]));
    const lags = calcularLag(
      leads.map((l) => ({ id: l.id, telefone: l.phone, criadoEm: l.createdAt })),
      ligR.value.calls.map((c) => ({
        numero: c.number,
        data: c.call_date,
        agente: c.agent || null,
      })),
    );
    lagPorLead = new Map(lags.map((l) => [l.leadId, l]));
    if (ligR.value.truncado)
      avisos.push("3C Plus com ligações demais no período: o lag pode estar incompleto.");
  } else {
    const motivo =
      leadsR.status === "rejected"
        ? erro(leadsR.reason)
        : ligR.status === "rejected"
          ? erro(ligR.reason)
          : "sem dados";
    avisos.push(`Lag time indisponível (${motivo.slice(0, 120)}).`);
  }

  // Ligações do período (sem o dia seguinte usado só para o lag).
  let ligacoes: ResumoLigacoes | null = null;
  if (ligR.status === "fulfilled") {
    const linhas = ligR.value.calls
      .map(linhaDeLigacao)
      .filter((l) => l.data.slice(0, 10) <= periodo.to);
    ligacoes = resumirLigacoes(linhas, ligR.value.truncado);
  } else {
    avisos.push(`3C Plus indisponível (${erro(ligR.reason).slice(0, 120)}).`);
  }

  const agentes = agentesR.status === "fulfilled" ? agentesR.value : null;

  // Pessoas: entradas por etapa pelo dono atual do card (o PipeRun não diz quem moveu).
  let pessoas: LinhaPessoa[] | null = null;
  if (pipeR.status === "fulfilled") {
    const pipe = pipeR.value;
    const contagens = porDono(
      pipe.entradas,
      pipe.negocios,
      { sql: idsDa("sql"), agendada: idsDa("agendada"), realizada: idsDa("realizada") },
      janela,
      janela,
    );
    const nomes = new Set<string>([...contagens.keys(), ...donoDoLead.values()]);
    for (const f of pipe.fechados)
      if (f.dia >= periodo.from && f.dia <= periodo.to) nomes.add(f.dono);
    pessoas = [...nomes]
      .map((nome): LinhaPessoa => {
        const c = contagens.get(nome);
        const meusLeads = [...donoDoLead].filter(([, d]) => d === nome).map(([id]) => id);
        const lags = lagPorLead
          ? meusLeads.map((id) => lagPorLead!.get(id)).filter((x): x is LagDoLead => !!x)
          : [];
        const fechados = pipe.fechados.filter(
          (f) => f.dono === nome && f.dia >= periodo.from && f.dia <= periodo.to,
        );
        return {
          nome,
          leads: meusLeads.length,
          lag: lagPorLead && lags.length ? resumirLag(lags) : null,
          sql: c?.sql.periodo ?? 0,
          agendada: c?.agendada.periodo ?? 0,
          realizada: c?.realizada.periodo ?? 0,
          ganhos: fechados.filter((f) => f.ganho).length,
          perdidos: fechados.filter((f) => !f.ganho).length,
        };
      })
      .filter(
        (p) =>
          p.leads + p.sql + p.agendada + p.realizada + p.ganhos + p.perdidos > 0 &&
          p.nome !== "Sem dono",
      )
      .sort((a, b) => b.leads - a.leads || b.realizada - a.realizada);
  } else {
    avisos.push(`Pipe por pessoa indisponível (${erro(pipeR.reason).slice(0, 120)}).`);
  }

  return {
    lagGeral: lagPorLead ? resumirLag([...lagPorLead.values()]) : null,
    pessoas,
    ligacoes,
    agentes,
    avisos,
  };
}

/** Frases para "Destaques e pontos de atenção" a partir da operação. */
export function destaquesOperacao(op: Operacao): { destaques: string[]; atencao: string[] } {
  const destaques: string[] = [];
  const atencao: string[] = [];
  const g = op.lagGeral;
  if (g && g.total) {
    const frase = `On time: ${g.pctAte10}% dos leads ligados em até 10 min e ${g.pctAte30}% em até 30 min (lag médio ${g.mediaMin ?? "—"} min).`;
    (g.pctAte10 >= 70 ? destaques : atencao).push(frase);
    if (g.faixas.semContato)
      atencao.push(`${g.faixas.semContato} lead(s) do período sem nenhuma ligação da 3C.`);
    if (g.faixas.ruim) atencao.push(`${g.faixas.ruim} lead(s) com lag acima de 30 min.`);
  }
  const comLag = (op.pessoas ?? []).filter((p) => p.lag && p.lag.comContato >= 3);
  if (comLag.length >= 2) {
    const melhor = [...comLag].sort(
      (a, b) => (a.lag!.mediaMin ?? 1e9) - (b.lag!.mediaMin ?? 1e9),
    )[0]!;
    destaques.push(
      `${melhor.nome.split(" ")[0]} com o menor lag médio: ${melhor.lag!.mediaMin} min.`,
    );
  }
  if (op.ligacoes && op.ligacoes.comAgente) {
    destaques.push(
      `3C: ${op.ligacoes.comAgente} ligações com agente, ${op.ligacoes.atendidas} atendidas, ${op.ligacoes.qualificadas} qualificadas.`,
    );
  }
  return { destaques, atencao };
}
