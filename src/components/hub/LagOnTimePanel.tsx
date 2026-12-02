// Lag time e On time do pré-vendas (02/12/2026). Lag = minutos entre o lead entrar e a
// 1ª ligação da 3C. On time: ≤10 min muito bom, ≤30 min bom, >30 min ruim.

import { useMemo } from "react";
import { Timer } from "lucide-react";

import { cn } from "@/lib/utils";
import type { LeadRecente } from "@/lib/leads-recentes";
import {
  EXPEDIENTE,
  formatarMinutos,
  resumirLag,
  type FaixaOnTime,
  type LagDoLead,
} from "@/lib/lag-time";

const FAIXAS: { k: FaixaOnTime; label: string; cor: string }[] = [
  { k: "muitoBom", label: "Muito bom · até 10 min", cor: "bg-success" },
  { k: "bom", label: "Bom · 10 a 30 min", cor: "bg-warning" },
  { k: "ruim", label: "Ruim · acima de 30 min", cor: "bg-destructive" },
  { k: "semContato", label: "Sem ligação ainda", cor: "bg-muted-foreground/40" },
];

function tom(pctAte10: number) {
  if (pctAte10 >= 70) return "text-success";
  if (pctAte10 >= 40) return "text-warning";
  return "text-destructive";
}

function Kpi({ label, valor, nota, className }: { label: string; valor: string; nota: string; className?: string }) {
  return (
    <div className="group relative overflow-hidden rounded-xl border border-border bg-card p-4 shadow-sm transition-shadow hover:shadow-md">
      <span className="pointer-events-none absolute -right-10 -top-10 size-28 rounded-full bg-primary/5 blur-2xl transition-opacity group-hover:bg-primary/10" />
      <p className="text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-muted-foreground">{label}</p>
      <p className={cn("mt-1.5 text-[28px] font-extrabold leading-none tracking-tight tabular-nums text-foreground", className)}>
        {valor}
      </p>
      <p className="mt-1.5 text-xs text-muted-foreground">{nota}</p>
    </div>
  );
}

export function LagOnTimeKpis({ leads, lag }: { leads: LeadRecente[]; lag: Record<number, LagDoLead> | null }) {
  const r = useMemo(() => resumirLag(leads.map((l) => lag?.[l.id]).filter((x): x is LagDoLead => !!x)), [leads, lag]);
  if (!lag) return null;
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi label="Leads no filtro" valor={r.total.toLocaleString("pt-BR")} nota={`${r.comContato} já receberam ligação`} />
      <Kpi label="Lag time médio" valor={formatarMinutos(r.mediaMin)} nota={`mediana ${formatarMinutos(r.medianaMin)} · entrada → 1ª ligação`} />
      <Kpi label="On time · até 10 min" valor={`${r.pctAte10}%`} nota={`${r.faixas.muitoBom} de ${r.total} leads`} className={tom(r.pctAte10)} />
      <Kpi label="On time · até 30 min" valor={`${r.pctAte30}%`} nota={`${r.faixas.muitoBom + r.faixas.bom} de ${r.total} leads`} className={tom(r.pctAte30)} />
    </div>
  );
}

export function LagOnTimePanel({ leads, lag }: { leads: LeadRecente[]; lag: Record<number, LagDoLead> | null }) {
  const { geral, porSdr } = useMemo(() => {
    const comLag = leads.filter((l) => lag?.[l.id]);
    const grupos = new Map<string, LagDoLead[]>();
    for (const l of comLag) {
      // A SDR que fez a 1ª ligação; sem ligação, o dono atual do card.
      const x = lag![l.id]!;
      const quem = x.agente ?? l.ownerName;
      grupos.set(quem, [...(grupos.get(quem) ?? []), x]);
    }
    return {
      geral: resumirLag(comLag.map((l) => lag![l.id]!)),
      porSdr: [...grupos].map(([nome, xs]) => ({ nome, r: resumirLag(xs) })).sort((a, b) => b.r.total - a.r.total),
    };
  }, [leads, lag]);

  if (!lag) return null;
  const largura = (n: number) => `${geral.total ? (n / geral.total) * 100 : 0}%`;

  return (
    <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
      <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="flex items-center gap-2 text-sm font-extrabold text-foreground">
          <Timer className="size-4 text-primary" /> Distribuição do On time
        </div>
        <div className="mt-4 flex h-3.5 overflow-hidden rounded-full bg-muted">
          {FAIXAS.map((f) => (
            <span key={f.k} className={cn("h-full transition-[width] duration-700", f.cor)} style={{ width: largura(geral.faixas[f.k]) }} />
          ))}
        </div>
        <ul className="mt-4 grid gap-2 text-[13px] sm:grid-cols-2">
          {FAIXAS.map((f) => (
            <li key={f.k} className="flex items-center gap-2">
              <span className={cn("size-2.5 rounded-full", f.cor)} />
              <span className="text-muted-foreground">{f.label}</span>
              <b className="ml-auto tabular-nums text-foreground">{geral.faixas[f.k]}</b>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-muted-foreground">
          Lag = da entrada do lead no PipeRun até a 1ª ligação da 3C para o telefone dele (ex.: entrou 9:40,
          ligaram 9:52 → 12 min). Fora do expediente (seg–sex, {EXPEDIENTE.inicioHora}h–{EXPEDIENTE.fimHora}h)
          conta a partir da abertura seguinte.
        </p>
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        <table className="w-full text-[13px]">
          <thead className="bg-muted text-[10.5px] font-extrabold uppercase tracking-[0.1em] text-muted-foreground">
            <tr>
              <th className="px-4 py-2.5 text-left">SDR</th>
              <th className="px-3 py-2.5 text-right">Leads</th>
              <th className="px-3 py-2.5 text-right">Lag médio</th>
              <th className="px-3 py-2.5 text-right">≤10 min</th>
              <th className="px-4 py-2.5 text-right">≤30 min</th>
            </tr>
          </thead>
          <tbody>
            {porSdr.map(({ nome, r }) => (
              <tr key={nome} className="border-t border-border">
                <td className="px-4 py-2.5 font-semibold text-foreground">{nome}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{r.total}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">{formatarMinutos(r.mediaMin)}</td>
                <td className={cn("px-3 py-2.5 text-right font-bold tabular-nums", tom(r.pctAte10))}>{r.pctAte10}%</td>
                <td className={cn("px-4 py-2.5 text-right font-bold tabular-nums", tom(r.pctAte30))}>{r.pctAte30}%</td>
              </tr>
            ))}
            {porSdr.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">
                  Nenhum lead no filtro.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
