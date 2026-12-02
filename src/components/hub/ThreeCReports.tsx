// Relatórios da 3C Plus gerados no próprio hub (02/12/2026): o Diego escolhe o
// relatório, o período e clica em "Gerar relatório" — sem abrir a 3C.

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  CalendarClock,
  CheckCheck,
  ChevronRight,
  Clock,
  Download,
  Hand,
  Loader2,
  LogIn,
  MapPin,
  Megaphone,
  PhoneCall,
  PhoneOff,
  Search,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { downloadCsv } from "@/lib/csv-export";
import { formatPhoneBR } from "@/lib/leads-recentes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  getRelatorio3C,
  type Relatorio3C,
  type TipoRelatorio3C,
} from "@/services/threecplus-reports-service";
import type { DateRange } from "@/lib/leads-recentes";
import type { LigacaoLinha, LinhaAgregada, TempoAgente } from "@/lib/threecplus-reports";

const RELATORIOS: {
  tipo: TipoRelatorio3C;
  titulo: string;
  desc: string;
  icon: typeof PhoneCall;
}[] = [
  { tipo: "ligacoes", titulo: "Ligações", desc: "número, status, tempo e agente", icon: PhoneCall },
  { tipo: "agentes", titulo: "Agentes", desc: "ocioso, falando, TPA e intervalo", icon: Users },
  {
    tipo: "qualificacoes",
    titulo: "Qualificações",
    desc: "resultado de cada ligação",
    icon: CheckCheck,
  },
  {
    tipo: "logins",
    titulo: "Histórico de login",
    desc: "entradas e saídas dos agentes",
    icon: LogIn,
  },
  {
    tipo: "aproveitamento",
    titulo: "Aproveitamento",
    desc: "discadas x atendidas por dia",
    icon: Activity,
  },
  { tipo: "horarios", titulo: "Horários", desc: "em que hora mais atendem", icon: Clock },
  { tipo: "campanhas", titulo: "Campanhas", desc: "resultado por campanha/lista", icon: Megaphone },
  { tipo: "desfechos", titulo: "Desfechos", desc: "caixa postal, falha e motivo", icon: PhoneOff },
  { tipo: "ddd", titulo: "Por DDD / estado", desc: "de onde atendem mais", icon: MapPin },
  { tipo: "manuais", titulo: "Manuais", desc: "ligações manuais por agente", icon: Hand },
  {
    tipo: "conversoes",
    titulo: "Conversões",
    desc: "ligações marcadas como conversão",
    icon: Trophy,
  },
];

const TIPOS_AGREGADOS = [
  "aproveitamento",
  "horarios",
  "campanhas",
  "desfechos",
  "ddd",
  "manuais",
] as const;
const ROTULO_CHAVE: Record<(typeof TIPOS_AGREGADOS)[number], string> = {
  aproveitamento: "Dia",
  horarios: "Hora",
  campanhas: "Campanha",
  desfechos: "Desfecho · motivo",
  ddd: "DDD · UF",
  manuais: "Agente",
};
const ehAgregado = (t: string): t is (typeof TIPOS_AGREGADOS)[number] =>
  (TIPOS_AGREGADOS as readonly string[]).includes(t);

