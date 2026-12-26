// Teste do motor da partida sozinho sem internet (jogo-local.js): roda o arquivo como o navegador roda e joga uma partida inteira do "Quem sou eu?".
// Uso: node ferramentas/testar-jogo-local.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { webcrypto } from "node:crypto";
import { respostaConfere } from "../api/_familiaGeracao.mjs";

const janela = { crypto: webcrypto };
vm.runInNewContext(readFileSync(new URL("../jogo-local.js", import.meta.url), "utf8"), { window: janela, crypto: webcrypto, console });
const L = janela.JogoLocal;
// O código roda noutro contexto (como no navegador): compara pelo JSON, não pela identidade dos arrays e objetos.
const igual = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));

let n = 0;
const teste = (nome, f) => { f(); n++; console.log("ok  - " + nome); };

const programa = () => ({
  titulo: "Quem sou eu?", emoji: "🕵️", modo: "jogos",
  partes: [{
    nome: "Jogo: Quem sou eu?",
    jogo: {
      tipo: "Quem sou eu? (personagens bíblicos)", idTipo: "quem_sou_eu", comoJogar: "Descubra o personagem.",
      rodadas: [
        { pergunta: "Dica 1: Fui rei.\nDica 2: Venci um gigante.\nDica 3: Escrevi salmos.", resposta: "Davi", referencia: "1 Samuel 17:50" },
        { pergunta: "Dica 1: Construí uma arca.\nDica 2: Sobrevivi ao Dilúvio.", resposta: "Noé", referencia: "Gênesis 6:14" }
      ],
      itens: []
    }
  }]
});
const pedir = (corpo) => L.atende(corpo, true);
const criarPartida = () => {
  const c = pedir({ acao: "criar", programa: { ...programa(), solo: true } });
  assert.ok(c && c.ok, "criou");
  const { sessao, chave } = c.data;
  const e = pedir({ acao: "entrar", sessao, chave });
  assert.ok(e.ok && e.data.dirigente && e.data.participanteId);
  return { sessao, chave, pid: e.data.participanteId, entrada: e.data };
};

teste("só a partida sozinho do Quem sou eu? nasce aqui; com internet o pedido segue para o servidor", () => {
  assert.equal(L.atende({ acao: "criar", programa: { ...programa(), solo: true } }, false), null, "com internet: servidor");
  assert.equal(L.atende({ acao: "criar", programa: programa() }, true), null, "em grupo precisa de internet");
  const outro = programa(); outro.partes[0].jogo.idTipo = "abreviacoes"; outro.partes[0].jogo.tipo = "Abreviações"; outro.partes[0].jogo.rodadas[0].itens = [{ evento: "a" }]; // rodada com itens (tabela) fora do Ordem: não vale
  assert.equal(L.atende({ acao: "criar", programa: { ...outro, solo: true } }, true), null, "outros jogos precisam de internet");
  assert.equal(L.disponivelOffline(programa().partes[0].jogo), true);
  assert.equal(L.disponivelOffline(outro.partes[0].jogo), false);
});

teste("a tela recebe a programação sem as respostas, com a 1ª dica já dada e a parte liberada", () => {
  const { entrada } = criarPartida();
  assert.equal(JSON.stringify(entrada.programa).includes("Davi"), false, "a resposta não vai para a tela");
  assert.equal(JSON.stringify(entrada.programa).includes("1 Samuel"), false);
  assert.equal(entrada.programa.solo, true);
  assert.equal(entrada.nome, "Jogador");
  igual(entrada.estado.liberadas, [0]);
  assert.equal(entrada.estado.dicas[0][0], 1);
  assert.equal(entrada.estado.dicas[0][1], 1);
});

teste("dica: cada pedido dá a próxima, até o total que a pergunta tem", () => {
  const { sessao, chave } = criarPartida();
  let r = pedir({ acao: "dica", sessao, chave, parte: 0, rodada: 0 });
  assert.equal(r.data.estado.dicas[0][0], 2);
  r = pedir({ acao: "dica", sessao, chave, parte: 0, rodada: 0 });
  r = pedir({ acao: "dica", sessao, chave, parte: 0, rodada: 0 });
  assert.equal(r.data.estado.dicas[0][0], 3, "não passa de 3");
});

