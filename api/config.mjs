// Configurações editáveis pelo administrador: prompts da IA (tom e regras) e modelos padrão do app.
// Tudo o que muda dados exige o CODIGO_ADMIN, conferido aqui no servidor. A leitura dos modelos padrão é pública.
import { codigoDoDirigente, erro, origemPermitida, textosIguais } from "./_comum.mjs";
import { diagnosticar, escritaDisponivel, leituraDisponivel, lerItem, gravarItem } from "./_armazem.mjs";
import { inventarioDasFontes } from "./_fontes.mjs";
import { CATEGORIAS, LIMITES, PARTES, aplicarLimites, categoriaDaParte, limitesPublicos, travadosDe, validarAlteracoes, validarLimites } from "./_prompts.mjs";
import { esquecerCache, gravarAlteracoes, gravarLimites, lerAlteracoes, lerAnterior, lerLimites } from "./_promptsArmazenados.mjs";
import { configPublicaVoz, gravarConfigVoz, lerConfigVoz, opcoesVoz } from "./_vozConfig.mjs";
import { camposIncompativeis, gravarConfigIa, lerConfigIa, lerCustoIa, opcoesIa, PROVEDORES_IA, validarConfigIa, VERTEX_INATIVO } from "./_iaConfig.mjs";
import { lerCustoGcp } from "./_custoGcp.mjs";
import { modelosDisponiveis, testarIa } from "./_clienteIa.mjs";
import { descreverContas, gravarContaEscolhida } from "./_googleToken.mjs";
import { acrescentarLicao, alterarLicao, analisarCorrecao, apagarLicao, apagarTudo, ligarMemoria, lerMemoria, memoriaConfigurada } from "./_memoria.mjs";
import { estatisticasConfiguradas, registrarPing, resumoEstatisticas } from "./_estatisticas.mjs";
import { consumoDoUsuario, custosDeReferencia, gravarConfigFaturamento, lerConfigFaturamento, opcoesFaturamento } from "./_faturamento.mjs";
import {
  acessoSiteConfigurado,
  atualizarCadastroSite,
  contarPedidosPendentes,
  creditarUsuario,
  definirCreditoBoasVindas,
  decidirPedidoSite,
  definirRestricaoSite,
  estadoAcessoSite,
  expirarCodigoUsuario,
  expirarMasterUsuario,
  gerarMasterUsuario,
  tipoDaSenhaMaster,
  extratoDoUsuario,
  recibosDoUsuario,
  definirCreditoEmergencia,
  gerarCodigoUsuario,
  lerAcessoSiteAdmin,
  pedirAcessoSite,
  prepararCodigosPessoais,
  recursoCodigoValido,
  revogarAcessoSite,
  criarCodigoDemo,
  cancelarCodigoDemo,
  excluirCadastroProprio,
} from "./_acessoSite.mjs";
import { apagarAparelhoEstatisticas } from "./_estatisticas.mjs";
import { apagarTodasTranscricoes, transcricoesConfiguradas } from "./_transcricoes.mjs";
import { apagarEsboco, gravarEsbocos, gravarTemas, lerIndice, lerTemas, s34Configurado, temasDoTexto } from "./_s34.mjs";

const CHAVE_PADRAO = "padrao_modelos";
// Anotação do administrador (ex.: o código de pesquisa, para não esquecer). Só é lida e gravada com o
// CODIGO_ADMIN; não vale como senha de nada: o código que funciona de verdade é o da variável CODIGO_ESTUDO na Vercel.
const CHAVE_ANOTACAO = "anotacao_admin";
const CHAVE_ANOTACAO_DIRIGENTE = "anotacao_dirigente"; // a mesma ideia, para o código do dirigente (variável CODIGO_DIRIGENTE)
const CHAVE_ANOTACAO_LEITURA = "anotacao_leitura"; // e para o código de leitura (variável CODIGO_LEITURA)
const CHAVE_ANOTACAO_TEXTO = "anotacao_texto"; // e para o código de texto (variável CODIGO_TEXTO)
const CHAVE_ANOTACAO_S34 = "anotacao_s34"; // e para o código do S-34 (variável CODIGO_S34)
const CHAVE_ANOTACAO_RESUMO = "anotacao_resumo"; // e para o código de resumo (variável CODIGO_RESUMO)
const MAX_CHARS_ANOTACAO = 500;
// Texto do convite para o app (página Sobre): o administrador o escreve e ele vale para todos; vazio = vale o texto original do app.
const CHAVE_CONVITE = "convite_texto";
const MAX_CHARS_CONVITE = 1500;
// Tipos de áudio do "Áudio em texto" que o administrador publica para todos.
const CHAVE_TIPOS_AUDIO = "audio_tipos_todos";
// Limites do Áudio em texto: duração máxima, em minutos, do arquivo escolhido na pasta do aparelho e da gravação feita ao vivo no app, e quantos arquivos cabem na lista.
const CHAVE_AUDIO_LIMITES = "audio_limites";
const AUDIO_LIMITES_PADRAO = { arquivoMin: 90, gravacaoMin: 30, maxArquivos: 5, pedacoMin: 10 };
const AUDIO_LIMITE_MIN = 5;
const AUDIO_LIMITE_MAX = 180;

function limitesAudioLimpos(valor) {
  const v = valor && typeof valor === "object" && !Array.isArray(valor) ? valor : {};
  const numero = (x, padrao) => {
    const n = Math.round(Number(x));
    return Number.isFinite(n) ? Math.max(AUDIO_LIMITE_MIN, Math.min(AUDIO_LIMITE_MAX, n)) : padrao;
  };
  const quantidade = (x, padrao) => {
    const n = Math.round(Number(x));
    return Number.isFinite(n) ? Math.max(1, Math.min(20, n)) : padrao;
  };
  return {
    arquivoMin: numero(v.arquivoMin, AUDIO_LIMITES_PADRAO.arquivoMin),
    gravacaoMin: numero(v.gravacaoMin, AUDIO_LIMITES_PADRAO.gravacaoMin),
    maxArquivos: quantidade(v.maxArquivos, AUDIO_LIMITES_PADRAO.maxArquivos),
    // A gravação ao vivo é salva em pedaços deste tamanho (de 1 a 60 minutos); a soma dos pedaços vale o limite da gravação.
    pedacoMin: Math.max(1, Math.min(60, Math.round(Number(v.pedacoMin)) || AUDIO_LIMITES_PADRAO.pedacoMin)),
  };
}
const MAX_TIPOS_AUDIO = 30;
const MAX_BYTES_PADRAO = 200_000;
const MAX_MODELOS_PADRAO = 500;

