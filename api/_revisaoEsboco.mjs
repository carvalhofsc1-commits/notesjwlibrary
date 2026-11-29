// Revisão de um esboço próprio (6.15.69): o esboço feito pelo orador (ou por outra pessoa), sem base num esboço da organização.
// Nas revisões "gramatical" e "melhorias" a IA não devolve o esboço: devolve só as linhas que mudaram, e o servidor as aplica sobre o
// texto original. Assim o que não precisava mudar continua exatamente igual, e cada correção gramatical é conferida (não pode trocar
// números nem reescrever a frase). A revisão "profunda" devolve o texto inteiro.

export const NIVEIS_REVISAO = {
  gramatical: "REVISÃO GRAMATICAL",
  melhorias: "REVISÃO COM PEQUENAS MELHORIAS",
  profunda: "REVISÃO PROFUNDA",
};

export const MAX_TEXTO_REVISAO = 30000;
export const MIN_TEXTO_REVISAO = 80;
const MAX_LINHAS_NOVAS = 15;

// As marcas da formatação do app: **negrito**, __itálico__ e ==grifo==.
export const semMarcas = (t) => String(t || "").replace(/\*\*|__|==/g, "");
const contar = (t, marca) => String(t).split(marca).length - 1;
const mesmasMarcas = (a, b) => ["**", "__", "=="].every((m) => contar(a, m) === contar(b, m));
const numeros = (t) => (String(t).match(/\d+/g) || []).join(" ");
// O começo da linha que não é fala: o recuo e o marcador de lista ("• ", "- ", "2. ", "a) ").
const PREFIXO = /^[ \t]*(?:(?:[•◦▪‣–—*-]|\d{1,3}[.)]|[a-zA-Z]\))[ \t]+)?/;

// O texto limpo para o pedido: quebras de linha iguais e sem espaços no fim das linhas.
export function textoParaRevisar(valor) {
  return typeof valor === "string" ? valor.replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").replace(/^\n+|\n+$/g, "") : "";
}

// "[1] linha" para cada linha com texto (as vazias contam na numeração, mas não vão).
export function numerarLinhas(texto) {
  return texto
    .split("\n")
    .map((linha, i) => (linha.trim() ? `[${i + 1}] ${linha}` : ""))
    .filter(Boolean)
    .join("\n");
}

// Quantas letras é preciso trocar, tirar ou pôr para ir de um texto ao outro.
export function distancia(a, b) {
  if (a === b) return 0;
  let anterior = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const atual = [i];
    for (let j = 1; j <= b.length; j++) atual[j] = Math.min(anterior[j] + 1, atual[j - 1] + 1, anterior[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    anterior = atual;
  }
  return anterior[b.length];
}

// A correção de uma linha continua sendo só gramática? Devolve "" (sim) ou o motivo para descartá-la.
export function motivoDeDescarte(original, nova) {
  const a = semMarcas(original).trim();
  const b = semMarcas(nova).trim();
  if (!mesmasMarcas(original, nova)) return "mudava a formatação";
  if (numeros(a) !== numeros(b)) return "mudava números";
  const palavras = (t) => (t ? t.split(/\s+/).length : 0);
  if (Math.abs(palavras(a) - palavras(b)) > Math.max(2, Math.ceil(palavras(a) * 0.12))) return "reescrevia a frase";
  if (distancia(a, b) > Math.max(8, Math.ceil(a.length * 0.22))) return "reescrevia a frase";
  return "";
}

// Uma linha devolvida pela IA: numa linha só e sem o número entre colchetes que ela às vezes repete.
const umaLinha = (t) => String(t || "").replace(/\r?\n+/g, " ").replace(/^\s*\[\d{1,4}\]\s?/, "").replace(/[ \t]+$/, "");

// Aplica as linhas mudadas (e, nas "melhorias", as novas) sobre o texto. "limpar" é a limpeza das falas da IA (vocabulário e fontes).
export function aplicarRevisaoPorLinhas(texto, saida, nivel, limpar = (t) => t) {
  const originais = texto.split("\n");
  const linhas = [...originais];
  const mudancas = [];
  let descartadas = 0;
  const feitas = new Set();
  for (const item of Array.isArray(saida?.linhas) ? saida.linhas : []) {
    const i = Math.round(Number(item?.n)) - 1;
    if (!(i >= 0 && i < originais.length) || feitas.has(i) || !originais[i].trim()) continue;
    const original = originais[i];
    const corpo = umaLinha(item.texto).replace(PREFIXO, "");
    if (!corpo.trim()) continue;
    const prefixoNovo = umaLinha(item.texto).match(PREFIXO)[0];
    // Na gramatical o recuo e o marcador ficam os do original; nas melhorias o marcador pode mudar (organização), o recuo some só se vier outro.
    const prefixo = nivel === "gramatical" || !prefixoNovo.trim() ? original.match(PREFIXO)[0] : prefixoNovo;
    let nova = prefixo + corpo;
    // A palavra proibida só é trocada no que a IA escreveu, nunca no que o autor já tinha escrito.
    if (!/cultos?/i.test(original)) nova = limpar(nova);
    if (nova === original) continue;
    if (nivel === "gramatical" && motivoDeDescarte(original, nova)) {
      descartadas++;
      continue;
    }
    feitas.add(i);
    linhas[i] = nova;
    mudancas.push({ antes: semMarcas(original).trim(), depois: semMarcas(nova).trim(), motivo: String(item.motivo || "").trim().slice(0, 300) });
  }
  const novas = [];
  if (nivel !== "gramatical") {
    for (const item of Array.isArray(saida?.novas) ? saida.novas : []) {
      if (novas.length >= MAX_LINHAS_NOVAS) break;
      const depois = Math.max(0, Math.min(originais.length, Math.round(Number(item?.depoisDe)) || 0));
      const nova = limpar(umaLinha(item?.texto));
      if (!nova.trim()) continue;
      novas.push({ depois, ordem: novas.length, texto: nova });
      mudancas.push({ antes: "", depois: semMarcas(nova).trim(), motivo: String(item.motivo || "").trim().slice(0, 300) });
    }
  }
  // De baixo para cima, para a numeração das linhas de cima continuar valendo.
  novas.sort((a, b) => b.depois - a.depois || b.ordem - a.ordem).forEach((n) => linhas.splice(n.depois, 0, n.texto));
  return { texto: linhas.join("\n"), mudancas, descartadas };
}

// O texto inteiro da revisão profunda: sem títulos de Markdown, sem blocos de código e sem linhas em branco em excesso.
export function limparTextoProfundo(valor) {
  return textoParaRevisar(String(valor || ""))
    .replace(/^```[a-z]*\n?|\n?```$/g, "")
    .replace(/^#{1,6}[ \t]+(.+)$/gm, (_, t) => `**${t.replace(/\*\*/g, "")}**`)
    .replace(/\n{4,}/g, "\n\n\n");
}
