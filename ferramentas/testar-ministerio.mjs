// Teste das demonstrações de "Faça seu melhor no ministério" (Preparar para dirigir): a leitura da apostila, os parágrafos do S-38, o
// acesso (código de pesquisa ou do dirigente) e o handler inteiro com uma IA e um wol de mentira. Sem rede e sem gravar em produção.
// Uso: node ferramentas/testar-ministerio.mjs
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import assert from "node:assert/strict";

const pasta = await mkdtemp(join(tmpdir(), "ministerio-"));
await writeFile(join(pasta, "biblia.txt"), "");
await writeFile(join(pasta, "s38_instrucoes_reuniao_vida_e_ministerio.txt"), [
  "1. Primeiro parágrafo.", "COMENTÁRIOS INICIAIS", "2. Um minuto.", "3. Três.", "4. Quatro.", "5. Cinco.", "FAÇA SEU MELHOR NO MINISTÉRIO",
  "6. Quinze minutos.", "7. Iniciando conversas: regra sete.", "8. Cultivando: regra oito.", "9. Nove.", "10. Fazendo discípulos: regra dez.",
  "11. Explicando: regra onze.", "12. Discurso.", "13. Conteúdo: regra treze.", "14. Cenas: regra catorze.", "(1) De casa em casa: regra da cena.",
  "15. Vídeos: regra quinze.", "NOSSA VIDA CRISTÃ", "16. Dezesseis.", "© 2026", "S-38-T",
].join("\n"));
process.env.HOSPEDAGEM = "local";
process.env.DADOS_DIR = pasta;
process.env.FONTES_DIR = pasta;
process.env.CODIGO_ADMIN = "admin-de-teste";
process.env.CODIGO_ESTUDO = "pesquisa-de-teste";
process.env.CODIGO_DIRIGENTE = "dirigente-de-teste";

const APOSTILA = `<h1>7-13 de dezembro</h1>
<h2>TESOUROS DA PALAVRA DE DEUS</h2><h3>1. Um discurso</h3><p>(10 min) Texto.</p>
<h2>FAÇA SEU MELHOR NO MINISTÉRIO</h2>
<h3 data-pid="20">4. Iniciando conversas</h3><p data-pid="21">(3 min) DE CASA EM CASA. Ofereça um estudo bíblico. (<a href="/pt/wol/pc/r5/lp-t/1/1"><em>lmd</em> lição 3 ponto 3</a>)</p>
<h3 data-pid="22">5. Fazendo discípulos</h3><p data-pid="23">(5 min) Encoraje um estudante. (<a href="/pt/wol/pc/r5/lp-t/1/2"><em>lmd</em> lição 11 ponto 5</a>)</p>
<h3 data-pid="24">6. Explicando suas crenças</h3><p data-pid="25">(5 min) Discurso. <a href="/pt/wol/pc/r5/lp-t/1/3">ijwfq artigo 37</a> — Tema: Neutralidade.</p>
<h3 data-pid="26">7. O que você diria?</h3><p data-pid="27">(5 min) Consideração. TESTEMUNHO PÚBLICO. Faça um resumo.</p>
<h3 data-pid="28">8. Explicando suas crenças</h3><p data-pid="29">(4 min) Demonstração. Ajude um parente. (th lição 2)</p>
<h2>NOSSA VIDA CRISTÃ</h2><h3>9. Cultivando o interesse</h3><p>(15 min) Fora da seção.</p>`;

