// 6.16.79: a leitura do Estudo Bíblico de Congregação (api/_wol.mjs): a semana com mais de uma matéria (introdução da seção, linha do tempo e
// capítulo) e o livro "A Palavra de Deus É a Verdade" (gwt, 6.16.80: parágrafos, quadros e lições da semana), as legendas de imagem que não são perguntas e as perguntas divididas em itens. Sem internet: as páginas são simuladas.
//   node ferramentas/testar-estudo-biblico.mjs
import assert from "node:assert/strict";
import { analisarCapituloEbc, analisarGuiaBiblico, analisarMateriaAdicional, camposDoDocumento, lerEstudoBiblico, lerEstudoDaSemana, linksDoEstudoBiblico, referenciasDoEstudo, textoDoCapituloEbc, textoDoCapituloEbcDirigente } from "../api/_wol.mjs";

const CAMPO = '<div class="gen-field"><label>Sua resposta</label><textarea></textarea></div>';
const CAPITULO = `<nav><li><a>Analise mais a fundo</a></li></nav>
<p class="contextTtl" data-pid="1"><strong>22 JONATÃ</strong></p><h1 data-pid="2">Título do capítulo</h1>
<p data-pid="3">Relato de exemplo.</p>
<h2 data-pid="10">Leia o relato na Bíblia:</h2><p data-pid="11"><a href="/pt/wol/bc/x" class="b">1 Samuel 14:1-15</a></p>
<h2 data-pid="12">Para considerar:</h2><p data-pid="14">Pergunta de exemplo um?</p>${CAMPO}
<h2 data-pid="16">Analise mais a fundo</h2>
<ol><li><p data-pid="17"><span class="txtSrcBullet"><strong>1.</strong> </span>Pergunta com fonte? (<a href="/pt/wol/pc/r5/lp-t/9/0/0">w95 1/2 31</a>) <span class="c"><strong>B</strong></span></p> ${CAMPO}</li></ol>
<figure><img src="x" alt="Desfiladeiro"><p data-pid="58">Fulano/Fotos.com</p><figcaption><p data-pid="56">Imagem B: lugar</p></figcaption></figure>
<div><p data-pid="23"><span>Imagem</span> <span><strong>B</strong></span>: Possível localização do lugar</p><p data-pid="24"><span class="imgCredit">Fulano/Fotos.com</span></p></div>
<ol><li><p data-pid="25"><span class="txtSrcBullet"><strong>2.</strong> </span>Outra pergunta?</p>${CAMPO}</li></ol>
<h2 data-pid="27">Medite no que aprendeu</h2>
<ul><li><p data-pid="28">Pergunta para meditar?</p>${CAMPO}</li>
<li><p data-pid="30">O que o exemplo dele nos ensina sobre . . .</p><ul><li><p data-pid="31">amizade? (<a href="/pt/wol/bc/y" class="b">Provérbios 17:17</a>)</p>${CAMPO}</li><li><p data-pid="33">lealdade?</p>${CAMPO}</li></ul></li>
<li><p data-pid="37">Como você pode imitar o exemplo dele?</p>${CAMPO}</li></ul>
<h2 data-pid="39">Pense no quadro completo</h2><ul><li><p data-pid="40">O que esse relato me ensina?</p>${CAMPO}</li></ul>
<h2 data-pid="46">Aprenda mais</h2><p data-pid="47">Leitura extra?</p>${CAMPO}`;
const INTRODUCAO = `<p class="contextTtl" data-pid="1">SEÇÃO 2</p><h1 data-pid="2">Nome da seção</h1><p data-pid="3">Esta seção fala de um período.</p><!-- Root element of lightbox --><p>Não entra</p>`;
const LINHA = `<h1 data-pid="1">Seção 2: Linha do tempo</h1><h2>Antes da divisão</h2><table><tr><th><p>PESSOA</p></th><th><p>DATA</p></th></tr><tr><td><p>Jonatã<a href="/pt/wol/fn/r5/lp-t/7/0">a</a></p></td><td><p>1138*-1078* a.C.</p></td></tr></table><p><a href="#footnotesource1">a</a> Data aproximada.</p>`;
const apostila = (item) => `<h1>21-27 DE DEZEMBRO</h1><h3 data-pid="30"><strong>7. Outra parte</strong></h3><p><a href="/pt/wol/pc/r5/lp-t/5/1/0">outra</a></p>
<h3 data-pid="40"><strong>8. Estudo bíblico de congregação</strong></h3><div><p data-pid="41">(30 min) ${item}</p></div><h3 data-pid="42">Comentários finais <a href="/pt/wol/pc/r5/lp-t/5/12/0">Cântico 154</a></h3>`;
const TRES = '<a href="/pt/wol/pc/r5/lp-t/5/9/0"><em>wcg</em> introdução da seção 2,</a><a href="/pt/wol/pc/r5/lp-t/5/10/0"> linha do tempo</a> e <a href="/pt/wol/pc/r5/lp-t/5/11/0">cap. 22</a>';