teste("resposta errada fica nas erradas e a questão continua aberta; a certa pontua (3 dicas − 2 dadas + 1 − 1 erro) e revela com a referência", () => {
  const { sessao, chave, pid } = criarPartida();
  pedir({ acao: "dica", sessao, chave, parte: 0, rodada: 0 }); // 2 dicas
  let r = pedir({ acao: "responder", sessao, participanteId: pid, parte: 0, rodada: 0, texto: "Golias" });
  assert.equal(r.data.estado.erradas[0][0].length, 1);
  assert.equal(r.data.estado.reveladas[0], undefined, "continua escondida");
  r = pedir({ acao: "responder", sessao, participanteId: pid, parte: 0, rodada: 0, texto: "  o DAVI! " });
  assert.equal(r.data.estado.reveladas[0][0], "Davi");
  assert.equal(r.data.estado.acertos[0][0].pts, 1, "3 − 2 + 1 = 2, menos 1 erro = 1");
  assert.equal(r.data.estado.referenciasReveladas[0][0], "1 Samuel 17:50");
  const de = pedir({ acao: "responder", sessao, participanteId: pid, parte: 0, rodada: 0, texto: "Davi" });
  assert.equal(de.status, 409, "já respondida");
});

teste("Não sei (ninguém acertou) revela sem pontos; reiniciar a rodada e jogar novamente voltam ao começo", () => {
  const { sessao, chave } = criarPartida();
  let r = pedir({ acao: "pontuar", sessao, chave, parte: 0, rodada: 1, ninguem: true });
  igual(r.data.estado.acertos[0][1], { nome: "", pts: 0, ninguem: true });
  assert.equal(r.data.estado.reveladas[0][1], "Noé");
  r = pedir({ acao: "reiniciar", sessao, chave, parte: 0, rodada: 1 });
  assert.equal(r.data.estado.reveladas[0][1], undefined);
  assert.equal(r.data.estado.dicas[0][1], 1, "reabre com a 1ª dica");
  pedir({ acao: "pontuar", sessao, chave, parte: 0, rodada: 0, ninguem: true });
  pedir({ acao: "pontuar", sessao, chave, parte: 0, rodada: 1, ninguem: true });
  r = pedir({ acao: "reiniciar", sessao, chave, parte: 0, rodada: "tudo" });
  igual(r.data.estado.reveladas, {}, "tudo de novo");
  assert.equal(r.data.estado.dicas[0][0], 1);
});

teste("espiar (Ver só para mim) mostra a resposta sem revelar e tira a pessoa da questão", () => {
  const { sessao, chave, pid } = criarPartida();
  const r = pedir({ acao: "espiar", sessao, chave, parte: 0, rodada: 0, participanteId: pid });
  assert.equal(r.data.resposta, "Davi");
  assert.equal(r.data.referencia, "1 Samuel 17:50");
  igual(r.data.estado.espiaram[0][0], ["Jogador"]);
  assert.equal(r.data.estado.reveladas[0], undefined);
});

teste("estado: sem mudança só devolve a versão; sem a chave não se administra; encerrar apaga a partida", () => {
  const { sessao, chave, entrada } = criarPartida();
  const semMudanca = pedir({ acao: "estado", sessao, chave, versao: entrada.versao });
  igual(Object.keys(semMudanca.data).sort(), ["agora", "versao"]);
  pedir({ acao: "dica", sessao, chave, parte: 0, rodada: 0 });
  const muda = pedir({ acao: "estado", sessao, chave, versao: entrada.versao });
  assert.ok(muda.data.estado, "mudou: vem o estado");
  assert.equal(pedir({ acao: "dica", sessao, chave: "x".repeat(40), parte: 0, rodada: 0 }).status, 403);
  assert.equal(L.ehLocal(sessao), true);
  assert.equal(pedir({ acao: "encerrar", sessao, chave }).ok, true);
  assert.equal(L.ehLocal(sessao), false);
  assert.equal(pedir({ acao: "estado", sessao, chave }), null, "sessão que não é daqui: o app pergunta ao servidor");
});

