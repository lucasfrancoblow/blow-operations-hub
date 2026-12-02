import { createServerFn } from "@tanstack/react-start";

import { requireSessionUser } from "@/lib/session";
import { createSwrCache } from "@/lib/swr-cache";
import { isThreeCPlusConfigured } from "@/lib/threecplus-client";
import {
  agruparQualificacoes,
  manuaisPorAgente,
  porCampanha,
  porDdd,
  porDesfecho,
  porDia,
  porHora,
  type LinhaAgregada,
  relatorioAgentes,
  relatorioLigacoes,
  relatorioLogins,
  type LigacaoLinha,
  type LoginLinha,
  type QualificacaoLinha,
  type ResumoLigacoes,
  type TempoAgente,
} from "@/lib/threecplus-reports";

export const TIPOS_RELATORIO_3C = [
  "ligacoes",
  "agentes",
  "qualificacoes",
  "logins",
  "aproveitamento",
  "horarios",
  "campanhas",
  "desfechos",
  "ddd",
  "manuais",
  "conversoes",
] as const;
/** Relatórios que são uma tabela agregada das ligações. */
export type TipoAgregado =
  "aproveitamento" | "horarios" | "campanhas" | "desfechos" | "ddd" | "manuais";
export type TipoRelatorio3C = (typeof TIPOS_RELATORIO_3C)[number];

export type Relatorio3C =
  | { tipo: "ligacoes"; linhas: LigacaoLinha[]; resumo: ResumoLigacoes }
  | { tipo: "agentes"; agentes: TempoAgente[] }
  | { tipo: "qualificacoes"; linhas: QualificacaoLinha[]; resumo: ResumoLigacoes }
  | { tipo: "logins"; linhas: LoginLinha[] }
  | { tipo: TipoAgregado; linhas: LinhaAgregada[]; resumo: ResumoLigacoes }
  | { tipo: "conversoes"; linhas: LigacaoLinha[]; resumo: ResumoLigacoes };

const AGREGADORES: Record<TipoAgregado, (l: LigacaoLinha[]) => LinhaAgregada[]> = {
  aproveitamento: porDia,
  horarios: porHora,
  campanhas: porCampanha,
  desfechos: porDesfecho,
  ddd: porDdd,
  manuais: manuaisPorAgente,
};

interface Entrada {
  tipo: TipoRelatorio3C;
  from: string;
  to: string;
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DIAS = 31;
const cache = createSwrCache<Relatorio3C>(60_000, 10 * 60_000);
// As ligações do período servem a vários relatórios: busca uma vez só por período.
const cacheLigacoes = createSwrCache<Awaited<ReturnType<typeof relatorioLigacoes>>>(
  60_000,
  10 * 60_000,
);

function validar(input: Entrada): Entrada {
  if (!input || !TIPOS_RELATORIO_3C.includes(input.tipo)) throw new Error("Relatório inválido.");
  if (!DATA.test(input.from) || !DATA.test(input.to) || input.from > input.to)
    throw new Error("Período inválido.");
  const dias = (Date.parse(input.to) - Date.parse(input.from)) / 86_400_000 + 1;
  if (dias > MAX_DIAS) throw new Error(`Escolha até ${MAX_DIAS} dias.`);
  return { tipo: input.tipo, from: input.from, to: input.to };
}

/** Gera um relatório da 3C Plus ao vivo pela API, para ver no hub sem abrir a 3C. */
export const getRelatorio3C = createServerFn({ method: "GET" })
  .validator(validar)
  .handler(async ({ data }): Promise<Relatorio3C | null> => {
    await requireSessionUser();
    if (!isThreeCPlusConfigured()) return null;
    const p = { from: data.from, to: data.to };
    const ligacoes = () => cacheLigacoes.get(`${p.from}_${p.to}`, () => relatorioLigacoes(p));
    return cache.get(`${data.tipo}_${data.from}_${data.to}`, async (): Promise<Relatorio3C> => {
      switch (data.tipo) {
        case "agentes":
          return { tipo: "agentes", agentes: await relatorioAgentes(p) };
        case "logins":
          return { tipo: "logins", linhas: await relatorioLogins(p) };
        case "qualificacoes": {
          const r = await ligacoes();
          return {
            tipo: "qualificacoes",
            linhas: agruparQualificacoes(r.linhas),
            resumo: r.resumo,
          };
        }
        case "conversoes": {
          const r = await ligacoes();
          return {
            tipo: "conversoes",
            linhas: r.linhas.filter((l) => l.conversao),
            resumo: r.resumo,
          };
        }
        case "ligacoes": {
          const r = await ligacoes();
          return { tipo: "ligacoes", linhas: r.linhas, resumo: r.resumo };
        }
        default: {
          const r = await ligacoes();
          const tipo = data.tipo as TipoAgregado;
          return { tipo, linhas: AGREGADORES[tipo](r.linhas), resumo: r.resumo };
        }
      }
    });
  });
