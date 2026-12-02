// Funil do Radar de Leads (02/12/2026): substitui as contas de leads e o radar.
// Camada normal = etapas com número e conversão; passando o mouse, o "liquid cursor
// reveal" (HoverReveal do 21st com borda líquida) mostra o detalhe de cada etapa:
// quebra por origem, por SDR e, na entrada, o On time.

import { useMemo } from "react";
import { motion, useReducedMotion } from "motion/react";
import { MousePointer2 } from "lucide-react";

import { HoverReveal } from "@/components/ui/hover-reveal";
import { CHANNEL_COLORS } from "@/components/hub/charts/LeadRadar";
import type { LeadRecente } from "@/lib/leads-recentes";
import type { FaixaOnTime, LagDoLead } from "@/lib/lag-time";

interface Etapa {
  nome: string;
  leads: LeadRecente[];
}

const COR_ETAPA = [
  "#375542",
  "#41634e",
  "#4f7a5e",
  "#5f8a6d",
  "#b8320e",
  "#c83a12",
  "#d74116",
  "#e2582f",
  "#ec7a4f",
];
const COR_FAIXA: Record<FaixaOnTime, string> = {
  muitoBom: "#2f7d4f",
  bom: "#e0a43a",
  ruim: "#a33116",
  semContato: "#9fb3a5",
};
const LABEL_FAIXA: Record<FaixaOnTime, string> = {
  muitoBom: "≤10 min",
  bom: "10–30",
  ruim: ">30",
  semContato: "sem contato",
};

function montarEtapas(leads: LeadRecente[]): Etapa[] {
  const e = (nome: string, f: (l: LeadRecente) => boolean) => ({ nome, leads: leads.filter(f) });
  return [
    e("Leads", () => true),
    e("Em atendimento", (l) => l.emAndamento),
    e("SQL", (l) => l.isSql),
    e("Reunião agendada", (l) => l.isReuniaoAgendada),
    e("Reunião realizada", (l) => l.isReuniaoRealizada),
    e("RoGa marcado", (l) => l.isRogaMarcado),
    e("RoGa realizado", (l) => l.isRogaRealizado),
    e("Contrato enviado", (l) => l.isContratoEnviado),
    e("Contrato assinado", (l) => l.isContratoAssinado),
  ];
}

function contar<K extends string>(itens: LeadRecente[], chave: (l: LeadRecente) => K) {
  const m = new Map<K, number>();
  for (const l of itens) m.set(chave(l), (m.get(chave(l)) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]);
}

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

