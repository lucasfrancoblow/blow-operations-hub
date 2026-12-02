// Filtro de período único por página (02/12/2026): atalhos Hoje, 7 dias, 30 dias e Mês
// ao lado do calendário. Cada página tem um só e ele filtra a página inteira.

import { DateRangePicker } from "@/components/hub/DateRangePicker";
import { todayDateString, type DateRange } from "@/lib/leads-recentes";
import { cn } from "@/lib/utils";

/** Últimos `dias` dias até hoje (Brasília), contando hoje. */
export function ultimosDias(dias: number): DateRange {
  const to = todayDateString();
  const d = new Date(`${to}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - (dias - 1));
  return { from: d.toISOString().slice(0, 10), to };
}

export const PERIODOS: Array<{ label: string; range: () => DateRange }> = [
  { label: "Hoje", range: () => ultimosDias(1) },
  { label: "7 dias", range: () => ultimosDias(7) },
  { label: "30 dias", range: () => ultimosDias(30) },
  {
    label: "Mês",
    range: () => {
      const to = todayDateString();
      return { from: `${to.slice(0, 8)}01`, to };
    },
  },
];

export function PeriodFilter({
  value,
  onChange,
  className,
}: {
  value: DateRange;
  onChange: (next: DateRange) => void;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <div className="flex rounded-full bg-muted/70 p-1" role="group" aria-label="Período">
        {PERIODOS.map((p) => {
          const r = p.range();
          const ativo = r.from === value.from && r.to === value.to;
          return (
            <button
              key={p.label}
              type="button"
              aria-pressed={ativo}
              onClick={() => onChange(r)}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-semibold transition-colors",
                ativo
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {p.label}
            </button>
          );
        })}
      </div>
      <DateRangePicker value={value} onChange={onChange} />
    </div>
  );
}
