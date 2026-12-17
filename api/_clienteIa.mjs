// Cliente da IA de texto. O app fala com a IA por três caminhos, à escolha do administrador (tela de prompts):
//  - "gemini": o Gemini do Google Cloud (Vertex AI), na conta do Google escolhida (empresa ou pessoal); um adaptador (abaixo) converte o pedido no formato da
//    Anthropic, que o resto do código usa, para o do Gemini e a resposta de volta;
//  - "anthropic": a API direta da Anthropic (ANTHROPIC_API_KEY);
//  - "vertex": o Claude do Google Cloud (Vertex AI / Plataforma do agente), cobrado na conta do Google escolhida. Usa as mesmas contas de
//    serviço da voz e da transcrição (api/_googleToken.mjs) e não precisa de chave nova. Não há troca automática de conta.
// O SDK da Anthropic é o mesmo nos dois: no Vertex ele só troca o endereço, o token e o corpo do pedido (função fetchVertex), então todo o
// resto do código (messages.parse, esforço, respostas estruturadas) continua igual.
// Variáveis opcionais na Vercel: GOOGLE_VERTEX_REGIAO (Claude) e GOOGLE_GEMINI_REGIAO (Gemini), padrão "global" (ex.: "us-east5", "europe-west1").
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { CONTAS, NOMES_CONTA, credenciaisDaConta, lerContaEscolhida, tokenDeAcesso, variaveisDaConta } from "./_googleToken.mjs";
import { contaTextoAtual, lerConfigIa, provedorAtual } from "./_iaConfig.mjs";

const VERSAO_VERTEX = "vertex-2023-10-16";

const regiaoVertex = () => String(process.env.GOOGLE_VERTEX_REGIAO || "global").trim() || "global";
// A conta do Google que atende um pedido: a dita por quem chama; senão, a do texto. Com o texto no Claude Platform (que não usa o
// Google), as etapas que usam um modelo Gemini seguem a conta de Voz e áudio.
export async function contaDoGoogle(conta) {
  if (CONTAS.includes(conta)) return conta;
  return provedorAtual() === "anthropic" ? lerContaEscolhida() : contaTextoAtual();
}

async function acessoGoogle(contaPedida) {
  const conta = await contaDoGoogle(contaPedida);
  if (!credenciaisDaConta(conta)) throw Object.assign(new Error(`A ${NOMES_CONTA[conta]} do Google não está configurada no servidor.`), { status: 503 });
  const token = await tokenDeAcesso(conta);
  if (!token) throw Object.assign(new Error(`Não consegui autenticar na ${NOMES_CONTA[conta]} do Google.`), { status: 503 });
  return { conta, token, projeto: variaveisDaConta(conta).projeto };
}

export function urlDoModeloVertex(modelo, projeto, stream = false) {
  const regiao = regiaoVertex();
  const host = regiao === "global" ? "aiplatform.googleapis.com" : `${regiao}-aiplatform.googleapis.com`;
  return `https://${host}/v1/projects/${projeto}/locations/${regiao}/publishers/anthropic/models/${modelo}:${stream ? "streamRawPredict" : "rawPredict"}`;
}

// Troca o pedido do SDK ("/v1/messages", chave x-api-key, modelo no corpo) pelo formato da Vertex (modelo na URL, token do Google).
const fetchVertex = (contaPedida) => async (url, init = {}) => {
  const { token, projeto } = await acessoGoogle(contaPedida);
  const corpo = JSON.parse(typeof init.body === "string" ? init.body : "{}");
  const modelo = corpo.model;
  delete corpo.model;
  corpo.anthropic_version = VERSAO_VERTEX;
  const headers = new Headers(init.headers);
  headers.delete("x-api-key");
  headers.delete("anthropic-version");
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Content-Type", "application/json");
  return fetch(urlDoModeloVertex(modelo, projeto, Boolean(corpo.stream)), { ...init, headers, body: JSON.stringify(corpo) });
};

// ---------- Gemini (Vertex AI) ----------
// O resto do app conversa com um "cliente" no formato do SDK da Anthropic (messages.create / messages.parse, content, usage, stop_reason,
// parsed_output). Este cliente aceita esse mesmo pedido e o traduz para o generateContent do Gemini; a resposta volta no formato da Anthropic.
const regiaoGemini = () => String(process.env.GOOGLE_GEMINI_REGIAO || "global").trim() || "global";
const NIVEL_RACIOCINIO = { low: "LOW", medium: "MEDIUM", high: "HIGH" };
const BLOQUEIOS = new Set(["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION", "IMAGE_SAFETY", "IMAGE_PROHIBITED_CONTENT"]);