teste("Perfil bíblico: ano aceita o número e 'a.C.'; dicas sorteadas abrem com uma dica sorteada e seguem sem repetir", () => {
  const prog = { titulo: "Perfil bíblico", emoji: "🧩", modo: "jogos", solo: true, partes: [{ nome: "Jogo: Perfil", jogo: { tipo: "Perfil bíblico (dicas de pessoas, lugares, coisas e anos)", idTipo: "perfil_biblico", comoJogar: "x", rodadas: [
    { pergunta: "Dica 1: Ano.\nDica 2: Babilônia caiu.\nDica 3: Ciro.\nDica 4: Isaías.", resposta: "539 AEC" },
    { pergunta: "Dica 1: Fui rei.\nDica 2: Gigante.", resposta: "Davi" }], itens: [] } }] };
  const c = pedir({ acao: "criar", programa: prog });
  assert.ok(c && c.ok, "Perfil nasce aqui");
  const { sessao, chave } = c.data;
  const e = pedir({ acao: "entrar", sessao, chave });
  const pid = e.data.participanteId;
  let r = pedir({ acao: "modo-dicas", sessao, chave, parte: 0, sorteio: true });
  assert.equal(r.data.estado.sorteioDicas[0], true);
  r = pedir({ acao: "sortear-dica", sessao, chave, parte: 0, rodada: 0 });
  assert.equal(r.data.estado.dicas[0][0], 2);
  const ordem = r.data.estado.dicasOrdem[0][0];
  assert.equal(new Set(ordem).size, 2, "sem repetir");
  r = pedir({ acao: "responder", sessao, participanteId: pid, parte: 0, rodada: 0, texto: "539 a.C." });
  assert.equal(r.data.estado.reveladas[0][0], "539 AEC");
  assert.equal(pedir({ acao: "responder", sessao, participanteId: pid, parte: 0, rodada: 1, texto: "davi" }).data.estado.reveladas[0][1], "Davi");
});

teste("Verdadeiro ou falso: errar revela a resposta sem pontos; acertar pontua. Complete o versículo confere a palavra", () => {
  const mk = (idTipo, tipo, rodadas) => ({ titulo: tipo, emoji: "🎲", modo: "jogos", solo: true, partes: [{ nome: "Jogo", jogo: { tipo, idTipo, comoJogar: "x", rodadas, itens: [] } }] });
  const abrir = (prog) => { const c = pedir({ acao: "criar", programa: prog }); assert.ok(c && c.ok); const e = pedir({ acao: "entrar", sessao: c.data.sessao, chave: c.data.chave }); return { sessao: c.data.sessao, chave: c.data.chave, pid: e.data.participanteId }; };
  const vf = abrir(mk("verdadeiro_falso", "Verdadeiro ou falso", [{ pergunta: "Noé construiu uma arca.", resposta: "Verdadeiro", referencia: "Gênesis 6:14" }, { pergunta: "Davi foi profeta-rei sem harpa.", resposta: "Falso" }]));
  let r = pedir({ acao: "responder", sessao: vf.sessao, participanteId: vf.pid, parte: 0, rodada: 0, texto: "Falso" });
  assert.equal(r.data.estado.reveladas[0][0], "Verdadeiro");
  assert.equal(r.data.estado.acertos[0], undefined, "sem pontos");
  assert.equal(r.data.estado.referenciasReveladas[0][0], "Gênesis 6:14");
  r = pedir({ acao: "responder", sessao: vf.sessao, participanteId: vf.pid, parte: 0, rodada: 1, texto: "Falso" });
  assert.equal(r.data.estado.acertos[0][1].nome, "Jogador");
  const cv = abrir(mk("complete_versiculo", "Complete o versículo", [{ pergunta: "Jeová é o meu ____.", resposta: "pastor" }]));
  r = pedir({ acao: "responder", sessao: cv.sessao, participanteId: cv.pid, parte: 0, rodada: 0, texto: "rei" });
  assert.equal(r.data.estado.reveladas[0], undefined, "errou: continua aberta");
  r = pedir({ acao: "responder", sessao: cv.sessao, participanteId: cv.pid, parte: 0, rodada: 0, texto: "O Pastor" });
  assert.equal(r.data.estado.reveladas[0][0], "pastor");
});

