// Testes da senha master (6.14.72): vale por todos os códigos só no aparelho do usuário, nunca como senha de administrador. Usa uma pasta
// temporária (nada real).
//   node ferramentas/testar-senha-master.mjs
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

process.env.HOSPEDAGEM = "local";
process.env.DADOS_DIR = await mkdtemp(join(tmpdir(), "master-"));
process.env.ACESSO_SITE_DIR = process.env.DADOS_DIR;
process.env.ESTATISTICAS_DIR = process.env.DADOS_DIR;
process.env.CODIGO_ADMIN = "admin-de-teste";
process.env.CODIGO_ESTUDO = "estudo-de-teste";

const acesso = await import("../api/_acessoSite.mjs");
const { exigirAcesso, NIVEIS } = await import("../api/_acesso.mjs");
const config = (await import("../api/config.mjs")).default;
const admin = "admin-de-teste";
const ID = "11111111-2222-4333-8444-555555555555";
const OUTRO = "99999999-2222-4333-8444-555555555555";

let ok = 0;
let pedidos = 0; // um endereço por pedido: o bloqueio por tentativas erradas não entra neste teste
const passo = (t) => { ok++; console.log("✔ " + t); };

function resposta() {
  const r = { codigo: 200, corpo: null, cabecalhos: {} };
  r.status = (c) => { r.codigo = c; return r; };
  r.json = (d) => { r.corpo = d; return r; };
  r.setHeader = (n, v) => { r.cabecalhos[n] = v; };
  r.end = () => r;
  return r;
}
async function pedir(body) {
  const res = resposta();
  await config({ method: "POST", body, headers: { origin: "http://localhost:8091", "x-forwarded-for": "10.0.0." + ++pedidos }, socket: {}, query: {} }, res);
  return res;
}
async function cadastrar(id, nome) {
  const r = await acesso.pedirAcessoSite({ aparelhoId: id, nome, sobrenome: "Teste", telefone: "(11) 91111-2222", mesNascimento: 5, anoNascimento: 1985, cidade: "Goiânia", estado: "GO" });
  assert.ok(r.ok, JSON.stringify(r));
  assert.ok((await acesso.decidirPedidoSite({ id: r.id, aprovar: true, codigoAdmin: admin })).ok);
}
const doAdmin = async (id = ID) => (await acesso.lerAcessoSiteAdmin()).aprovados.find((a) => a.aparelhoIdCompleto === id);
const recursos = acesso.RECURSOS_CODIGO.map((r) => r.id);