// Um capítulo do livro gwt: as perguntas com número (data-pid 60 e 62), os parágrafos, as lições (36 a 50), as notas e dois quadros (100 e 120).
const ref = (grupo, n, texto) => `<a href="/pt/wol/bc/r5/lp-t/1102026526/${grupo}/${n - 1}" data-bid="${grupo}-${n}" class="b">${texto}</a>`;
const tt = (id) => `<div class="gen-field" data-pid="9${id}"><label for="tt${id}">Sua resposta</label><textarea id="tt${id}"></textarea></div>`;
const par = (pid, dono, numero, texto) => `<p id="p${pid}" data-pid="${pid}" data-rel-pid="[${dono}]" class="sb"><span class="parNum" data-pnum="${numero}"><strong><sup>${numero}</sup></strong> </span>${texto}</p>`;
const lateral = (pid, codigo, titulo, corpo) => `<div class="boxSupplement"><aside><div id="p${pid}" data-pid="${pid}" class="boxTtl"><h2><strong>${codigo}</strong> <strong>${titulo}</strong></h2></div><details><summary>Abrir</summary>${corpo}</details><p data-pid="${pid + 9}">Voltar para: Par. 2</p></aside></div>`;
const GUIA = `<nav><p class="qu" data-pid="1">9. Fora do artigo?</p></nav><article id="article" class="article document pub- docId-1102026526 pub-gwt docClass-13" lang="pt">
<header><p class="contextTtl" data-pid="1"><strong>LIVRO BÍBLICO N.º 26</strong></p><h1 data-pid="2"><strong>Ezequiel</strong></h1></header>
<div class="openingContent"><p data-pid="3"><strong>ESCRITOR:</strong> Ezequiel</p><aside><div data-pid="4"><h2>TABELA DOS LIVROS</h2></div><p data-pid="5">Gênesis</p></aside></div>
<div class="bodyTxt"><h2 data-pid="10">Entenda o valor</h2>
<p class="qu" data-pid="60"><strong>1-2.</strong> (a) Primeira? (b) Segunda?</p>${tt(11)}
${par(12, 60, 1, `Texto um. (${ref(5, 1, "36:11")}) Veja o <a href="/pt/wol/d/r5/lp-t/1102026526#h=120:0-128:0">quadro 26-B</a>.<a data-fnid="1" class="fn" href="/pt/wol/fn/x">a</a>`)}
${par(13, 60, 2, `Texto dois. (${ref(6, 1, "Ap 7:15;")}${ref(6, 2, " 21:3")})`)}
<h2 data-pid="20">O que saber</h2>
<p class="qu" data-pid="62"><strong>3.</strong> Terceira?</p>${tt(21)}
${par(22, 62, 3, `Texto três. (${ref(7, 1, "1:1–3:27")}; ${ref(8, 1, "4:1-3,")}${ref(8, 2, " 10")})`)}
<h2 data-pid="36">Lições do livro de Ezequiel</h2><ol><li><p data-pid="37"><span><strong>1.</strong> </span><strong>FORTALEÇA SUA AMIZADE COM JEOVÁ</strong></p>
<ol><li><p data-pid="38"><span><strong>a.</strong> </span>Lição com fonte? (${ref(9, 1, "3:17")}; <a href="/pt/wol/pc/r5/lp-t/9/1/0">nwt Glossário</a>)</p>${tt(39)}</li></ol></li>
<li><p data-pid="50"><span><strong>4.</strong> </span><strong>QUE OUTRAS LIÇÕES VOCÊ APRENDEU NO LIVRO DE EZEQUIEL?</strong></p>${tt(51)}</li></ol></div>
<div class="groupFootnote"><div id="footnote1" data-fnid="1" class="fn-ref"><p data-pid="61"><a href="#footnotesource1" class="fn-symbol">a</a> Nota de exemplo.</p></div></div>
${lateral(100, "26-A", "LIGAÇÃO", `<table><tr><td><p>${ref(10, 1, "5:10")}</p></td><td><p>Cumprimento (${ref(11, 1, "La 4:10")})</p></td></tr></table>`)}
${lateral(120, "26-B", "DATAS", '<p data-pid="121"><strong>O que aprendemos:</strong> O que a linha do tempo mostra?</p>')}</article>`;

