// 6.16.79: a leitura do Estudo Bíblico de Congregação (api/_wol.mjs): a semana com mais de uma matéria (introdução da seção, linha do tempo e
// capítulo), as legendas de imagem que não são perguntas e as perguntas divididas em itens. Sem internet: as páginas são simuladas.
//   node ferramentas/testar-estudo-biblico.mjs
import assert from "node:assert/strict";
import { analisarCapituloEbc, analisarMateriaAdicional, lerEstudoBiblico, lerEstudoDaSemana, linksDoEstudoBiblico, textoDoCapituloEbc, textoDoCapituloEbcDirigente } from "../api/_wol.mjs";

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

// O site simulado: os links /wol/pc/ redirecionam; "fora" = endereços que falham.
let itemDaApostila = TRES;
const fora = new Set();
const destinos = { "5/9/0": 1102025991, "5/10/0": 1102025992, "5/11/0": 1102025993, "9/0/0": 1102025994 };
const paginas = { 1102025991: INTRODUCAO, 1102025992: LINHA, 1102025993: CAPITULO, 1102025994: '<h1>Fonte</h1><p data-pid="1">Texto da fonte citada.</p>' };
globalThis.fetch = async (endereco) => {
  const url = String(endereco);
  if ([...fora].some((f) => url.includes(f))) throw new Error("site fora do ar");
  const pc = url.match(/\/wol\/pc\/r5\/lp-t\/(.+)$/);
  if (pc) return new Response(null, { status: 307, headers: { location: `/pt/wol/d/r5/lp-t/${destinos[pc[1]]}#h=1:0-9:0` } });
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

console.log(`${passou} de ${total} testes passaram.`);
process.exit(passou === total ? 0 : 1);
