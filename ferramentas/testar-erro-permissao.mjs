// 6.16.64: o aviso de quando o Google recusa a conta da IA por falta de permissão (403). Sem internet: as respostas do Google são simuladas.
import { generateKeyPairSync } from "node:crypto";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const credencial = (projeto) => JSON.stringify({ client_email: `teste@${projeto}.invalid`, private_key: privateKey, project_id: projeto });
process.env.GOOGLE_TTS_CREDENCIAIS = credencial("projeto-empresa");
process.env.GOOGLE_ALT_CREDENCIAIS = credencial("projeto-pessoal");
let resposta = { status: 200, corpo: {} };
globalThis.fetch = async (url) => {
  if (String(url).includes("oauth2")) return new Response(JSON.stringify({ access_token: "t", expires_in: 3600 }), { status: 200 });
  return new Response(JSON.stringify(resposta.corpo), { status: resposta.status });
};
const { criarClienteIa, mensagemSemPermissao } = await import("../api/_clienteIa.mjs");
const falha = async (conta, status, message) => {
  resposta = { status, corpo: { error: { message } } };
  const client = criarClienteIa({ maxRetries: 0, timeout: 5000 }, "gemini", conta);
  return client.messages.create({ model: "gemini-4-argon", max_tokens: 16, messages: [{ role: "user", content: "ok" }] }).then(() => assert.fail("devia falhar"), (e) => e);
};
const NEGADO = "Permission 'aiplatform.endpoints.predict' denied on resource '//aiplatform.googleapis.com/projects/x' (or it may not exist).";
let ok = 0;
const t = async (nome, f) => { await f(); ok++; console.log("ok  -", nome); };

await t("sem permissão: diz a conta recusada e onde trocar, sem o texto técnico do Google", async () => {
  const empresa = mensagemSemPermissao(await falha("principal", 403, NEGADO));
  assert.match(empresa, /^A conta empresa do Google não tem permissão para usar a IA/);
  assert.match(empresa, /Ajustes → Modelos e agentes de IA → Contas/);
  assert.doesNotMatch(empresa, /aiplatform|projects|403/);
  assert.match(mensagemSemPermissao(await falha("alternativa", 403, NEGADO)), /^A conta pessoal do Google/);
});
await t("os outros erros continuam com o aviso deles", async () => {
  assert.equal(mensagemSemPermissao(await falha("principal", 403, "Spend cap breached for project: projects/1")), "");
  assert.equal(mensagemSemPermissao(await falha("principal", 500, "Internal error")), "");
  assert.equal(mensagemSemPermissao(await falha("principal", 429, "Quota exceeded")), "");
  assert.equal(mensagemSemPermissao(Object.assign(new Error("403 speech permission denied"), { status: 403 })), "", "a transcrição do Google (Speech) tem o aviso próprio");
  assert.equal(mensagemSemPermissao(null), "");
});
await t("o aviso é usado nas duas rotas e aparece no quadro de destaque do app", async () => {
  for (const rota of ["sugerir-formatacao", "transcrever"]) {
    assert.match(await readFile(new URL(`../api/${rota}.mjs`, import.meta.url), "utf8"), /const semPermissao = mensagemSemPermissao\(e\);[^\n]*\n\s*if \(semPermissao\) return erro\(res, 502, semPermissao\);/);
  }
  const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
  const regra = app.match(/const ehErroTeto = msg => (\/.+?\/i)\.test/)[1];
  assert.ok(new RegExp(regra.slice(1, -2), "i").test(mensagemSemPermissao(await falha("principal", 403, NEGADO))));
});
console.log(`${ok} de 3 testes passaram.`);