// O site simulado: os links /wol/pc/ redirecionam; "fora" = endereços que falham.
let itemDaApostila = TRES;
const fora = new Set();
const destinos = { "5/9/0": 1102025991, "5/10/0": 1102025992, "5/11/0": 1102025993, "9/0/0": 1102025994, "6/0/0": "1102026526#h=10:0-20:0", "6/1/0": "1102026526#h=100:0-110:0", "6/2/0": "1102026526#h=36:0-52:0", "9/1/0": "1102025995#h=7:0-8:0" };
const paginas = { 1102025991: INTRODUCAO, 1102025992: LINHA, 1102025993: CAPITULO, 1102025994: '<h1>Fonte</h1><p data-pid="1">Texto da fonte citada.</p>', 1102026526: GUIA, 1102025995: '<h1>Glossário</h1><ul><li class="de" data-pid="6"><h3>Antes</h3><p>Não.</p></li><li class="de" data-pid="7"><h3>Termo</h3><div><p class="sb">Explicação do termo.</p></div></li></ul>' };
globalThis.fetch = async (endereco) => {
  const url = String(endereco);
  if ([...fora].some((f) => url.includes(f))) throw new Error("site fora do ar");
  const pc = url.match(/\/wol\/pc\/r5\/lp-t\/(.+)$/);
  if (pc) return new Response(null, { status: 307, headers: { location: `/pt/wol/d/r5/lp-t/${destinos[pc[1]]}${String(destinos[pc[1]]).includes("#") ? "" : "#h=1:0-9:0"}` } });
  if (url.includes("/meetings/")) return new Response('<div class="pub-mwb docId-5 x"></div>');
  const doc = url.match(/\/d\/r5\/lp-t\/(\d+)/)[1];
  return new Response(doc === "5" ? apostila(itemDaApostila) : paginas[doc]);
};

let passou = 0;
let total = 0;
async function teste(nome, fn) {
  total++;
  try {
    await fn();
    passou++;
    console.log("ok  " + nome);
  } catch (e) {
    console.error("ERRO " + nome + "\n" + (e && e.message));
  }
}

await teste("os links do item: um só e três, sem pegar o cântico nem a parte de cima", () => {
  assert.deepEqual(linksDoEstudoBiblico(apostila(TRES)), {
    materia: "wcg introdução da seção 2, linha do tempo e cap. 22",
    links: [
      { caminho: "/pt/wol/pc/r5/lp-t/5/9/0", rotulo: "wcg introdução da seção 2" },
      { caminho: "/pt/wol/pc/r5/lp-t/5/10/0", rotulo: "linha do tempo" },
      { caminho: "/pt/wol/pc/r5/lp-t/5/11/0", rotulo: "cap. 22" },
    ],
  });
  const um = linksDoEstudoBiblico(apostila('<a href="/pt/wol/pc/r5/lp-t/5/11/0"><em>wcg</em> cap. 21</a>'));
  assert.equal(um.materia, "wcg cap. 21");
  assert.equal(um.links.length, 1);
  assert.equal(linksDoEstudoBiblico("<h3>Outra parte</h3>"), null);
});

