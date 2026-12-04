// Testes da lógica da IA offline (sem modelo nem placa de vídeo): divisão, fluxo por partes, cancelar e limpeza do texto.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
globalThis.isSecureContext = true;
createRequire(import.meta.url)("../ia-local.js");
const IA = globalThis.IaLocal;
let ok = 0;
const t = async (nome, f) => { await f(); ok++; console.log("ok -", nome); };

await t("dividir: partes cabem no limite e nada se perde", () => {
  const texto = Array.from({ length: 30 }, (_, i) => `Parágrafo ${i}. ` + "palavra ".repeat(120)).join("\n");
  const partes = IA.dividir(texto, 1000);
  assert.ok(partes.length > 5);
  assert.ok(partes.every(p => p.length <= 1000));
  assert.equal(partes.join("").replace(/\s+/g, "").length, texto.replace(/\s+/g, "").length);
  assert.deepEqual(IA.dividir("   \n  "), []);
});
await t("limpar: sem 'culto' e sem <think>", () => {
  assert.equal(IA.limpar("<think>x</think>Na reunião, o culto e os cultos"), "Na reunião, a reunião e as reuniões");
});
await t("resumir matéria curta: uma passada e aviso final", async () => {
  const chamadas = [];
  IA._definirGerador(async (p) => { chamadas.push(p.usuario); return "- ponto"; });
  const r = await IA.processar({ tarefa: "resumir", matéria: "Texto curto." });
  assert.equal(chamadas.length, 1);
  assert.ok(r.endsWith(IA.AVISO_FINAL));
});
await t("matéria longa: uma chamada por parte, 'nada' é descartado, e uma final", async () => {
  const materia = Array.from({ length: 8 }, (_, i) => `P${i} ` + "x".repeat(3000)).join("\n");
  let n = 0; const progresso = [];
  IA._definirGerador(async () => (++n === 2 ? "nada" : "- anotação " + n));
  const r = await IA.processar({ tarefa: "esboco", matéria: materia, aoProgresso: (p) => progresso.push(p.passo + "/" + p.total) });
  const partes = IA.dividir(materia).length;
  assert.equal(n, partes + 1);
  assert.equal(progresso.length, partes + 1);
  assert.ok(r.includes("Gerado pela IA offline"));
});
await t("responder: a pergunta vai em todas as chamadas", async () => {
  const usuarios = [];
  IA._definirGerador(async (p) => { usuarios.push(p.usuario); return "- achei"; });
  await IA.processar({ tarefa: "responder", matéria: "a".repeat(5000), extra: "Quem foi Noé?" });
  assert.ok(usuarios.length >= 3 && usuarios.every(u => u.includes("Quem foi Noé?")));
});
await t("cancelar: interrompe e avisa com cancelado", async () => {
  let n = 0;
  IA._definirGerador(async () => { if (++n === 2) IA.cancelar(); return "- x"; });
  await assert.rejects(IA.processar({ tarefa: "resumir", matéria: Array.from({ length: 6 }, () => "y".repeat(3000)).join("\n") }), e => e.cancelado === true);
  assert.equal(IA.ocupada(), false);
});
console.log(ok + " testes passaram");
