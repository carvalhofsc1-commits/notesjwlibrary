/*
  IA offline (fase 1): modelo de linguagem pequeno que roda no próprio aparelho (WebLLM + WebGPU), sem enviar nada a servidores.
  Opcional e desligada por padrão. O motor (vendor/web-llm) e o modelo só são baixados quando a pessoa toca em "Ativar" em Ajustes.
  Este arquivo concentra tudo da IA offline: suporte, download, geração, divisão de matérias longas e cancelamento.
  O ponto único de geração é IaLocal.gerar(); a fase 2 (comparar modelos) e a 3 (trocar o modelo) mexem só nele e na lista MODELOS.
*/
(function (raiz) {
  'use strict';

  // Modelos oferecidos (ids do WebLLM). mb = tamanho aproximado do download.
  const MODELOS = [
    { id: 'Qwen3-1.7B-q4f16_1-MLC', nome: 'Qwen3 1.7B (recomendado)', mb: 1100, padrao: true },
    { id: 'Qwen3-0.6B-q4f16_1-MLC', nome: 'Qwen3 0.6B (leve, qualidade menor)', mb: 400, leve: true }
  ];
  const CHAVE_MODELO = 'jwLibraryNoteAplicarIaLocalModeloV1';
  // Se o aparelho fica sem memória ao carregar o modelo, o sistema fecha o app sem aviso. Por isso o app marca "carregando" antes de
  // carregar e apaga a marca quando termina: se a marca ainda estiver aí na abertura seguinte, aquele modelo derrubou o app neste aparelho.
  const CHAVE_CARREGANDO = 'jwLibraryNoteAplicarIaLocalCarregandoV1';
  const CHAVE_FALHOU = 'jwLibraryNoteAplicarIaLocalFalhouV1';
  let quedaDetectada = '';
  try {
    const c = localStorage.getItem(CHAVE_CARREGANDO);
    if (c) {
      quedaDetectada = c;
      localStorage.removeItem(CHAVE_CARREGANDO);
      const f = JSON.parse(localStorage.getItem(CHAVE_FALHOU) || '[]');
      if (!f.includes(c)) f.push(c);
      localStorage.setItem(CHAVE_FALHOU, JSON.stringify(f));
    }
  } catch (e) { /* sem localStorage */ }
  const falhou = (id) => { try { return JSON.parse(localStorage.getItem(CHAVE_FALHOU) || '[]').includes(id); } catch (e) { return false; } };
  const limparFalha = (id) => { try { localStorage.setItem(CHAVE_FALHOU, JSON.stringify(JSON.parse(localStorage.getItem(CHAVE_FALHOU) || '[]').filter(x => x !== id))); } catch (e) { /* ok */ } };
  const ehCelular = () => /android|iphone|ipad|ipod|mobile/i.test((raiz.navigator && raiz.navigator.userAgent) || '') || Boolean(raiz.navigator && raiz.navigator.deviceMemory && raiz.navigator.deviceMemory <= 4);
  const AVISO_FINAL = 'Gerado pela IA offline';
  const TAMANHO_PARTE = 4200; // caracteres por parte (a janela do modelo é de 4096 tokens, com a resposta junto)

  let modulo = null;      // o WebLLM (import dinâmico)
  let motor = null;       // o motor no Worker
  let modeloCarregado = ''; // id do modelo que está no motor
  let cancelado = false;
  let ocupado = false;

  function suporte() {
    if (!raiz.isSecureContext) return { ok: false, motivo: 'A IA offline só funciona em conexão segura (https).' };
    if (!raiz.navigator || !raiz.navigator.gpu) return { ok: false, motivo: 'Este aparelho ou navegador não tem WebGPU, que a IA offline exige. Em computadores, use o Chrome ou o Edge atualizados; em celulares, o Chrome do Android recente.' };
    if (typeof Worker !== 'function') return { ok: false, motivo: 'Este navegador não permite rodar a IA offline.' };
    return { ok: true, motivo: '' };
  }

  // Confere também se existe uma placa de vídeo utilizável (há navegadores que têm navigator.gpu mas nenhum adaptador).
  async function suporteReal() {
    const s = suporte();
    if (!s.ok) return s;
    try {
      const adaptador = await raiz.navigator.gpu.requestAdapter();
      if (!adaptador) return { ok: false, motivo: 'Este aparelho não tem uma placa de vídeo compatível com a IA offline (WebGPU sem adaptador). Tente em outro aparelho ou navegador, com os drivers atualizados.' };
    } catch (e) {
      return { ok: false, motivo: 'Não consegui acessar a placa de vídeo para a IA offline.' };
    }
    return { ok: true, motivo: '' };
  }

  function modeloEscolhido() {
    let id = '';
    try { id = localStorage.getItem(CHAVE_MODELO) || ''; } catch (e) { id = ''; }
    const escolhido = MODELOS.find(m => m.id === id);
    // Escolha da pessoa vale, a não ser que esse modelo tenha derrubado o app neste aparelho; sem escolha, o celular começa pelo leve.
    if (escolhido && !falhou(escolhido.id)) return escolhido;
    if (escolhido || ehCelular()) return MODELOS.find(m => m.leve);
    return MODELOS.find(m => m.padrao);
  }
  function escolherModelo(id) {
    if (!MODELOS.some(m => m.id === id)) return;
    try { localStorage.setItem(CHAVE_MODELO, id); } catch (e) { /* sem localStorage */ }
  }

  async function carregarModulo() {
    if (!modulo) modulo = await import('./vendor/web-llm/web-llm.js');
    return modulo;
  }

  async function baixado(id) {
    try { return await (await carregarModulo()).hasModelInCache(id); } catch (e) { return false; }
  }

  // Baixa (se preciso) e carrega o modelo. aoProgresso({ texto, fracao }) é chamado durante o download.
  async function carregar(id, aoProgresso) {
    const s = await suporteReal();
    if (!s.ok) throw new Error(s.motivo);
    if (motor && modeloCarregado === id) return motor;
    const web = await carregarModulo();
    if (motor) { try { await motor.unload(); } catch (e) { /* já descarregado */ } motor = null; modeloCarregado = ''; }
    try {
      if (raiz.navigator.storage && raiz.navigator.storage.persist) raiz.navigator.storage.persist().catch(() => {});
    } catch (e) { /* sem permissão: o navegador decide */ }
    const worker = new Worker('ia-local-worker.js', { type: 'module' });
    try { localStorage.setItem(CHAVE_CARREGANDO, id); } catch (e) { /* sem localStorage */ }
    try {
      // Se o Worker não conseguir nem iniciar (arquivo, módulo ou memória), o erro vem como evento e o carregamento ficaria pendurado.
      const falhaDoWorker = new Promise((_, rejeitar) => {
        worker.addEventListener('error', (ev) => rejeitar(new Error('Erro no trabalhador da IA offline: ' + (ev && ev.message ? ev.message : 'não consegui iniciá-lo') + (ev && ev.filename ? ' (' + String(ev.filename).split('/').pop() + ':' + ev.lineno + ')' : ''))));
      });
      motor = await Promise.race([web.CreateWebWorkerMLCEngine(worker, id, {
        initProgressCallback: (p) => { if (aoProgresso) aoProgresso({ texto: String(p.text || ''), fracao: Number(p.progress) || 0 }); }
      }), falhaDoWorker]);
    } finally {
      try { localStorage.removeItem(CHAVE_CARREGANDO); } catch (e) { /* ok */ }
    }
    limparFalha(id); // carregou: este modelo cabe no aparelho
    modeloCarregado = id;
    return motor;
  }

  async function remover(id) {
    if (motor && modeloCarregado === id) { try { await motor.unload(); } catch (e) { /* ok */ } motor = null; modeloCarregado = ''; }
    const web = await carregarModulo();
    await web.deleteModelAllInfoInCache(id);
  }

  function cancelar() {
    cancelado = true;
    if (motor) { try { motor.interruptGenerate(); } catch (e) { /* nada gerando */ } }
  }

  // O ponto único de geração: manda o pedido ao modelo e devolve o texto (mostrando o que chega por aoTexto).
  let geradorDeTeste = null; // só para os testes automáticos (sem placa de vídeo)
  async function gerar({ sistema, usuario, maxTokens = 500, temperatura = 0.3, aoTexto }) {
    if (geradorDeTeste) return limpar(await geradorDeTeste({ sistema, usuario, maxTokens, aoTexto, cancelado: () => cancelado }));
    if (!motor) throw new Error('A IA offline ainda não está carregada.');
    const fluxo = await motor.chat.completions.create({
      messages: [{ role: 'system', content: sistema }, { role: 'user', content: usuario }],
      stream: true,
      temperature: temperatura,
      top_p: 0.9,
      max_tokens: maxTokens,
      extra_body: { enable_thinking: false } // Qwen3: sem a etapa de "pensar" (mais rápido e sem texto extra)
    });
    let texto = '';
    for await (const pedaco of fluxo) {
      texto += (pedaco.choices[0] && pedaco.choices[0].delta && pedaco.choices[0].delta.content) || '';
      if (aoTexto) aoTexto(texto);
      if (cancelado) break;
    }
    return limpar(texto);
  }

  // O texto de um erro de qualquer tipo (o WebLLM e o Worker às vezes lançam texto, evento ou objeto sem "message").
  function detalheErro(e) {
    if (e === undefined || e === null) return 'sem detalhe';
    if (typeof e === 'string') return e;
    if (e.message) return (e.name && e.name !== 'Error' ? e.name + ': ' : '') + e.message;
    if (e.name) return e.name;
    try {
      const j = JSON.stringify(e, Object.getOwnPropertyNames(e));
      return j && j !== '{}' ? j.slice(0, 300) : Object.prototype.toString.call(e) + (e.type ? ' (' + e.type + ')' : '');
    } catch (x) { return String(e); }
  }

  // Tira restos do modelo (etiquetas de raciocínio) e troca palavras que o app nunca usa.
  function limpar(texto) {
    return String(texto || '')
      .replace(/<think>[\s\S]*?<\/think>/g, '')
      .replace(/<\/?think>/g, '')
      // Nunca "culto": sempre "reunião" (com o artigo no feminino).
      .replace(/\b(o|do|no|ao|um|este|esse|aquele|pelo)\s+culto\b/gi, (m, a) => ({ o: 'a', do: 'da', no: 'na', ao: 'à', um: 'uma', este: 'esta', esse: 'essa', aquele: 'aquela', pelo: 'pela' })[a.toLowerCase()] + ' reunião')
      .replace(/\b(os|dos|nos|aos|uns|pelos)\s+cultos\b/gi, (m, a) => ({ os: 'as', dos: 'das', nos: 'nas', aos: 'às', uns: 'umas', pelos: 'pelas' })[a.toLowerCase()] + ' reuniões')
      .replace(/\bcultos?\b/gi, m => (m.toLowerCase() === 'cultos' ? 'reuniões' : 'reunião'))
      .trim();
  }

  // Divide a matéria em partes que caibam no modelo, cortando em parágrafos (ou frases, se um parágrafo for enorme).
  function dividir(texto, tamanho = TAMANHO_PARTE) {
    const paragrafos = String(texto || '').replace(/\r/g, '').split(/\n{1,}/).map(p => p.trim()).filter(Boolean);
    const unidades = [];
    paragrafos.forEach(p => {
      if (p.length <= tamanho) { unidades.push(p); return; }
      const frases = p.match(/[^.!?]+[.!?]+\s*|[^.!?]+$/g) || [p];
      let atual = '';
      frases.forEach(f => {
        if ((atual + f).length > tamanho && atual) { unidades.push(atual.trim()); atual = ''; }
        if (f.length > tamanho) { for (let i = 0; i < f.length; i += tamanho) unidades.push(f.slice(i, i + tamanho)); } else atual += f;
      });
      if (atual.trim()) unidades.push(atual.trim());
    });
    const partes = [];
    let atual = '';
    unidades.forEach(u => {
      if (atual && (atual + '\n' + u).length > tamanho) { partes.push(atual); atual = u; } else atual = atual ? atual + '\n' + u : u;
    });
    if (atual) partes.push(atual);
    return partes;
  }

  const REGRAS = 'Responda sempre em português do Brasil, com linguagem simples e respeitosa. Use só o que está no texto fornecido; não invente fatos nem versículos. Fale em "reunião", nunca "culto".';

  const TAREFAS = {
    resumir: {
      nome: 'Resumir',
      parte: 'Resuma esta parte do texto em tópicos curtos (no máximo 6), com as ideias principais.',
      final: 'Com os resumos das partes abaixo, escreva um resumo único e organizado em tópicos curtos, sem repetir ideias.',
      tokensParte: 350, tokensFinal: 600
    },
    responder: {
      nome: 'Responder a pergunta',
      parte: (extra) => 'Pergunta: ' + extra + '\nAnote, em tópicos curtos, só o que esta parte do texto diz que ajuda a responder a pergunta. Se não houver nada útil, escreva apenas "nada".',
      final: (extra) => 'Pergunta: ' + extra + '\nCom as anotações abaixo, escreva uma resposta curta (2 a 4 frases), clara e com palavras de quem está comentando numa reunião.',
      tokensParte: 300, tokensFinal: 400
    },
    esboco: {
      nome: 'Esboço de discurso',
      parte: 'Anote, em tópicos curtos, os pontos principais desta parte do texto e os textos bíblicos citados.',
      final: 'Com as anotações abaixo, monte o esboço de um discurso curto: um título, uma introdução de uma frase, três pontos principais (cada um com uma frase de desenvolvimento e, se houver nas anotações, um texto bíblico) e uma conclusão de uma frase.',
      tokensParte: 350, tokensFinal: 700
    }
  };

  const texto = (v, extra) => (typeof v === 'function' ? v(extra) : v);

  // Executa uma tarefa sobre a matéria (de qualquer tamanho). aoProgresso({ passo, total, texto }); aoTexto(parcial) mostra o texto final chegando.
  async function processar({ tarefa, matéria, extra, aoProgresso, aoTexto }) {
    const t = TAREFAS[tarefa];
    if (!t) throw new Error('Tarefa desconhecida.');
    if (ocupado) throw new Error('A IA offline já está trabalhando.');
    ocupado = true;
    cancelado = false;
    try {
      const partes = dividir(matéria);
      if (!partes.length) throw new Error('Cole primeiro a matéria no campo.');
      const total = partes.length + (partes.length > 1 || tarefa !== 'resumir' ? 1 : 0);
      let anotacoes = [];
      if (partes.length === 1 && tarefa === 'resumir') {
        if (aoProgresso) aoProgresso({ passo: 1, total: 1, texto: 'Resumindo…' });
        const r = await gerar({ sistema: REGRAS, usuario: texto(t.parte, extra) + '\n\nTEXTO:\n' + partes[0], maxTokens: t.tokensFinal, aoTexto });
        if (cancelado) throw Object.assign(new Error('Cancelado.'), { cancelado: true });
        return r + '\n\n' + AVISO_FINAL;
      }
      for (let i = 0; i < partes.length; i++) {
        if (cancelado) throw Object.assign(new Error('Cancelado.'), { cancelado: true });
        if (aoProgresso) aoProgresso({ passo: i + 1, total, texto: 'Lendo a parte ' + (i + 1) + ' de ' + partes.length + '…' });
        const r = await gerar({ sistema: REGRAS, usuario: texto(t.parte, extra) + '\n\nTEXTO:\n' + partes[i], maxTokens: t.tokensParte });
        if (cancelado) throw Object.assign(new Error('Cancelado.'), { cancelado: true });
        if (r && !/^nada\W*$/i.test(r)) anotacoes.push(r);
      }
      // Muitas anotações: junta em rodadas até caberem numa só passada.
      while (anotacoes.join('\n\n').length > TAMANHO_PARTE && anotacoes.length > 1) {
        const grupos = dividir(anotacoes.join('\n\n'), TAMANHO_PARTE);
        if (grupos.length >= anotacoes.length) break;
        const novas = [];
        for (const g of grupos) {
          if (cancelado) throw Object.assign(new Error('Cancelado.'), { cancelado: true });
          novas.push(await gerar({ sistema: REGRAS, usuario: 'Junte estas anotações em tópicos curtos, sem repetir.\n\n' + g, maxTokens: t.tokensParte }));
        }
        anotacoes = novas;
      }
      if (!anotacoes.length) return 'Não encontrei nada no texto que ajude nisso.\n\n' + AVISO_FINAL;
      if (aoProgresso) aoProgresso({ passo: total, total, texto: 'Escrevendo o resultado…' });
      const final = await gerar({ sistema: REGRAS, usuario: texto(t.final, extra) + '\n\nANOTAÇÕES:\n' + anotacoes.join('\n\n'), maxTokens: t.tokensFinal, aoTexto });
      if (cancelado) throw Object.assign(new Error('Cancelado.'), { cancelado: true });
      return final + '\n\n' + AVISO_FINAL;
    } finally {
      ocupado = false;
    }
  }

  raiz.IaLocal = { MODELOS, TAREFAS, AVISO_FINAL, suporte, suporteReal, detalheErro, quedaDetectada: () => quedaDetectada, falhou, modeloEscolhido, escolherModelo, baixado, carregar, remover, cancelar, gerar, dividir, processar, limpar,
    _definirGerador: (f) => { geradorDeTeste = f; }, estaCarregado: (id) => Boolean(motor && modeloCarregado === id), ocupada: () => ocupado };
})(typeof window !== 'undefined' ? window : globalThis);