await teste("legenda e crédito de imagem não viram pergunta; os itens viram perguntas completas", () => {
  const c = analisarCapituloEbc(CAPITULO);
  assert.deepEqual(
    c.perguntas.map((p) => [p.id, p.pergunta, p.pid]),
    [
      ["Considerar 1", "Pergunta de exemplo um?", "14"],
      ["Analise 1", "Pergunta com fonte? (w95 1/2 31)", "17"],
      ["Analise 2", "Outra pergunta?", "25"],
      ["Medite 1", "Pergunta para meditar?", "28"],
      ["Medite 2", "O que o exemplo dele nos ensina sobre amizade? (Provérbios 17:17)", "31"],
      ["Medite 3", "O que o exemplo dele nos ensina sobre lealdade?", "33"],
      ["Medite 4", "Como você pode imitar o exemplo dele?", "37"],
      ["Quadro completo 1", "O que esse relato me ensina?", "40"],
    ]
  );
  assert.deepEqual(c.perguntas[4].referencias, ["Provérbios 17:17"]);
  assert.equal(c.perguntas[1].citacoes[0].citacao, "w95 1/2 31");
  assert.deepEqual(c.leia, ["1 Samuel 14:1-15"]);
});

await teste("página sem os campos de resposta: as perguntas continuam sendo lidas", () => {
  const c = analisarCapituloEbc(CAPITULO.replaceAll(CAMPO, ""));
  assert.ok(c.perguntas.some((p) => p.pergunta === "Pergunta para meditar?"));
  assert.ok(c.perguntas.some((p) => p.pergunta === "Outra pergunta?"));
});

await teste("matéria adicional: título, linhas da tabela juntas e sem as letras das notas", () => {
  assert.deepEqual(analisarMateriaAdicional(INTRODUCAO), { titulo: "SEÇÃO 2: Nome da seção", texto: "Esta seção fala de um período." });
  assert.deepEqual(analisarMateriaAdicional(LINHA), { titulo: "Seção 2: Linha do tempo", texto: "Antes da divisão\nJonatã: 1138*-1078* a.C.\nData aproximada." });
});

await teste("uma matéria de apoio fora do ar não impede o estudo, e a leitura seguinte tenta de novo", async () => {
  fora.add("/1102025992");
  const c = await lerEstudoBiblico("https://exemplo.invalid/pt/wol/meetings/r5/lp-t/2026/52");
  fora.clear();
  assert.equal(c.perguntas.length, 8);
  assert.deepEqual(c.adicionais.map((m) => m.rotulo), ["wcg introdução da seção 2"]);
});

await teste("a semana com três matérias: o capítulo é o que tem as perguntas; as outras vão de apoio à IA", async () => {
  const c = await lerEstudoBiblico("https://exemplo.invalid/pt/wol/meetings/r5/lp-t/2026/52");
  assert.equal(c.contexto, "22 JONATÃ");
  assert.equal(c.materia, "wcg introdução da seção 2, linha do tempo e cap. 22");
  assert.match(c.url, /\/1102025993$/);
  assert.equal(c.trechos.length, 1);
  assert.deepEqual(c.adicionais.map((m) => m.titulo), ["SEÇÃO 2: Nome da seção", "Seção 2: Linha do tempo"]);
  for (const texto of [textoDoCapituloEbc(c, c.perguntas), textoDoCapituloEbcDirigente(c)]) {
    assert.match(texto, /OUTRAS MATÉRIAS DESTA SEMANA[\s\S]*\(linha do tempo\) "Seção 2: Linha do tempo":[\s\S]*Jonatã: 1138/);
  }
});