teste("Ordem e data: conferir a ordem (tentativas descontam), revelar a ordem certa; Quem disse e Abreviações respondem por texto", () => {
  const ordem = [{ data: "4026 AEC", evento: "Criação de Adão" }, { data: "2370 AEC", evento: "O Dilúvio" }, { data: "1513 AEC", evento: "Êxodo" }];
  const prog = { titulo: "Ordem", emoji: "🕰️", modo: "jogos", solo: true, partes: [{ nome: "Jogo", jogo: { tipo: "Ordem e data", idTipo: "ordem_data", comoJogar: "x", rodadas: [], itens: [], tabelas: [{ itens: ["O Dilúvio", "Êxodo", "Criação de Adão"], ordem }] } }] };
  assert.equal(L.disponivelOffline(prog.partes[0].jogo), true);
  const c = pedir({ acao: "criar", programa: prog });
  assert.ok(c && c.ok);
  const { sessao, chave } = c.data;
  const pid = pedir({ acao: "entrar", sessao, chave }).data.participanteId;
  const e = pedir({ acao: "entrar", sessao, chave });
  assert.equal(JSON.stringify(e.data.programa).includes("4026"), false, "as datas não vão para a tela");
  assert.equal(e.data.programa.partes[0].jogo.rodadas[0].itens.length, 3);
  let r = pedir({ acao: "enviar-ordem", sessao, participanteId: pid, parte: 0, rodada: 0, ordem: ["Êxodo", "O Dilúvio", "Criação de Adão"] });
  assert.equal(r.data.estado.erradas[0][0].length, 1);
  assert.equal(r.data.estado.reveladas[0], undefined);
  assert.equal(pedir({ acao: "enviar-ordem", sessao, participanteId: pid, parte: 0, rodada: 0, ordem: ["Êxodo", "O Dilúvio", "Criação de Adão"] }).status, 409, "mesma ordem de novo");
  r = pedir({ acao: "enviar-ordem", sessao, participanteId: pid, parte: 0, rodada: 0, ordem: ["Criação de Adão", "O Dilúvio", "Êxodo"] });
  assert.equal(r.data.estado.acertos[0][0].pts, 2, "3 acontecimentos − 1 conferência errada");
  assert.equal(r.data.estado.ordensReveladas[0][0][0].data, "4026 AEC");
  const c2 = pedir({ acao: "criar", programa: prog });
  r = pedir({ acao: "revelar-ordem", sessao: c2.data.sessao, chave: c2.data.chave, parte: 0, rodada: 0 });
  assert.equal(r.data.estado.reveladas[0][0], "ordem");
  const mk = (idTipo, tipo, rodadas) => ({ titulo: tipo, emoji: "🎲", modo: "jogos", solo: true, partes: [{ nome: "Jogo", jogo: { tipo, idTipo, comoJogar: "x", rodadas, itens: [] } }] });
  const qd = pedir({ acao: "criar", programa: mk("quem_disse", "Quem disse isso?", [{ pergunta: "“Eis-me aqui! Envia-me.” Dica 1: Escolha entre: Isaías; Jeremias.", resposta: "Isaías, em Isaías 6:8" }]) });
  const pq = pedir({ acao: "entrar", sessao: qd.data.sessao, chave: qd.data.chave }).data.participanteId;
  assert.equal(pedir({ acao: "responder", sessao: qd.data.sessao, participanteId: pq, parte: 0, rodada: 0, texto: "isaías" }).data.estado.reveladas[0][0].startsWith("Isaías"), true);
  const ab = pedir({ acao: "criar", programa: mk("abreviacoes", "Abreviações", [{ pergunta: "O que significa a sigla “Gên.”?", resposta: "Gênesis" }]) });
  const pa = pedir({ acao: "entrar", sessao: ab.data.sessao, chave: ab.data.chave }).data.participanteId;
  assert.equal(pedir({ acao: "responder", sessao: ab.data.sessao, participanteId: pa, parte: 0, rodada: 0, texto: "genesis" }).data.estado.reveladas[0][0], "Gênesis");
});

