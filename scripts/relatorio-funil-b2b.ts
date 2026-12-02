// Relatório diário do funil B2B Expansão -> 2 imagens PNG -> Slack.
//
// Uso: bun run scripts/relatorio-funil-b2b.ts [--date AAAA-MM-DD] [--dry-run] [--out prefixo]
//   --date     dia em que o relatório "roda" (padrão: hoje em America/Sao_Paulo). O período é o
//              dia anterior; na segunda-feira, sábado + domingo. Domingo não roda.
//   --dry-run  grava as imagens e NÃO posta no Slack.
//   --out      prefixo dos arquivos (padrão: relatorio-funil-b2b-AAAA-MM-DD → -p1.png e -p2.png).
//   --to       manda as imagens para outro destino (ID de usuário ou canal), para teste.
// Variáveis: PIPERUN_API_KEY, THREECPLUS_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
//   GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY, SLACK_BOT_TOKEN, SLACK_CHANNEL_ID.

import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import {
  comentarioSlack,
  gerarRelatorio,
  mensagemFalha,
  tituloSlack,
} from "@/lib/relatorio-funil-b2b/gerar";
import { hojeSaoPaulo } from "@/lib/relatorio-funil-b2b/periodo";
import { htmlParaPngs } from "@/lib/relatorio-funil-b2b/pdf";
import { configuracaoSlack, enviarArquivos, enviarMensagem } from "@/lib/relatorio-funil-b2b/slack";

const { values } = parseArgs({
  options: {
    date: { type: "string" },
    "dry-run": { type: "boolean", default: false },
    out: { type: "string" },
    to: { type: "string" },
  },
});

const runDate = values.date || hojeSaoPaulo();
if (!/^\d{4}-\d{2}-\d{2}$/.test(runDate)) {
  console.error(`--date inválida: "${runDate}". Use AAAA-MM-DD.`);
  process.exit(1);
}
const dryRun = values["dry-run"] === true;

// Falha fechado: sem credencial do Slack não adianta gerar (só no envio real).
if (!dryRun && !values.to) configuracaoSlack();

const resultado = await gerarRelatorio(runDate);
if (resultado === null) {
  console.log(`${runDate} é domingo: o relatório não roda.`);
  process.exit(0);
}

if (!resultado.ok) {
  const msg = mensagemFalha(resultado.periodo, resultado.motivo);
  console.error(msg);
  if (!dryRun) await enviarMensagem(msg);
  process.exit(1);
}

const pngs = await htmlParaPngs(resultado.html);
const prefixo = (values.out || `relatorio-funil-b2b-${runDate}`).replace(/\.(pdf|png)$/i, "");
const NOMES = ["funil-pipe-3c", "marketing"];
for (const [i, png] of pngs.entries()) {
  await writeFile(`${prefixo}-p${i + 1}.png`, png);
  console.log(`Página ${i + 1} gravada em ${prefixo}-p${i + 1}.png (${png.byteLength} bytes).`);
}

if (dryRun) {
  console.log("--dry-run: nada foi postado no Slack.");
  process.exit(0);
}

await enviarArquivos({
  arquivos: pngs.map((png, i) => ({
    conteudo: png,
    nomeArquivo: `funil-b2b-expansao-${resultado.periodo.to}-${i + 1}-${NOMES[i] ?? "pagina"}.png`,
    titulo: `${tituloSlack(resultado.periodo)} · ${i + 1}/${pngs.length}`,
  })),
  comentario: comentarioSlack(resultado.periodo),
  ...(values.to ? { destino: values.to } : {}),
});
console.log("Imagens enviadas ao Slack.");
