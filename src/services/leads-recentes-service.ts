import { createServerFn } from "@tanstack/react-start";

import { requireSessionUser } from "@/lib/session";
import {
  defaultDateRange,
  loadLeadsRecentesData,
  type DateRange,
  type LeadsRecentesData,
} from "@/lib/leads-recentes";

import { createSwrCache } from "@/lib/swr-cache";

// Dado de até 45 s sai na hora; até 15 min sai na hora e atualiza por baixo.
const cache = createSwrCache<LeadsRecentesData | null>(45_000, 15 * 60_000);

/** Leads criados no range de datas informado no PipeRun (default: últimos 14 dias),
 * com etapa real do CRM. */
export const getLeadsRecentesData = createServerFn({ method: "GET" })
  .validator((input?: DateRange) => input ?? defaultDateRange())
  .handler(async ({ data: range }): Promise<LeadsRecentesData | null> => {
    await requireSessionUser();
    return cache.get(`${range.from}_${range.to}`, () => loadLeadsRecentesData(range));
  });

// ---------- Lag time / On time (02/12/2026) ----------

import { isThreeCPlusConfigured } from "@/lib/threecplus-client";
import { fetchCallsRange } from "@/lib/threecplus-client";
import { calcularLag, type LagDoLead } from "@/lib/lag-time";
import { isOutbound, todayDateString } from "@/lib/leads-recentes";

export interface LagTimeData {
  /** id do lead → lag. Só leads de marketing (Outbound fica fora). */
  porLead: Record<number, LagDoLead>;
  /** A 3C bateu no limite de páginas: alguns leads podem aparecer sem contato por engano. */
  truncado: boolean;
}

const lagCache = createSwrCache<LagTimeData | null>(60_000, 15 * 60_000);
const MAX_DIAS_LAG = 31;

function somarDia(iso: string, dias: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Lag até a 1ª ligação da 3C para cada lead do período. A busca de ligações vai até o
 * dia seguinte ao fim do período, para pegar quem entrou no fim do dia. */
export const getLagTimeData = createServerFn({ method: "GET" })
  .validator((input?: DateRange) => input ?? defaultDateRange())
  .handler(async ({ data: range }): Promise<LagTimeData | null> => {
    await requireSessionUser();
    if (!isThreeCPlusConfigured()) return null;
    const dias = (Date.parse(range.to) - Date.parse(range.from)) / 86_400_000 + 1;
    if (!(dias > 0) || dias > MAX_DIAS_LAG) return null;
    return lagCache.get(`${range.from}_${range.to}`, async () => {
      const leadsData = await cache.get(`${range.from}_${range.to}`, () =>
        loadLeadsRecentesData(range),
      );
      if (!leadsData) return null;
      const hoje = todayDateString();
      const ate = somarDia(range.to, 1) > hoje ? hoje : somarDia(range.to, 1);
      const { calls, truncado } = await fetchCallsRange(range.from, ate);
      const leads = leadsData.leads.filter((l) => !isOutbound(l.pipelineName));
      const lags = calcularLag(
        leads.map((l) => ({ id: l.id, telefone: l.phone, criadoEm: l.createdAt })),
        calls.map((c) => ({ numero: c.number, data: c.call_date, agente: c.agent || null })),
      );
      return { porLead: Object.fromEntries(lags.map((l) => [l.leadId, l])), truncado };
    });
  });