teste("6.16.53: restaurar devolve as rodadas jogadas respondidas (respostas daqui de dentro, pontos no limite); só o Reiniciar as libera", () => {
  const p = criarPartida();
  assert.equal(pedir({ acao: "restaurar", sessao: p.sessao, rodadas: { 0: { 0: { pts: 1 } } } }).status, 403, "sem a chave");
  const r = pedir({ acao: "restaurar", sessao: p.sessao, chave: p.chave, nome: "Jogador", rodadas: { 0: { 0: { pts: 50, dicas: 2 }, 1: { ninguem: true }, 9: { pts: 1 } } } });
  assert.ok(r.ok);
  igual(r.data.estado.acertos[0][0], { nome: "Jogador", pts: 4 }, "6.16.57: no máximo total de dicas + 1 (acertou sem dica)");
  assert.equal(r.data.estado.reveladas[0][0], "Davi");
  assert.equal(r.data.estado.referenciasReveladas[0][0], "1 Samuel 17:50");
  assert.equal(r.data.estado.dicas[0][0], 2);
  igual(r.data.estado.acertos[0][1], { nome: "", pts: 0, ninguem: true });
  assert.equal(r.data.estado.reveladas[0][1], "Noé");
  assert.equal(r.data.estado.reveladas[0][9], undefined);
  const ordem = [{ data: "1 AEC", evento: "A" }, { data: "2 AEC", evento: "B" }];
  const c = pedir({ acao: "criar", programa: { titulo: "O", emoji: "🕰️", modo: "jogos", solo: true, partes: [{ nome: "J", jogo: { tipo: "Ordem e data", idTipo: "ordem_data", comoJogar: "x", rodadas: [], itens: [], tabelas: [{ itens: ["B", "A"], ordem }] } }] } });
  const pid = pedir({ acao: "entrar", sessao: c.data.sessao, chave: c.data.chave }).data.participanteId;
  const ro = pedir({ acao: "restaurar", sessao: c.data.sessao, chave: c.data.chave, rodadas: { 0: { 0: { pts: 9 } } } });
  igual(ro.data.estado.ordensReveladas[0][0], ordem);
  assert.equal(ro.data.estado.acertos[0][0].pts, 2);
  assert.equal(pedir({ acao: "enviar-ordem", sessao: c.data.sessao, participanteId: pid, parte: 0, rodada: 0, ordem: ["A", "B"] }).status, 409, "a rodada restaurada não é jogada de novo");
  const rei = pedir({ acao: "reiniciar", sessao: c.data.sessao, chave: c.data.chave, parte: 0, rodada: 0 });
  // 6.16.57: Verdadeiro ou falso acertado vale 2 pontos e volta com 2 (não com 1)
  const vf = pedir({ acao: "criar", programa: { titulo: "V", emoji: "🎲", modo: "jogos", solo: true, partes: [{ nome: "J", jogo: { tipo: "Verdadeiro ou falso", idTipo: "verdadeiro_falso", comoJogar: "x", itens: [], rodadas: [{ pergunta: "Noé fez a arca.", resposta: "Verdadeiro." }] } }] } });
  const pv = pedir({ acao: "entrar", sessao: vf.data.sessao, chave: vf.data.chave }).data.participanteId;
  const jogado = pedir({ acao: "responder", sessao: vf.data.sessao, participanteId: pv, parte: 0, rodada: 0, texto: "verdadeiro" }).data.estado.acertos[0][0].pts;
  const vf2 = pedir({ acao: "criar", programa: { titulo: "V", emoji: "🎲", modo: "jogos", solo: true, partes: [{ nome: "J", jogo: { tipo: "Verdadeiro ou falso", idTipo: "verdadeiro_falso", comoJogar: "x", itens: [], rodadas: [{ pergunta: "Noé fez a arca.", resposta: "Verdadeiro." }] } }] } });
  assert.equal(pedir({ acao: "restaurar", sessao: vf2.data.sessao, chave: vf2.data.chave, rodadas: { 0: { 0: { pts: jogado } } } }).data.estado.acertos[0][0].pts, jogado);
  assert.equal((rei.data.estado.reveladas[0] || {})[0], undefined, "o Reiniciar libera");
});