try {
  await cadastrar(ID, "Ana");
  await cadastrar(OUTRO, "Bia");

  assert.equal((await doAdmin()).master, null); passo("ninguém começa com senha master");
  let r = await pedir({ acao: "acesso-site-gerar-master", codigo: "errada", aparelhoId: ID });
  assert.equal(r.codigo, 403);
  assert.match(r.corpo.erro, /administrador/); passo("só o administrador gera");
  r = await pedir({ acao: "acesso-site-gerar-master", codigo: admin, aparelhoId: ID });
  assert.equal(r.codigo, 200, JSON.stringify(r.corpo));
  const senha = (await doAdmin()).master.codigo;
  assert.match(senha, /^NS-MASTER-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal((await doAdmin(OUTRO)).master, null); passo("a senha é de um usuário só");

  await acesso.prepararCodigosPessoais();
  for (const rec of recursos) assert.ok(acesso.recursoCodigoValido(rec, senha, ID), rec);
  passo("vale por todos os códigos: " + recursos.join(", "));
  assert.ok(acesso.recursoCodigoValido("pesquisa", senha.toLowerCase(), ID)); passo("não diferencia maiúsculas");
  for (const rec of recursos) assert.ok(!acesso.recursoCodigoValido(rec, senha, OUTRO), rec);
  assert.ok(!acesso.recursoCodigoValido("pesquisa", senha, "")); passo("não vale em outro aparelho nem sem aparelho");

  for (const [tarefa, nivel] of Object.entries(NIVEIS)) {
    if (nivel === "publico") continue;
    const res = resposta();
    const passou = exigirAcesso(res, { tarefa, aparelhoId: ID, codigo: senha, codigoDirigente: senha, codigoS34: senha, codigoResumo: senha });
    assert.ok(passou, tarefa + " " + JSON.stringify(res.corpo));
  }
  passo("passa em todas as tarefas da IA que pedem código");

  for (const acao of ["codigo-conferir", "dirigente-conferir", "leitura-conferir", "texto-conferir", "resumo-conferir", "s34-conferir", "master-conferir"]) {
    assert.equal((await pedir({ acao, codigo: senha, aparelhoId: ID })).codigo, 200, acao);
  }
  passo("é aceita na conferência de cada campo");

  assert.equal((await pedir({ acao: "admin-entrar", codigo: senha, aparelhoId: ID })).codigo, 403);
  assert.equal((await pedir({ acao: "acesso-site-gerar-master", codigo: senha, aparelhoId: OUTRO })).codigo, 403);
  assert.ok((await acesso.decidirPedidoSite({ id: "x", aprovar: true, codigoAdmin: senha })).erro);
  passo("não é senha de administrador");

  assert.equal((await pedir({ acao: "acesso-site-gerar-codigo", codigo: admin, aparelhoId: ID, recurso: "leitura" })).codigo, 200);
  const pessoal = (await doAdmin()).codigos.leitura.codigo;
  const publico = await acesso.estadoAcessoSite({ aparelhoId: ID });
  assert.ok(!JSON.stringify(publico).includes(senha));
  const dados = { aparelhoId: ID, nome: "Ana", sobrenome: "Nova", telefone: "(11) 91111-2222", mesNascimento: 5, anoNascimento: 1985, cidade: "Goiânia", estado: "GO" };
  const repetido = await acesso.pedirAcessoSite(dados);
  const atualizado = await acesso.atualizarCadastroSite(dados);
  assert.ok(atualizado.ok);
  assert.ok(!JSON.stringify([repetido, atualizado]).includes(senha)); passo("nunca vai nas respostas ao aparelho");
  assert.ok(!JSON.stringify([publico, repetido, atualizado]).includes(pessoal));
  assert.ok(repetido.jaAprovado && !("codigos" in repetido.cadastro) && !("codigos" in atualizado.cadastro));
  passo("os códigos personalizados também não vão ao aparelho");
  assert.equal((await doAdmin()).codigos.leitura.codigo, pessoal);
  assert.equal((await doAdmin()).master.codigo, senha); passo("atualizar o cadastro não apaga a senha nem os códigos");

  await pedir({ acao: "acesso-site-gerar-master", codigo: admin, aparelhoId: ID });
  const nova = (await doAdmin()).master.codigo;
  await acesso.prepararCodigosPessoais();
  assert.notEqual(nova, senha);
  assert.ok(!acesso.recursoCodigoValido("pesquisa", senha, ID) && acesso.recursoCodigoValido("pesquisa", nova, ID));
  passo("gerar outra invalida a anterior");

  assert.equal((await pedir({ acao: "acesso-site-expirar-master", codigo: admin, aparelhoId: ID })).codigo, 200);
  assert.equal((await doAdmin()).master.ativo, false);
  assert.ok(!acesso.recursoCodigoValido("pesquisa", nova, ID));
  assert.equal((await pedir({ acao: "master-conferir", codigo: nova, aparelhoId: ID })).codigo, 403);
  passo("expirada, deixa de valer");

  // 6.15.76: a senha master estudo vale por tudo menos o S-34.
  await pedir({ acao: "acesso-site-gerar-master", codigo: admin, aparelhoId: ID });
  const geral = (await doAdmin()).master.codigo;
  r = await pedir({ acao: "acesso-site-gerar-master", codigo: admin, aparelhoId: ID, tipo: "estudo" });
  assert.equal(r.codigo, 200, JSON.stringify(r.corpo));
  const estudo = (await doAdmin()).masterEstudo.codigo;
  assert.match(estudo, /^NS-ESTUDO-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal((await doAdmin()).master.codigo, geral);
  assert.equal((await doAdmin(OUTRO)).masterEstudo, null); passo("gerar a de estudo não mexe na geral");
  await acesso.prepararCodigosPessoais();
  for (const rec of recursos) assert.equal(acesso.recursoCodigoValido(rec, estudo, ID), rec !== "s34", rec);
  for (const rec of recursos) assert.ok(!acesso.recursoCodigoValido(rec, estudo, OUTRO), rec);
  for (const rec of recursos) assert.ok(acesso.recursoCodigoValido(rec, geral, ID), rec);
  passo("a de estudo vale por todos os códigos menos o S-34, só no aparelho; a geral continua valendo por todos");

  process.env.CODIGO_S34 = "s34-de-teste";
  for (const [tarefa, nivel] of Object.entries(NIVEIS)) {
    if (nivel === "publico") continue;
    const res = resposta();
    const passou = exigirAcesso(res, { tarefa, aparelhoId: ID, codigo: estudo, codigoDirigente: estudo, codigoS34: estudo, codigoResumo: estudo });
    assert.equal(passou, nivel !== "s34", tarefa + " " + JSON.stringify(res.corpo));
    if (nivel === "s34") assert.match(res.corpo.erro, /^Código do S-34 inválido/);
  }
  assert.ok(exigirAcesso(resposta(), { tarefa: "publico", aparelhoId: ID, codigoDirigente: estudo, codigoS34: "s34-de-teste" }));
  passo("com a de estudo, o S-34 só passa informando o código do S-34");

  for (const acao of ["codigo-conferir", "dirigente-conferir", "leitura-conferir", "texto-conferir", "resumo-conferir"]) {
    assert.equal((await pedir({ acao, codigo: estudo, aparelhoId: ID })).codigo, 200, acao);
  }
  assert.equal((await pedir({ acao: "s34-conferir", codigo: estudo, aparelhoId: ID })).codigo, 403);
  assert.equal((await pedir({ acao: "master-conferir", tipo: "estudo", codigo: estudo, aparelhoId: ID })).codigo, 200);
  assert.equal((await pedir({ acao: "master-conferir", tipo: "geral", codigo: geral, aparelhoId: ID })).codigo, 200);
  r = await pedir({ acao: "master-conferir", tipo: "geral", codigo: estudo, aparelhoId: ID });
  assert.equal(r.codigo, 403);
  assert.match(r.corpo.erro, /campo Senha master estudo/);
  r = await pedir({ acao: "master-conferir", tipo: "estudo", codigo: geral, aparelhoId: ID });
  assert.equal(r.codigo, 403);
  assert.match(r.corpo.erro, /campo Senha master geral/);
  assert.equal((await pedir({ acao: "admin-entrar", codigo: estudo, aparelhoId: ID })).codigo, 403);
  passo("cada campo aceita só a sua senha; a de estudo não é senha de administrador");

  const depois = await acesso.atualizarCadastroSite(dados);
  assert.ok(depois.ok && !JSON.stringify([depois, await acesso.estadoAcessoSite({ aparelhoId: ID })]).includes(estudo));
  assert.equal((await doAdmin()).masterEstudo.codigo, estudo);
  assert.equal((await doAdmin()).master.codigo, geral); passo("atualizar o cadastro guarda as duas, sem mandá-las ao aparelho");

  assert.equal((await pedir({ acao: "acesso-site-expirar-master", codigo: admin, aparelhoId: ID, tipo: "estudo" })).codigo, 200);
  await acesso.prepararCodigosPessoais();
  assert.ok(!acesso.recursoCodigoValido("pesquisa", estudo, ID) && acesso.recursoCodigoValido("pesquisa", geral, ID));
  assert.equal((await doAdmin()).masterEstudo.ativo, false);
  assert.equal((await doAdmin()).master.ativo, true); passo("expirar a de estudo não mexe na geral");

  // 6.15.77: o código de demonstração (revisores das lojas) entrega a senha master estudo, nunca o S-34.
  const DEMO = "77777777-2222-4333-8444-555555555555";
  const demo = (await acesso.criarCodigoDemo({ dias: 5, aparelhos: 2, credito: "5", codigoAdmin: admin })).demo;
  const entrada = await acesso.pedirAcessoSite({ ...dados, aparelhoId: DEMO, codigoDemo: demo.codigo });
  assert.ok(entrada.ok && entrada.demo, JSON.stringify(entrada));
  assert.match(entrada.master, /^NS-ESTUDO-/);
  assert.equal(entrada.masterTipo, "estudo");
  assert.equal((await doAdmin(DEMO)).master, null);
  assert.equal((await doAdmin(DEMO)).masterEstudo.validoAte, demo.validoAte);
  await acesso.prepararCodigosPessoais();
  for (const rec of recursos) assert.equal(acesso.recursoCodigoValido(rec, entrada.master, DEMO), rec !== "s34", rec);
  assert.equal((await pedir({ acao: "s34-conferir", codigo: entrada.master, aparelhoId: DEMO })).codigo, 403);
  assert.equal((await pedir({ acao: "master-conferir", tipo: "estudo", codigo: entrada.master, aparelhoId: DEMO })).codigo, 200);
  passo("o código de demonstração libera tudo menos o S-34");

  // Senha de demonstração antiga (gravada como geral, com prazo): também não libera o S-34.
  const arquivo = join(process.env.DADOS_DIR, "acesso-site.json");
  const gravado = JSON.parse(await readFile(arquivo, "utf8"));
  gravado.aprovados[DEMO].master = { codigo: "NS-MASTER-ANTI-GADE-MOAA", ativo: true, criadoEm: "", expiradoEm: "", validoAte: demo.validoAte };
  await writeFile(arquivo, JSON.stringify(gravado));
  await acesso.lerAcessoSiteAdmin(); // relê o cadastro e refaz o cache das senhas
  for (const rec of recursos) assert.equal(acesso.recursoCodigoValido(rec, "NS-MASTER-ANTI-GADE-MOAA", DEMO), rec !== "s34", rec);
  passo("a senha de demonstração gerada antes como geral também não libera o S-34");

  assert.ok((await acesso.cancelarCodigoDemo({ codigoAdmin: admin })).ok);
  await acesso.prepararCodigosPessoais();
  for (const senhaDemo of [entrada.master, "NS-MASTER-ANTI-GADE-MOAA"]) assert.ok(!acesso.recursoCodigoValido("pesquisa", senhaDemo, DEMO));
  passo("cancelado o código, as senhas de demonstração deixam de valer");

  console.log(`\n${ok} testes passaram.`);
} finally {
  await rm(process.env.DADOS_DIR, { recursive: true, force: true });
}
