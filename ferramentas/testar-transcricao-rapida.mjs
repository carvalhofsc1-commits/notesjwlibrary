// 6.16.77: a transcrição rápida das Anotações no servidor (api/transcrever.mjs): os trechos curtos, o consumo somado e a correção que não resume.
// Sem internet: o Google e a IA são simulados, com uma pasta temporária.
//   node ferramentas/testar-transcricao-rapida.mjs
import { generateKeyPairSync } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

process.env.HOSPEDAGEM = "local";
process.env.DADOS_DIR = await mkdtemp(join(tmpdir(), "transcricao-rapida-"));
process.env.ACESSO_SITE_DIR = process.env.DADOS_DIR;
process.env.CODIGO_ADMIN = "admin-de-teste";
process.env.CODIGO_TEXTO = "texto-de-teste";
process.env.ANTHROPIC_API_KEY = "chave-de-teste";
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
process.env.GOOGLE_TTS_CREDENCIAIS = JSON.stringify({ client_email: "teste@exemplo.invalid", private_key: privateKey, project_id: "projeto-de-teste" });

let respostaIa = "";
let pedidoIa = null;
globalThis.fetch = async (url, opcoes) => {
  const json = (corpo) => new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  if (String(url).includes("oauth2")) return json({ access_token: "t", expires_in: 3600 });
  if (String(url).includes("recognize")) return json({ results: [{ alternatives: [{ transcript: "Jeová cuida de nós." }] }] });
  if (String(url).includes("anthropic")) {
    pedidoIa = JSON.parse(opcoes.body);
    return json({ id: "m", type: "message", role: "assistant", model: pedidoIa.model, stop_reason: "end_turn", content: [{ type: "text", text: respostaIa }], usage: { input_tokens: 10, output_tokens: 10 } });
  }
  throw new Error("endereço inesperado: " + url);
};

const { default: handler, correcaoFiel, somarSegundos } = await import("../api/transcrever.mjs");
const { PARTES } = await import("../api/_prompts.mjs");
async function chamar(corpo) {
  const req = { method: "POST", headers: { origin: "http://localhost:8091", "x-forwarded-for": "10.0.0.1" }, body: { codigoAdmin: "admin-de-teste", codigoTexto: "texto-de-teste", ...corpo } };
  const res = { statusCode: 200, corpo: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(d) { this.corpo = d; return this; } };
  await handler(req, res);
  return { status: res.statusCode, dados: res.corpo };
}
let ok = 0;
const t = async (nome, f) => { await f(); ok++; console.log("ok  -", nome); };
const OUVIDO = "Paulo citou Mateus 633 aos irmão e falou que Jeová cuida de quem busca primeiro o Reino, mesmo nos dias difícil que a gente vive.";

try {
  await t("o consumo dos trechos curtos é somado: nada se perde e grava a cada 45 s ou no fim", () => {
    assert.equal(somarSegundos("a", 20), 0);
    assert.equal(somarSegundos("b", 10), 0);
    assert.equal(somarSegundos("a", 20), 0);
    assert.equal(somarSegundos("a", 20), 60);
    assert.equal(somarSegundos("a", 7), 0);
    assert.equal(somarSegundos("a", 0, true), 7);
    assert.equal(somarSegundos("a", 0, true), 0);
    assert.equal(somarSegundos("b", 0, true), 10);
  });
  await t("a correção vale quando só muda palavras; resumo, acréscimo ou vazio são recusados", () => {
    assert.ok(correcaoFiel(OUVIDO, OUVIDO.replace("Mateus 633 aos irmão", "Mateus 6:33 aos irmãos")));
    assert.ok(correcaoFiel("e e Jeová cuida", "E Jeová cuida."));
    assert.ok(!correcaoFiel(OUVIDO, "Paulo falou do Reino e do cuidado de Jeová."));
    assert.ok(!correcaoFiel(OUVIDO, OUVIDO + " " + OUVIDO));
    assert.ok(!correcaoFiel(OUVIDO, ""));
  });
  await t("um trecho rápido volta transcrito; sem o código de texto é recusado", async () => {
    const audio = Buffer.alloc(32000 * 6).toString("base64");
    const r = await chamar({ acao: "trecho", rapido: true, audio });
    assert.equal(r.status, 200, JSON.stringify(r.dados));
    assert.equal(r.dados.texto, "Jeová cuida de nós.");
    assert.equal((await chamar({ acao: "trecho", rapido: true, audio, codigoTexto: "errado" })).status, 403);
  });
  await t("ao parar, a IA recebe as instruções da transcrição rápida e o texto corrigido volta", async () => {
    respostaIa = OUVIDO.replace("Mateus 633 aos irmão", "Mateus 6:33 aos irmãos").replace("dias difícil", "dias difíceis");
    const r = await chamar({ acao: "corrigir", modo: "rapida", texto: OUVIDO, contexto: "O Reino · João" });
    assert.equal(r.status, 200, JSON.stringify(r.dados));
    assert.deepEqual(r.dados, { texto: respostaIa });
    const sistema = JSON.stringify(pedidoIa.system);
    assert.match(sistema, /A TRANSCRIÇÃO CONTINUA NA ÍNTEGRA/);
    assert.match(sistema, /NÃO resuma/);
    const pedido = JSON.stringify(pedidoIa.messages);
    assert.ok(pedido.includes("O Reino · João") && pedido.includes(OUVIDO));
  });
  await t("se a IA resumir, fica o que foi ouvido, com o aviso", async () => {
    respostaIa = "Paulo falou do Reino.";
    assert.deepEqual((await chamar({ acao: "corrigir", modo: "rapida", texto: OUVIDO })).dados, { texto: OUVIDO, semCorrecao: true });
  });
  await t("a correção comum (Áudio em texto) continua com as instruções dela e sem essa conferência", async () => {
    const r = await chamar({ acao: "corrigir", texto: OUVIDO });
    assert.deepEqual(r.dados, { texto: "Paulo falou do Reino." });
    assert.doesNotMatch(JSON.stringify(pedidoIa.system), /A TRANSCRIÇÃO CONTINUA NA ÍNTEGRA/);
  });
  await t("as instruções aparecem na tela de prompts", () => {
    assert.ok(PARTES.find((p) => p.id === "anotacoes_transcricao_rapida")?.descricao);
  });
  console.log(`${ok} de 7 testes passaram.`);
} finally {
  await rm(process.env.DADOS_DIR, { recursive: true, force: true });
}