// Tentativas erradas do código de administrador, por IP (em memória, por instância).
const erros = new Map();
const MAX_ERROS_POR_HORA = 10;

function bloqueado(ip) {
  const agora = Date.now();
  const lista = (erros.get(ip) || []).filter((t) => agora - t < 60 * 60 * 1000);
  erros.set(ip, lista);
  return lista.length >= MAX_ERROS_POR_HORA;
}

function registrarErro(ip) {
  const lista = erros.get(ip) || [];
  lista.push(Date.now());
  erros.set(ip, lista);
  if (erros.size > 5000) erros.clear();
}

function descreverArmazenamento() {
  return { leitura: leituraDisponivel(), escrita: escritaDisponivel() };
}

async function estadoDosPrompts() {
  const alteracoes = await lerAlteracoes();
  const anterior = await lerAnterior();
  const limites = aplicarLimites(await lerLimites());
  return {
    limites: LIMITES.map((l) => ({
      id: l.id,
      titulo: l.titulo,
      descricao: l.descricao,
      padrao: l.padrao,
      min: l.min,
      max: l.max,
      valor: limites[l.id],
    })),
    categorias: CATEGORIAS.map((cat) => ({ id: cat.id, emoji: cat.emoji, titulo: cat.titulo, cor: cat.cor, descricao: cat.descricao, partes: cat.partes })),
    partes: PARTES.map((p) => ({
      id: p.id,
      categoria: categoriaDaParte(p.id),
      titulo: p.titulo,
      descricao: p.descricao,
      padrao: p.padrao,
      valor: typeof alteracoes[p.id] === "string" ? alteracoes[p.id] : p.padrao,
      // Só diz se o texto salvo é diferente do original do app (habilita "Voltar ao texto original"); a tela não mostra mais
      // aviso de "personalizado": o que foi salvo para todos é o padrão oficial.
      personalizado: typeof alteracoes[p.id] === "string" && alteracoes[p.id] !== p.padrao,
    })),
    travados: travadosDe(limites).map((t) => ({ id: t.id, titulo: t.titulo, texto: t.texto })),
    armazenamento: descreverArmazenamento(),
    temAnterior: Object.keys(anterior).length > 0,
    anotacao: await lerAnotacao(),
    anotacaoDirigente: await lerAnotacao(CHAVE_ANOTACAO_DIRIGENTE),
    anotacaoLeitura: await lerAnotacao(CHAVE_ANOTACAO_LEITURA),
    anotacaoTexto: await lerAnotacao(CHAVE_ANOTACAO_TEXTO),
    anotacaoS34: await lerAnotacao(CHAVE_ANOTACAO_S34),
    anotacaoResumo: await lerAnotacao(CHAVE_ANOTACAO_RESUMO),
  };
}

async function lerAnotacao(chave = CHAVE_ANOTACAO) {
  const valor = await lerItem(chave);
  return typeof valor === "string" ? valor : "";
}

// Só guarda o que difere do padrão.
function soDiferencas(valores) {
  const resultado = {};
  for (const p of PARTES) {
    if (typeof valores[p.id] === "string" && valores[p.id].trim() !== p.padrao.trim()) resultado[p.id] = valores[p.id];
  }
  return resultado;
}

// Esboços de discursos públicos (S-34): o que está importado e a lista de temas.
async function estadoS34() {
  return { configurado: s34Configurado(), indice: await lerIndice(), temas: await lerTemas() };
}

function exigirS34(res) {
  if (s34Configurado()) return true;
  erro(res, 503, "O armazenamento privado (Blob) ainda não está configurado no servidor para os esboços S-34.");
  return false;
}

function exigirEscrita(res) {
  if (escritaDisponivel()) return true;
  erro(res, 503, "O armazenamento (Global Config) ainda não está configurado no servidor para gravar alterações.");
  return false;
}

function padraoValido(dados) {
  if (!dados || typeof dados !== "object" || Array.isArray(dados)) return "JSON inválido.";
  if (!Array.isArray(dados.templates)) return "O JSON precisa ter a lista de modelos (templates).";
  if (dados.templates.length > MAX_MODELOS_PADRAO) return "Modelos demais no JSON.";
  if (dados.preferencias !== undefined && (!dados.preferencias || typeof dados.preferencias !== "object" || Array.isArray(dados.preferencias))) return "Opções do app inválidas no JSON.";
  if (Buffer.byteLength(JSON.stringify(dados), "utf8") > MAX_BYTES_PADRAO) return "JSON grande demais para publicar como padrão.";
  return null;
}