teste("6.16.27: jogo antigo (sem idTipo) tem as regras do tipo, sem resposta salva pede internet e Jogar novamente libera quem espiou", () => {
  const mk = (jogo) => ({ titulo: "J", emoji: "🎲", modo: "jogos", solo: true, partes: [{ nome: "Jogo", jogo: { comoJogar: "x", itens: [], ...jogo } }] });
  const entrar = (prog) => { const c = pedir({ acao: "criar", programa: prog }); const base = { sessao: c.data.sessao, chave: c.data.chave }; return { ...base, e: pedir({ acao: "entrar", ...base }).data }; };
  const ordem = entrar(mk({ tipo: "Ordem e data dos acontecimentos", tabelas: [{ itens: ["B", "A"], ordem: [{ data: "1", evento: "A" }, { data: "2", evento: "B" }] }], rodadas: [] }));
  assert.equal(ordem.e.programa.partes[0].jogo.rodadas.length, 1, "Ordem antiga abre com a rodada");
  const vf = entrar(mk({ tipo: "Verdadeiro ou falso", rodadas: [{ pergunta: "Noé fez a arca.", resposta: "Verdadeiro." }] }));
  const r = pedir({ acao: "responder", sessao: vf.sessao, participanteId: vf.e.participanteId, parte: 0, rodada: 0, texto: "falso" });
  assert.equal(r.data.estado.reveladas[0][0], "Verdadeiro.", "V ou F antigo: errou, revela");
  assert.equal(L.disponivelOffline({ tipo: "Abreviações", rodadas: [{ pergunta: "Sigla X", resposta: "" }] }), false, "sem resposta salva");
  assert.equal(L.disponivelOffline({ tipo: "Outro jogo", rodadas: [{ pergunta: "x", resposta: "y" }] }), false);
  const p = criarPartida();
  pedir({ acao: "espiar", sessao: p.sessao, chave: p.chave, participanteId: p.pid, parte: 0, rodada: 0 });
  assert.equal(pedir({ acao: "responder", sessao: p.sessao, participanteId: p.pid, parte: 0, rodada: 0, texto: "Davi" }).status, 403);
  pedir({ acao: "reiniciar", sessao: p.sessao, chave: p.chave, parte: 0, rodada: "tudo" });
  assert.equal(pedir({ acao: "responder", sessao: p.sessao, participanteId: p.pid, parte: 0, rodada: 0, texto: "Davi" }).ok, true);
});

teste("6.16.66: Enigmas: abre sem dica valendo 4, cada dica tira 1, basta o nome da coisa e a explicação vem na resposta", () => {
  const rod = { pergunta: "Enigma: “Não tenho raiz. O que sou eu?” Dica 1: a. Dica 2: b. Dica 3: c.", resposta: "A vara de Arão", referencia: "Números 17:8 ¦ L ¦ “Não tenho raiz” → x ¦  ¦  ¦  ¦  ¦ enigma" };
  const c = pedir({ acao: "criar", programa: { titulo: "E", emoji: "🧩", modo: "jogos", solo: true, partes: [{ nome: "J", jogo: { tipo: "Enigmas bíblicos (frases com sentido escondido)", comoJogar: "x", itens: [], rodadas: [rod, rod, rod] } }] } }).data;
  const e = pedir({ acao: "entrar", ...c }).data;
  assert.equal(e.programa.partes[0].jogo.idTipo, "enigmas");
  igual(e.estado.dicas, {});
  const resp = (rodada, texto) => pedir({ acao: "responder", sessao: c.sessao, participanteId: e.participanteId, parte: 0, rodada, texto }).data.estado;
  const r0 = resp(0, "a vara");
  assert.equal(r0.acertos[0][0].pts, 4);
  assert.match(r0.referenciasReveladas[0][0], /enigma$/);
  pedir({ acao: "dica", ...c, parte: 0, rodada: 1 });
  resp(1, "Moisés");
  assert.equal(resp(1, "vara de arao").acertos[0][1].pts, 2, "1 dica e 1 erro");
  assert.equal(pedir({ acao: "pontuar", ...c, parte: 0, rodada: 2, nome: "Ana" }).data.estado.acertos[0][2].pts, 4, "pontuar sem dica");
  igual(pedir({ acao: "reiniciar", ...c, parte: 0, rodada: "tudo" }).data.estado.dicas, {});
});

