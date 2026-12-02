// Template HTML do relatório (renderizado em PDF pelo Chromium). Layout do modelo
// aprovado: cabeçalho verde escuro, destaques laranja, cards, tabelas zebradas e
// "badges" coloridos nas taxas.

import { benchmark, moeda, numero, taxa } from "./formato";
import { formatarDiaMes, nomeDoDia, tituloPeriodo } from "./periodo";
import type { Relatorio } from "./relatorio";
import type { Operacao } from "./operacao";
import type { Taxa, TomTaxa } from "./variacao";

export function esc(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const CLASSE_TAXA: Record<TomTaxa, string> = {
  verde: "t-bom",
  vermelho: "t-ruim",
  cinza: "t-pouco",
};
const SETA: Record<TomTaxa, string> = { verde: "▲", vermelho: "▼", cinza: "" };

function valorFunil(tipo: "moeda" | "inteiro", v: number | null): string {
  return tipo === "moeda" ? moeda(v) : numero(v);
}

const CSS = `
:root{--verde:#21473a;--laranja:#e5401a;--zebra:#f1f0e9;--cinza:#b5b5a9;--texto:#26302b;--suave:#7a8079;--caixa:#f3efe2}
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:#fff}
body{font-family:Inter,"Helvetica Neue",Arial,"Liberation Sans",sans-serif;color:var(--texto);width:794px;font-size:11px;line-height:1.3}
.pagina{width:794px;padding:22px 26px 18px;background:#fff}
.minis{display:grid;grid-template-columns:repeat(4,1fr);gap:9px;margin-bottom:8px}
.ok{color:#1a8a4a;font-weight:700}.mid{color:#b7791f;font-weight:700}.ruim{color:#d02f22;font-weight:700}
.vazio{font-size:10px;color:var(--suave);padding:8px 0}
.topo{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}
.marca{font-weight:800;font-size:20px;letter-spacing:.5px;color:var(--verde)}
.marca b{color:var(--laranja)}
.marca span{font-weight:400;font-size:11px;color:var(--suave);margin-left:8px;letter-spacing:0}
.cab{background:var(--verde);color:#fff;border-radius:3px;padding:16px 22px 14px;margin-bottom:12px}
.cab .kicker{font-size:8.5px;letter-spacing:2.4px;font-weight:600;opacity:.8;text-transform:uppercase}
.cab h1{font-size:26px;font-weight:700;margin:6px 0 5px}
.cab p{font-size:10px;opacity:.85}
.cards{display:grid;grid-template-columns:repeat(5,1fr);gap:9px;margin-bottom:16px}
.card{background:var(--zebra);border-top:3px solid var(--verde);padding:9px 11px 8px;border-radius:2px}
.card.laranja{border-top-color:var(--laranja)}
.card .r{font-size:10px;color:var(--suave)}
.card .v{font-size:23px;font-weight:700;margin:2px 0 1px}
.card .d{font-size:9px;color:var(--suave)}
.card .d b{font-weight:700}

h2{font-size:17px;font-weight:700;color:var(--verde);display:flex;justify-content:space-between;align-items:baseline;border-bottom:2px solid var(--laranja);padding-bottom:4px;margin:0 0 7px}
h2 small{font-size:9px;font-weight:400;color:var(--suave)}
section{margin-bottom:14px}
table{width:100%;border-collapse:collapse}
th{background:var(--verde);color:#fff;font-size:9.5px;font-weight:600;text-align:right;padding:6px 9px;white-space:nowrap}
th:first-child,td:first-child{text-align:left}
td{font-size:10.5px;text-align:right;padding:5.5px 9px;white-space:nowrap}
tbody tr:nth-child(odd){background:var(--zebra)}
td:first-child{font-weight:600}
tr.geral td{font-weight:700}
.b{display:inline-block;min-width:58px;text-align:center;border-radius:2px;padding:2px 8px;font-size:9.5px;font-weight:700;color:#fff}
.b-verde{background:var(--verde)}.b-laranja{background:var(--laranja)}.b-cinza{background:var(--cinza)}
.t{display:inline-block;min-width:64px;text-align:right;font-size:10.5px;font-weight:700;font-variant-numeric:tabular-nums}
.t i{font-style:normal;font-size:8.5px;margin-right:4px}
.funil .conv{margin-top:1px;line-height:1}.funil .conv .t{font-size:9px;min-width:0}.funil .sub{font-size:8.5px;font-weight:500;color:var(--suave)}
.legenda{font-size:8.5px;color:var(--suave);margin-top:4px;text-align:right}
.t-bom{color:#1a8a4a}.t-ruim{color:#d02f22}.t-pouco{color:var(--cinza);font-weight:600}
.dois th,.dois td{padding-left:6px;padding-right:6px}
.dois{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.18fr);gap:12px;align-items:start}
.canais th,.canais td{padding:5.5px 5px;font-size:9.5px}
.canais th:first-child,.canais td:first-child{padding-left:9px}
.nota{font-size:8.5px;color:var(--suave);margin-top:5px}
.caixas{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.caixa{background:var(--caixa);border-left:4px solid var(--laranja);padding:11px 14px}
.caixa h3{font-size:10.5px;margin-bottom:6px}
.caixa ul{padding-left:15px}
.caixa li{font-size:10px;margin-bottom:3px}
.rodape{display:flex;justify-content:space-between;font-size:8.5px;color:var(--suave);margin-top:9px}
`;

function cartao(c: Relatorio["cartoes"][number], laranja: boolean): string {
  const detalhe = `7 dias: <b>${valorFunil(c.tipoValor, c.seteDias)}</b>`;
  return `<div class="card${laranja ? " laranja" : ""}"><div class="r">${esc(c.rotulo)}</div><div class="v">${valorFunil(c.tipoValor, c.valor)}</div><div class="d">${detalhe}</div></div>`;
}

/** Taxa com seta: ▲ verde = bateu a meta, ▼ vermelho = abaixo, cinza sem seta = menos de 5 casos. */
function badgeTaxa(valor: number | null, tom: TomTaxa): string {
  const seta = valor === null ? "" : SETA[tom];
  return `<span class="t ${CLASSE_TAXA[tom]}">${seta ? `<i>${seta}</i>` : ""}${taxa(valor)}</span>`;
}

function hms(seg: number): string {
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  const s = seg % 60;
  return `${h ? `${h}:` : ""}${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function min(v: number | null): string {
  if (v === null) return "—";
  return v < 60 ? `${v} min` : `${Math.floor(v / 60)}h${String(v % 60).padStart(2, "0")}`;
}

function tomPct(v: number): string {
  return v >= 70 ? "ok" : v >= 40 ? "mid" : "ruim";
}

function mini(rotulo: string, valor: string, detalhe: string, laranja = false): string {
  return `<div class="card${laranja ? " laranja" : ""}"><div class="r">${esc(rotulo)}</div><div class="v">${valor}</div><div class="d">${detalhe}</div></div>`;
}

/** Página 1, blocos 2 e 3: Pipe do dia anterior por pessoa e 3C Plus. */
function secoesOperacao(op: Operacao | null, rotuloDia: string): string {
  if (!op) return "";
  const g = op.lagGeral;
  const pipeCards = `<div class="minis">${[
    mini(
      "Lag time médio",
      g ? min(g.mediaMin) : "—",
      g ? `mediana <b>${min(g.medianaMin)}</b> · entrada → 1ª ligação` : "3C indisponível",
    ),
    mini(
      "On time · até 10 min",
      g ? `<span class="${tomPct(g.pctAte10)}">${g.pctAte10}%</span>` : "—",
      g ? `<b>${g.faixas.muitoBom}</b> de ${g.total} leads` : "",
    ),
    mini(
      "On time · até 30 min",
      g ? `<span class="${tomPct(g.pctAte30)}">${g.pctAte30}%</span>` : "—",
      g ? `<b>${g.faixas.muitoBom + g.faixas.bom}</b> de ${g.total} leads` : "",
    ),
    mini(
      "Sem ligação",
      g ? String(g.faixas.semContato) : "—",
      g ? `lag acima de 30 min: <b>${g.faixas.ruim}</b>` : "",
      true,
    ),
  ].join("")}</div>`;
  const pessoas = op.pessoas?.length
    ? `<table><thead><tr><th>SDR / Closer</th><th>Leads</th><th>Lag médio</th><th>≤10 min</th><th>≤30 min</th><th>SQL</th><th>Agend.</th><th>Realiz.</th><th>Ganhos</th><th>Perdidos</th></tr></thead><tbody>${op.pessoas
        .map((p) => {
          const l = p.lag;
          return `<tr><td>${esc(p.nome)}</td><td>${p.leads || "—"}</td><td>${l ? min(l.mediaMin) : "—"}</td><td>${l ? `<span class="${tomPct(l.pctAte10)}">${l.pctAte10}%</span>` : "—"}</td><td>${l ? `<span class="${tomPct(l.pctAte30)}">${l.pctAte30}%</span>` : "—"}</td><td>${p.sql}</td><td>${p.agendada}</td><td>${p.realizada}</td><td>${p.ganhos}</td><td>${p.perdidos}</td></tr>`;
        })
        .join("")}</tbody></table>`
    : `<p class="vazio">Sem dados do PipeRun por pessoa.</p>`;
  const lig = op.ligacoes;
  const ligCards = lig
    ? `<div class="minis">${[
        mini(
          "Ligações com agente",
          numero(lig.comAgente),
          `discador total: <b>${numero(lig.total)}</b>`,
        ),
        mini(
          "Atendidas",
          numero(lig.atendidas),
          `<b>${lig.comAgente ? Math.round((lig.atendidas / lig.comAgente) * 100) : 0}%</b> das com agente`,
        ),
        mini(
          "Tempo falando",
          hms(lig.falandoSeg),
          lig.atendidas
            ? `média <b>${hms(Math.round(lig.falandoSeg / lig.atendidas))}</b> por atendida`
            : "",
        ),
        mini("Qualificadas", numero(lig.qualificadas), "SQL, interesse ou agendou", true),
      ].join("")}</div>`
    : "";
  const agentes = op.agentes?.length
    ? `<table><thead><tr><th>Agente</th><th>Ligações</th><th>Ocioso</th><th>Falando</th><th>TPA</th><th>Manual</th><th>Intervalo*</th><th>Logado</th><th>Trabalhando</th></tr></thead><tbody>${op.agentes
        .map(
          (a) =>
            `<tr><td>${esc(a.agente)}</td><td>${a.ligacoes}</td><td>${hms(a.ocioso)}</td><td>${hms(a.falando)}</td><td>${hms(a.tpa)}</td><td>${hms(a.manual + a.mtpa)}</td><td>${hms(a.intervalo)}</td><td>${hms(a.logado)}</td><td>${hms(a.trabalhando)}</td></tr>`,
        )
        .join(
          "",
        )}</tbody></table><p class="nota">* intervalo = tempo logado menos o tempo medido (a API da 3C não tem o relatório de intervalos).</p>`
    : `<p class="vazio">Tempo dos agentes indisponível.</p>`;
  return `<section><h2>2. Pipe ${esc(rotuloDia)} <small>PipeRun · lag = entrada do lead → 1ª ligação da 3C · fora do expediente conta da abertura (seg–sex 9h)</small></h2>${pipeCards}${pessoas}</section>
<section><h2>3. 3C Plus ${esc(rotuloDia)} <small>ligações e tempo dos agentes</small></h2>${ligCards}${agentes}</section>`;
}

export function renderizarHtml(r: Relatorio, geradoEm: string, op: Operacao | null = null): string {
  const p = r.periodo;
  const titulo = `Funil B2B Expansão — ${tituloPeriodo(p)}`;
  const kicker = p.fimDeSemana
    ? "Franquias · Resultado diário · Sábado + domingo"
    : `Franquias · Resultado diário · Dia anterior · ${nomeDoDia(p.to)}`;
  const colOntem = p.fimDeSemana ? "Sáb + Dom" : "Ontem";
  const colMes = p.fimDeSemana ? "Mês até domingo" : "Mês até ontem";

  // Cada célula: o número e, embaixo, a conversão sobre a etapa anterior com a seta.
  const celula = (l: Relatorio["funil"][number], v: number | null, t?: Taxa, tom?: TomTaxa) =>
    `<td>${valorFunil(l.tipoValor, v)}${t && tom ? `<div class="conv">${badgeTaxa(t.valor, tom)}</div>` : ""}</td>`;
  const linhaLeadVenda = r.taxas.find((t) => t.rotulo === "Lead → Venda");
  const funil =
    r.funil
      .map((l) => {
        const t = l.taxa;
        return `<tr><td>${esc(l.rotulo)}${t ? `<div class="sub">${esc(t.rotulo)}</div>` : ""}</td>${celula(l, l.ontem, t?.ontem, t?.tomOntem)}${celula(l, l.seteDias, t?.seteDias, t?.tomSete)}${celula(l, l.mes, t?.mes, t?.tomMes)}<td>${t ? benchmark(t.benchmark) : ""}</td></tr>`;
      })
      .join("") +
    (linhaLeadVenda
      ? `<tr class="total"><td>Lead → Venda<div class="sub">conversão total do funil</div></td><td>${badgeTaxa(linhaLeadVenda.ontem.valor, linhaLeadVenda.tomOntem)}</td><td>${badgeTaxa(linhaLeadVenda.seteDias.valor, linhaLeadVenda.tomSete)}</td><td>${badgeTaxa(linhaLeadVenda.mes.valor, linhaLeadVenda.tomMes)}</td><td>${benchmark(linhaLeadVenda.benchmark)}</td></tr>`
      : "");

  const custos = r.custos
    .map(
      (c) =>
        `<tr><td>${esc(c.rotulo)}</td><td>${moeda(c.ontem, c.casas)}</td><td>${moeda(c.seteDias, c.casas)}</td><td>${moeda(c.mes, c.casas)}</td></tr>`,
    )
    .join("");

  const canais = r.canais
    .map((c) => {
      const k = c.contagens;
      const nome = c.canal === "Outbound" ? "Outbound (fora do Geral)" : c.canal;
      return `<tr class="${c.canal === "Geral" ? "geral" : ""}"><td>${esc(nome)}</td><td>${moeda(c.investimento)}</td><td>${k.leads}</td><td>${k.sql}</td><td>${k.agendada}</td><td>${k.realizada}</td><td>${k.rogaMarcado}</td><td>${k.rogaRealizado}</td><td>${k.documentacao}</td><td>${k.contrato}</td><td>${k.venda}</td><td>${moeda(c.cpl, 2)}</td><td>${moeda(c.custoSql)}</td></tr>`;
    })
    .join("");

  const lista = (itens: string[], vazio: string) =>
    `<ul>${(itens.length ? itens : [vazio]).map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;

  const rodape = (n: number) =>
    `<div class="rodape"><span>Gerado às ${esc(geradoEm)} (Brasília) · página ${n} de 2</span><span>bLOw · B2B Expansão · ${formatarDiaMes(p.from)}${p.from === p.to ? "" : ` a ${formatarDiaMes(p.to)}`}</span></div>`;
  const periodoTxt = p.fimDeSemana ? "sábado e domingo" : "o dia anterior";
  const comparacao = p.fimDeSemana
    ? "últimos 7 dias e mês até domingo"
    : "últimos 7 dias e mês até ontem";

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>${CSS}</style></head><body>
<div class="pagina">
<div class="topo"><div class="marca">BL<b>O</b>w<span>escova inteligente · @meublow</span></div></div>
<div class="cab"><div class="kicker">${esc(kicker)}</div><h1>${esc(titulo)}</h1><p>Fonte: PipeRun (entradas por etapa) e Meta Ads/Google Ads · ${comparacao} · Outbound fora do Geral</p></div>
<div class="cards">${r.cartoes.map((c, i) => cartao(c, i === r.cartoes.length - 1)).join("")}</div>
<section><h2>1. Funil ${p.fimDeSemana ? "do período" : "do dia"} <small>entradas na etapa · horário de Brasília · ${esc(periodoTxt)}</small></h2>
<table class="funil"><thead><tr><th>Etapa</th><th>${colOntem}</th><th>7 dias</th><th>${colMes}</th><th>Meta</th></tr></thead><tbody>${funil}</tbody></table>
<p class="legenda"><span class="t-bom">▲ bateu a meta</span> · <span class="t-ruim">▼ abaixo da meta</span> · cinza = etapa anterior com menos de 5 casos · % = conversão sobre a etapa anterior</p></section>
${secoesOperacao(op, p.fimDeSemana ? "do fim de semana" : "de ontem")}
<section><h2>4. Destaques e pontos de atenção</h2>
<div class="caixas"><div class="caixa"><h3>Destaques ${p.fimDeSemana ? "do período" : "do dia"}</h3>${lista(r.destaques, "Sem destaques calculáveis neste período.")}</div>
<div class="caixa"><h3>Pontos de atenção</h3>${lista(r.avisos, "Nenhum ponto de atenção.")}</div></div></section>
${rodape(1)}
</div>
<div class="pagina">
<div class="topo"><div class="marca">BL<b>O</b>w<span>escova inteligente · @meublow</span></div></div>
<div class="cab"><div class="kicker">${esc(kicker)} · Marketing</div><h1>Marketing — investimento e custo</h1><p>Fonte: Meta Ads e Google Ads (ad_metrics_daily) e PipeRun · ${comparacao} · Outbound fora do Geral</p></div>
<section><h2>1. Custos <small>investimento, CPL e custo por etapa</small></h2>
<table><thead><tr><th>Custo</th><th>${colOntem}</th><th>7 dias</th><th>${colMes}</th></tr></thead><tbody>${custos}</tbody></table></section>
<section><h2>2. Por canal <small>${p.fimDeSemana ? "sáb + dom" : "ontem"} · Geral = soma dos quatro primeiros canais</small></h2>
<table class="canais"><thead><tr><th>Canal</th><th>Invest.</th><th>Leads</th><th>SQL</th><th>Agend.</th><th>Realiz.</th><th>RoGa M.</th><th>RoGa R.</th><th>Doc.</th><th>Contr.</th><th>Vendas</th><th>CPL</th><th>Custo/SQL</th></tr></thead><tbody>${canais}</tbody></table></section>
${rodape(2)}
</div>
</body></html>`;
}