function tiposAudioLimpos(lista) {
  if (!Array.isArray(lista) || lista.length > MAX_TIPOS_AUDIO) return null;
  const vistos = new Set();
  const saida = [];
  for (const t of lista) {
    if (!t || typeof t !== "object") return null;
    const id = typeof t.id === "string" ? t.id.trim().slice(0, 40) : "";
    const nome = typeof t.nome === "string" ? t.nome.trim().slice(0, 120) : "";
    const texto = typeof t.texto === "string" ? t.texto.replace(/\r\n/g, "\n").trim().slice(0, 1500) : "";
    const instrucoes = typeof t.instrucoes === "string" ? t.instrucoes.replace(/\r\n/g, "\n").trim().slice(0, 1500) : "";
    if (!/^[A-Za-z0-9_-]+$/.test(id) || !nome || (!texto && !instrucoes) || vistos.has(id)) return null;
    vistos.add(id);
    saida.push({ id, nome, texto, instrucoes });
  }
  return saida;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return erro(res, 405, "Método não permitido.");
  }
  if (!origemPermitida(req.headers.origin)) return erro(res, 403, "Origem não permitida.");

  const corpo = req.body && typeof req.body === "object" ? req.body : {};
  const acao = String(corpo.acao || "");

  try {
    // Pública: os modelos padrão publicados pelo administrador (o app cai no defaults.json se não houver).
    if (acao === "padrao-ler") {
      const dados = await lerItem(CHAVE_PADRAO);
      const valido = dados && typeof dados === "object" && Array.isArray(dados.templates) ? dados : null;
      return res.status(200).json({ dados: valido });
    }

    // Pública: os limites de tamanho que o navegador usa para avisar antes de enviar um texto grande demais.
    if (acao === "limites-ler") {
      return res.status(200).json({ limites: limitesPublicos(aplicarLimites(await lerLimites())) });
    }

    // Pública: o texto do convite para o app que o administrador salvou (vazio = o texto original do app).
    if (acao === "convite-ler") {
      const valor = await lerItem(CHAVE_CONVITE);
      return res.status(200).json({ texto: typeof valor === "string" ? valor : "" });
    }

    // Pública: os tipos de áudio que o administrador publicou para todos.
    if (acao === "audio-tipos-ler") {
      const lista = tiposAudioLimpos(await lerItem(CHAVE_TIPOS_AUDIO));
      return res.status(200).json({ tipos: lista || [] });
    }

    // Pública: o modelo e o esforço da IA (nomes curtos) para a notinha sob os botões da IA. "esbocos" = o da Preparação de discursos e esboços e do Preparar para dirigir.
    if (acao === "ia-publica") {
      const cfg = await lerConfigIa();
      const { modelos, esforcos } = opcoesIa();
      const curto = (lista, id) => String((lista.find((x) => x.id === id) || {}).nome || "").split(":")[0].trim();
      return res.status(200).json({
        geral: { modelo: curto(modelos, cfg.modelo), esforco: curto(esforcos, cfg.esforco) },
        esbocos: { modelo: curto(modelos, cfg.esbocoModelo || cfg.modelo), esforco: curto(esforcos, cfg.esbocoEsforco || cfg.esforco) },
        familia: { modelo: curto(modelos, cfg.familiaModelo || cfg.modelo), esforco: curto(esforcos, cfg.familiaEsforco || cfg.esforco) },
        // Assistente de pesquisas: a IA das buscas e a da resposta final (nomes curtos, para a nota sob o botão Pesquisar).
        pesquisa: { busca: curto(modelos, cfg.pesquisaModelo), resposta: curto(modelos, cfg.pesquisaRespostaModelo), esforco: curto(esforcos, cfg.pesquisaRespostaEsforco), video: curto(modelos, cfg.pesquisaVideoModelo) },
        // Áudio em texto: o modelo do resumo, dos nomes e da correção e o motor que transforma a voz em texto.
        audio: { modelo: curto(modelos, cfg.audioModelo || cfg.modelo), voz: cfg.audioMotor === "gemini" ? curto(modelos, cfg.audioGeminiModelo) : "Google Chirp 3" },
      });
    }

    // Pública: a duração máxima do áudio (arquivo da pasta e gravação ao vivo) que o administrador definiu.
    if (acao === "audio-limites-ler") {
      return res.status(200).json({ limites: limitesAudioLimpos(await lerItem(CHAVE_AUDIO_LIMITES)) });
    }

    // Pública: as regras da leitura em voz alta que o navegador aplica ao texto (o resto fica no servidor).
    if (acao === "voz-publica") {
      return res.status(200).json({ voz: configPublicaVoz(await lerConfigVoz()) });
    }

    // Pública: visita anônima do aparelho (UUID no localStorage) para estatísticas de acesso novo × recorrente.
    if (acao === "estatisticas-ping") {
      if (!estatisticasConfiguradas()) return res.status(200).json({ ok: false, configurado: false });
      // Nível admin só conta se a senha bater no servidor. Recursos: o cliente manda só flags
      // (quais códigos estão salvos no aparelho), sem as senhas dos recursos especiais.
      const r = await registrarPing(corpo.aparelhoId, {
        nivel: textosIguais(corpo.codigoAdmin, process.env.CODIGO_ADMIN) ? "admin" : "normal",
        recursos: corpo.recursos,
      });
      return res.status(200).json({ ok: Boolean(r && r.ok), novo: Boolean(r && r.novo), configurado: true });
    }

    // Pública (Ajustes → Consumo de IA e faturamento): o uso do mês deste aparelho, os preços e o PIX. Os códigos que o aparelho manda só servem para
    // saber a quais recursos ele tem acesso (conferidos aqui; nada é gravado).
    if (acao === "faturamento-meu") {
      if (!estatisticasConfiguradas()) return erro(res, 503, "O armazenamento privado (Blob) ainda não está configurado no servidor para o consumo.");
      try {
        return res.status(200).json(await consumoDoUsuario(corpo));
      } catch (e) {
        console.error("Faturamento: falhou", e && e.message);
        return erro(res, 502, "Não consegui ler o consumo agora. Tente de novo.");
      }
    }

    // Pública (Ajustes → Extrato): o extrato de créditos e consumo do próprio aparelho (saldo inicial, créditos, consumo por solicitação e saldo).
    if (acao === "extrato-meu") {
      if (!acessoSiteConfigurado()) return erro(res, 503, "O armazenamento privado (Blob) ainda não está configurado no servidor.");
      const r = await extratoDoUsuario({ aparelhoId: corpo.aparelhoId });
      if (r && r.erro) return erro(res, 404, r.erro);
      return res.status(200).json(r);
    }

    // Pública (Ajustes → Meus recibos, 6.14.63): os recibos das compras de créditos do próprio aparelho.
    if (acao === "recibos-meus") {
      if (!acessoSiteConfigurado()) return erro(res, 503, "O armazenamento privado (Blob) ainda não está configurado no servidor.");
      const r = await recibosDoUsuario({ aparelhoId: corpo.aparelhoId });
      if (r && r.erro) return erro(res, 404, r.erro);
      return res.status(200).json(r);
    }

    // Pública: o aparelho pergunta se o site está restrito e se ele já foi aprovado / tem pedido pendente.
    if (acao === "acesso-site-estado") {
      if (!acessoSiteConfigurado()) return res.status(200).json({ configurado: false, restringir: false, ok: true });
      return res.status(200).json(await estadoAcessoSite({ aparelhoId: corpo.aparelhoId }));
    }

    // Pública: formulário de pedido de acesso (nome, congregação…).
    if (acao === "acesso-site-pedir") {
      if (!acessoSiteConfigurado()) return erro(res, 503, "O armazenamento privado (Blob) ainda não está configurado no servidor para os pedidos de acesso.");
      const r = await pedirAcessoSite(corpo);
      if (r && r.erro) return erro(res, 400, r.erro);
      return res.status(200).json(r);
    }

    // Pública: o próprio aparelho atualiza o cadastro já gravado (Ajustes → Meus dados).
    if (acao === "acesso-site-atualizar") {
      if (!acessoSiteConfigurado()) return erro(res, 503, "O armazenamento privado (Blob) ainda não está configurado no servidor para o cadastro.");
      const r = await atualizarCadastroSite(corpo);
      if (r && r.erro) return erro(res, 400, r.erro);
      return res.status(200).json(r);
    }

    // Pública (6.15.15): o próprio aparelho exclui o cadastro e os dados dele no servidor (Ajustes → Meus dados → Excluir meu cadastro).
    // Apaga o cadastro, os códigos, o saldo e o extrato (os recibos ficam sem dados pessoais), as estatísticas e as transcrições do aparelho.
    if (acao === "cadastro-excluir") {
      if (!acessoSiteConfigurado()) return erro(res, 503, "O armazenamento privado ainda não está configurado no servidor.");
      if (corpo.confirmar !== true) return erro(res, 400, "Confirme a exclusão.");
      const r = await excluirCadastroProprio({ aparelhoId: corpo.aparelhoId });
      if (r && r.erro) return erro(res, 400, r.erro);
      let transcricoes = 0;
      try {
        await apagarAparelhoEstatisticas(corpo.aparelhoId);
        if (transcricoesConfiguradas()) transcricoes = await apagarTodasTranscricoes({ aparelhoId: corpo.aparelhoId });
      } catch (e) {
        console.error("Excluir cadastro: falha ao apagar estatísticas ou transcrições", e && e.message);
      }
      return res.status(200).json({ ok: true, transcricoes });
    }

    const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "desconhecido";
    if (bloqueado(ip)) return erro(res, 429, "Muitas tentativas erradas. Tente novamente mais tarde.");

    // Confere código global ou personalizado deste aparelho (Administração de usuários).
    await prepararCodigosPessoais();
    const conferirRecurso = (recurso, mensagem503, mensagem403) => {
      if (recursoCodigoValido(recurso, corpo.codigo, corpo.aparelhoId)) return res.status(200).json({ ok: true });
      const globalOk = Boolean(
        recurso === "pesquisa" ? process.env.CODIGO_ESTUDO
          : recurso === "leitura" ? process.env.CODIGO_LEITURA
            : recurso === "s34" ? process.env.CODIGO_S34
              : recurso === "texto" ? process.env.CODIGO_TEXTO
                : recurso === "resumo" ? process.env.CODIGO_RESUMO
                  : recurso === "dirigente" ? codigoDoDirigente()
                    : ""
      );
      if (!globalOk) return erro(res, 503, mensagem503);
      registrarErro(ip);
      return erro(res, 403, mensagem403);
    };
    if (acao === "codigo-conferir") {
      return conferirRecurso("pesquisa", "O código de pesquisa ainda não está configurado no servidor.", "Código de pesquisa incorreto.");
    }
    if (acao === "leitura-conferir") {
      return conferirRecurso("leitura", "O código de leitura ainda não está configurado no servidor.", "Código de leitura incorreto.");
    }
    if (acao === "s34-conferir") {
      return conferirRecurso("s34", "O código do S-34 ainda não está configurado no servidor.", "Código do S-34 incorreto.");
    }
    if (acao === "texto-conferir") {
      return conferirRecurso("texto", "O código de texto ainda não está configurado no servidor.", "Código de texto incorreto.");
    }
    if (acao === "resumo-conferir") {
      return conferirRecurso("resumo", "O código de resumo ainda não está configurado no servidor.", "Código de resumo incorreto.");
    }
    if (acao === "dirigente-conferir") {
      return conferirRecurso("dirigente", "O código do dirigente ainda não está configurado no servidor.", "Código do dirigente incorreto.");
    }
    // 6.14.72: a senha master do usuário (vale só no aparelho para o qual o administrador a gerou). 6.15.76: geral ou de estudo, cada
    // uma no seu campo ("tipo"; sem ele, a geral).
    if (acao === "master-conferir") {
      const pedido = corpo.tipo === "estudo" ? "estudo" : "geral";
      const achado = tipoDaSenhaMaster(corpo.codigo, corpo.aparelhoId);
      if (achado === pedido) return res.status(200).json({ ok: true });
      registrarErro(ip);
      return erro(res, 403, achado ? `Esta é a senha master ${achado}: informe-a no campo Senha master ${achado}.` : `Senha master ${pedido} incorreta.`);
    }

    // Daqui em diante, só o administrador.
    if (!process.env.CODIGO_ADMIN) return erro(res, 503, "O código de administrador ainda não está configurado no servidor.");
    if (!textosIguais(corpo.codigo, process.env.CODIGO_ADMIN)) {
      registrarErro(ip);
      return erro(res, 403, "Código de administrador incorreto.");
    }

    if (acao === "admin-entrar") {
      return res.status(200).json({ ok: true, armazenamento: descreverArmazenamento() });
    }

    if (acao === "prompts-ler") {
      return res.status(200).json(await estadoDosPrompts());
    }

    // Arquivos de consulta guardados no servidor (fontes/): nome, tamanho, data de envio, o que se lê da edição no conteúdo e a edição anotada pelo administrador.
    if (acao === "fontes-inventario") {
      const [arquivos, edicoes] = await Promise.all([inventarioDasFontes(), lerItem("fontes-edicoes")]);
      const anotadas = edicoes && typeof edicoes === "object" ? edicoes : {};
      return res.status(200).json({ arquivos: arquivos.map((a) => ({ ...a, edicao: String(anotadas[a.caminho] || "") })) });
    }

    if (acao === "fontes-anotar") {
      if (!exigirEscrita(res)) return;
      const caminho = String(corpo.caminho || "");
      if (!/^fontes\/[A-Za-z0-9_.\-]{1,120}$/.test(caminho)) return erro(res, 400, "Arquivo desconhecido.");
      const edicao = String(corpo.edicao || "").replace(/\s+/g, " ").trim().slice(0, 120);
      const atuais = (await lerItem("fontes-edicoes")) || {};
      const novas = { ...(typeof atuais === "object" ? atuais : {}) };
      if (edicao) novas[caminho] = edicao;
      else delete novas[caminho];
      await gravarItem("fontes-edicoes", novas);
      return res.status(200).json({ ok: true, caminho, edicao });
    }

    if (acao === "prompts-salvar") {
      if (!exigirEscrita(res)) return;
      const checagem = validarAlteracoes(corpo.alteracoes || {});
      if (!checagem.ok) return erro(res, 400, checagem.erro);
      const checagemLimites = validarLimites(corpo.limites);
      if (!checagemLimites.ok) return erro(res, 400, checagemLimites.erro);

      if (Object.keys(checagem.valores).length) {
        const atuais = await lerAlteracoes();
        const novas = soDiferencas({ ...atuais, ...checagem.valores });
        await gravarAlteracoes(novas, atuais);
      }
      if (Object.keys(checagemLimites.valores).length) {
        // Só guarda o que difere do padrão.
        const juntos = { ...(await lerLimites()), ...checagemLimites.valores };
        const diferencas = {};
        for (const l of LIMITES) if (juntos[l.id] !== undefined && Number(juntos[l.id]) !== l.padrao) diferencas[l.id] = Number(juntos[l.id]);
        await gravarLimites(diferencas);
      }
      return res.status(200).json(await estadoDosPrompts());
    }

    if (acao === "prompts-restaurar") {
      if (!exigirEscrita(res)) return;
      const id = String(corpo.id || "");
      if (!PARTES.some((p) => p.id === id)) return erro(res, 400, "Prompt desconhecido.");

      const atuais = await lerAlteracoes();
      const { [id]: _removido, ...resto } = atuais;
      await gravarAlteracoes(resto, atuais);
      return res.status(200).json(await estadoDosPrompts());
    }

    // Volta TODOS os textos editáveis ao padrão do código. Os limites e o modelo da IA não mudam. Guarda os atuais como "anterior",
    // então "Voltar à versão anterior" desfaz.
    if (acao === "prompts-restaurar-tudo") {
      if (!exigirEscrita(res)) return;
      const atuais = await lerAlteracoes();
      await gravarAlteracoes({}, atuais);
      return res.status(200).json(await estadoDosPrompts());
    }

    if (acao === "prompts-desfazer") {
      if (!exigirEscrita(res)) return;
      const anterior = await lerAnterior();
      const atuais = await lerAlteracoes();
      await gravarAlteracoes(anterior, atuais);
      return res.status(200).json(await estadoDosPrompts());
    }

    // Memória de lições das correções (piloto, só administrador): por enquanto só guarda; nenhuma resposta da IA a usa.
    if (acao.startsWith("memoria-")) {
      if (!memoriaConfigurada()) return erro(res, 503, "O armazenamento privado (Blob) ainda não está configurado no servidor para a memória de correções.");
      if (acao === "memoria-ler") return res.status(200).json({ memoria: await lerMemoria() });
      if (acao === "memoria-ligar") return res.status(200).json({ memoria: await ligarMemoria(corpo.ligada) });
      if (acao === "memoria-guardar") {
        // A lição é gravada com a chave geral ligada ou não: a chave só decide se as lições entram nas respostas da IA.
        // A IA compara os dois textos e devolve só a lição; os textos são descartados, nunca gravados.
        const a = await analisarCorrecao(corpo);
        if (a.erro) return erro(res, 400, a.erro);
        if (a.naoAproveitavel) return res.status(200).json({ guardada: false, motivo: a.naoAproveitavel });
        const r = await acrescentarLicao(a.licao);
        return r.erro ? erro(res, 400, r.erro) : res.status(200).json({ guardada: true, licao: r.item, memoria: r.memoria, usadaNasRespostas: Boolean(r.memoria.ligada) });
      }
      if (acao === "memoria-ativar") {
        const r = await alterarLicao(String(corpo.id || ""), corpo.ativo);
        return r.erro ? erro(res, 404, r.erro) : res.status(200).json({ memoria: r.memoria });
      }
      if (acao === "memoria-apagar") {
        const r = await apagarLicao(String(corpo.id || ""));
        return r.erro ? erro(res, 404, r.erro) : res.status(200).json({ memoria: r.memoria });
      }
      if (acao === "memoria-apagar-tudo") return res.status(200).json({ memoria: (await apagarTudo()).memoria });
      return erro(res, 400, "Ação desconhecida.");
    }

    if (acao === "voz-ler") {
      return res.status(200).json({ config: await lerConfigVoz(), opcoes: opcoesVoz(), armazenamento: descreverArmazenamento() });
    }

    if (acao === "voz-salvar") {
      if (!exigirEscrita(res)) return;
      return res.status(200).json({ config: await gravarConfigVoz(corpo.config) });
    }

    // Conta do Google Cloud usada pela voz e pela transcrição (Ajustes → Conta do Google): a principal ou a reserva.
    if (acao === "google-conta-ler") {
      return res.status(200).json({ ...(await descreverContas()), armazenamento: descreverArmazenamento() });
    }

    if (acao === "google-conta-salvar") {
      if (!exigirEscrita(res)) return;
      try {
        await gravarContaEscolhida(corpo.conta);
      } catch (e) {
        return erro(res, e.status || 500, e.message || "Não foi possível salvar a conta.");
      }
      return res.status(200).json(await descreverContas());
    }

    // Preços do faturamento e chave PIX (Ajustes → Acesso ao site → Preços e PIX).
    if (acao === "faturamento-ler") {
      return res.status(200).json({ config: await lerConfigFaturamento(), opcoes: opcoesFaturamento(), custos: await custosDeReferencia(), armazenamento: descreverArmazenamento() });
    }

    if (acao === "faturamento-salvar") {
      if (!exigirEscrita(res)) return;
      return res.status(200).json({ config: await gravarConfigFaturamento(corpo.config) });
    }

    // Modelo e esforço da IA de texto (tela de prompts).
    if (acao === "ia-ler") {
      return res.status(200).json({ config: await lerConfigIa(), opcoes: opcoesIa(), armazenamento: descreverArmazenamento() });
    }

    if (acao === "ia-salvar") {
      if (!exigirEscrita(res)) return;
      // Por cima da configuração atual: um campo que a tela não mandou (ex.: app antigo, sem os modelos da pesquisa) não volta ao padrão.
      const novo = corpo.config && typeof corpo.config === "object" && !Array.isArray(corpo.config) ? corpo.config : {};
      if (VERTEX_INATIVO && novo.provedor === "vertex") return erro(res, 400, "O Claude pela Vertex está inativo por enquanto (sem cota no Google Cloud). Escolha outra opção em Texto.");
      const final = validarConfigIa({ ...(await lerConfigIa()), ...novo });
      const ruins = camposIncompativeis(final);
      if (ruins.length) return res.status(400).json({ erro: "Não salvo: a conta de texto é do Claude e não aceita modelos Gemini. Troque os modelos Gemini escolhidos.", campos: ruins });
      return res.status(200).json({ config: await gravarConfigIa(final) });
    }

    // Teste de um provedor da IA (Anthropic ou Vertex) com o modelo e o esforço dados, sem salvar nada.
    if (acao === "ia-testar") {
      const cfg = await lerConfigIa();
      const provedor = PROVEDORES_IA.some((p) => p.id === corpo.provedor) ? corpo.provedor : cfg.provedor;
      const modelo = typeof corpo.modelo === "string" && corpo.modelo ? corpo.modelo : cfg.modelo;
      return res.status(200).json(await testarIa(provedor, modelo, typeof corpo.esforco === "string" ? corpo.esforco : cfg.esforco, corpo.conta));
    }

    // Quais modelos a conta ativa consegue usar com o provedor escolhido na tela (a tela só lista esses).
    if (acao === "ia-disponiveis") {
      const provedor = PROVEDORES_IA.some((p) => p.id === corpo.provedor) ? corpo.provedor : (await lerConfigIa()).provedor;
      return res.status(200).json(await modelosDisponiveis(provedor, opcoesIa().modelos, corpo.forcar === true, corpo.conta));
    }

    // Gasto do mês com a IA de texto, pela Cost API da Anthropic (precisa de ANTHROPIC_ADMIN_KEY).
    if (acao === "ia-custo") {
      try {
        return res.status(200).json(await lerCustoIa());
      } catch (e) {
        console.error("Custo da IA: a Anthropic recusou a consulta", e.status, e.message);
        const mensagem =
          e.status === 401 || e.status === 403
            ? "A Anthropic recusou a chave de administrador (ANTHROPIC_ADMIN_KEY). Confira a chave no Claude Console."
            : "Não consegui consultar o gasto na Anthropic agora. Tente de novo.";
        return erro(res, 502, mensagem);
      }
    }

    // Consumo do mês no Google Cloud (conta pessoal), lido da exportação do faturamento para o BigQuery (6.15.08).
    if (acao === "gcp-custo") {
      try {
        return res.status(200).json(await lerCustoGcp(corpo.forcar === true));
      } catch (e) {
        console.error("Custo do Google Cloud: falha na consulta", e.status, e.message);
        const mensagem =
          e.status === 401 || e.status === 403
            ? "O Google recusou a leitura do faturamento: a conta pessoal precisa dos papéis do BigQuery (usuário de jobs e leitor de dados)."
            : "Não consegui consultar o consumo no Google Cloud agora. Tente de novo.";
        return erro(res, 502, mensagem);
      }
    }

    // Painel de estatísticas: aparelhos anônimos, acessos novos/recorrentes, consultas e tokens da IA.
    if (acao === "estatisticas-ler") {
      if (!estatisticasConfiguradas()) {
        return erro(res, 503, "O armazenamento privado (Blob) ainda não está configurado no servidor para as estatísticas.");
      }
      try {
        return res.status(200).json({ estatisticas: await resumoEstatisticas() });
      } catch (e) {
        console.error("Estatísticas: leitura falhou", e && e.message);
        return erro(res, 502, "Não consegui ler as estatísticas agora. Tente de novo.");
      }
    }

    // Restrição de acesso ao site + pedidos do formulário (card separado em Ajustes).
    // 6.15.58: só a quantidade de cadastros esperando liberação (o aviso do administrador na barra do alto e no item Ajustes).
    if (acao === "acesso-site-pendentes") {
      if (!acessoSiteConfigurado()) return res.status(200).json({ pendentes: 0 });
      return res.status(200).json({ pendentes: await contarPedidosPendentes() });
    }
    if (acao === "acesso-site-ler") {
      if (!acessoSiteConfigurado()) {
        return erro(res, 503, "O armazenamento privado (Blob) ainda não está configurado no servidor para o controle de acesso.");
      }
      return res.status(200).json({ acesso: await lerAcessoSiteAdmin() });
    }
    // Crédito de boas-vindas (R$) que cada cadastro aprovado daqui para frente recebe.
    if (acao === "acesso-site-boas-vindas") {
      if (!acessoSiteConfigurado()) {
        return erro(res, 503, "O armazenamento privado (Blob) ainda não está configurado no servidor para o controle de acesso.");
      }
      const r = await definirCreditoBoasVindas({ valor: corpo.valor, codigoAdmin: corpo.codigo });
      if (!r || r.erro) return erro(res, 400, (r && r.erro) || "Não foi possível salvar o valor agora.");
      return res.status(200).json({ ok: true, creditoBoasVindas: r.creditoBoasVindas, acesso: await lerAcessoSiteAdmin() });
    }
    // Crédito de emergência (R$, 6.14.63) liberado quando o saldo de um usuário acaba pelo uso.
    if (acao === "acesso-site-credito-emergencia") {
      if (!acessoSiteConfigurado()) {
        return erro(res, 503, "O armazenamento privado (Blob) ainda não está configurado no servidor para o controle de acesso.");
      }
      const r = await definirCreditoEmergencia({ valor: corpo.valor, codigoAdmin: corpo.codigo });
      if (!r || r.erro) return erro(res, 400, (r && r.erro) || "Não foi possível salvar o valor agora.");
      return res.status(200).json({ ok: true, creditoEmergencia: r.creditoEmergencia, acesso: await lerAcessoSiteAdmin() });
    }
    if (acao === "acesso-site-restringir") {
      if (!acessoSiteConfigurado()) {
        return erro(res, 503, "O armazenamento privado (Blob) ainda não está configurado no servidor para o controle de acesso.");
      }
      const r = await definirRestricaoSite(corpo.restringir);
      return res.status(200).json({ acesso: await lerAcessoSiteAdmin(), avos: (r && r.avos) || 0 });
    }
    if (acao === "acesso-site-decidir") {
      if (!acessoSiteConfigurado()) {
        return erro(res, 503, "O armazenamento privado (Blob) ainda não está configurado no servidor para o controle de acesso.");
      }
      const r = await decidirPedidoSite({ id: corpo.id, aprovar: corpo.aprovar !== false, codigoAdmin: corpo.codigo });
      if (r && r.erro) return erro(res, 400, r.erro);
      return res.status(200).json({ ok: true, pedido: r.pedido, acesso: await lerAcessoSiteAdmin() });
    }
    if (acao === "acesso-site-revogar") {
      if (!acessoSiteConfigurado()) {
        return erro(res, 503, "O armazenamento privado (Blob) ainda não está configurado no servidor para o controle de acesso.");
      }
      const r = await revogarAcessoSite({ aparelhoId: corpo.aparelhoId, codigoAdmin: corpo.codigo });
      if (r && r.erro) return erro(res, 400, r.erro);
      return res.status(200).json({ ok: true, acesso: await lerAcessoSiteAdmin() });
    }
    if (acao === "acesso-site-creditar") {
      if (!acessoSiteConfigurado()) {
        return erro(res, 503, "O armazenamento privado (Blob) ainda não está configurado no servidor para o controle de acesso.");
      }
      const r = await creditarUsuario({ aparelhoId: corpo.aparelhoId, valor: corpo.valor, codigoAdmin: corpo.codigo, pagamento: corpo.pagamento === true });
      if (!r || r.erro) return erro(res, 400, (r && r.erro) || "Não foi possível creditar agora.");
      return res.status(200).json({ ok: true, creditos: r.creditos, acesso: await lerAcessoSiteAdmin() });
    }
    if (acao === "acesso-site-gerar-codigo") {
      if (!acessoSiteConfigurado()) {
        return erro(res, 503, "O armazenamento privado (Blob) ainda não está configurado no servidor para o controle de acesso.");
      }
      const r = await gerarCodigoUsuario({ aparelhoId: corpo.aparelhoId, recurso: corpo.recurso, codigoAdmin: corpo.codigo });
      if (!r || r.erro) return erro(res, 400, (r && r.erro) || "Não foi possível gerar o código agora.");
      return res.status(200).json({ ok: true, recurso: r.recurso, codigoGerado: r.codigo, acesso: await lerAcessoSiteAdmin() });
    }
    if (acao === "acesso-site-gerar-master" || acao === "acesso-site-expirar-master") {
      if (!acessoSiteConfigurado()) {
        return erro(res, 503, "O armazenamento privado (Blob) ainda não está configurado no servidor para o controle de acesso.");
      }
      const gerando = acao === "acesso-site-gerar-master";
      const r = await (gerando ? gerarMasterUsuario : expirarMasterUsuario)({ aparelhoId: corpo.aparelhoId, codigoAdmin: corpo.codigo, tipo: corpo.tipo });
      if (!r || r.erro) return erro(res, 400, (r && r.erro) || (gerando ? "Não foi possível gerar a senha master agora." : "Não foi possível expirar a senha master agora."));
      return res.status(200).json({ ok: true, acesso: await lerAcessoSiteAdmin() });
    }
    // Código de demonstração para os revisores das lojas (6.15.15): criar (validade, aparelhos, crédito) ou cancelar.
    if (acao === "acesso-site-demo-criar" || acao === "acesso-site-demo-cancelar") {
      if (!acessoSiteConfigurado()) {
        return erro(res, 503, "O armazenamento privado (Blob) ainda não está configurado no servidor para o controle de acesso.");
      }
      const r = acao === "acesso-site-demo-criar"
        ? await criarCodigoDemo({ dias: corpo.dias, aparelhos: corpo.aparelhos, credito: corpo.credito, codigoAdmin: corpo.codigo })
        : await cancelarCodigoDemo({ codigoAdmin: corpo.codigo });
      if (!r || r.erro) return erro(res, 400, (r && r.erro) || "Não foi possível agora.");
      return res.status(200).json({ ok: true, acesso: await lerAcessoSiteAdmin() });
    }
    if (acao === "acesso-site-expirar-codigo") {
      if (!acessoSiteConfigurado()) {
        return erro(res, 503, "O armazenamento privado (Blob) ainda não está configurado no servidor para o controle de acesso.");
      }
      const r = await expirarCodigoUsuario({ aparelhoId: corpo.aparelhoId, recurso: corpo.recurso, codigoAdmin: corpo.codigo });
      if (!r || r.erro) return erro(res, 400, (r && r.erro) || "Não foi possível expirar o código agora.");
      return res.status(200).json({ ok: true, acesso: await lerAcessoSiteAdmin() });
    }

    // Esboços de discursos públicos (S-34), importados pela tela de Ajustes.
    if (acao === "s34-estado") {
      return res.status(200).json(await estadoS34());
    }

    // Confere (somenteConferir) ou grava até 25 esboços por pedido; devolve o que é novo, atualizado, igual ou inválido.
    if (acao === "s34-gravar") {
      if (!exigirS34(res)) return;
      const esbocos = Array.isArray(corpo.esbocos) ? corpo.esbocos : [];
      if (!esbocos.length) return erro(res, 400, "Nenhum esboço enviado.");
      if (esbocos.length > 25) return erro(res, 400, "Esboços demais num pedido (no máximo 25).");
      return res.status(200).json(await gravarEsbocos(esbocos, { somenteConferir: corpo.somenteConferir === true }));
    }

    // A lista dos temas (um por linha, "1. Título"): serve para conferir os arquivos importados e ver o que falta.
    if (acao === "s34-lista-salvar") {
      if (!exigirS34(res)) return;
      const { itens, problemas } = temasDoTexto(corpo.texto);
      if (!itens.length) return erro(res, 400, "Não encontrei temas numerados (um por linha, como \"1. Você conhece bem a Deus?\").");
      await gravarTemas(itens);
      return res.status(200).json({ quantidade: itens.length, problemas, temas: await lerTemas() });
    }

    if (acao === "s34-apagar") {
      if (!exigirS34(res)) return;
      const numero = Number(corpo.numero);
      if (!Number.isInteger(numero) || numero < 1 || numero > 999) return erro(res, 400, "Número do tema inválido.");
      return res.status(200).json({ apagado: await apagarEsboco(numero), indice: await lerIndice() });
    }

    if (acao === "anotacao-salvar") {
      if (!exigirEscrita(res)) return;
      const texto = typeof corpo.anotacao === "string" ? corpo.anotacao.trim().slice(0, MAX_CHARS_ANOTACAO) : "";
      await gravarItem(CHAVE_ANOTACAO, texto);
      return res.status(200).json({ ok: true, anotacao: texto });
    }

    if (acao === "anotacao-dirigente-salvar") {
      if (!exigirEscrita(res)) return;
      const texto = typeof corpo.anotacao === "string" ? corpo.anotacao.trim().slice(0, MAX_CHARS_ANOTACAO) : "";
      await gravarItem(CHAVE_ANOTACAO_DIRIGENTE, texto);
      return res.status(200).json({ ok: true, anotacao: texto });
    }

    if (acao === "anotacao-leitura-salvar") {
      if (!exigirEscrita(res)) return;
      const texto = typeof corpo.anotacao === "string" ? corpo.anotacao.trim().slice(0, MAX_CHARS_ANOTACAO) : "";
      await gravarItem(CHAVE_ANOTACAO_LEITURA, texto);
      return res.status(200).json({ ok: true, anotacao: texto });
    }

    if (acao === "anotacao-texto-salvar") {
      if (!exigirEscrita(res)) return;
      const texto = typeof corpo.anotacao === "string" ? corpo.anotacao.trim().slice(0, MAX_CHARS_ANOTACAO) : "";
      await gravarItem(CHAVE_ANOTACAO_TEXTO, texto);
      return res.status(200).json({ ok: true, anotacao: texto });
    }

    if (acao === "anotacao-s34-salvar") {
      if (!exigirEscrita(res)) return;
      const texto = typeof corpo.anotacao === "string" ? corpo.anotacao.trim().slice(0, MAX_CHARS_ANOTACAO) : "";
      await gravarItem(CHAVE_ANOTACAO_S34, texto);
      return res.status(200).json({ ok: true, anotacao: texto });
    }

    if (acao === "anotacao-resumo-salvar") {
      if (!exigirEscrita(res)) return;
      const texto = typeof corpo.anotacao === "string" ? corpo.anotacao.trim().slice(0, MAX_CHARS_ANOTACAO) : "";
      await gravarItem(CHAVE_ANOTACAO_RESUMO, texto);
      return res.status(200).json({ ok: true, anotacao: texto });
    }

    if (acao === "convite-salvar") {
      if (!exigirEscrita(res)) return;
      const texto = typeof corpo.texto === "string" ? corpo.texto.replace(/\r\n/g, "\n").trim().slice(0, MAX_CHARS_CONVITE) : "";
      await gravarItem(CHAVE_CONVITE, texto);
      return res.status(200).json({ ok: true, texto });
    }

    if (acao === "audio-limites-salvar") {
      if (!exigirEscrita(res)) return;
      const limites = limitesAudioLimpos(corpo.limites);
      await gravarItem(CHAVE_AUDIO_LIMITES, limites);
      return res.status(200).json({ ok: true, limites });
    }

    if (acao === "audio-tipos-salvar") {
      if (!exigirEscrita(res)) return;
      const lista = tiposAudioLimpos(corpo.tipos);
      if (!lista) return erro(res, 400, "Lista de tipos inválida (até 30 tipos, cada um com nome e texto).");
      await gravarItem(CHAVE_TIPOS_AUDIO, lista);
      return res.status(200).json({ ok: true, tipos: lista });
    }

    if (acao === "padrao-publicar") {
      if (!exigirEscrita(res)) return;
      const problema = padraoValido(corpo.dados);
      if (problema) return erro(res, 400, problema);
      await gravarItem(CHAVE_PADRAO, corpo.dados);
      return res.status(200).json({ ok: true, modelos: corpo.dados.templates.length });
    }

    return erro(res, 400, "Ação desconhecida.");
  } catch (e) {
    esquecerCache();
    console.error("Erro em /api/config:", e && e.message);
    const motivo = e && e.message ? e.message : "erro desconhecido";
    // Recusa da Vercel ao gravar: junta um resumo do que o token enxerga (sem segredos) para facilitar o conserto.
    const diagnostico = /recusou/.test(motivo) ? " Diagnóstico: " + (await diagnosticar().catch(() => "indisponível")) + "." : "";
    return erro(res, 502, "Não foi possível concluir agora: " + motivo + diagnostico);
  }
}