const fetchReal = globalThis.fetch;
globalThis.fetch = async (url, opcoes) => {
  const u = String(url);
  if (!u.startsWith("https://wol.jw.org")) return fetchReal(url, opcoes);
  const html = (t) => new Response(t, { status: 200, headers: { "content-type": "text/html" } });
  if (u.includes("/meetings/")) return html('<div class="x pub-mwb docId-202026999 y"></div>');
  if (u.endsWith("/d/r5/lp-t/202026999")) return html(APOSTILA);
  if (u.includes("/wol/pc/r5/lp-t/1/1")) return new Response(null, { status: 302, headers: { location: "/pt/wol/d/r5/lp-t/1102023303#h=2:0-3:0" } });
  if (u.includes("/wol/d/r5/lp-t/1102023303")) return html('<h1>Bondade</h1><p data-pid="1">Princípio.</p><p data-pid="2">3. Tenha empatia.</p><p data-pid="3">4. Outro ponto.</p>');
  if (livroNoAr && u.includes("/publication/r5/lp-t/lff/0")) return html('<article><a href="/pt/wol/d/r5/lp-t/9001">LIÇÃO 01 Como a Bíblia pode ajudar você?</a><a href="/pt/wol/d/r5/lp-t/9000">Parte 1</a></article>');
  if (livroNoAr && u.includes("/publication/r5/lp-t/lff/")) return html("<article></article>");
  if (livroNoAr && u.endsWith("/d/r5/lp-t/9001")) return html("<h1>Lição</h1><h3>1. A Bíblia orienta</h3><h3>2. A Bíblia responde</h3><h2>RESUMO</h2><h3>Revisão</h3>");
  return new Response("não", { status: 404 });
};
let livroNoAr = false;