function partesGemini(conteudo) {
  if (typeof conteudo === "string") return [{ text: conteudo }];
  const partes = [];
  for (const b of Array.isArray(conteudo) ? conteudo : []) {
    if (b && b.type === "text" && typeof b.text === "string") partes.push({ text: b.text });
    else if (b && (b.type === "image" || b.type === "audio") && b.source && b.source.type === "base64") partes.push({ inlineData: { mimeType: b.source.media_type, data: b.source.data } });
    // blocos de ferramenta ou de raciocínio da Anthropic não existem no Gemini: ficam de fora
  }
  return partes.length ? partes : [{ text: "" }];
}

function corpoGemini(p) {
  const sistema = typeof p.system === "string" ? p.system : (Array.isArray(p.system) ? p.system.map((b) => (b && b.text) || "").join("\n\n") : "");
  const formato = p.output_config && p.output_config.format;
  const esforco = p.output_config && p.output_config.effort;
  const desligado = p.thinking && p.thinking.type === "disabled";
  const nivel = desligado ? "LOW" : NIVEL_RACIOCINIO[esforco];
  const geracao = { maxOutputTokens: p.max_tokens || 4096 };
  if (formato && formato.schema) {
    geracao.responseMimeType = "application/json";
    geracao.responseJsonSchema = formato.schema;
  }
  if (nivel) geracao.thinkingConfig = { thinkingLevel: nivel };
  const corpo = {
    contents: (p.messages || []).map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: partesGemini(m.content) })),
    generationConfig: geracao,
  };
  if (sistema) corpo.systemInstruction = { parts: [{ text: sistema }] };
  // A leitura de páginas pela IA (web_fetch da Anthropic) vira a ferramenta de leitura de endereços do Gemini; a busca na web (web_search),
  // a busca do Google (googleSearch), com as fontes em groundingMetadata.
  if (Array.isArray(p.tools)) {
    const ferramentas = [];
    if (p.tools.some((t) => t && /web_fetch/.test(t.type || t.name || ""))) ferramentas.push({ urlContext: {} });
    if (p.tools.some((t) => t && /web_search/.test(t.type || t.name || ""))) ferramentas.push({ googleSearch: {} });
    if (ferramentas.length) corpo.tools = ferramentas;
  }
  return corpo;
}

function respostaDaAnthropic(d, formato) {
  const cand = d.candidates && d.candidates[0];
  const partes = (cand && cand.content && cand.content.parts) || [];
  const texto = partes.filter((x) => !x.thought && typeof x.text === "string").map((x) => x.text).join("");
  const fim = cand && cand.finishReason;
  const recusado = Boolean((d.promptFeedback && d.promptFeedback.blockReason) || (fim && BLOQUEIOS.has(fim)) || (!cand && !texto));
  const parada = recusado ? "refusal" : fim === "MAX_TOKENS" ? "max_tokens" : "end_turn";
  const um = d.usageMetadata || {};
  const pensou = um.thoughtsTokenCount || 0;
  const r = {
    id: "gemini",
    type: "message",
    role: "assistant",
    content: [{ type: "text", text: texto }],
    stop_reason: parada,
    usage: { input_tokens: um.promptTokenCount || 0, output_tokens: (um.candidatesTokenCount || 0) + pensou, output_tokens_details: { thinking_tokens: pensou } },
  };
  if (formato && typeof formato.parse === "function") r.parsed_output = parada === "end_turn" && texto ? formato.parse(texto) : null;
  // Busca do Google: as páginas usadas (groundingChunks) e que trecho da resposta veio de cada uma (groundingSupports).
  if (cand && cand.groundingMetadata) r.grounding = cand.groundingMetadata;
  return r;
}