await teste("a semana comum, de um link só, continua como antes", async () => {
  itemDaApostila = '<a href="/pt/wol/pc/r5/lp-t/5/11/0"><em>wcg</em> cap. 22</a>';
  const c = await lerEstudoBiblico("https://exemplo.invalid/pt/wol/meetings/r5/lp-t/2026/51");
  assert.equal(c.materia, "wcg cap. 22");
  assert.deepEqual(c.adicionais, []);
  assert.doesNotMatch(textoDoCapituloEbc(c, c.perguntas), /OUTRAS MATÉRIAS/);
});

await teste("o estudo da semana (vínculo com o programa) aponta para o capítulo, não para a introdução", async () => {
  itemDaApostila = TRES;
  assert.deepEqual(await lerEstudoDaSemana("5"), { id: "1102025993", titulo: "wcg cap. 22" });
});

await teste("capítulo fora do ar é falha do site (tentar de novo), não 'não encontrei'", async () => {
  itemDaApostila = TRES;
  fora.add("/1102025993");
  await assert.rejects(lerEstudoBiblico("https://exemplo.invalid/pt/wol/meetings/r5/lp-t/2026/50"), /fora do ar/);
  fora.clear();
});

await teste("livro gwt: o capítulo inteiro, com o nome do livro nas citações e sem o que está fora do artigo", () => {
  const c = analisarGuiaBiblico(GUIA);
  assert.deepEqual(
    c.perguntas.map((p) => [p.id, p.pergunta, p.pid, p.tag]),
    [
      ["Parágrafos 1-2", "(a) Primeira? (b) Segunda?", "60", "tt11"],
      ["Parágrafo 3", "Terceira?", "62", "tt21"],
      ["Lição 1a", "Lição com fonte? (Ezequiel 3:17; nwt Glossário)", "38", "tt39"],
      ["Lição 4", "Que outras lições você aprendeu no livro de Ezequiel?", "50", "tt51"],
      ["Quadro 26-A", "Quadro “LIGAÇÃO”: o que esse quadro mostra e o que aprendemos dele?", "100", null],
      ["Quadro 26-B", "Quadro “DATAS”: O que a linha do tempo mostra?", "120", null],
    ]
  );
  assert.deepEqual(c.secoes.map((s) => s.nome), ["Entenda o valor", "O que saber", "Lições: Fortaleça sua amizade com Jeová", "Lições: Que outras lições você aprendeu?", "Quadros da semana"]);
  assert.deepEqual(c.perguntas[0].apoio, ["Ezequiel 36:11", "Apocalipse 7:15", "Apocalipse 21:3"]);
  assert.match(c.paragrafos[0].texto, /^Texto um\. \(Ezequiel 36:11\) Veja o quadro 26-B\. ?\(Nota: Nota de exemplo\.\)$/);
  assert.deepEqual(c.quadros[0].linhas, ["Ezequiel 5:10: Cumprimento (La 4:10)"]);
  assert.deepEqual(c.apresentacao, ["ESCRITOR: Ezequiel"]);
});

