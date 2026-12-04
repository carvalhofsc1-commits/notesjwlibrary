// Testes da sincronização entre aparelhos: código, cifra, junção e o endpoint (pasta local).
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const S = createRequire(import.meta.url)("../sincronia.js");
let ok = 0;
const t = async (nome, f) => { await f(); ok++; console.log("ok -", nome); };

await t("código: gerar e normalizar", () => {
  const c = S.gerarCodigo();
  assert.match(c, /^([0-9A-Z]{5}-){4}[0-9A-Z]{5}$/);
  assert.equal(S.normalizarCodigo(c.toLowerCase().replace(/-/g, " ")), c);
  assert.equal(S.normalizarCodigo("curto"), null);
});
await t("cifra: ida e volta, e código errado falha", async () => {
  const c = S.gerarCodigo();
  const k = await S.chaves(c);
  const txt = await S.cifrar({ a: "ação ✓", n: [1, 2, 3] }, k);
  assert.deepEqual(await S.decifrar(txt, k), { a: "ação ✓", n: [1, 2, 3] });
  const k2 = await S.chaves(S.gerarCodigo());
  await assert.rejects(S.decifrar(txt, k2));
  assert.match(k.id, /^[0-9a-f]{64}$/);
});
const COL = ["historico", "leitura"];
await t("junção: união, edição mais recente vence, exclusão vale", () => {
  const A = { historico: [{ id: "1", x: "a" }, { id: "2", x: "b" }], leitura: [{ id: "i:1", lido: true }] };
  const ca = S.carimbar(A, {}, COL, 1000);
  // aparelho B recebe, depois edita o 1 e apaga o 2, e cria o 3
  const B = { historico: [{ id: "1", x: "a2" }, { id: "3", x: "c" }], leitura: [{ id: "i:1", lido: true }, { id: "i:2", lido: true }] };
  const cb = S.carimbar(B, ca.meta, COL, 2000);
  const m = S.mesclar({ dados: A, meta: ca.meta }, { dados: B, meta: cb.meta }, COL);
  assert.deepEqual(m.dados.historico.map((x) => x.id + x.x).sort(), ["1a2", "3c"]);
  assert.equal(m.dados.leitura.length, 2);
  assert.equal(m.mudouLocal, true);
  assert.equal(m.mudouRemoto, false);
  const m2 = S.mesclar({ dados: m.dados, meta: m.meta }, { dados: B, meta: cb.meta }, COL);
  assert.equal(m2.mudouLocal, false);
});
await t("junção: relógio atrasado não perde edição posterior", () => {
  const A = { historico: [{ id: "1", x: "a" }], leitura: [] };
  const ca = S.carimbar(A, {}, COL, 5000);
  const A2 = { historico: [{ id: "1", x: "editado" }], leitura: [] };
  const ca2 = S.carimbar(A2, ca.meta, COL, 10); // relógio voltou
  assert.ok(ca2.meta.historico["1"].t > ca.meta.historico["1"].t);
});
await t("endpoint: versao, gravar, ler, conflito, apagar, acesso", async () => {
  process.env.HOSPEDAGEM = "local";
  process.env.DADOS_DIR = mkdtempSync(join(tmpdir(), "sinc-"));
  process.env.CODIGO_ESTUDO = "pesq-123";
  const { default: h } = await import("../api/sync.mjs");
  const chama = async (corpo, origin = "http://localhost:3000") => {
    let st = 0, js = null;
    const res = { setHeader() {}, status(s) { st = s; return this; }, json(j) { js = j; return this; } };
    await h({ method: "POST", headers: { origin }, body: corpo }, res);
    return { st, js };
  };
  const id = "a".repeat(64);
  const base = { id, aparelhoId: "x", codigo: "pesq-123" };
  assert.equal((await chama({ ...base, codigo: "errado", acao: "versao" })).st, 403);
  assert.equal((await chama({ ...base, acao: "versao" }, "https://outro.com")).st, 403);
  assert.deepEqual((await chama({ ...base, acao: "versao" })).js, { ok: true, existe: false, versao: "" });
  const g = await chama({ ...base, acao: "gravar", conteudo: "QUJD", versao: "0" });
  assert.equal(g.st, 200); assert.ok(g.js.versao);
  assert.equal((await chama({ ...base, acao: "gravar", conteudo: "QUJD", versao: "0" })).st, 409);
  const l = await chama({ ...base, acao: "ler" });
  assert.equal(l.js.conteudo, "QUJD"); assert.equal(l.js.versao, g.js.versao);
  assert.equal((await chama({ ...base, acao: "ler", versao: g.js.versao })).js.igual, true);
  assert.equal((await chama({ ...base, acao: "gravar", conteudo: "REVG", versao: g.js.versao })).st, 200);
  await chama({ ...base, acao: "apagar" });
  assert.equal((await chama({ ...base, acao: "versao" })).js.existe, false);
});
console.log(ok + " testes passaram");