async function chamarGemini(p, { maxRetries = 0, timeout = 90_000 } = {}, comEsquema, contaPedida) {
  const { conta, token, projeto } = await acessoGoogle(contaPedida);
  const regiao = regiaoGemini();
  const host = regiao === "global" ? "aiplatform.googleapis.com" : `${regiao}-aiplatform.googleapis.com`;
  const url = `https://${host}/v1/projects/${projeto}/locations/${regiao}/publishers/google/models/${p.model}:generateContent`;
  let corpo = corpoGemini(p);
  let ultimo = null;
  for (let tentativa = 0; tentativa <= maxRetries + 1; tentativa++) {
    try {
      const resp = await fetch(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(corpo),
        signal: AbortSignal.timeout(timeout),
      });
      const texto = await resp.text();
      let dados = null;
      try {
        dados = JSON.parse(texto);
      } catch {
        // resposta sem JSON
      }
      if (resp.ok && dados) return respostaDaAnthropic(dados, comEsquema);
      const mensagem = (dados && dados.error && dados.error.message) || texto.slice(0, 300) || `HTTP ${resp.status}`;
      ultimo = Object.assign(new Error(`${resp.status} ${mensagem}`), { status: resp.status, contaGoogle: conta });
      // Alguns modelos não aceitam o nível de raciocínio pedido: tenta de novo sem ele.
      if (resp.status === 400 && /thinking/i.test(mensagem) && corpo.generationConfig.thinkingConfig) {
        const { thinkingConfig, ...resto } = corpo.generationConfig;
        corpo = { ...corpo, generationConfig: resto };
        continue;
      }
      if (![429, 500, 502, 503, 504].includes(resp.status) || tentativa >= maxRetries) throw ultimo;
    } catch (e) {
      if (e === ultimo) throw e;
      ultimo = e;
      if (tentativa >= maxRetries) throw e;
    }
    await new Promise((ok) => setTimeout(ok, 800 * (tentativa + 1)));
  }
  throw ultimo;
}

function clienteGemini(opcoes, conta) {
  const formatoDe = (p) => (p.output_config && p.output_config.format) || null;
  const mensagens = {
    create: (p) => chamarGemini(p, opcoes, null, conta),
    parse: (p) => chamarGemini(p, opcoes, formatoDe(p), conta),
  };
  return { messages: mensagens, beta: { messages: mensagens } };
}

// "conta" (opcional) fixa a conta do Google; sem ela, vale a regra de contaDoGoogle.
export function criarClienteIa(opcoes = {}, provedor = provedorAtual(), conta) {
  if (provedor === "gemini") return clienteGemini(opcoes, conta);
  if (provedor === "vertex") return new Anthropic({ ...opcoes, apiKey: "vertex", baseURL: "https://aiplatform.googleapis.com", fetch: fetchVertex(conta) });
  return new Anthropic(opcoes);
}

// A IA do provedor escolhido está configurada no servidor? (lê a escolha do administrador antes)
export async function iaDisponivel() {
  await lerConfigIa();
  return provedorAtual() === "anthropic" ? Boolean(process.env.ANTHROPIC_API_KEY) : Boolean(credenciaisDaConta(contaTextoAtual()));
}

export const erroSemIa = () =>
  provedorAtual() === "anthropic"
    ? "O recurso de IA ainda não está configurado no servidor."
    : `A IA pelo Google Cloud ainda não está configurada no servidor (${NOMES_CONTA[contaTextoAtual()]} do Google).`;

// 6.16.64: o Google recusou por falta de permissão (403; ex.: "Permission 'aiplatform.endpoints.predict' denied"): o aviso diz qual conta foi
// recusada e onde trocar. "" = não é esse erro (o teto de gastos, também 403, tem o aviso dele).
export function mensagemSemPermissao(e) {
  const texto = String((e && e.message) || "");
  if (!e || e.status !== 403 || /spend\s*cap/i.test(texto) || !/permission|denied|organization policy/i.test(texto)) return "";
  if (!e.contaGoogle && !/aiplatform/i.test(texto)) return "";
  const conta = NOMES_CONTA[e.contaGoogle || contaTextoAtual()];
  return `A ${conta} do Google não tem permissão para usar a IA, por isso o pedido foi recusado. Tentar de novo não resolve: avise o administrador. Ele pode escolher outra conta em Ajustes → Modelos e agentes de IA → Contas, ou pedir a liberação ao responsável pela ${conta}.`;
}