function Agregado({ linhas, rotulo, q }: { linhas: LinhaAgregada[]; rotulo: string; q: string }) {
  const filtradas = linhas.filter((l) => !q || l.chave.toLowerCase().includes(q));
  const max = Math.max(...filtradas.map((l) => l.total), 1);
  if (!filtradas.length) return <Vazio />;
  const chave = (k: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(k) ? `${k.slice(8, 10)}/${k.slice(5, 7)}` : k;
  return (
    <div className="max-h-[560px] overflow-auto rounded-lg border border-border">
      <table className="w-full text-[13px]">
        <thead className="sticky top-0 bg-muted">
          <tr>
            <Th>{rotulo}</Th>
            <Th className="w-1/4 text-left"> </Th>
            <Th>Ligações</Th>
            <Th>Com agente</Th>
            <Th>Atendidas</Th>
            <Th>Taxa</Th>
            <Th>Caixa postal</Th>
            <Th>Falhas</Th>
            <Th>Falando</Th>
            <Th>Conversões</Th>
          </tr>
        </thead>
        <tbody>
          {filtradas.map((l) => (
            <tr key={l.chave} className="border-t border-border text-foreground">
              <Td className="max-w-72 truncate font-semibold">{chave(l.chave)}</Td>
              <td className="px-3">
                <div
                  className="flex h-2 overflow-hidden rounded bg-muted"
                  style={{ width: `${(l.total / max) * 100}%` }}
                >
                  <span
                    className="h-full bg-success"
                    style={{ width: `${pct(l.atendidas, l.total)}%` }}
                  />
                  <span
                    className="h-full bg-primary/70"
                    style={{ width: `${pct(l.total - l.atendidas, l.total)}%` }}
                  />
                </div>
              </td>
              <Td className="font-bold">{l.total.toLocaleString("pt-BR")}</Td>
              <Td>{l.comAgente}</Td>
              <Td>{l.atendidas}</Td>
              <Td
                className={cn(
                  "font-bold",
                  pct(l.atendidas, l.total) >= 10 ? "text-success" : "text-muted-foreground",
                )}
              >
                {pct(l.atendidas, l.total)}%
              </Td>
              <Td>{l.caixaPostal}</Td>
              <Td>{l.falhas}</Td>
              <Td>{l.falandoSeg ? hms(l.falandoSeg) : "—"}</Td>
              <Td>{l.conversoes || "—"}</Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const CORES = {
  ocioso: "#c9d6cc",
  falando: "#2f7d4f",
  tpa: "#375542",
  manual: "#b7791f",
  mtpa: "#8a5a9e",
  intervalo: "#e86a43",
};

function hms(seg: number): string {
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  const s = seg % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

function Th({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <th
      className={cn(
        "whitespace-nowrap px-3 py-2.5 text-right text-[10.5px] font-extrabold uppercase tracking-[0.1em] text-muted-foreground first:pl-4 first:text-left",
        className,
      )}
    >
      {children}
    </th>
  );
}
function Td({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <td
      className={cn(
        "whitespace-nowrap px-3 py-2.5 text-right tabular-nums first:pl-4 first:text-left",
        className,
      )}
    >
      {children}
    </td>
  );
}

function Agentes({ agentes }: { agentes: TempoAgente[] }) {
  const max = Math.max(...agentes.map((a) => a.logado), 1);
  const tot = agentes.reduce(
    (t, a) => ({
      ligacoes: t.ligacoes + a.ligacoes,
      ocioso: t.ocioso + a.ocioso,
      falando: t.falando + a.falando,
      tpa: t.tpa + a.tpa,
      manual: t.manual + a.manual,
      intervalo: t.intervalo + a.intervalo,
      logado: t.logado + a.logado,
      trabalhando: t.trabalhando + a.trabalhando,
    }),
    {
      ligacoes: 0,
      ocioso: 0,
      falando: 0,
      tpa: 0,
      manual: 0,
      intervalo: 0,
      logado: 0,
      trabalhando: 0,
    },
  );
  const seg = (a: TempoAgente) =>
    [
      ["Ocioso", a.ocioso, CORES.ocioso],
      ["Falando", a.falando, CORES.falando],
      ["TPA", a.tpa, CORES.tpa],
      ["Manual", a.manual + a.mtpa, CORES.manual],
      ["Intervalo", a.intervalo, CORES.intervalo],
    ] as const;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
        {seg(agentes[0]!).map(([k, , cor]) => (
          <span key={k} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full" style={{ background: cor }} />
            {k}
          </span>
        ))}
      </div>
      <div className="space-y-3">
        {agentes.map((a, i) => (
          <div
            key={a.agente}
            className="grid grid-cols-[9rem_1fr_5rem] items-center gap-3 text-[13px] font-semibold text-foreground"
          >
            <span className="truncate">{a.agente}</span>
            <div className="h-4 overflow-hidden rounded bg-muted">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${(a.logado / max) * 100}%` }}
                transition={{ duration: 0.8, delay: i * 0.08, ease: [0.16, 1, 0.3, 1] }}
                className="flex h-full"
              >
                {seg(a).map(([k, v, cor]) => (
                  <span
                    key={k}
                    title={`${k}: ${hms(v)}`}
                    style={{ width: `${pct(v, a.logado)}%`, background: cor }}
                  />
                ))}
              </motion.div>
            </div>
            <span className="text-right tabular-nums text-muted-foreground">{hms(a.logado)}</span>
          </div>
        ))}
      </div>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-[13px]">
          <thead className="bg-muted">
            <tr>
              <Th>Agente</Th>
              <Th>Ligações</Th>
              <Th>Ocioso</Th>
              <Th>Falando</Th>
              <Th>TPA</Th>
              <Th>Manual</Th>
              <Th>Intervalo*</Th>
              <Th>Logado</Th>
              <Th>Trabalhando</Th>
            </tr>
          </thead>
          <tbody>
            {agentes.map((a) => (
              <tr key={a.agente} className="border-t border-border text-foreground">
                <Td className="font-semibold">{a.agente}</Td>
                <Td>{a.ligacoes}</Td>
                <Td>
                  {hms(a.ocioso)}{" "}
                  <small className="text-muted-foreground">({pct(a.ocioso, a.logado)}%)</small>
                </Td>
                <Td>
                  {hms(a.falando)}{" "}
                  <small className="text-muted-foreground">({pct(a.falando, a.logado)}%)</small>
                </Td>
                <Td>
                  {hms(a.tpa)}{" "}
                  <small className="text-muted-foreground">({pct(a.tpa, a.logado)}%)</small>
                </Td>
                <Td>{hms(a.manual + a.mtpa)}</Td>
                <Td>
                  {hms(a.intervalo)}{" "}
                  <small className="text-muted-foreground">({pct(a.intervalo, a.logado)}%)</small>
                </Td>
                <Td>{hms(a.logado)}</Td>
                <Td>
                  {hms(a.trabalhando)}{" "}
                  <small className="text-muted-foreground">({pct(a.trabalhando, a.logado)}%)</small>
                </Td>
              </tr>
            ))}
            <tr className="border-t border-border bg-muted/50 font-extrabold text-foreground">
              <Td>Total</Td>
              <Td>{tot.ligacoes}</Td>
              <Td>{hms(tot.ocioso)}</Td>
              <Td>{hms(tot.falando)}</Td>
              <Td>{hms(tot.tpa)}</Td>
              <Td>{hms(tot.manual)}</Td>
              <Td>{hms(tot.intervalo)}</Td>
              <Td>{hms(tot.logado)}</Td>
              <Td>{hms(tot.trabalhando)}</Td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        * A API da 3C não tem o relatório de intervalos: o intervalo é o tempo logado menos o tempo
        medido (ocioso + falando + TPA + manual).
      </p>
    </div>
  );
}

function Resultado({
  r,
  busca,
  soAtendidas,
}: {
  r: Relatorio3C;
  busca: string;
  soAtendidas: boolean;
}) {
  const q = busca.trim().toLowerCase();
  if (r.tipo === "agentes") {
    return r.agentes.length ? <Agentes agentes={r.agentes} /> : <Vazio />;
  }
  if (r.tipo === "logins") {
    const linhas = r.linhas.filter((l) => !q || l.agente.toLowerCase().includes(q));
    return (
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-[13px]">
          <thead className="bg-muted">
            <tr>
              <Th>Agente</Th>
              <Th>Entrou</Th>
              <Th>Saiu</Th>
              <Th>Duração</Th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l, i) => (
              <tr key={i} className="border-t border-border text-foreground">
                <Td className="font-semibold">{l.agente}</Td>
                <Td>{l.login}</Td>
                <Td>{l.logout ?? "ainda logado"}</Td>
                <Td>{l.duracaoSeg ? hms(l.duracaoSeg) : "—"}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (ehAgregado(r.tipo)) {
    return <Agregado linhas={r.linhas as LinhaAgregada[]} rotulo={ROTULO_CHAVE[r.tipo]} q={q} />;
  }
  if (r.tipo === "qualificacoes") {
    const agentes = [...new Set(r.linhas.flatMap((l) => Object.keys(l.porAgente)))].sort();
    const max = Math.max(...r.linhas.map((l) => l.total), 1);
    return (
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-[13px]">
          <thead className="bg-muted">
            <tr>
              <Th>Qualificação</Th>
              <Th className="w-1/3 text-left"> </Th>
              <Th>Total</Th>
              {agentes.map((a) => (
                <Th key={a}>{a.split(" ")[0]}</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {r.linhas.map((l) => (
              <tr key={l.qualificacao} className="border-t border-border text-foreground">
                <Td className="font-semibold">{l.qualificacao}</Td>
                <td className="px-3">
                  <div className="h-2 overflow-hidden rounded bg-muted">
                    <div
                      className="h-full rounded bg-primary/80"
                      style={{ width: `${(l.total / max) * 100}%` }}
                    />
                  </div>
                </td>
                <Td className="font-bold">{l.total}</Td>
                {agentes.map((a) => (
                  <Td key={a}>{l.porAgente[a] ?? 0}</Td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (r.tipo !== "ligacoes" && r.tipo !== "conversoes") return null;
  const linhas = r.linhas.filter(
    (l) =>
      (!soAtendidas || l.falandoSeg > 0) &&
      (!q ||
        `${l.numero} ${l.agente ?? ""} ${l.campanha} ${l.status} ${l.qualificacao ?? ""}`
          .toLowerCase()
          .includes(q)),
  );
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ["Ligações", r.resumo.total],
          ["Com agente", r.resumo.comAgente],
          ["Atendidas", r.resumo.atendidas],
          ["Qualificadas", r.resumo.qualificadas],
        ].map(([k, v]) => (
          <div key={k} className="rounded-lg border border-border bg-muted/40 px-4 py-3">
            <p className="text-[10.5px] font-extrabold uppercase tracking-[0.12em] text-muted-foreground">
              {k}
            </p>
            <p className="text-2xl font-extrabold tabular-nums text-foreground">
              {Number(v).toLocaleString("pt-BR")}
            </p>
          </div>
        ))}
      </div>
      <div className="max-h-[560px] overflow-auto rounded-lg border border-border">
        <table className="w-full text-[13px]">
          <thead className="sticky top-0 bg-muted">
            <tr>
              <Th>Número</Th>
              <Th>Data</Th>
              <Th className="text-left">Campanha</Th>
              <Th>Falando</Th>
              <Th className="text-left">Status</Th>
              <Th className="text-left">Agente</Th>
              <Th className="text-left">Qualificação</Th>
            </tr>
          </thead>
          <tbody>
            {linhas.slice(0, 500).map((l) => (
              <tr key={l.id} className="border-t border-border text-foreground">
                <Td className="font-semibold">
                  {formatPhoneBR(l.numero.replace(/\D/g, "")) ?? l.numero}
                </Td>
                <Td>
                  {l.data.slice(8, 10)}/{l.data.slice(5, 7)} {l.data.slice(11, 16)}
                </Td>
                <Td className="text-left">{l.campanha}</Td>
                <Td>{l.falandoSeg ? hms(l.falandoSeg) : "—"}</Td>
                <Td className="text-left">
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11.5px] font-bold",
                      l.falandoSeg
                        ? "bg-success/15 text-success"
                        : /falha|caixa/i.test(l.status)
                          ? "bg-destructive/10 text-destructive"
                          : "bg-warning/15 text-warning",
                    )}
                  >
                    {l.status}
                  </span>
                </Td>
                <Td className="text-left">
                  {l.agente && l.agente !== "-" ? (
                    l.agente
                  ) : (
                    <span className="text-muted-foreground">Sem agente</span>
                  )}
                </Td>
                <Td className="text-left">{l.qualificacao ?? "—"}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        {linhas.length.toLocaleString("pt-BR")} ligações no filtro
        {linhas.length > 500 ? " · mostrando as 500 mais recentes (o CSV leva todas)" : ""}
        {r.resumo.truncado ? " · período grande: a 3C limitou o resultado, escolha menos dias" : ""}
      </p>
    </div>
  );
}

function Vazio() {
  return (
    <p className="py-8 text-center text-sm text-muted-foreground">Nada na 3C para este período.</p>
  );
}

function exportar(r: Relatorio3C, range: DateRange) {
  const nome = `3c-${r.tipo}-${range.from}_${range.to}.csv`;
  if (r.tipo === "agentes")
    downloadCsv(
      nome,
      r.agentes.map((a) => ({
        agente: a.agente,
        ligacoes: a.ligacoes,
        ocioso: hms(a.ocioso),
        falando: hms(a.falando),
        tpa: hms(a.tpa),
        manual: hms(a.manual + a.mtpa),
        intervalo_estimado: hms(a.intervalo),
        logado: hms(a.logado),
        trabalhando: hms(a.trabalhando),
      })),
    );
  else if (r.tipo === "logins")
    downloadCsv(
      nome,
      r.linhas.map((l) => ({
        agente: l.agente,
        entrou: l.login,
        saiu: l.logout ?? "",
        duracao: hms(l.duracaoSeg),
      })),
    );
  else if (ehAgregado(r.tipo))
    downloadCsv(
      nome,
      (r.linhas as LinhaAgregada[]).map((l) => ({
        [ROTULO_CHAVE[r.tipo as (typeof TIPOS_AGREGADOS)[number]]]: l.chave,
        ligacoes: l.total,
        com_agente: l.comAgente,
        atendidas: l.atendidas,
        taxa_atendimento: `${pct(l.atendidas, l.total)}%`,
        caixa_postal: l.caixaPostal,
        falhas: l.falhas,
        falando: hms(l.falandoSeg),
        conversoes: l.conversoes,
      })),
    );
  else if (r.tipo === "qualificacoes")
    downloadCsv(
      nome,
      r.linhas.map((l) => ({ qualificacao: l.qualificacao, total: l.total, ...l.porAgente })),
    );
  else
    downloadCsv(
      nome,
      (r.linhas as LigacaoLinha[]).map((l) => ({
        numero: l.numero,
        data: l.data,
        campanha: l.campanha,
        agente: l.agente ?? "",
        status: l.status,
        qualificacao: l.qualificacao ?? "",
        falando: hms(l.falandoSeg),
      })),
    );
}

/** `range` vem do filtro de período da página: trocar o período atualiza o relatório aberto. */
export function ThreeCReports({ range }: { range: DateRange }) {
  const [tipo, setTipo] = useState<TipoRelatorio3C>("agentes");
  const [pedido, setPedido] = useState<{ tipo: TipoRelatorio3C; range: DateRange } | null>(null);
  useEffect(() => {
    setPedido((p) =>
      p && (p.range.from !== range.from || p.range.to !== range.to) ? { ...p, range } : p,
    );
  }, [range]);
  const [busca, setBusca] = useState("");
  const [soAtendidas, setSoAtendidas] = useState(false);

  const { data, isFetching, error } = useQuery({
    queryKey: ["3c-relatorio", pedido?.tipo, pedido?.range.from, pedido?.range.to],
    queryFn: () =>
      getRelatorio3C({
        data: { tipo: pedido!.tipo, from: pedido!.range.from, to: pedido!.range.to },
      }),
    enabled: pedido !== null,
    staleTime: 60_000,
  });
  const titulo = useMemo(
    () => RELATORIOS.find((r) => r.tipo === (pedido?.tipo ?? tipo))!.titulo,
    [pedido, tipo],
  );
  const desatualizado =
    pedido &&
    (pedido.tipo !== tipo || pedido.range.from !== range.from || pedido.range.to !== range.to);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-6">
        {RELATORIOS.map((r) => (
          <button
            key={r.tipo}
            type="button"
            onClick={() => setTipo(r.tipo)}
            className={cn(
              "group flex items-center gap-3 rounded-xl border bg-card px-4 py-3.5 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md",
              tipo === r.tipo ? "border-primary bg-accent" : "border-border",
            )}
          >
            <span
              className={cn(
                "grid size-10 place-items-center rounded-lg transition-colors",
                tipo === r.tipo ? "bg-primary text-primary-foreground" : "bg-muted text-foreground",
              )}
            >
              <r.icon className="size-[18px]" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-bold text-foreground">{r.titulo}</span>
              <span className="block truncate text-xs text-muted-foreground">{r.desc}</span>
            </span>
            <ChevronRight className="ml-auto size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        <div className="flex flex-wrap items-end gap-3 border-b border-border px-5 py-4">
          <div className="mr-auto">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-primary">
              Relatório 3C Plus
            </p>
            <p className="text-lg font-extrabold text-foreground">{titulo}</p>
          </div>
          <span className="flex h-9 items-center gap-1.5 rounded-md bg-muted px-3 text-xs font-semibold text-muted-foreground">
            <CalendarClock className="size-3.5" />
            {range.from === range.to
              ? range.from.split("-").reverse().join("/")
              : `${range.from.split("-").reverse().join("/")} → ${range.to.split("-").reverse().join("/")}`}
          </span>
          {(pedido?.tipo ?? tipo) !== "agentes" && (
            <div className="relative w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Número, agente, status…"
                className="pl-9"
              />
            </div>
          )}
          {(pedido?.tipo ?? tipo) === "ligacoes" && (
            <label className="flex h-9 items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={soAtendidas}
                onChange={(e) => setSoAtendidas(e.target.checked)}
                className="accent-[var(--color-primary)]"
              />{" "}
              só atendidas
            </label>
          )}
          <Button onClick={() => setPedido({ tipo, range })} disabled={isFetching}>
            {isFetching ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Sparkles className="size-4" />
            )}{" "}
            Gerar relatório
          </Button>
          <Button
            variant="outline"
            disabled={!data}
            onClick={() => data && pedido && exportar(data, pedido.range)}
          >
            <Download className="size-4" /> CSV
          </Button>
        </div>
        <div className="relative min-h-40 p-5">
          {desatualizado && !isFetching && (
            <p className="mb-3 text-xs text-warning">
              Você mudou o relatório ou o período: clique em “Gerar relatório” para atualizar.
            </p>
          )}
          <AnimatePresence mode="wait">
            {!pedido ? (
              <motion.p
                key="vazio"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="py-10 text-center text-sm text-muted-foreground"
              >
                Escolha um relatório e o período e clique em{" "}
                <b className="text-foreground">Gerar relatório</b>. Os dados vêm ao vivo da 3C Plus.
              </motion.p>
            ) : isFetching && !data ? (
              <motion.div
                key="carregando"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="space-y-3 py-4"
              >
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin text-primary" /> Buscando na 3C Plus…
                </p>
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-9 animate-pulse rounded-md bg-muted"
                    style={{ animationDelay: `${i * 120}ms` }}
                  />
                ))}
              </motion.div>
            ) : error ? (
              <motion.p
                key="erro"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="py-8 text-center text-sm text-destructive"
              >
                Não deu para gerar: {error instanceof Error ? error.message : "erro na 3C Plus"}
              </motion.p>
            ) : data === null ? (
              <motion.p
                key="semconfig"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="py-8 text-center text-sm text-muted-foreground"
              >
                3C Plus não configurada (THREECPLUS_API_KEY).
              </motion.p>
            ) : data ? (
              <motion.div
                key={`${pedido.tipo}-${pedido.range.from}-${pedido.range.to}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35 }}
              >
                <Resultado r={data} busca={busca} soAtendidas={soAtendidas} />
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
