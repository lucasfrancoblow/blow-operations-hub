// Relatórios da 3C Plus gerados dentro do hub (pedido de 02/12/2026), no lugar de abrir
// a 3C. Endpoints confirmados na API v1 em 02/12/2026:
//   /calls                               lista de ligações (paginada, só filtra por data)
//   /calls/statistics                    totais (startDate/endDate)
//   /campaigns/{id}/agents/metrics       tempo por agente e hora: ocioso, falando, TPA, manual
//   /agents/login_history                login/logout dos agentes
// Não existem na API (404): relatório de intervalos, listas, feedbacks. O intervalo é
// estimado como tempo logado menos o tempo medido (ocioso + falando + TPA + manual).

import { fetchCallsRange, threeCPlusGet, type ThreeCPlusCallFull } from "@/lib/threecplus-client";
import { chaveTelefone } from "@/lib/lag-time";

export interface FiltroPeriodo {
  from: string; // AAAA-MM-DD
  to: string;
}

const inicio = (p: FiltroPeriodo) => `${p.from} 00:00:00`;
const fim = (p: FiltroPeriodo) => `${p.to} 23:59:59`;

/** "01:02:03" ou "02:03" → segundos. */
export function hmsParaSeg(v: unknown): number {
  if (typeof v !== "string" || !v) return 0;
  const partes = v.split(":").map(Number);
  if (partes.some((n) => Number.isNaN(n))) return 0;
  return partes.reduce((acc, n) => acc * 60 + n, 0);
}

// ---------- Agentes (tempo) ----------

export interface TempoAgente {
  agente: string;
  ligacoes: number;
  ocioso: number;
  falando: number;
  tpa: number;
  manual: number;
  mtpa: number;
  intervalo: number;
  logado: number;
  /** falando + TPA + manual + MTPA */
  trabalhando: number;
}

interface MetricaHora {
  acw?: string;
  idle?: string;
  speaking?: string;
  manual?: string;
  manual_acw?: string;
  calls?: number;
  manual_calls?: number;
  agent?: { id: number; name: string };
}

interface LoginRow {
  login: string; // "01/12/2026 17:46:24"
  logout: string | null;
  agent?: { id: number; name: string };
}

function parseDataBr(v: string): number {
  const m = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}):(\d{2})$/.exec(v);
  if (!m) return NaN;
  return Date.UTC(+m[3]!, +m[2]! - 1, +m[1]!, +m[4]!, +m[5]!, +m[6]!);
}

async function listarTudo<T>(
  path: string,
  params: Record<string, string>,
  paginar = true,
): Promise<T[]> {
  if (!paginar) {
    // /agents/login_history recusa per_page/page (400) e devolve o período inteiro.
    const body = (await threeCPlusGet(path, params)) as { data: T[] };
    return body.data ?? [];
  }
  const out: T[] = [];
  for (let page = 1; page <= 20; page++) {
    const body = (await threeCPlusGet(path, {
      ...params,
      per_page: "100",
      page: String(page),
    })) as {
      data: T[];
      meta?: { pagination?: { total_pages?: number } };
    };
    out.push(...(body.data ?? []));
    if (page >= (body.meta?.pagination?.total_pages ?? 1)) break;
  }
  return out;
}

export async function relatorioAgentes(p: FiltroPeriodo): Promise<TempoAgente[]> {
  const datas = {
    startDate: inicio(p),
    endDate: fim(p),
    start_date: inicio(p),
    end_date: fim(p),
  };
  const campanhas = await listarTudo<{ id: number }>("/campaigns", {});
  const [metricas, logins] = await Promise.all([
    Promise.all(
      campanhas.map((c) =>
        listarTudo<MetricaHora>(`/campaigns/${c.id}/agents/metrics`, datas, false).catch(() => []),
      ),
    ),
    listarTudo<LoginRow>("/agents/login_history", datas, false).catch(() => []),
  ]);

  const porAgente = new Map<string, TempoAgente>();
  const pegar = (nome: string) => {
    let a = porAgente.get(nome);
    if (!a) {
      a = {
        agente: nome,
        ligacoes: 0,
        ocioso: 0,
        falando: 0,
        tpa: 0,
        manual: 0,
        mtpa: 0,
        intervalo: 0,
        logado: 0,
        trabalhando: 0,
      };
      porAgente.set(nome, a);
    }
    return a;
  };
  for (const m of metricas.flat()) {
    const nome = m.agent?.name;
    if (!nome) continue;
    const a = pegar(nome);
    a.ligacoes += (m.calls ?? 0) + (m.manual_calls ?? 0);
    // Cada registro é uma hora. A 3C às vezes devolve o "manual" acumulado de uma sessão
    // aberta (ex.: 14h numa hora só); nenhum campo de uma hora passa de 60 min.
    const hora = (v: unknown) => Math.min(hmsParaSeg(v), 3600);
    a.ocioso += hora(m.idle);
    a.falando += hora(m.speaking);
    a.tpa += hora(m.acw);
    // Sem ligação manual na hora, o tempo manual é o contador solto (a 3C mostra 00:00).
    if ((m.manual_calls ?? 0) > 0) {
      a.manual += hora(m.manual);
      a.mtpa += hora(m.manual_acw);
    }
  }
  const limiteFim = Date.UTC(
    +p.to.slice(0, 4),
    +p.to.slice(5, 7) - 1,
    +p.to.slice(8, 10),
    23,
    59,
    59,
  );
  for (const l of logins) {
    const nome = l.agent?.name;
    if (!nome) continue;
    const ini = parseDataBr(l.login);
    const sai = l.logout ? parseDataBr(l.logout) : Math.min(limiteFim, Date.now() - 3 * 3_600_000);
    if (Number.isFinite(ini) && Number.isFinite(sai) && sai > ini)
      pegar(nome).logado += Math.round((sai - ini) / 1000);
  }
  for (const a of porAgente.values()) {
    a.trabalhando = a.falando + a.tpa + a.manual + a.mtpa;
    const medido = a.ocioso + a.trabalhando;
    a.logado = Math.max(a.logado, medido);
    a.intervalo = Math.max(0, a.logado - medido);
  }
  return [...porAgente.values()]
    .filter((a) => a.logado > 0 || a.ligacoes > 0)
    .sort((x, y) => y.logado - x.logado);
}