const pedidos = [];
let respostaDaIa = null;
const ia = createServer((req, res) => {
  let corpo = "";
  req.on("data", (c) => (corpo += c));
  req.on("end", () => {
    pedidos.push(JSON.parse(corpo || "{}"));
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      id: "msg_teste", type: "message", role: "assistant", model: "teste",
      content: [{ type: "text", text: JSON.stringify(respostaDaIa) }],
      stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 },
    }));
  });
});
await new Promise((ok) => ia.listen(0, "127.0.0.1", ok));
process.env.ANTHROPIC_API_KEY = "chave-de-teste";
process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${ia.address().port}`;

const wol = await import("../api/_wol.mjs");
const fontes = await import("../api/_fontes.mjs");
const { default: handler, papeisDaDemonstracao, semCulto, temExpressaoEvitada } = await import("../api/sugerir-formatacao.mjs");
const chamar = async (corpo) => {
  const req = { method: "POST", headers: { origin: "http://localhost:8091", "x-forwarded-for": "10.0.0.11" }, body: { codigoAdmin: "admin-de-teste", ...corpo } }; // o administrador passa pelo cadastro do site; os códigos são conferidos à parte
  const res = { statusCode: 200, corpo: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(d) { this.corpo = d; return this; } };
  await handler(req, res);
  return res;
};
const { exigirAcesso } = await import("../api/_acesso.mjs");
const conferir = (body) => exigirAcesso({ setHeader() {}, status() { return this; }, json() { return this; } }, body);
const semana = { ano: 2026, semana: 50 };
const demo = { tarefa: "ministerio-demo", ...semana, codigo: "pesquisa-de-teste" };
const saida = (extra) => ({ objetivo: "Mostrar empatia.", cenario: "Na porta.", falas: [], pontos: [], textos: [], licao: "Ao ouvir.", estudo: null, ...extra });

let ok = 0;
const testes = [];
const teste = (nome, fn) => testes.push([nome, fn]);

teste("apostila: tipos, modalidades, cenas e só a seção do ministério", () => {
  const p = wol.partesDoMinisterio(APOSTILA);
  assert.deepEqual(p.map((x) => [x.numero, x.tipo, x.modalidade, x.cena, x.minutos]), [
    [4, "demonstracao", "iniciando", "casa", 3], [5, "demonstracao", "discipulos", "", 5], [6, "discurso", "", "", 5],
    [7, "consideracao", "", "publico", 5], [8, "demonstracao", "explicando", "", 4],
  ]);
  assert.equal(p[0].citadas[0].citacao, "lmd lição 3 ponto 3");
});

teste("S-38: só os parágrafos pedidos, com as linhas da cena e sem os títulos", async () => {
  const t = await fontes.paragrafosDoS38([6, 7, 13, 14, 15]);
  assert.ok(t.includes("regra sete") && t.includes("regra da cena") && t.includes("regra quinze"));
  assert.ok(!t.includes("regra oito") && !t.includes("NOSSA VIDA") && !t.includes("©"));
});

teste("papéis: morador só de casa em casa; estudante no estudo", () => {
  assert.deepEqual(papeisDaDemonstracao("iniciando", "casa", "irmaos"), { publicador: "Publicador", outro: "Morador" });
  assert.deepEqual(papeisDaDemonstracao("cultivando", "informal", "irmas"), { publicador: "Publicadora", outro: "Pessoa" });
  assert.deepEqual(papeisDaDemonstracao("discipulos", "", "irmas"), { publicador: "Publicadora", outro: "Estudante" });
  assert.deepEqual(papeisDaDemonstracao("iniciando", "casa", "irmas"), { publicador: "Publicadora", outro: "Moradora" });
});

teste("acesso: abre com o código de pesquisa ou com o do dirigente; sem nenhum, recusa", async () => {
  for (const tarefa of ["ministerio-ler", "ministerio-demo"]) {
    for (const codigos of [{ codigo: "pesquisa-de-teste" }, { codigoDirigente: "dirigente-de-teste" }]) assert.equal(conferir({ tarefa, ...codigos }), true, tarefa);
    for (const codigos of [{}, { codigo: "errado" }, { codigoDirigente: "errado" }]) assert.equal(conferir({ tarefa, ...codigos }), false, tarefa);
  }
  assert.equal(conferir({ tarefa: "ebc-dirigente", codigo: "pesquisa-de-teste" }), false, "o Estudo Bíblico do dirigente continua só dele");
  assert.equal(conferir({ tarefa: "estudo-perguntas", codigo: "pesquisa-de-teste" }), false);
  for (const tarefa of ["discurso-ler", "discurso"]) { // o discurso curto também abre com o código de pesquisa (6.15.81)
    for (const codigos of [{ codigo: "pesquisa-de-teste" }, { codigoDirigente: "dirigente-de-teste" }]) assert.equal(conferir({ tarefa, ...codigos }), true, tarefa);
    for (const codigos of [{}, { codigo: "errado" }]) assert.equal(conferir({ tarefa, ...codigos }), false, tarefa);
  }
  assert.equal(conferir({ tarefa: "tesouros", codigo: "pesquisa-de-teste" }), false, "Tesouros continua só do dirigente");
  const semDiscurso = await chamar({ tarefa: "discurso-ler", ...semana, codigo: "pesquisa-de-teste" });
  assert.notEqual(semDiscurso.statusCode, 403, "o servidor não recusa o código de pesquisa na leitura do discurso");
  const r = await chamar({ tarefa: "ministerio-ler", ...semana, codigo: "pesquisa-de-teste" });
  assert.equal(r.statusCode, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.partes.length, 5);
  assert.deepEqual(r.corpo.partes[0].citadas, ["lmd lição 3 ponto 3"]);
  assert.deepEqual(r.corpo.partes[0].licoes, [{ citacao: "lmd lição 3 ponto 3", numero: 3, titulo: "Bondade", trecho: "3. Tenha empatia.", url: "https://wol.jw.org/pt/wol/d/r5/lp-t/1102023303#h=2:0-3:0" }]);
  assert.deepEqual(r.corpo.partes[1].licoes, [], "a lição que não abre fica de fora");
  assert.equal(r.corpo.licoesLidas, false);
  const antes = pedidos.length;
  assert.equal((await chamar({ ...demo, codigo: "errado", parte: 4 })).statusCode, 403);
  assert.equal(pedidos.length, antes, "sem acesso a IA não é chamada");
});

teste("diálogo: mensagem com S-38, lição marcada e limite; resposta limpa", async () => {
  respostaDaIa = saida({
    falas: [{ quem: "publicador", texto: "Bom dia!", leitura: null }, { quem: "outro", texto: "Bom dia.", leitura: null }, { quem: "publicador", texto: "Veja aqui.", leitura: "Apocalipse 21:4" }],
    pontos: ["não deve ir"],
  });
  const r = await chamar({ ...demo, parte: 4, dupla: "irmaos", cena: "informal", formato: "dialogo", ajuste: "pessoa ocupada" });
  assert.equal(r.statusCode, 200, JSON.stringify(r.corpo));
  const p = pedidos.at(-1);
  assert.ok(p.system.includes("FORMATO DA DEMONSTRAÇÃO"));
  const msg = p.messages[0].content;
  for (const t of ["FORMATO: DIÁLOGO COMPLETO", "PALAVRAS FALADAS NO MÁXIMO: 330", "CENA: TESTEMUNHO INFORMAL", "dois irmãos", "regra sete", "regra treze", ">>> 3. Tenha empatia.", "pessoa ocupada"]) assert.ok(msg.includes(t), t);
  assert.equal(r.corpo.demonstracao.falas.length, 3);
  assert.equal(r.corpo.demonstracao.falas[2].leitura.referencia, "Apocalipse 21:4");
  assert.deepEqual(r.corpo.demonstracao.pontos, []);
  assert.ok(!("dicas" in r.corpo.demonstracao) && !("proximaConversa" in r.corpo.demonstracao), "sem próxima conversa nem dicas");
  assert.ok(!p.system.includes("proximaConversa") && !p.system.includes('"dicas"'));
  assert.ok(!msg.includes("NOMES INFORMADOS"), "sem nomes, nada é pedido");
  assert.deepEqual(r.corpo.papeis, { publicador: "Publicador", outro: "Pessoa" });
  assert.ok(r.corpo.segundos > 0);
});

teste("regra das conversas: vai nas instruções; nome oficial da brochura; aviso das expressões a evitar", async () => {
  const sistema = pedidos.at(-1).system;
  for (const t of ["CONVERSAS DO MINISTÉRIO", "eu vou ensinar você", "entender a Bíblia", "ADAPTAÇÃO", "Seja Feliz para Sempre!"]) assert.ok(sistema.includes(t), t);
  assert.equal(semCulto("Veja a brochura Aproveite a Vida para Sempre!, lição 1."), "Veja a brochura Seja Feliz para Sempre!, lição 1.");
  assert.equal(semCulto("Aproveite a vida."), "Aproveite a vida.");
  for (const t of ["Temos um curso bíblico.", "Quer um estudo da Bíblia?", "Vamos estudar?", "Eu vou ensinar você.", "Posso te ensinar."]) assert.ok(temExpressaoEvitada([t]), t);
  for (const t of ["Podemos conversar mais um pouco?", "Ajuda a entender a Bíblia.", "Jesus gostava de ensinar.", "O estudante concorda."]) assert.ok(!temExpressaoEvitada([t]), t);
  respostaDaIa = saida({ falas: [{ quem: "publicador", texto: "Oferecemos um curso bíblico.", leitura: null }] });
  const r = await chamar({ ...demo, parte: 4 });
  assert.match(r.corpo.aviso, /expressão a evitar/);
});

teste("nomes: a IA só sabe quem tem nome e escreve a marca; o nome nunca é enviado a ela", async () => {
  respostaDaIa = saida({ falas: [{ quem: "publicador", texto: "Eu sou a {publicador}. Prazer, {outro}.", leitura: null }] });
  const r = await chamar({ ...demo, parte: 4, comNome: { publicador: true, outro: true }, nomes: { publicador: "Fulana" } });
  const p = pedidos.at(-1);
  assert.ok(p.messages[0].content.includes("NOMES INFORMADOS: escreva {publicador} e {outro} no lugar do nome."));
  assert.ok(p.system.includes("NOMES DOS PARTICIPANTES"));
  assert.ok(!JSON.stringify(p).includes("Fulana"));
  assert.equal(r.corpo.demonstracao.falas[0].texto, "Eu sou a {publicador}. Prazer, {outro}.");
  await chamar({ ...demo, parte: 4, comNome: { outro: true } });
  assert.ok(pedidos.at(-1).messages[0].content.includes("NOMES INFORMADOS: escreva {outro} no lugar do nome."));
});

teste("estudo bíblico é sempre o regular no livro Seja Feliz para Sempre (conversa é revisita)", async () => {
  respostaDaIa = saida({ pontos: ["Confirmar onde vão continuar no próximo estudo bíblico."] });
  const r = await chamar({ ...demo, parte: 5, formato: "pontos" });
  const p = pedidos.at(-1);
  for (const t of ["ESTUDO BÍBLICO E ESTUDANTE", 'estudo REGULAR no livro "Seja Feliz para Sempre!"', "é uma REVISITA, não um estudo"]) assert.ok(p.system.includes(t), t);
  assert.ok(p.messages[0].content.includes('CENA: estudo bíblico regular no livro "Seja Feliz para Sempre!", já em andamento'));
  assert.ok(!p.system.includes("conversa sobre a Bíblia que já vem acontecendo"));
  assert.ok(!/expressão a evitar/.test(r.corpo.aviso || ""), "nas orientações dos pontos a palavra estudo é esperada");
  respostaDaIa = saida({ falas: [{ quem: "publicador", texto: "Vamos estudar?", leitura: null }] });
  assert.match((await chamar({ ...demo, parte: 5 })).corpo.aviso, /expressão a evitar/);
});

teste("estudante sem matéria citada: a IA escolhe lição e ponto da lista do livro; número inventado não passa", async () => {
  respostaDaIa = saida({ pontos: ["Antes de considerarmos o próximo ponto, falar da família."], estudo: { licao: 1, ponto: 2 } });
  const semLista = await chamar({ ...demo, parte: 5, formato: "pontos" });
  assert.ok(pedidos.at(-1).messages[0].content.includes("a lista não está disponível agora"));
  assert.equal(semLista.corpo.demonstracao.estudo, null);
  assert.ok(pedidos.at(-1).system.includes("PARTE COM ESTUDANTE SEM MATÉRIA CITADA") && pedidos.at(-1).system.includes("Antes de lermos o próximo parágrafo"));
  livroNoAr = true;
  const r = await chamar({ ...demo, parte: 5, formato: "pontos" });
  assert.ok(pedidos.at(-1).messages[0].content.includes("Lição 1: Como a Bíblia pode ajudar você? | ponto 1: A Bíblia orienta; ponto 2: A Bíblia responde"));
  assert.deepEqual(r.corpo.demonstracao.estudo, { licao: 1, licaoTitulo: "Como a Bíblia pode ajudar você?", ponto: 2, pontoTitulo: "A Bíblia responde", url: "https://wol.jw.org/pt/wol/d/r5/lp-t/9001" });
  respostaDaIa = saida({ pontos: ["x"], estudo: { licao: 1, ponto: 9 } });
  const errado = await chamar({ ...demo, parte: 5, formato: "pontos" });
  assert.equal(errado.corpo.demonstracao.estudo, null);
  assert.match(errado.corpo.aviso, /não os achei no livro/);
  respostaDaIa = saida({ pontos: ["x"] });
  await chamar({ ...demo, parte: 4, formato: "pontos" });
  assert.ok(!pedidos.at(-1).messages[0].content.includes("LIVRO DO ESTUDO"), "só na parte com estudante");
});

teste("só os pontos no estudo: sem cena e só duas irmãs ou dois irmãos; aviso da lição que não abriu", async () => {
  respostaDaIa = saida({ falas: [{ quem: "publicador", texto: "não deve ir", leitura: null }], pontos: ["Cumprimente.", "Pergunte."] });
  const r = await chamar({ ...demo, parte: 5, dupla: "familia", cena: "casa", formato: "pontos" });
  assert.equal(r.statusCode, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.dupla, "irmas", "a opção de familiares não existe mais");
  assert.equal(r.corpo.cena, "");
  assert.deepEqual(r.corpo.demonstracao.falas, []);
  assert.equal(r.corpo.demonstracao.pontos.length, 2);
  assert.match(r.corpo.aviso, /lmd lição 11 ponto 5/);
  assert.ok(pedidos.at(-1).messages[0].content.includes("regra dez"));
});

teste("outra versão leva a anterior e a frase do pedido; discurso e consideração não viram roteiro", async () => {
  respostaDaIa = saida({ pontos: ["Outro."] });
  await chamar({ ...demo, parte: 4, formato: "pontos", modo: "nova", anteriores: { pontos: ["Antigo."] } });
  const msg = pedidos.at(-1).messages[0].content;
  assert.ok(msg.includes("DEMONSTRAÇÃO JÁ SUGERIDA (JSON)") && msg.includes("Antigo.") && msg.includes("DIFERENTE"));
  for (const parte of [6, 7, 99]) assert.equal((await chamar({ ...demo, parte })).statusCode, 404);
});

try {
  for (const [nome, fn] of testes) {
    await fn();
    ok++;
    console.log("✔ " + nome);
  }
  console.log(`\n${ok} testes passaram.`);
} catch (e) {
  console.error(`\n✘ falhou no teste ${ok + 1}:`, e);
  process.exitCode = 1;
} finally {
  ia.close();
  await rm(pasta, { recursive: true, force: true });
}
