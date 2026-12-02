// HTML -> imagens PNG (uma por página) com Chromium do Playwright. Desde 02/12/2026 o
// relatório vai ao Slack como imagem, para dar zoom no celular; cada página é um
// `.pagina` do template. A escala 2,5 deixa o texto nítido mesmo com zoom.

import { chromium } from "playwright";

const LARGURA_PX = 794;
const ESCALA = 2.5;

export async function htmlParaPngs(html: string): Promise<Buffer[]> {
  // RELATORIO_CHROME=1 usa o Chrome instalado na máquina (teste local sem o Chromium do Playwright).
  const browser = await chromium.launch(
    process.env["RELATORIO_CHROME"] ? { channel: "chrome" } : {},
  );
  try {
    const page = await browser.newPage({
      viewport: { width: LARGURA_PX, height: 1123 },
      deviceScaleFactor: ESCALA,
    });
    await page.setContent(html, { waitUntil: "load" });
    // A fonte vem do Google Fonts; se estiver fora do ar o CSS cai nas fontes do sistema.
    await page.evaluate(() => document.fonts.ready).catch(() => undefined);
    const paginas = await page.locator(".pagina").all();
    const alvos = paginas.length ? paginas : [page.locator("body")];
    const pngs: Buffer[] = [];
    for (const alvo of alvos) pngs.push(Buffer.from(await alvo.screenshot({ type: "png" })));
    return pngs;
  } finally {
    await browser.close();
  }
}