// ---------- Ligações ----------

export interface LigacaoLinha {
  id: string;
  numero: string;
  chaveTelefone: string | null;
  data: string;
  campanha: string;
  agente: string | null;
  status: string;
  qualificacao: string | null;
  duracaoSeg: number;
  falandoSeg: number;
  modo: string | null;
  gravada: boolean;
  /** Motivo técnico do fim da ligação (ex.: "User busy"), quando a 3C informa. */
  causa: string | null;
  conversao: boolean;
}

export interface ResumoLigacoes {
  total: number;
  comAgente: number;
  atendidas: number;
  falhas: number;
  naoAtendidas: number;
  falandoSeg: number;
  qualificadas: number;
  truncado: boolean;
}

const QUALIFICACAO_POSITIVA = /sql|qualificad|agend|interess|reuni/i;

export function linhaDeLigacao(c: ThreeCPlusCallFull): LigacaoLinha {
  const falando = hmsParaSeg(c.speaking_with_agent_time);
  return {
    id: c.id,
    numero: c.number,
    chaveTelefone: chaveTelefone(c.number),
    data: c.call_date,
    campanha: c.campaign,
    // O discador manda "-" quando a ligação não chegou a um agente.
    agente: c.agent && c.agent.trim() !== "-" ? c.agent : null,
    status: c.readable_status_text,
    qualificacao: c.qualification || null,
    duracaoSeg: hmsParaSeg(c["speaking_time"] as string) || falando,
    falandoSeg: falando,
    modo: typeof c["mode"] === "string" ? c["mode"] : null,
    gravada: c["recorded"] === true,
    causa:
      typeof c["readable_hangup_cause_text"] === "string" && c["readable_hangup_cause_text"]
        ? (c["readable_hangup_cause_text"] as string)
        : null,
    conversao: c["is_conversion"] === true || c["is_conversion"] === "true",
  };
}

export function resumirLigacoes(linhas: LigacaoLinha[], truncado = false): ResumoLigacoes {
  return {
    total: linhas.length,
    comAgente: linhas.filter((l) => l.agente).length,
    atendidas: linhas.filter((l) => l.falandoSeg > 0).length,
    falhas: linhas.filter((l) => /falha/i.test(l.status)).length,
    naoAtendidas: linhas.filter((l) => /não atendida|nao atendida|caixa postal/i.test(l.status))
      .length,
    falandoSeg: linhas.reduce((s, l) => s + l.falandoSeg, 0),
    qualificadas: linhas.filter((l) => l.qualificacao && QUALIFICACAO_POSITIVA.test(l.qualificacao))
      .length,
    truncado,
  };
}

export async function relatorioLigacoes(
  p: FiltroPeriodo,
): Promise<{ linhas: LigacaoLinha[]; resumo: ResumoLigacoes }> {
  const { calls, truncado } = await fetchCallsRange(p.from, p.to);
  const linhas = calls.map(linhaDeLigacao).sort((a, b) => b.data.localeCompare(a.data));
  return { linhas, resumo: resumirLigacoes(linhas, truncado) };
}

// ---------- Qualificações ----------

export interface QualificacaoLinha {
  qualificacao: string;
  total: number;
  porAgente: Record<string, number>;
}

export function agruparQualificacoes(linhas: LigacaoLinha[]): QualificacaoLinha[] {
  const mapa = new Map<string, QualificacaoLinha>();
  for (const l of linhas) {
    if (!l.agente) continue;
    const q = l.qualificacao ?? "Sem qualificação";
    const row = mapa.get(q) ?? { qualificacao: q, total: 0, porAgente: {} };
    row.total += 1;
    row.porAgente[l.agente] = (row.porAgente[l.agente] ?? 0) + 1;
    mapa.set(q, row);
  }
  return [...mapa.values()].sort((a, b) => b.total - a.total);
}

// ---------- Histórico de login ----------

export interface LoginLinha {
  agente: string;
  login: string;
  logout: string | null;
  duracaoSeg: number;
}

