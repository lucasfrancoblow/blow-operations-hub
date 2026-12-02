// Envio do relatório (imagens PNG) ao Slack: files.getUploadURLExternal + upload + files.completeUploadExternal.
// Escopos do bot: chat:write e files:write. O bot precisa estar no canal.

const SLACK_API = "https://slack.com/api";

function exigirEnv(nome: string): string {
  const v = process.env[nome];
  if (!v) throw new Error(`${nome} não configurada no ambiente.`);
  return v;
}

interface RespostaSlack {
  ok: boolean;
  error?: string;
  [chave: string]: unknown;
}

async function chamar(
  metodo: string,
  token: string,
  corpo: URLSearchParams | Record<string, unknown>,
): Promise<RespostaSlack> {
  const ehForm = corpo instanceof URLSearchParams;
  const res = await fetch(`${SLACK_API}/${metodo}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": ehForm
        ? "application/x-www-form-urlencoded"
        : "application/json; charset=utf-8",
    },
    body: ehForm ? corpo : JSON.stringify(corpo),
  });
  const json = (await res.json()) as RespostaSlack;
  if (!res.ok || !json.ok) throw new Error(`Slack ${metodo} falhou: ${json.error ?? res.status}`);
  return json;
}

export function configuracaoSlack(): { token: string; canal: string } {
  return { token: exigirEnv("SLACK_BOT_TOKEN"), canal: exigirEnv("SLACK_CHANNEL_ID") };
}

/** ID de usuário (U…) vira o canal da DM do bot. conversations.open pede o escopo im:write;
 * sem ele, tenta o próprio ID de usuário (o Slack aceita em chat.postMessage). */
async function resolverDestino(token: string, destino: string): Promise<string> {
  if (!/^U[A-Z0-9]+$/.test(destino)) return destino;
  try {
    const r = await chamar("conversations.open", token, { users: destino });
    return String((r["channel"] as { id: string }).id);
  } catch {
    return destino;
  }
}

export interface ArquivoSlack {
  conteudo: Buffer;
  nomeArquivo: string;
  titulo: string;
}

/** Sobe vários arquivos (ex.: as 2 páginas em PNG) e posta todos numa mensagem só. */
export async function enviarArquivos(opcoes: {
  arquivos: ArquivoSlack[];
  comentario: string;
  /** Outro destino (canal ou ID de usuário), para teste. Padrão: SLACK_CHANNEL_ID. */
  destino?: string;
}): Promise<void> {
  const token = exigirEnv("SLACK_BOT_TOKEN");
  let canal = await resolverDestino(token, opcoes.destino || exigirEnv("SLACK_CHANNEL_ID"));
  let comentario: string | undefined = opcoes.comentario;
  // Sem im:write, o upload não aceita ID de usuário (invalid_arguments). O chat.postMessage
  // aceita e devolve o ID da conversa da DM (D…): manda o texto antes e sobe as imagens lá.
  if (/^U[A-Z0-9]+$/.test(canal)) {
    const r = await chamar("chat.postMessage", token, { channel: canal, text: opcoes.comentario });
    canal = String(r["channel"]);
    comentario = undefined;
  }
  const ids: Array<{ id: unknown; title: string }> = [];
  for (const a of opcoes.arquivos) {
    const url = await chamar(
      "files.getUploadURLExternal",
      token,
      new URLSearchParams({ filename: a.nomeArquivo, length: String(a.conteudo.byteLength) }),
    );
    const up = await fetch(String(url["upload_url"]), {
      method: "POST",
      body: new Uint8Array(a.conteudo),
    });
    if (!up.ok)
      throw new Error(`Upload de ${a.nomeArquivo} para o Slack falhou: HTTP ${up.status}`);
    ids.push({ id: url["file_id"], title: a.titulo });
  }
  await chamar("files.completeUploadExternal", token, {
    files: ids,
    channel_id: canal,
    ...(comentario ? { initial_comment: comentario } : {}),
  });
}

export async function enviarMensagem(texto: string): Promise<void> {
  const { token, canal } = configuracaoSlack();
  await chamar("chat.postMessage", token, { channel: canal, text: texto });
}

/** Mensagem para um destino específico (canal ou ID de usuário, ex.: DM do bot). */
export async function enviarMensagemPara(destino: string, texto: string): Promise<void> {
  await chamar("chat.postMessage", exigirEnv("SLACK_BOT_TOKEN"), {
    channel: destino,
    text: texto,
    unfurl_links: false,
  });
}