// Quais modelos a conta ativa realmente consegue usar (6.11.14). Cada modelo recebe um pedido mínimo, pelo provedor que o atenderia:
// o Gemini pela conta do Google; o Claude pela API da Anthropic ou, com o provedor "vertex", pelo Google Cloud. Só conta como indisponível
// quando o provedor diz que o modelo não existe ou que a conta não tem acesso (404, 403 ou 400 com essa mensagem); falha de rede, limite
// de uso ou erro do servidor não tiram o modelo da lista. O resultado fica guardado por 30 minutos (por provedor e conta do Google).
// "contaTela" é a conta do Google da escolha que está na tela (ainda que não salva).
const guardadosDisponiveis = new Map();
const MOTIVO_INDISPONIVEL = /not.?found|not.?available|unavailable|not enabled|no access|does not have access|permission|unsupported model|invalid model|publisher model/i;
export async function modelosDisponiveis(provedorTela, modelos, forcar = false, contaTela) {
  const claudePor = provedorTela === "vertex" ? "vertex" : "anthropic";
  const conta = await contaDoGoogle(contaTela);
  const configurado = (p) => (p === "anthropic" ? Boolean(process.env.ANTHROPIC_API_KEY) : Boolean(credenciaisDaConta(conta)));
  const chave = `${claudePor}|${conta}`;
  const guardado = guardadosDisponiveis.get(chave);
  if (!forcar && guardado && Date.now() - guardado.em < 30 * 60 * 1000) return guardado.valor;
  const verificar = async (m) => {
    const prov = m.familia === "gemini" ? "gemini" : claudePor;
    if (!configurado(prov)) return { id: m.id, ok: false, motivo: prov === "gemini" ? "conta do Google não configurada" : "provedor não configurado" };
    try {
      const client = criarClienteIa({ maxRetries: 0, timeout: 25_000 }, prov, conta);
      await client.messages.create({ model: m.id, max_tokens: 16, messages: [{ role: "user", content: "Responda apenas: ok" }] });
      return { id: m.id, ok: true };
    } catch (e) {
      const status = e && e.status;
      const texto = String((e && e.message) || "");
      const nega = status === 404 || status === 403 || (status === 400 && MOTIVO_INDISPONIVEL.test(texto));
      return { id: m.id, ok: !nega, motivo: nega ? texto.slice(0, 160) : undefined };
    }
  };
  const resultados = await Promise.all(modelos.map(verificar));
  const valor = {
    provedor: provedorTela,
    disponiveis: resultados.filter((r) => r.ok).map((r) => r.id),
    indisponiveis: resultados.filter((r) => !r.ok).map((r) => ({ id: r.id, motivo: r.motivo || "" })),
    verificadoEm: new Date().toISOString(),
  };
  guardadosDisponiveis.set(chave, { valor, em: Date.now() });
  return valor;
}

// Teste do administrador: um pedido simples e um com resposta estruturada (como o app usa), no provedor e modelo dados.
export async function testarIa(provedor, modelo, esforco, contaTela) {
  const semEsforco = /haiku-4|sonnet-4-5|-3-/.test(modelo);
  const conta = await contaDoGoogle(contaTela);
  const resultado = { provedor, modelo, regiao: provedor === "vertex" ? regiaoVertex() : provedor === "gemini" ? regiaoGemini() : undefined, conta: provedor === "anthropic" ? undefined : NOMES_CONTA[conta] };
  const rodar = async (fn) => {
    const inicio = Date.now();
    try {
      await fn();
      return { ok: true, ms: Date.now() - inicio };
    } catch (e) {
      return { ok: false, ms: Date.now() - inicio, erro: String((e && e.message) || e).slice(0, 400), status: e && e.status };
    }
  };
  if (provedor === "anthropic" ? !process.env.ANTHROPIC_API_KEY : !credenciaisDaConta(conta)) {
    return { ...resultado, simples: { ok: false, erro: "Este provedor não está configurado no servidor." } };
  }
  const client = criarClienteIa({ maxRetries: 0, timeout: 60_000 }, provedor, conta);
  resultado.simples = await rodar(async () => {
    await client.messages.create({ model: modelo, max_tokens: 60, messages: [{ role: "user", content: "Responda apenas: ok" }] });
  });
  const Esquema = z.object({ resposta: z.string() });
  resultado.estruturada = await rodar(async () => {
    const r = await client.messages.parse({
      model: modelo,
      max_tokens: 400,
      messages: [{ role: "user", content: 'Devolva {"resposta": "ok"}.' }],
      output_config: { format: zodOutputFormat(Esquema), ...(semEsforco ? {} : { effort: esforco || "low" }) },
    });
    if (!r.parsed_output) throw new Error("A resposta não veio no formato pedido.");
  });
  return resultado;
}