export async function relatorioLogins(p: FiltroPeriodo): Promise<LoginLinha[]> {
  const rows = await listarTudo<LoginRow>(
    "/agents/login_history",
    {
      startDate: inicio(p),
      endDate: fim(p),
      start_date: inicio(p),
      end_date: fim(p),
    },
    false,
  );
  return rows
    .filter((r) => r.agent?.name)
    .map((r) => {
      const ini = parseDataBr(r.login);
      const sai = r.logout ? parseDataBr(r.logout) : NaN;
      return {
        agente: r.agent!.name,
        login: r.login,
        logout: r.logout,
        duracaoSeg: Number.isFinite(sai) && sai > ini ? Math.round((sai - ini) / 1000) : 0,
      };
    });
}

// ---------- Agregações (aproveitamento, horários, campanhas, desfechos, DDD, manuais) ----------

export interface LinhaAgregada {
  chave: string;
  total: number;
  comAgente: number;
  atendidas: number;
  caixaPostal: number;
  falhas: number;
  falandoSeg: number;
  conversoes: number;
}

export function agregar(
  linhas: LigacaoLinha[],
  chave: (l: LigacaoLinha) => string | null,
): LinhaAgregada[] {
  const m = new Map<string, LinhaAgregada>();
  for (const l of linhas) {
    const k = chave(l);
    if (k === null) continue;
    const a = m.get(k) ?? {
      chave: k,
      total: 0,
      comAgente: 0,
      atendidas: 0,
      caixaPostal: 0,
      falhas: 0,
      falandoSeg: 0,
      conversoes: 0,
    };
    a.total += 1;
    if (l.agente) a.comAgente += 1;
    if (l.falandoSeg > 0) a.atendidas += 1;
    if (/caixa postal/i.test(l.status)) a.caixaPostal += 1;
    if (/falha/i.test(l.status)) a.falhas += 1;
    a.falandoSeg += l.falandoSeg;
    if (l.conversao) a.conversoes += 1;
    m.set(k, a);
  }
  return [...m.values()];
}

/** DDD → UF (Anatel). */
const UF_DO_DDD: Record<string, string> = {
  "11": "SP",
  "12": "SP",
  "13": "SP",
  "14": "SP",
  "15": "SP",
  "16": "SP",
  "17": "SP",
  "18": "SP",
  "19": "SP",
  "21": "RJ",
  "22": "RJ",
  "24": "RJ",
  "27": "ES",
  "28": "ES",
  "31": "MG",
  "32": "MG",
  "33": "MG",
  "34": "MG",
  "35": "MG",
  "37": "MG",
  "38": "MG",
  "41": "PR",
  "42": "PR",
  "43": "PR",
  "44": "PR",
  "45": "PR",
  "46": "PR",
  "47": "SC",
  "48": "SC",
  "49": "SC",
  "51": "RS",
  "53": "RS",
  "54": "RS",
  "55": "RS",
  "61": "DF",
  "62": "GO",
  "64": "GO",
  "63": "TO",
  "65": "MT",
  "66": "MT",
  "67": "MS",
  "68": "AC",
  "69": "RO",
  "71": "BA",
  "73": "BA",
  "74": "BA",
  "75": "BA",
  "77": "BA",
  "79": "SE",
  "81": "PE",
  "87": "PE",
  "82": "AL",
  "83": "PB",
  "84": "RN",
  "85": "CE",
  "88": "CE",
  "86": "PI",
  "89": "PI",
  "91": "PA",
  "93": "PA",
  "94": "PA",
  "92": "AM",
  "97": "AM",
  "95": "RR",
  "96": "AP",
  "98": "MA",
  "99": "MA",
};

export function dddDe(l: LigacaoLinha): string | null {
  const ddd = l.chaveTelefone?.slice(0, 2);
  if (!ddd) return null;
  return `${ddd} · ${UF_DO_DDD[ddd] ?? "?"}`;
}

export const porDia = (linhas: LigacaoLinha[]) =>
  agregar(linhas, (l) => l.data.slice(0, 10)).sort((a, b) => a.chave.localeCompare(b.chave));
export const porHora = (linhas: LigacaoLinha[]) =>
  agregar(linhas, (l) => `${l.data.slice(11, 13)}h`).sort((a, b) => a.chave.localeCompare(b.chave));
export const porCampanha = (linhas: LigacaoLinha[]) =>
  agregar(linhas, (l) => l.campanha || "Sem campanha").sort((a, b) => b.total - a.total);
export const porDesfecho = (linhas: LigacaoLinha[]) =>
  agregar(linhas, (l) => `${l.status}${l.causa ? ` · ${l.causa}` : ""}`).sort(
    (a, b) => b.total - a.total,
  );
export const porDdd = (linhas: LigacaoLinha[]) =>
  agregar(linhas, dddDe).sort((a, b) => b.total - a.total);
export const manuaisPorAgente = (linhas: LigacaoLinha[]) =>
  agregar(
    linhas.filter((l) => l.modo === "manual"),
    (l) => l.agente ?? "Sem agente",
  ).sort((a, b) => b.total - a.total);
