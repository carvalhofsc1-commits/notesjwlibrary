/*
  Sincronização entre aparelhos (6.16.02) — parte sem tela: código, cifra e junção registro a registro.
  Portada do NoteFin. Os dados saem do aparelho já cifrados (AES-GCM, chave derivada do código); o servidor guarda só o pacote.
  Funciona no navegador (window.NoteSinc) e no Node (testes).
*/
(function (raiz) {
  'use strict';
  const cripto = raiz.crypto || (typeof require === 'function' ? require('node:crypto').webcrypto : null);

  // ---------- Junção registro a registro ----------
  // "meta" guarda, por coleção e por registro, quando ele mudou (t), a impressão do conteúdo (h) ou se foi excluído (d).
  const textoEstavel = (v) => {
    if (Array.isArray(v)) return '[' + v.map(textoEstavel).join(',') + ']';
    if (v && typeof v === 'object') {
      return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + textoEstavel(v[k])).join(',') + '}';
    }
    return JSON.stringify(v === undefined ? null : v);
  };
  const impressao = (v) => {
    const s = textoEstavel(v);
    let a = 0x811c9dc5;
    let b = 0x01000193;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      a = Math.imul(a ^ c, 0x01000193) >>> 0;
      b = Math.imul(b ^ c, 0x85ebca6b) >>> 0;
    }
    return a.toString(36) + '.' + b.toString(36) + '.' + s.length;
  };

  // Marca o que mudou desde a última conferência. O horário nunca anda para trás num mesmo registro.
  function carimbar(dados, meta, colecoes, agora) {
    meta = meta || {};
    const novo = { ...meta };
    let mudou = false;
    for (const nome of colecoes) {
      const anterior = meta[nome] || {};
      const atual = { ...anterior };
      const presentes = new Set();
      for (const item of dados[nome] || []) {
        presentes.add(item.id);
        const h = impressao(item);
        const e = anterior[item.id];
        if (!e || e.d || e.h !== h) {
          atual[item.id] = { h, t: Math.max(agora, e ? e.t + 1 : 0) };
          mudou = true;
        }
      }
      for (const [id, e] of Object.entries(anterior)) {
        if (!presentes.has(id) && !e.d) {
          atual[id] = { d: 1, t: Math.max(agora, e.t + 1) };
          mudou = true;
        }
      }
      novo[nome] = atual;
    }
    return { meta: novo, mudou };
  }

  // Para cada registro vale a mudança mais recente (inclusive exclusão). O resultado é o mesmo nos dois aparelhos.
  function mesclar(local, remoto, colecoes) {
    const dados = {};
    const meta = {};
    for (const nome of colecoes) {
      const ml = (local.meta && local.meta[nome]) || {};
      const mr = (remoto.meta && remoto.meta[nome]) || {};
      const porId = (lista) => new Map((lista || []).map((x) => [x.id, x]));
      const dl = porId(local.dados[nome]);
      const dr = porId(remoto.dados[nome]);
      const ids = [...new Set([...dl.keys(), ...dr.keys(), ...Object.keys(ml), ...Object.keys(mr)])];
      dados[nome] = [];
      meta[nome] = {};
      for (const id of ids) {
        const versao = (m, d) => {
          const e = m[id];
          const item = d.get(id);
          if (e && e.d) return { t: e.t, d: 1, chave: '' };
          if (!item) return null;
          return { t: e ? e.t : 0, item, chave: textoEstavel(item) };
        };
        const a = versao(ml, dl);
        const b = versao(mr, dr);
        let v = a || b;
        if (a && b && (b.t > a.t || (b.t === a.t && b.chave > a.chave))) v = b;
        if (!v) continue;
        if (v.d) meta[nome][id] = { d: 1, t: v.t };
        else {
          dados[nome].push(v.item);
          meta[nome][id] = { h: impressao(v.item), t: v.t };
        }
      }
    }
    const difere = (outro) => colecoes.some((nome) => {
      const m = (outro.meta && outro.meta[nome]) || {};
      const presentes = new Map((outro.dados[nome] || []).map((x) => [x.id, x]));
      if (presentes.size !== dados[nome].length) return true;
      if (dados[nome].some((x) => !presentes.has(x.id) || impressao(presentes.get(x.id)) !== meta[nome][x.id].h)) return true;
      return Object.keys(meta[nome]).some((id) => !m[id] || m[id].t !== meta[nome][id].t || Boolean(m[id].d) !== Boolean(meta[nome][id].d));
    });
    return { dados, meta, mudouLocal: difere(local), mudouRemoto: difere(remoto) };
  }

  // ---------- Código e criptografia ----------
  const LETRAS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  const TAMANHO = 25; // 125 bits sorteados

  function gerarCodigo() {
    const sorteio = cripto.getRandomValues(new Uint8Array(TAMANHO));
    return [...sorteio].map((b) => LETRAS[b & 31]).join('').replace(/(.{5})(?=.)/g, '$1-');
  }

  // Aceita minúsculas, espaços e as trocas comuns (O por 0, I e L por 1). Devolve null se não for um código.
  function normalizarCodigo(texto) {
    const limpo = String(texto || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
    if (limpo.length !== TAMANHO || [...limpo].some((c) => !LETRAS.includes(c))) return null;
    return limpo.replace(/(.{5})(?=.)/g, '$1-');
  }

  const sha = async (texto) => new Uint8Array(await cripto.subtle.digest('SHA-256', new TextEncoder().encode(texto)));

  // O servidor conhece só o identificador; a chave que abre os dados nunca sai do aparelho.
  async function chaves(codigo) {
    const c = normalizarCodigo(codigo);
    if (!c) throw new Error('Código de sincronização inválido.');
    const id = [...await sha('notestyle-sinc-id:' + c)].map((b) => b.toString(16).padStart(2, '0')).join('');
    const chave = await cripto.subtle.importKey('raw', await sha('notestyle-sinc-chave:' + c), 'AES-GCM', false, ['encrypt', 'decrypt']);
    return { id, chave };
  }

  const fluxo = async (bytes, transformacao) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(transformacao)).arrayBuffer());
  const paraBase64 = (bytes) => {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const deBase64 = (texto) => Uint8Array.from(atob(texto), (c) => c.charCodeAt(0));

  // Formato: 1 byte (1 = compactado) + 12 bytes de vetor + conteúdo cifrado (AES-GCM, preso ao identificador).
  async function cifrar(objeto, { id, chave }) {
    let bytes = new TextEncoder().encode(JSON.stringify(objeto));
    const compactar = typeof CompressionStream === 'function';
    if (compactar) bytes = await fluxo(bytes, new CompressionStream('gzip'));
    const iv = cripto.getRandomValues(new Uint8Array(12));
    const cifrado = new Uint8Array(await cripto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(id) }, chave, bytes));
    const saida = new Uint8Array(13 + cifrado.length);
    saida[0] = compactar ? 1 : 0;
    saida.set(iv, 1);
    saida.set(cifrado, 13);
    return paraBase64(saida);
  }

  async function decifrar(texto, { id, chave }) {
    const tudo = deBase64(texto);
    let bytes;
    try {
      bytes = new Uint8Array(await cripto.subtle.decrypt({ name: 'AES-GCM', iv: tudo.subarray(1, 13), additionalData: new TextEncoder().encode(id) }, chave, tudo.subarray(13)));
    } catch (e) {
      throw new Error('Não foi possível abrir os dados da nuvem com este código.');
    }
    if (tudo[0] === 1) {
      if (typeof DecompressionStream !== 'function') throw new Error('Atualize o navegador deste aparelho para sincronizar.');
      bytes = await fluxo(bytes, new DecompressionStream('gzip'));
    }
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  const api = { impressao, carimbar, mesclar, gerarCodigo, normalizarCodigo, chaves, cifrar, decifrar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.NoteSinc = api;
})(typeof window !== 'undefined' ? window : globalThis);