teste("6.16.69: Enigmas: com 5 dicas vale 6, e no acontecimento basta o que ele tem de próprio", () => {
  const rod = { pergunta: "Enigma: “Porta de água, chave de madeira, caçador virou caça. Que acontecimento é?” Dica 1: a. Dica 2: b. Dica 3: c. Dica 4: d. Dica 5: e.", resposta: "A travessia do Mar Vermelho", referencia: "Êxodo 14:21 ¦ L ¦ “Porta de água” → x ¦  ¦  ¦  ¦  ¦ enigma" };
  const c = pedir({ acao: "criar", programa: { titulo: "E", emoji: "🧩", modo: "jogos", solo: true, partes: [{ nome: "J", jogo: { tipo: "Enigmas bíblicos (frases com sentido escondido)", comoJogar: "x", itens: [], rodadas: [rod, rod] } }] } }).data;
  const e = pedir({ acao: "entrar", ...c }).data;
  const resp = (rodada, texto) => pedir({ acao: "responder", sessao: c.sessao, participanteId: e.participanteId, parte: 0, rodada, texto }).data.estado;
  assert.equal(resp(0, "o mar vermelho").acertos[0][0].pts, 6);
  pedir({ acao: "dica", ...c, parte: 0, rodada: 1 });
  assert.equal(resp(1, "a passagem pelo Mar Vermelho").acertos[0][1].pts, 5);
});

teste("6.16.74: Enigmas: os nomes da lista aprovada valem como resposta, aqui e no servidor", () => {
  const mapa = (arq) => Object.fromEntries([...readFileSync(new URL(arq, import.meta.url), "utf8").split("const OUTROS_JEITOS_DO_ENIGMA = {")[1].split("};")[0].matchAll(/["']([^"'\n]+)["']: ["']([^"'\n]+)["']/g)].map((m) => [m[1], m[2]]));
  igual(mapa("../jogo-local.js"), mapa("../api/_familiaGeracao.mjs"));
  assert.equal(Object.keys(mapa("../jogo-local.js")).length, 11);
  const aceita = (resposta, texto) => {
    const rod = { pergunta: "Enigma: “X. O que é?” Dica 1: a. Dica 2: b. Dica 3: c. Dica 4: d. Dica 5: e.", resposta, referencia: "Gênesis 1:1" };
    const c = pedir({ acao: "criar", programa: { titulo: "E", emoji: "🧩", modo: "jogos", solo: true, partes: [{ nome: "J", jogo: { tipo: "Enigmas bíblicos (frases com sentido escondido)", comoJogar: "x", itens: [], rodadas: [rod] } }] } }).data;
    const e = pedir({ acao: "entrar", ...c }).data;
    const estado = pedir({ acao: "responder", sessao: c.sessao, participanteId: e.participanteId, parte: 0, rodada: 0, texto }).data.estado;
    const aqui = Boolean(((estado.acertos || {})[0] || {})[0]);
    assert.equal(respostaConfere(texto, resposta, "enigmas"), aqui, `servidor e aparelho iguais: ${texto}`);
    return aqui;
  };
  const tabela = [
    ["O sol parado", "O dia em que o sol parou", "A lua"], ["O machado emprestado", "O machado que flutuou", "O machado de João Batista"],
    ["A menina cativa", "A menina que servia a esposa de Naamã", "A esposa de Naamã"], ["A víbora de Malta", "A víbora que mordeu Paulo", "O apóstolo Paulo"],
    ["A insônia de Assuero", "A noite em que Assuero perdeu o sono", "O rei Assuero"], ["A figueira sem fruto", "A figueira que secou", "A videira seca"],
    ["O cabaceiro de Jonas", "A planta que deu sombra a Jonas", "O peixe de Jonas"], ["A sombra da escadaria de Acaz", "A sombra que voltou dez degraus", "O rei Acaz"],
    ["A pasta de figos de Ezequias", "Os figos que curaram Ezequias", "Dois cestos de figos"], ["O rolo de Jeremias", "O rolo que Jeoiaquim queimou", "O rei Jeoiaquim"],
    ["As pragas do Egito", "As dez pragas", "Os dez mandamentos"]
  ];
  for (const [resposta, certa, errada] of tabela) {
    assert.equal(aceita(resposta, certa), true, certa);
    assert.equal(aceita(resposta, errada), false, errada);
  }
  assert.equal(aceita("A pasta de figos de Ezequias", "os figos"), true);
});

teste("o que depende de internet responde com um aviso claro", () => {
  const { sessao, chave } = criarPartida();
  const r = pedir({ acao: "novo-jogo", sessao, chave });
  assert.equal(r.ok, false);
  assert.match(r.erro, /internet/);
});

console.log(`\n${n} de ${n} testes passaram.`);