await teste("livro gwt: a semana com parágrafos e quadro (dois links para a mesma página) traz só essas partes", async () => {
  itemDaApostila = '<a href="/pt/wol/pc/r5/lp-t/6/0/0"><em>gwt</em> livro 26 §§ 1-2,</a><a href="/pt/wol/pc/r5/lp-t/6/1/0"> quadro 26-A</a>';
  const c = await lerEstudoBiblico("https://exemplo.invalid/pt/wol/meetings/r5/lp-t/2027/1");
  assert.deepEqual(c.perguntas.map((p) => p.id), ["Parágrafos 1-2", "Quadro 26-A"]);
  assert.equal(c.materia, "gwt livro 26 §§ 1-2, quadro 26-A");
  assert.match(c.url, /1102026526#h=10:0-20:0$/);
  assert.deepEqual(c.adicionais, []);
  const { referencias } = referenciasDoEstudo(c, c.perguntas);
  assert.deepEqual(referencias, ["Ezequiel 36:11", "Ezequiel 5:10", "Apocalipse 7:15", "Lamentações 4:10", "Apocalipse 21:3"]);
  const texto = textoDoCapituloEbc(c, c.perguntas);
  assert.match(texto, /PARÁGRAFOS DA SEMANA:\n\[Entenda o valor\]\n1 Texto um[\s\S]*QUADROS DA SEMANA:\nQuadro 26-A[\s\S]*QUADROS CITADOS NA MATÉRIA[^\n]*\nQuadro 26-B/);
  assert.match(texto, /\[Parágrafos 1-2\][^\n]*\nA RESPOSTA ESTÁ NOS PARÁGRAFOS 1, 2\./);
  assert.doesNotMatch(texto, /Texto três|Voltar para/);
  const dirigente = textoDoCapituloEbcDirigente(c);
  assert.match(dirigente, /PERGUNTAS ORIGINAIS DA MATÉRIA/);
  assert.doesNotMatch(dirigente, /o que esse quadro mostra/); // o quadro não tem pergunta no livro: não é uma "original"
  assert.deepEqual(await lerEstudoDaSemana("5"), { id: "1102025993", titulo: "wcg cap. 22" }); // guardado do teste anterior
});

await teste("livro gwt: a semana das lições leva o capítulo inteiro e a fonte citada (verbete do Glossário)", async () => {
  itemDaApostila = '<a href="/pt/wol/pc/r5/lp-t/6/2/0"><em>gwt</em> livro 26 quadro “Lições”</a>';
  const c = await lerEstudoBiblico("https://exemplo.invalid/pt/wol/meetings/r5/lp-t/2027/4");
  assert.deepEqual(c.perguntas.map((p) => p.id), ["Lição 1a", "Lição 4"]);
  const texto = textoDoCapituloEbc(c, c.perguntas);
  assert.match(texto, /PARÁGRAFOS DO CAPÍTULO[\s\S]*3 Texto três/);
  assert.match(texto, /FONTE PRINCIPAL DESTA PERGUNTA \(nwt Glossário\) "Glossário":\nTermo\s+Explicação do termo\./);
  assert.doesNotMatch(texto, /Antes|QUADROS DA SEMANA/);
});

await teste("livro gwt: sem indicação da parte, o capítulo inteiro; no Backup, cada caixa tem o nome da pergunta", () => {
  assert.equal(analisarGuiaBiblico(GUIA, [{ de: null, ate: null }]).perguntas.length, 6);
  const d = camposDoDocumento(GUIA);
  assert.deepEqual([d.simbolo, d.edicao], ["gwt", 0]);
  assert.deepEqual(d.campos.filter((x) => x.ebc).map((x) => [x.tag, x.ebc]), [["tt11", "Parágrafos 1-2"], ["tt21", "Parágrafo 3"], ["tt39", "Lição 1a"], ["tt51", "Lição 4"]]);
});

await teste("livro gwt: livro bíblico de um capítulo só (Obadias) cita apenas o versículo", () => {
  const c = analisarGuiaBiblico(GUIA.replaceAll("Ezequiel", "Obadias").replace(">36:11<", ">10, 12-14<"));
  assert.equal(c.perguntas[0].apoio[0], "Obadias 10, 12-14");
});

await teste("matéria sem perguntas: diz qual é, em vez de 'não encontrei'", async () => {
  itemDaApostila = '<a href="/pt/wol/pc/r5/lp-t/5/9/0"><em>wcg</em> introdução da seção 2</a>';
  assert.deepEqual(await lerEstudoBiblico("https://exemplo.invalid/pt/wol/meetings/r5/lp-t/2026/49"), { semPerguntas: true, materia: "wcg introdução da seção 2" });
});

console.log(`${passou} de ${total} testes passaram.`);
process.exit(passou === total ? 0 : 1);
