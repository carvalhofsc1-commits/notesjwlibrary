// Sincronização entre aparelhos (6.16.02): guarda no armazenamento privado um pacote cifrado por código de sincronização.
// O servidor não conhece o código nem a chave: recebe só o identificador (hash) e o conteúdo já cifrado no aparelho.
// Só quem tem um código de acesso do app (pesquisa, leitura ou administrador) pode gravar. Tudo é opcional: sem usar a tela de
// sincronização em Ajustes, nada disto é chamado.
import { recursoCodigoValido } from "./_acessoSite.mjs";
import { blobConfigurado, del, ehConflito, get, put } from "./_blob.mjs";
import { erro, origemPermitida } from "./_comum.mjs";

const MAX_CONTEUDO = 8 * 1024 * 1024; // texto base64
const caminho = (id) => `sincronia/${id}.json`;

// O código de acesso do pedido: o de pesquisa, o de leitura ou a senha de administrador (que vale para todos).
export function acessoDaSincronia(corpo) {
  const codigo = typeof corpo.codigo === "string" ? corpo.codigo : "";
  return Boolean(codigo) && (recursoCodigoValido("pesquisa", codigo, corpo.aparelhoId) || recursoCodigoValido("leitura", codigo, corpo.aparelhoId));
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return erro(res, 405, "Método não permitido.");
  }
  if (!origemPermitida(req.headers.origin)) return erro(res, 403, "Origem não permitida.");
  const corpo = req.body && typeof req.body === "object" ? req.body : {};
  if (!acessoDaSincronia(corpo)) return erro(res, 403, "Para sincronizar, salve um código de pesquisa, de leitura ou a senha de administrador em Ajustes → Autorização de acessos.");
  const id = String(corpo.id || "");
  if (!/^[0-9a-f]{64}$/.test(id)) return erro(res, 400, "Identificador de sincronização inválido.");
  if (!blobConfigurado()) return erro(res, 503, "O armazenamento não está configurado no servidor.");

  try {
    // Só o número da versão: o app usa para saber se outro aparelho gravou, sem baixar os dados.
    if (corpo.acao === "versao") {
      const r = await get(caminho(id), { comVersao: true });
      return res.status(200).json({ ok: true, existe: Boolean(r), versao: r ? r.versao : "" });
    }
    if (corpo.acao === "ler") {
      const r = await get(caminho(id), { comVersao: true });
      if (!r) return res.status(200).json({ ok: true, existe: false });
      if (corpo.versao && corpo.versao === r.versao) return res.status(200).json({ ok: true, existe: true, igual: true, versao: r.versao });
      const guardado = JSON.parse(Buffer.from(r.stream).toString("utf8"));
      return res.status(200).json({ ok: true, existe: true, versao: r.versao, conteudo: guardado.conteudo, atualizadoEm: guardado.atualizadoEm });
    }
    if (corpo.acao === "gravar") {
      const conteudo = corpo.conteudo;
      if (typeof conteudo !== "string" || !conteudo || !/^[A-Za-z0-9+/=]+$/.test(conteudo.slice(0, 200))) return erro(res, 400, "Conteúdo de sincronização inválido.");
      if (conteudo.length > MAX_CONTEUDO) return erro(res, 413, "Os dados são grandes demais para sincronizar.");
      const atualizadoEm = new Date().toISOString();
      // "0" = só grava se ainda não existir; senão, só se ninguém gravou desde a leitura.
      const gravado = await put(caminho(id), JSON.stringify({ conteudo, atualizadoEm }), {
        contentType: "application/json",
        seVersao: String(corpo.versao || "0"),
      });
      return res.status(200).json({ ok: true, versao: gravado.versao, atualizadoEm });
    }
    if (corpo.acao === "apagar") {
      await del(caminho(id));
      return res.status(200).json({ ok: true });
    }
    return erro(res, 400, "Ação desconhecida.");
  } catch (e) {
    if (ehConflito(e)) return erro(res, 409, "Outro aparelho gravou ao mesmo tempo.");
    console.error("API sync falhou:", e && (e.stack || e.message));
    return erro(res, 502, "Não foi possível acessar a sincronização agora.");
  }
}