export function LiquidFunnel({
  leads,
  lag,
}: {
  leads: LeadRecente[];
  lag: Record<number, LagDoLead> | null;
}) {
  const etapas = useMemo(() => montarEtapas(leads), [leads]);
  const reduce = useReducedMotion();
  const topo = Math.max(etapas[0]!.leads.length, 1);
  const largura = (n: number) => `${Math.max((n / topo) * 100, n ? 9 : 4)}%`;
  const finalN = etapas.at(-1)!.leads.length;
  const finalConv = etapas[0]!.leads.length
    ? ((finalN / etapas[0]!.leads.length) * 100).toLocaleString("pt-BR", {
        maximumFractionDigits: 1,
      })
    : "0";

  const base = (
    <div className="relative space-y-1.5 p-5 sm:p-6">
      {etapas.map((et, i) => {
        const n = et.leads.length;
        const ant = i ? etapas[i - 1]!.leads.length : n;
        return (
          <div
            key={et.nome}
            className="grid grid-cols-[8.5rem_1fr_6.5rem] items-center gap-3 sm:grid-cols-[11rem_1fr_8rem]"
          >
            <span className="truncate text-[13px] font-bold text-foreground">{et.nome}</span>
            <div className="flex justify-center">
              <motion.div
                initial={reduce ? false : { width: 0, opacity: 0 }}
                animate={{ width: largura(n), opacity: 1 }}
                transition={{ duration: 0.7, delay: i * 0.05, ease: [0.16, 1, 0.3, 1] }}
                className="relative flex h-9 items-center justify-center overflow-hidden rounded-md text-sm font-extrabold tabular-nums text-white shadow-[0_6px_18px_-8px_rgb(55_85_66/0.6)]"
                style={{ background: COR_ETAPA[i] }}
              >
                <span className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,transparent,rgb(255_255_255/0.18),transparent)] bg-[length:200%_100%] motion-safe:animate-[funil-brilho_3.5s_ease-in-out_infinite]" />
                <span className="relative">{n.toLocaleString("pt-BR")}</span>
              </motion.div>
            </div>
            <span className="text-right text-xs text-muted-foreground">
              <b className="block text-sm text-foreground tabular-nums">
                {i ? `${pct(n, ant)}%` : "100%"}
              </b>
              {i ? "da etapa anterior" : "entrada"}
            </span>
          </div>
        );
      })}
      <p className="pt-3 text-xs text-muted-foreground">
        Lead → contrato assinado: <b className="text-foreground">{finalConv}%</b> · o funil segue os
        filtros acima
      </p>
    </div>
  );

  const detalhe = (
    <div className="space-y-1.5 bg-[#16211b] p-5 text-[#e8efe9] sm:p-6 [background-image:linear-gradient(rgb(255_255_255/0.035)_1px,transparent_1px),linear-gradient(90deg,rgb(255_255_255/0.035)_1px,transparent_1px)] [background-size:22px_22px]">
      {etapas.map((et, i) => {
        const n = et.leads.length;
        // Entrada: quebra pelo On time; demais: por origem. A coluna da direita mostra a SDR líder.
        let partes: [string, number, string][];
        if (i === 0 && lag) {
          const f = contar(et.leads, (l) => (lag[l.id]?.faixa ?? "semContato") as FaixaOnTime);
          partes = f.map(([k, v]) => [LABEL_FAIXA[k], v, COR_FAIXA[k]]);
        } else {
          const o = contar(et.leads, (l) => l.origin);
          const top = o.slice(0, 3);
          const resto = o.slice(3).reduce((s, [, v]) => s + v, 0);
          partes = top.map(([k, v]) => [k, v, CHANNEL_COLORS[k] ?? "#6f9a7d"]);
          if (resto) partes.push(["Outras", resto, "#5b6b61"]);
        }
        const donos = contar(et.leads, (l) => l.ownerName).slice(0, 2);
        return (
          <div
            key={et.nome}
            className="grid grid-cols-[8.5rem_1fr_6.5rem] items-center gap-3 sm:grid-cols-[11rem_1fr_8rem]"
          >
            <span className="truncate text-[13px] font-bold text-white">{et.nome}</span>
            <div className="flex justify-center">
              <div
                className="flex h-9 overflow-hidden rounded-md ring-1 ring-white/10"
                style={{ width: largura(n) }}
              >
                {partes.map(([k, v, cor]) => (
                  <span
                    key={k}
                    title={`${k}: ${v}`}
                    className="flex items-center justify-center overflow-hidden whitespace-nowrap px-1 text-[10.5px] font-bold text-white"
                    style={{ width: `${(v / Math.max(n, 1)) * 100}%`, background: cor }}
                  >
                    {/* rótulo só cabe quando o pedaço tem ~1/5 da largura total */}
                    {v / topo > 0.2 ? `${k} ${v}` : v / topo > 0.025 ? v : ""}
                  </span>
                ))}
              </div>
            </div>
            <span className="truncate text-right text-[11px] text-[#9fb3a5]">
              {donos.length
                ? donos.map(([k, v]) => (
                    <span key={k} className="block truncate">
                      <b className="text-white">{v}</b> {k.split(" ")[0]}
                    </span>
                  ))
                : "—"}
            </span>
          </div>
        );
      })}
      <p className="pt-3 text-xs text-[#9fb3a5]">
        Detalhe: entrada por On time · etapas por origem · à direita, quem mais tem cards na etapa
      </p>
    </div>
  );

  return (
    <div className="relative">
      <HoverReveal liquid radius={170} reveal={detalhe} className="rounded-xl bg-card">
        {base}
      </HoverReveal>
      <span className="pointer-events-none absolute bottom-2 right-3 hidden items-center gap-1 text-[11px] text-muted-foreground sm:flex">
        <MousePointer2 className="size-3" /> passe o mouse para ver o detalhe
      </span>
    </div>
  );
}
