/*
  6.16.18 — Jogos bíblicos sem internet: a partida SOZINHO roda aqui, no aparelho (desde a 6.16.22, os 8 jogos).

  A tela do jogo (app.js) sempre conversa com o servidor (api/familia-sessao.mjs). Este arquivo faz o papel do servidor para a partida sozinho: guarda a
  sessão na memória do aparelho e responde aos mesmos pedidos, com as mesmas regras de pontos (total de dicas − dicas dadas + 1, menos 1 por erro).
  O app usa o servidor quando há internet (a voz, "Apelar para a IA" e "Jogar com novas perguntas" dependem dele) e este motor quando não há (ou quando o
  servidor não responde).

  Uso: window.JogoLocal.atende(corpo, semInternet) devolve { ok, status, data, erro } (o mesmo formato de familiaSessaoPedir) ou null quando o pedido não é daqui.
*/
(function () {
  'use strict';

  const ALFABETO = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // o mesmo do servidor: sem 0/O e 1/I/L
  const sessoes = new Map(); // código -> { programa, respostas, referencias, chave, participante, estado }

  // ---- Utilidades ----
  const sorteio = n => { const v = new Uint32Array(1); crypto.getRandomValues(v); return v[0] % n; };
  const gerarCodigo = () => Array.from({ length: 6 }, () => ALFABETO[sorteio(ALFABETO.length)]).join('');
  const gerarTexto = n => Array.from({ length: n }, () => ALFABETO[sorteio(ALFABETO.length)]).join('');
  const texto = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max || 2000);
  const ok = data => ({ ok: true, status: 200, data, erro: '' });
  const falha = (status, msg) => ({ ok: false, status, data: { erro: msg }, erro: msg });

  const PALAVRINHAS = new Set(['o', 'a', 'os', 'as', 'de', 'da', 'do', 'das', 'dos', 'e', 'um', 'uma']);
  const normalizar = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const nucleo = s => normalizar(s).replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(w => w && !PALAVRINHAS.has(w)).join(' ');
  // A resposta escrita bate com a certa? (a mesma regra do servidor: sem acentos, maiúsculas, pontuação e palavrinhas)
  const ACONTECIMENTO = new Set('travessia passagem abertura divisao queda destruicao construcao conquista batalha vitoria morte ressurreicao nascimento batismo fuga saida libertacao chegada entrada viagem naufragio cura'.split(' '));
  // 6.16.74: outros jeitos de dizer a mesma resposta nos enigmas prontos (o mesmo mapa de api/_familiaGeracao.mjs)
  const OUTROS_JEITOS_DO_ENIGMA = {
    'sol parado': 'sol parou; sol deteve; sol parada',
    'pragas egito': 'dez pragas; 10 pragas',
    'machado emprestado': 'machado flutuou; machado boiou; machado eliseu; ferro machado',
    'menina cativa': 'menina naama; serva naama; escrava naama; menina israelita',
    'vibora malta': 'vibora paulo; cobra paulo; serpente paulo; cobra malta; serpente malta',
    'insonia assuero': 'assuero sono; assuero dormiu; assuero dormir',
    'figueira sem fruto': 'figueira secou; figueira seca; figueira frutos; figueira amaldicoada',
    'cabaceiro jonas': 'planta jonas; cabaceira jonas; aboboreira jonas; mamoneira jonas; cabaceira',
    'sombra escadaria acaz': 'sombra voltou; sombra degraus; sombra ezequias; sombra recuou',
    'pasta figos ezequias': 'figos ezequias; figos curaram; figos',
    'rolo jeremias': 'rolo jeoiaquim; rolo queimou; rolo queimado'
  };
  const ditoDeOutroJeito = (t, chave) => {
    const ditas = t.split(' ');
    return Object.prototype.hasOwnProperty.call(OUTROS_JEITOS_DO_ENIGMA, chave) && ditas.length <= 9 && OUTROS_JEITOS_DO_ENIGMA[chave].split('; ').some(j => (j.includes(' ') ? j.split(' ').every(w => ditas.includes(w)) : t === j));
  };
  function respostaConfere(txt, resposta, idTipo) {
    const t = nucleo(txt);
    if (!t) return false;
    const r = String(resposta || '');
    if (idTipo === 'verdadeiro_falso') {
      const certa = (normalizar(r).match(/^(verdadeiro|falso)/) || [])[1];
      return Boolean(certa) && (t === certa || t.split(' ')[0] === certa);
    }
    if (idTipo === 'quem_disse') {
      const quem = nucleo(r.split(',')[0]);
      return t === quem || t === nucleo(r);
    }
    // No Perfil bíblico, num ano vale o número ("539", "539 a.C." = "539 AEC").
    if (idTipo === 'perfil_biblico' && /^\d+(?:\s*(?:aec|ec))?$/.test(nucleo(r))) {
      const num = nucleo(r).replace(/\D/g, '');
      return t.replace(/\D/g, '') === num && !(/\b(?:ec|dc|d c)\b/.test(t) && /aec/.test(nucleo(r)));
    }
    // 6.16.66: nos Enigmas, basta o nome da coisa ("a vara" = "A vara de Arão") ou a resposta inteira com até 3 palavras a mais.
    if (idTipo === 'enigmas') {
      if (ditoDeOutroJeito(t, nucleo(r))) return true;
      // "a esposa de Ló" = "A mulher de Ló"; 6.16.71: "Matusalém" = "Metusalém", "a sarça ardente" = "O espinheiro em chamas"
      const mesma = w => ({ esposa: 'mulher', matusalem: 'metusalem', sarca: 'espinheiro', ardente: 'chamas' })[w] || w;
      const certas = nucleo(r).split(' ').filter(Boolean).map(mesma);
      const ditas = t.split(' ').map(mesma);
      const principal = r.split(/[^\p{L}\p{N}]+/u).find(w => w && !PALAVRINHAS.has(normalizar(w))) || '';
      const nomeComum = /^\p{Ll}/u.test(principal);
      // 6.16.69: num acontecimento vale o que ele tem de próprio ("o mar vermelho" = "A travessia do Mar Vermelho"); a mesma regra do servidor
      if (ACONTECIMENTO.has(certas[0]) && certas.length > 1) {
        const proprias = certas.slice(1).filter(w => !['rio', 'monte', 'cidade'].includes(w));
        if (proprias.length && proprias.every(w => ditas.includes(w)) && ditas.length <= certas.length + 3) return true;
      }
      return certas.length > 0 && ditas.length <= certas.length + 3 && (certas.every(w => ditas.includes(w)) || (nomeComum && ditas.includes(certas[0]) && ditas.every(w => certas.includes(w))));
    }
    return t === nucleo(r);
  }

  // O tipo do jogo: o idTipo salvo ou, num jogo antigo (sem idTipo), o que o nome diz. 6.16.27: um só lugar para isso.
  const TIPOS = [['quem_sou_eu', /^quem sou/], ['perfil_biblico', /^perfil/], ['verdadeiro_falso', /^verdadeiro/], ['complete_versiculo', /^complete/], ['quem_disse', /^quem disse/], ['abreviacoes', /^abrevia/], ['ordem_data', /^ordem/], ['enigmas', /^enigma/]];
  function tipoDoJogo(jogo) {
    if (!jogo) return '';
    if (TIPOS.some(([id]) => id === jogo.idTipo)) return jogo.idTipo;
    const nomeNorm = normalizar(jogo.tipo || jogo.nome || '');
    return (TIPOS.find(([, re]) => re.test(nomeNorm)) || [''])[0];
  }
  function jogoElegivel(jogo) {
    const id = tipoDoJogo(jogo);
    if (!id) return false;
    if (id === 'ordem_data') return tabelasDaOrdem(jogo).length > 0; // as tabelas (rodadas) com os acontecimentos
    const rodadas = (jogo.rodadas || []).filter(r => r && texto(r.pergunta, 1800));
    // 6.16.27: sem a resposta certa salva não dá para conferir aqui (qualquer resposta ganharia pontos): esse jogo pede internet.
    return rodadas.length > 0 && !rodadas.some(r => r.itens) && rodadas.every(r => texto(r.resposta, 600));
  }
  // "Ordem e data": as tabelas { itens, ordem } (o mesmo critério do servidor); sem j.tabelas, a ordem única do jogo (j.itens + j.ordem).
  function tabelasDaOrdem(j) {
    const eventos = v => (Array.isArray(v) ? v : []).filter(o => o && typeof o === 'object' && texto(o.evento, 300)).slice(0, 12).map(o => ({ data: texto(o.data, 40), evento: texto(o.evento, 300) }));
    const brutas = Array.isArray(j.tabelas) && j.tabelas.length ? j.tabelas : [{ itens: j.itens, ordem: j.ordem }];
    return brutas.slice(0, 5)
      .map(t => ({ itens: (Array.isArray(t && t.itens) ? t.itens : []).map(x => texto(x, 600)).filter(Boolean).slice(0, 12), ordem: eventos(t && t.ordem) }))
      .filter(t => t.ordem.length >= 2 && t.itens.length === t.ordem.length);
  }
  function programaElegivel(op) {
    const partes = op && Array.isArray(op.partes) ? op.partes : [];
    return partes.length === 1 && jogoElegivel(partes[0] && partes[0].jogo);
  }

  // ---- Estado ----
  const totalDicas = r => Math.max(1, (String((r && r.pergunta) || '').match(/Dica\s*\d+\s*:/gi) || []).length);

  // Cada questão já abre com a 1ª dica (conta como dada: a questão começa valendo o máximo). "so" limita a uma questão ({ parte, rodada }) ou a uma parte ({ parte }).
  function abrirComPrimeiraDica(e, programa, so) {
    (programa.partes || []).forEach((p, parte) => {
      const jogo = p && p.jogo;
      if (!jogo || (so && so.parte !== parte) || jogo.idTipo === 'enigmas') return; // 6.16.66: o enigma abre sozinho, sem nenhuma dica (vale o total de dicas + 1)
      (jogo.rodadas || []).forEach((r, rodada) => {
        if ((so && so.rodada !== undefined && so.rodada !== rodada) || !/Dica\s*1\s*:/i.test(String((r && r.pergunta) || ''))) return;
        e.dicas = Object.assign({}, e.dicas);
        e.dicas[parte] = Object.assign({}, e.dicas[parte], { [rodada]: Math.max(1, Number((e.dicas[parte] || {})[rodada]) || 0) });
      });
      if ((e.sorteioDicas || {})[parte]) sortearPrimeiraDica(e, programa, parte, so && so.rodada !== undefined ? so.rodada : null);
    });
  }
  // Com as dicas sorteadas (Perfil bíblico), a dica com que a questão abre também é sorteada (só nas questões ainda no começo).
  function sortearPrimeiraDica(e, programa, parte, soRodada) {
    const jogo = programa.partes[parte] && programa.partes[parte].jogo;
    ((jogo && jogo.rodadas) || []).forEach((r, rodada) => {
      if (soRodada !== null && soRodada !== undefined && soRodada !== rodada) return;
      const total = (String((r && r.pergunta) || '').match(/Dica\s*\d+\s*:/gi) || []).length;
      if (!total || ((e.reveladas || {})[parte] || {})[rodada]) return;
      if ((Number(((e.dicas || {})[parte] || {})[rodada]) || 0) > 1 || Array.isArray(((e.dicasOrdem || {})[parte] || {})[rodada])) return;
      e.dicasOrdem = Object.assign({}, e.dicasOrdem);
      e.dicasOrdem[parte] = Object.assign({}, e.dicasOrdem[parte], { [rodada]: [sorteio(total)] });
      e.dicas = Object.assign({}, e.dicas);
      e.dicas[parte] = Object.assign({}, e.dicas[parte], { [rodada]: 1 });
    });
  }

  const objeto = v => (v && typeof v === 'object' ? v : {});
  function estadoPublico(e) {
    return {
      liberadas: Array.isArray(e.liberadas) ? e.liberadas : [],
      atual: Number.isInteger(e.atual) ? e.atual : null,
      reveladas: objeto(e.reveladas),
      referenciasReveladas: objeto(e.referenciasReveladas),
      dicas: objeto(e.dicas),
      acertos: objeto(e.acertos),
      ordensReveladas: objeto(e.ordensReveladas),
      ordensEnviadas: objeto(e.ordensEnviadas),
      sorteio: e.sorteio || null,
      sorteioQuestao: e.sorteioQuestao || null,
      cronometro: e.cronometro || null,
      envios: objeto(e.envios),
      erradas: objeto(e.erradas),
      espiaram: objeto(e.espiaram),
      dicasOrdem: objeto(e.dicasOrdem),
      sorteioDicas: objeto(e.sorteioDicas),
      foco: objeto(e.foco),
      programaN: Number(e.programaN) || 0
    };
  }
  const versaoDe = s => (s.estado.versao || 0) + '.' + (s.participante ? 1 : 0);
  function saida(s, comLista) {
    const r = { versao: versaoDe(s), estado: estadoPublico(s.estado), presentes: s.participante ? [{ nome: s.participante.nome }] : [], agora: Date.now() };
    if (comLista) r.participantes = s.participante ? [{ id: s.participante.id, nome: s.participante.nome }] : [];
    return r;
  }
  function gravar(s, mudar) {
    mudar(s.estado);
    s.estado.versao = (Number(s.estado.versao) || 0) + 1;
    s.estado.atualizadoEm = Date.now();
    return ok(saida(s, true));
  }

  // ---- Criar a partida a partir do jogo salvo (as respostas ficam só aqui dentro, como no servidor) ----
  function criar(corpo) {
    const op = corpo.programa;
    if (!programaElegivel(op)) return null;
    const respostas = {};
    const referencias = {};
    const ordens = {};
    const programa = JSON.parse(JSON.stringify(op));
    programa.partes.forEach((p, i) => {
      if (p.jogo) p.jogo.idTipo = tipoDoJogo(p.jogo); // jogo antigo, sem idTipo: passa a ter as regras do tipo dele
      const tabelas = p.jogo && p.jogo.idTipo === 'ordem_data' ? tabelasDaOrdem(p.jogo) : [];
      if (tabelas.length) { // "Ordem e data": cada tabela é uma rodada; a ordem certa (com as datas) fica só aqui dentro
        ordens[i] = tabelas.map(t => t.ordem);
        respostas[i] = tabelas.map(() => 'ordem');
        p.jogo.rodadas = tabelas.map((t, k) => ({ pergunta: 'Ordem ' + (k + 1), itens: t.itens }));
        p.jogo.itens = [];
        delete p.jogo.tabelas; delete p.jogo.ordem;
        return;
      }
      const rodadas = (p.jogo && Array.isArray(p.jogo.rodadas) ? p.jogo.rodadas : []).filter(r => r && texto(r.pergunta, 1800));
      respostas[i] = rodadas.map(r => texto(r.resposta, 600));
      if (rodadas.some(r => r.referencia)) referencias[i] = rodadas.map(r => texto(r.referencia, 3200));
      p.jogo.rodadas = rodadas.map(r => ({ pergunta: texto(r.pergunta, 1800) })); // só a pergunta vai para a tela
    });
    programa.modo = 'jogos';
    programa.solo = true;
    programa.nomes = [];
    programa.criadoEm = Date.now();
    let cod = '';
    do { cod = gerarCodigo(); } while (sessoes.has(cod));
    const chave = gerarTexto(40);
    const estado = { versao: 1, liberadas: [0], atual: 0, reveladas: {}, sorteio: null, cronometro: null, atualizadoEm: Date.now() };
    abrirComPrimeiraDica(estado, programa);
    sessoes.set(cod, { programa, respostas, referencias, ordens, chave, participante: null, estado });
    return ok({ sessao: cod, chave });
  }

  // ---- Ações ----
  function atenderSessao(s, cod, corpo) {
    const acao = String(corpo.acao || '');
    const dirigente = typeof corpo.chave === 'string' && corpo.chave.length >= 20 && corpo.chave === s.chave;
    const e = s.estado;
    const parte = Number(corpo.parte);
    const rodada = Number(corpo.rodada);
    const rodadas = () => (s.programa.partes[parte] && s.programa.partes[parte].jogo && s.programa.partes[parte].jogo.rodadas) || [];
    const parteValida = Number.isInteger(parte) && parte >= 0 && parte < s.programa.partes.length;
    const referenciaDaRodada = () => String(((s.referencias[parte] || [])[rodada]) || '');
    const revelarReferencia = ed => {
      const ref = referenciaDaRodada();
      if (!ref) return;
      ed.referenciasReveladas = Object.assign({}, ed.referenciasReveladas);
      ed.referenciasReveladas[parte] = Object.assign({}, ed.referenciasReveladas[parte], { [rodada]: ref });
    };

    if (acao === 'entrar') {
      if (corpo.chave && !dirigente) return falha(403, 'A chave deste aparelho não vale para este jogo.');
      if (!dirigente) return ok({ sessao: cod, precisaNome: true, titulo: s.programa.titulo, emoji: s.programa.emoji, nomes: [] });
      const nome = texto(corpo.nome, 40) || 'Jogador';
      if (!s.participante) s.participante = { id: gerarTexto(16), nome };
      return ok({ sessao: cod, programa: s.programa, participanteId: s.participante.id, dirigente: true, agora: Date.now(), nome: s.participante.nome, extras: null, versao: versaoDe(s), estado: estadoPublico(e), presentes: [{ nome: s.participante.nome }], participantes: [{ id: s.participante.id, nome: s.participante.nome }] });
    }
    if (acao === 'estado') {
      const versao = versaoDe(s);
      if (String(corpo.versao || '') === versao && corpo.presenca !== true) return ok({ versao, agora: Date.now() });
      return ok(saida(s, dirigente));
    }
    if (acao === 'sair') return ok({ ok: true });
    if (acao === 'encerrar') {
      if (!dirigente) return falha(403, 'Só quem administra o jogo pode fazer isso.');
      sessoes.delete(cod);
      return ok({ ok: true });
    }

    if (acao === 'responder') {
      if (!s.participante || corpo.participanteId !== s.participante.id) return falha(403, 'Entre no jogo com o seu nome para responder.');
      const r = rodadas()[rodada];
      if (!parteValida || !r || !Number.isInteger(rodada)) return falha(400, 'Questão inválida.');
      const textoResp = texto(corpo.texto, 200).replace(/\s+/g, ' ');
      if (!textoResp) return falha(400, 'Escreva a resposta.');
      if (((e.reveladas || {})[parte] || {})[rodada] || ((e.acertos || {})[parte] || {})[rodada]) return falha(409, 'Esta questão já foi respondida.');
      const certa = String((s.respostas[parte] || [])[rodada] || '');
      const confere = Boolean(certa) && respostaConfere(textoResp, certa, (s.programa.partes[parte].jogo || {}).idTipo || '');
      const nome = s.participante.nome;
      if ((((e.espiaram || {})[parte] || {})[rodada] || []).includes(nome)) return falha(403, 'Você viu a resposta desta questão (Ver só para mim) e não pode mais responder a ela.');
      const idTipo = (s.programa.partes[parte].jogo || {}).idTipo;
      if (idTipo === 'verdadeiro_falso' && certa && !confere) { // só duas respostas: errou, a resposta é revelada (sem pontos)
        return gravar(s, ed => {
          ed.erradas = Object.assign({}, ed.erradas);
          ed.erradas[parte] = Object.assign({}, ed.erradas[parte], { [rodada]: [...(((ed.erradas[parte] || {})[rodada]) || []), { nome, texto: textoResp }].slice(-10) });
          ed.reveladas = Object.assign({}, ed.reveladas);
          ed.reveladas[parte] = Object.assign({}, ed.reveladas[parte], { [rodada]: certa });
          revelarReferencia(ed);
        });
      }
      if (!confere) { // sozinho não há quem julgue: errou, a resposta vai para a lista das erradas e a questão continua aberta
        return gravar(s, ed => {
          ed.erradas = Object.assign({}, ed.erradas);
          ed.erradas[parte] = Object.assign({}, ed.erradas[parte], { [rodada]: [...(((ed.erradas[parte] || {})[rodada]) || []), { nome, texto: textoResp }].slice(-10) });
        });
      }
      return gravar(s, ed => {
        const total = totalDicas(r);
        const dadas = Math.min(total, Number(((ed.dicas || {})[parte] || {})[rodada]) || 0);
        const erros = ((((ed.erradas || {})[parte] || {})[rodada]) || []).filter(x => x && x.nome === nome).length;
        ed.envios = Object.assign({}, ed.envios);
        ed.envios[parte] = Object.assign({}, ed.envios[parte], { [rodada]: { nome, texto: textoResp, em: Date.now(), status: 'certa' } });
        ed.acertos = Object.assign({}, ed.acertos);
        ed.acertos[parte] = Object.assign({}, ed.acertos[parte], { [rodada]: { nome, pts: Math.max(0, Math.max(1, total - dadas + 1) - erros) } });
        ed.reveladas = Object.assign({}, ed.reveladas);
        ed.reveladas[parte] = Object.assign({}, ed.reveladas[parte], { [rodada]: certa });
        revelarReferencia(ed);
      });
    }

    // "Ordem e data": quem joga sozinho arruma a ordem e confere; pode tentar de novo (1 ponto por acontecimento, menos 1 por conferência errada).
    const revelarOrdem = (ed, certa) => {
      ed.ordensReveladas = Object.assign({}, ed.ordensReveladas);
      ed.ordensReveladas[parte] = Object.assign({}, ed.ordensReveladas[parte], { [rodada]: certa });
      ed.reveladas = Object.assign({}, ed.reveladas);
      ed.reveladas[parte] = Object.assign({}, ed.reveladas[parte], { [rodada]: 'ordem' });
    };
    const ordemCerta = () => ((s.ordens[parte] || [])[rodada]);
    if (acao === 'enviar-ordem') {
      if (!s.participante || corpo.participanteId !== s.participante.id) return falha(403, 'Entre com o seu nome para enviar a sua ordem.');
      const certa = ordemCerta();
      if (!parteValida || !Number.isInteger(rodada) || !Array.isArray(certa)) return falha(400, 'Rodada inválida.');
      if (((e.reveladas || {})[parte] || {})[rodada]) return falha(409, 'A ordem desta rodada já foi revelada.');
      const tentativa = (Array.isArray(corpo.ordem) ? corpo.ordem : []).slice(0, 12).map(t => texto(t, 600));
      if (tentativa.length !== certa.length) return falha(400, 'Mande todos os acontecimentos, na sua ordem.');
      const chave = t => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 280);
      const certos = tentativa.map((t, i) => (chave(t) === chave(certa[i].evento) ? i : -1)).filter(i => i >= 0);
      const acertou = certos.length === certa.length;
      const feitas = ((e.erradas || {})[parte] || {})[rodada] || [];
      if (feitas.length && JSON.stringify(feitas[feitas.length - 1].ordem) === JSON.stringify(tentativa)) return falha(409, 'Mude a ordem antes de conferir de novo.');
      return gravar(s, ed => {
        if (acertou) {
          ed.acertos = Object.assign({}, ed.acertos);
          ed.acertos[parte] = Object.assign({}, ed.acertos[parte], { [rodada]: { nome: s.participante.nome, pts: Math.max(0, certa.length - feitas.length) } });
          revelarOrdem(ed, certa);
        } else {
          ed.erradas = Object.assign({}, ed.erradas);
          ed.erradas[parte] = Object.assign({}, ed.erradas[parte], { [rodada]: [...feitas, { nome: s.participante.nome, ordem: tentativa, certos }].slice(-20) });
        }
      });
    }

    // ---- Daqui em diante, só quem administra (quem joga sozinho é o administrador) ----
    if (!dirigente) return falha(403, 'Só quem administra o jogo pode fazer isso.');

    if (acao === 'revelar-ordem') {
      const certa = ordemCerta();
      if (!parteValida || !Array.isArray(certa)) return falha(400, 'Esta rodada não tem ordem para revelar.');
      return gravar(s, ed => revelarOrdem(ed, certa));
    }

    // 6.16.53: as rodadas já jogadas deste jogo (guardadas no aparelho) voltam respondidas: as respostas, as referências e a ordem certa saem
    // daqui de dentro (nunca do pedido); os pontos ficam entre 0 e o máximo da rodada. As mesmas regras do servidor.
    if (acao === 'restaurar') {
      const pedidas = objeto(corpo.rodadas);
      const nome = texto(corpo.nome, 40) || (s.participante && s.participante.nome) || 'Jogador';
      return gravar(s, ed => {
        Object.entries(pedidas).slice(0, 30).forEach(([p, daParte]) => {
          const pi = Number(p);
          const parteOk = Number.isInteger(pi) && pi >= 0 && pi < s.programa.partes.length;
          if (!parteOk || !daParte || typeof daParte !== 'object') return;
          const respostas = s.respostas[pi] || [];
          Object.entries(daParte).slice(0, 80).forEach(([k, info]) => {
            const ri = Number(k);
            if (!Number.isInteger(ri) || ri < 0 || ri >= respostas.length || !info || typeof info !== 'object') return;
            const ninguem = info.ninguem === true;
            const ponto = max => Math.max(0, Math.min(max, Math.round(Number(info.pts) || 0)));
            const acerto = max => (ninguem ? { nome: '', pts: 0, ninguem: true } : { nome, pts: ponto(max) });
            ed.acertos = Object.assign({}, ed.acertos);
            const ordem = (s.ordens[pi] || [])[ri];
            if (Array.isArray(ordem)) {
              ed.ordensReveladas = Object.assign({}, ed.ordensReveladas, { [pi]: Object.assign({}, (ed.ordensReveladas || {})[pi], { [ri]: ordem }) });
              ed.reveladas = Object.assign({}, ed.reveladas, { [pi]: Object.assign({}, (ed.reveladas || {})[pi], { [ri]: 'ordem' }) });
              ed.acertos[pi] = Object.assign({}, ed.acertos[pi], { [ri]: acerto(ordem.length) });
              return;
            }
            const r = ((s.programa.partes[pi].jogo || {}).rodadas || [])[ri] || {};
            const total = Math.max(1, (String(r.pergunta || '').match(/Dica\s*\d+\s*:/gi) || []).length);
            const dicas = Math.max(0, Math.min(total, Math.round(Number(info.dicas) || 0)));
            if (dicas) ed.dicas = Object.assign({}, ed.dicas, { [pi]: Object.assign({}, (ed.dicas || {})[pi], { [ri]: dicas }) });
            ed.acertos[pi] = Object.assign({}, ed.acertos[pi], { [ri]: acerto(total + 1) }); // 6.16.57: sem nenhuma dica dada, a rodada vale total + 1
            ed.reveladas = Object.assign({}, ed.reveladas, { [pi]: Object.assign({}, (ed.reveladas || {})[pi], { [ri]: respostas[ri] }) });
            const ref = String(((s.referencias[pi] || [])[ri]) || '');
            if (ref) ed.referenciasReveladas = Object.assign({}, ed.referenciasReveladas, { [pi]: Object.assign({}, (ed.referenciasReveladas || {})[pi], { [ri]: ref }) });
          });
        });
      });
    }

    if (acao === 'voltar-inicio') return gravar(s, ed => { ed.liberadas = []; ed.atual = null; });
    if (acao === 'liberar' || acao === 'bloquear') {
      if (!parteValida) return falha(400, 'Parte inválida.');
      return gravar(s, ed => {
        const set = new Set(ed.liberadas || []);
        if (acao === 'liberar') set.add(parte); else set.delete(parte);
        ed.liberadas = [...set].sort((a, b) => a - b);
        if (acao === 'liberar') ed.atual = parte;
        else if (ed.atual === parte) ed.atual = ed.liberadas.length ? ed.liberadas[ed.liberadas.length - 1] : null;
      });
    }
    if (acao === 'revelar') {
      const respostas = s.respostas[parte] || [];
      if (!parteValida) return falha(400, 'Parte inválida.');
      if (s.ordens[parte]) return falha(400, 'Rodada inválida.'); // na ordem, quem revela é "revelar-ordem"
      if (!Number.isInteger(rodada) || rodada < 0 || rodada >= respostas.length) return falha(400, 'Rodada inválida.');
      return gravar(s, ed => {
        ed.reveladas = Object.assign({}, ed.reveladas);
        ed.reveladas[parte] = Object.assign({}, ed.reveladas[parte], { [rodada]: respostas[rodada] });
        revelarReferencia(ed);
      });
    }
    if (acao === 'espiar') {
      const respostas = s.respostas[parte] || [];
      if (!Number.isInteger(parte) || !Number.isInteger(rodada) || rodada < 0 || rodada >= respostas.length) return falha(400, 'Rodada inválida.');
      const r = { resposta: String(respostas[rodada] || ''), referencia: referenciaDaRodada() };
      if (s.participante && corpo.participanteId === s.participante.id) {
        const lista = ((e.espiaram || {})[parte] || {})[rodada] || [];
        if (!lista.includes(s.participante.nome)) {
          e.espiaram = Object.assign({}, e.espiaram);
          e.espiaram[parte] = Object.assign({}, e.espiaram[parte], { [rodada]: [...lista, s.participante.nome].slice(-20) });
          e.versao = (Number(e.versao) || 0) + 1;
          e.atualizadoEm = Date.now();
        }
        Object.assign(r, saida(s, true));
      }
      return ok(r);
    }
    if (acao === 'dica') {
      const r = rodadas()[rodada];
      if (!parteValida || !Number.isInteger(rodada) || !r) return falha(400, 'Rodada inválida.');
      const total = totalDicas(r);
      return gravar(s, ed => {
        ed.dicas = Object.assign({}, ed.dicas);
        const mapa = ed.dicas[parte] || {};
        const dadas = Number(mapa[rodada]) || 0;
        if (dadas >= total) return;
        ed.dicas[parte] = Object.assign({}, mapa, { [rodada]: dadas + 1 });
        const ordem = ((ed.dicasOrdem || {})[parte] || {})[rodada]; // dicas já sorteadas: a próxima "em ordem" é a menor que ainda não saiu
        if (Array.isArray(ordem)) {
          let prox = 0;
          while (ordem.includes(prox)) prox++;
          ed.dicasOrdem = Object.assign({}, ed.dicasOrdem);
          ed.dicasOrdem[parte] = Object.assign({}, ed.dicasOrdem[parte], { [rodada]: [...ordem, prox] });
        }
      });
    }
    if (acao === 'modo-dicas') { // só no Perfil bíblico: dicas sorteadas ou em ordem
      if (!parteValida || (s.programa.partes[parte].jogo || {}).idTipo !== 'perfil_biblico') return falha(400, 'O sorteio de dicas vale só para o Perfil bíblico.');
      return gravar(s, ed => {
        ed.sorteioDicas = Object.assign({}, ed.sorteioDicas);
        if (corpo.sorteio === true) { ed.sorteioDicas[parte] = true; sortearPrimeiraDica(ed, s.programa, parte, null); } else delete ed.sorteioDicas[parte];
      });
    }
    if (acao === 'sortear-dica') {
      const jogo = s.programa.partes[parte] && s.programa.partes[parte].jogo;
      const r = jogo && (jogo.rodadas || [])[rodada];
      if (!parteValida || !Number.isInteger(rodada) || !r) return falha(400, 'Rodada inválida.');
      if (jogo.idTipo !== 'perfil_biblico') return falha(400, 'O sorteio de dicas vale só para o Perfil bíblico.');
      if (((e.reveladas || {})[parte] || {})[rodada]) return falha(409, 'Esta questão já foi respondida.');
      const total = totalDicas(r);
      const dadas = Math.min(total, Number(((e.dicas || {})[parte] || {})[rodada]) || 0);
      const jaSairam = ((e.dicasOrdem || {})[parte] || {})[rodada] || Array.from({ length: dadas }, (_, i) => i);
      const faltam = Array.from({ length: total }, (_, i) => i).filter(i => !jaSairam.includes(i));
      if (!faltam.length) return falha(400, 'Todas as dicas já saíram.');
      const sorteada = faltam[sorteio(faltam.length)];
      return gravar(s, ed => {
        ed.dicasOrdem = Object.assign({}, ed.dicasOrdem);
        ed.dicasOrdem[parte] = Object.assign({}, ed.dicasOrdem[parte], { [rodada]: [...jaSairam, sorteada] });
        ed.dicas = Object.assign({}, ed.dicas);
        ed.dicas[parte] = Object.assign({}, ed.dicas[parte], { [rodada]: jaSairam.length + 1 });
      });
    }
    if (acao === 'pontuar') {
      const r = rodadas()[rodada];
      const respostas = s.respostas[parte] || [];
      const ninguem = corpo.ninguem === true;
      const nome = ninguem ? '' : texto(corpo.nome, 40).replace(/\s+/g, ' ');
      if (!parteValida || !Number.isInteger(rodada) || !r || rodada >= respostas.length || s.ordens[parte]) return falha(400, 'Rodada inválida.');
      if (!nome && !ninguem) return falha(400, 'Escolha quem acertou.');
      const total = totalDicas(r);
      const dadas = Math.min(total, Number(((e.dicas || {})[parte] || {})[rodada]) || 0);
      if (!dadas && !ninguem && (s.programa.partes[parte].jogo || {}).idTipo !== 'enigmas') return falha(400, 'Dê ao menos a primeira dica antes de pontuar.');
      const errosDoNome = ((((e.erradas || {})[parte] || {})[rodada]) || []).filter(x => x && x.nome === nome).length;
      const pts = ninguem ? 0 : Math.max(0, Math.max(1, total - dadas + 1) - errosDoNome);
      return gravar(s, ed => {
        ed.acertos = Object.assign({}, ed.acertos);
        ed.acertos[parte] = Object.assign({}, ed.acertos[parte], { [rodada]: ninguem ? { nome: '', pts: 0, ninguem: true } : { nome, pts } });
        ed.reveladas = Object.assign({}, ed.reveladas);
        ed.reveladas[parte] = Object.assign({}, ed.reveladas[parte], { [rodada]: respostas[rodada] });
        revelarReferencia(ed);
      });
    }
    if (acao === 'reiniciar') {
      const CAMPOS = ['dicas', 'dicasOrdem', 'reveladas', 'acertos', 'referenciasReveladas', 'envios', 'erradas', 'ordensReveladas', 'ordensEnviadas'];
      if (corpo.rodada === 'tudo') { // "Jogar novamente": a parte inteira volta ao começo (6.16.27: inclusive para quem tinha visto uma resposta)
        if (!parteValida) return falha(400, 'Parte inválida.');
        return gravar(s, ed => {
          [...CAMPOS, 'espiaram'].forEach(campo => {
            if (ed[campo] && ed[campo][parte] !== undefined) { const copia = Object.assign({}, ed[campo]); delete copia[parte]; ed[campo] = copia; }
          });
          if (ed.sorteioQuestao && ed.sorteioQuestao.parte === parte) ed.sorteioQuestao = null;
          abrirComPrimeiraDica(ed, s.programa, { parte });
        });
      }
      if (!parteValida || !Number.isInteger(rodada) || rodada < 0) return falha(400, 'Rodada inválida.');
      return gravar(s, ed => {
        CAMPOS.forEach(campo => {
          if (ed[campo] && ed[campo][parte]) { const copia = Object.assign({}, ed[campo][parte]); delete copia[rodada]; ed[campo] = Object.assign({}, ed[campo], { [parte]: copia }); }
        });
        abrirComPrimeiraDica(ed, s.programa, { parte, rodada });
      });
    }
    if (acao === 'foco') {
      if (!parteValida) return falha(400, 'Parte inválida.');
      if (!Number.isInteger(rodada) || rodada < 0 || rodada >= rodadas().length) return falha(400, 'Questão inválida.');
      return gravar(s, ed => {
        const f = objeto(ed.foco);
        ed.foco = Object.assign({}, f, { [parte]: { rodada, n: (Number((f[parte] || {}).n) || 0) + 1 } });
      });
    }
    // O que depende de internet: trocar o jogo por um novo (IA), apelar para a IA e os jogos de sorteio.
    return falha(503, 'Isto precisa de internet. Sem conexão, só funcionam as partidas sozinho.');
  }

  window.JogoLocal = {
    // O jogo salvo roda sem internet? (só a partida sozinho)
    disponivelOffline: jogo => jogoElegivel(jogo),
    // A sessão é daqui (da memória do aparelho)?
    ehLocal: cod => sessoes.has(String(cod || '').toUpperCase()),
    // semInternet: o aparelho está sem conexão (ou o servidor não respondeu): uma partida sozinho nova nasce aqui.
    atende(corpo, semInternet) {
      if (!corpo || typeof corpo !== 'object') return null;
      if (corpo.acao === 'criar') {
        if (!semInternet || !corpo.programa || corpo.programa.solo !== true) return null;
        return criar(corpo);
      }
      const cod = String(corpo.sessao || '').toUpperCase();
      const s = sessoes.get(cod);
      if (!s) return null;
      try {
        return atenderSessao(s, cod, corpo);
      } catch (erro) {
        return falha(500, 'Não consegui atender a partida neste aparelho.');
      }
    }
  };
})();
