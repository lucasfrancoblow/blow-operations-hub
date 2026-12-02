// Lag time e On time do pré-vendas (pedido do Lucas em 02/12/2026).
//
// Lag time = minutos entre o lead entrar no PipeRun e a 1ª ligação da 3C Plus para o
// telefone dele (ex.: entrou 9:40, ligaram 9:52 → 12 min). Lead que entra fora do
// expediente conta a partir da abertura seguinte, senão quem chega às 22h puxaria a
// média para horas sem o time ter atrasado nada.
// On time: até 10 min = muito bom; até 30 min = bom; acima de 30 min = ruim.
//
// Puro: não faz rede. Datas em texto no horário de Brasília ("AAAA-MM-DD HH:MM:SS").

export type FaixaOnTime = "muitoBom" | "bom" | "ruim" | "semContato";

export const LIMITE_MUITO_BOM_MIN = 10;
export const LIMITE_BOM_MIN = 30;

/** Expediente do pré-vendas: horário das campanhas PRÉ VENDAS na 3C (09:00–18:00), seg–sex. */
export const EXPEDIENTE = { inicioHora: 9, fimHora: 18, diasUteis: [1, 2, 3, 4, 5] } as const;

export const FAIXA_LABEL: Record<FaixaOnTime, string> = {
  muitoBom: "Muito bom",
  bom: "Bom",
  ruim: "Ruim",
  semContato: "Sem contato",
};

export function faixaOnTime(minutos: number | null): FaixaOnTime {
  if (minutos === null) return "semContato";
  if (minutos <= LIMITE_MUITO_BOM_MIN) return "muitoBom";
  if (minutos <= LIMITE_BOM_MIN) return "bom";
  return "ruim";
}

/** Chave de telefone que ignora DDI e o 9º dígito: DDD + 8 últimos dígitos. */
export function chaveTelefone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let d = raw.replace(/\D/g, "");
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  d = d.replace(/^0+/, "");
  if (d.length < 10) return null;
  return d.slice(0, 2) + d.slice(-8);
}

// Trabalha com "minutos de relógio de Brasília" num Date em UTC (sem fuso), para não
// depender do fuso da máquina que roda.
function parseBrt(texto: string): Date {
  const t = texto.replace(" ", "T");
  return new Date(`${t.length === 16 ? `${t}:00` : t.slice(0, 19)}Z`);
}

/** Início da contagem: o próprio horário, se dentro do expediente; senão a próxima abertura. */
export function inicioContagem(criadoEm: string): Date {
  const d = parseBrt(criadoEm);
  const abertura = (dia: Date) => {
    const x = new Date(dia);
    x.setUTCHours(EXPEDIENTE.inicioHora, 0, 0, 0);
    return x;
  };
  const util = (dia: Date) => (EXPEDIENTE.diasUteis as readonly number[]).includes(dia.getUTCDay());
  const hora = d.getUTCHours() + d.getUTCMinutes() / 60;
  if (util(d) && hora >= EXPEDIENTE.inicioHora && hora < EXPEDIENTE.fimHora) return d;
  let dia = abertura(d);
  if (!(util(d) && hora < EXPEDIENTE.inicioHora)) dia = new Date(dia.getTime() + 86_400_000);
  while (!util(dia)) dia = new Date(dia.getTime() + 86_400_000);
  return dia;
}

export interface LigacaoParaLag {
  numero: string;
  /** "AAAA-MM-DD HH:MM:SS" em Brasília. */
  data: string;
  agente: string | null;
}

export interface LeadParaLag {
  id: number;
  telefone: string | null;
  criadoEm: string;
}

export interface LagDoLead {
  leadId: number;
  /** Minutos até a 1ª ligação; null = sem ligação depois que o lead entrou. */
  minutos: number | null;
  faixa: FaixaOnTime;
  primeiraLigacaoEm: string | null;
  agente: string | null;
}

/** Calcula o lag de cada lead pela 1ª ligação feita ao telefone dele depois que entrou. */
export function calcularLag(leads: LeadParaLag[], ligacoes: LigacaoParaLag[]): LagDoLead[] {
  const porTelefone = new Map<string, LigacaoParaLag[]>();
  for (const l of ligacoes) {
    const k = chaveTelefone(l.numero);
    if (!k) continue;
    const lista = porTelefone.get(k) ?? [];
    lista.push(l);
    porTelefone.set(k, lista);
  }
  for (const lista of porTelefone.values()) lista.sort((a, b) => a.data.localeCompare(b.data));

  return leads.map((lead) => {
    const k = chaveTelefone(lead.telefone);
    const criado = parseBrt(lead.criadoEm);
    const primeira = (k && porTelefone.get(k)?.find((l) => parseBrt(l.data) >= criado)) || null;
    if (!primeira) {
      return {
        leadId: lead.id,
        minutos: null,
        faixa: "semContato",
        primeiraLigacaoEm: null,
        agente: null,
      };
    }
    const inicio = inicioContagem(lead.criadoEm);
    const minutos = Math.max(
      0,
      Math.round((parseBrt(primeira.data).getTime() - inicio.getTime()) / 60_000),
    );
    return {
      leadId: lead.id,
      minutos,
      faixa: faixaOnTime(minutos),
      primeiraLigacaoEm: primeira.data,
      // O discador manda "-" quando ninguém atendeu do lado de cá.
      agente: primeira.agente && primeira.agente.trim() !== "-" ? primeira.agente : null,
    };
  });
}

export interface ResumoLag {
  total: number;
  comContato: number;
  mediaMin: number | null;
  medianaMin: number | null;
  faixas: Record<FaixaOnTime, number>;
  /** % dos leads (do total) atendidos em até 10 e em até 30 minutos. */
  pctAte10: number;
  pctAte30: number;
}

export function resumirLag(lags: LagDoLead[]): ResumoLag {
  const faixas: Record<FaixaOnTime, number> = { muitoBom: 0, bom: 0, ruim: 0, semContato: 0 };
  const mins: number[] = [];
  for (const l of lags) {
    faixas[l.faixa] += 1;
    if (l.minutos !== null) mins.push(l.minutos);
  }
  mins.sort((a, b) => a - b);
  const total = lags.length;
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0);
  const mediana =
    mins.length === 0
      ? null
      : mins.length % 2
        ? mins[(mins.length - 1) / 2]!
        : Math.round((mins[mins.length / 2 - 1]! + mins[mins.length / 2]!) / 2);
  return {
    total,
    comContato: mins.length,
    mediaMin: mins.length ? Math.round(mins.reduce((s, m) => s + m, 0) / mins.length) : null,
    medianaMin: mediana,
    faixas,
    pctAte10: pct(faixas.muitoBom),
    pctAte30: pct(faixas.muitoBom + faixas.bom),
  };
}

/** "12 min", "1h 05min", "2d 3h". */
export function formatarMinutos(min: number | null): string {
  if (min === null) return "—";
  if (min < 60) return `${min} min`;
  if (min < 24 * 60) return `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, "0")}min`;
  return `${Math.floor(min / 1440)}d ${Math.floor((min % 1440) / 60)}h`;
}
