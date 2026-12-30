/* Liga cada opção à rede da operadora (redes.js), para as cotações que não trazem a lista de hospitais.
   A rede não é gravada com o comparativo: é procurada de novo a cada abertura, e assim acompanha as listas mais novas. */
"use strict";
const TEM_REDES = typeof REDES === "object";
const LINHAS_DE_PLANO = [
  [/bradesco/, [[/\befetivo plus\b/, "brad", "Efetivo Plus"], [/\befetivo\b/, "brad", "Efetivo"], [/\bnacional plus\b/, "brad", "Nacional Plus"], [/\bnacional (iii|3)\b/, "brad", "Nacional III"],
    [/\bnacional (ii|2)\b/, "brad", "Nacional II"], [/\bpremium\b/, "brad", "Premium"], [/\bideal\b/, "brad", "Ideal"], [/\bflex\b/, "brad", "Flex"]]],
  [/sul ?america/, [[/\bdireto nacional\b/, "sul", "Direto Nacional"], [/\bexato\b/, "sul", "Exato"], [/\bclassico vital\b/, "sul", "Clássico Vital"], [/\bclassico\b/, "sul", "Clássico 100"], [/\besp(ecial)? mais vital\b/, "sul", "Especial Mais Vital"],
    [/\bespecial mais\b/, "sul", "Especial Mais"], [/\bespecial vital\b/, "sul", "Especial Vital"], [/\bespecial\b/, "sul", "Especial 100"], [/\bexecutivo\b/, "sul", "Executivo"], [/\bprestige\b/, "sul", "Prestige"]]],
  [/\bporto\b/, [[/\bp ?220/, "pp", "P220"], [/\bp ?320/, "pp", "P320"], [/\bp ?420/, "pp", "P420"], [/\bp ?520/, "pp", "P520"],
    ...["Barra da Tijuca", "Ilha do Governador", "Campo Grande", "Santa Cruz", "São Gonçalo", "Centro Rio", "Bangu", "Humaitá", "Tijuca", "Niterói", "Petrópolis", "Teresópolis"].map(b => [new RegExp(`\\bbairros?\\b.*\\b${norm(b)}\\b`), "pb", `Bairros ${b}`]),
    [/\bbronze\b.*\bpro\b|\bpro\b.*\bbronze\b/, "pr", "Bronze Pro"], [/\bprata\b.*\bpro\b|\bpro\b.*\bprata\b/, "pr", "Prata Pro"], [/\bouro\b.*\bpro\b|\bpro\b.*\bouro\b/, "pr", "Ouro Pro"],
    [/\bbronze\b/, "pt", "Bronze Brasil"], [/\bprata\b/, "pt", "Prata Mais"], [/\bouro\b/, "pt", "Ouro Mais"], [/\bdiamante\b/, "pt", "Diamante Mais"]]],
  // Reembolso maior (R1, R2) não muda a rede. "Prata Mais" e "Ouro Mais" são de outra linha (adesão), que não está nas listas
  [/\bamil\b/, [[/\bbronze rj mais\b/, "amil", "Bronze RJ Mais"], [/\bbronze rj\b/, "amil", "Bronze RJ"], [/\bprata (ii|2)\b/, "amil", "Prata II"], [/\bprata\b(?! mais)/, "amil", "Prata"], [/\bouro (ii|2)\b/, "amil", "Ouro II"], [/\bouro\b(?! mais)/, "amil", "Ouro"],
    [/\bplatinum mais\b/, "amil", "Platinum Mais"], [/\bplatinum\b/, "amil", "Platinum"], [/\bs ?380\b/, "amil", "Amil S380"], [/\bs ?450\b/, "amil", "Amil S450"], [/\bs ?750\b/, "amil", "Amil S750"]]],
];
const nadaNaRede = r => !r.hospitais.length && !r.clinicas.length && !r.laboratorios.length;
const redeVazia = () => ({ hospitais: [], clinicas: [], laboratorios: [] });

/* Rede de laboratório conhecida vinda da própria cotação ("Labs A+ - Niterói", "Labs A+ - Zona Norte"): um item por cidade, com o nome das listas, para casar com as outras operadoras */
const REDES_DE_LAB = TEM_REDES ? REDES.conhecidos.map(([r, nome]) => [new RegExp(r), nome]) : [];
function juntaLaboratorios(itens) {
  const saida = [], juntos = new Map();
  for (const i of itens) {
    const nome = REDES_DE_LAB.find(([r]) => r.test(norm(i.nome)))?.[1];
    if (!nome) { saida.push(i); continue; }
    const c = cidade(i.regiao), zona = /zona/i.test(i.regiao) ? i.regiao.slice(c.length + 3) : "", k = `${nome}|${c}`, ja = juntos.get(k);
    if (!ja) { const novo = { ...i, nome, regiao: `${c} - ${/^(rio de janeiro|niteroi)$/.test(norm(c)) ? "Várias" : "Outras"} Regiões`, bairro: zona }; juntos.set(k, novo); saida.push(novo); }
    else if (zona && !ja.bairro.split(", ").includes(zona)) ja.bairro = [ja.bairro, zona].filter(Boolean).join(", ");
  }
  return saida;
}
const montadas = new Map();
/* Os bairros vêm num texto só ou, quando mudam com o plano, separados por quais planos (1 = vale): {"0011": "Tijuca, Méier"} */
const bairrosDe = (b, col) => typeof b === "string" ? b : Object.entries(b).filter(([m]) => m[col] === "1").map(x => x[1]).join(", ");
function montaRede(lista, col) {
  const id = `${lista}|${col}`;
  if (!montadas.has(id)) {
    const L = REDES.listas[lista], faz = t => (L[t] || []).filter(x => x[3][col] !== ".").map(([nome, r, bairro, cods, tb = ""]) =>
      ({ nome, regiao: REDES.regioes[r], servicos: REDES.servicos[REDES.letras.indexOf(cods[col])].split("/").filter(Boolean), bairro: bairrosDe(bairro, col), tb }));
    montadas.set(id, { id, fonte: L.fonte, rede: { hospitais: faz("h"), clinicas: faz("c"), laboratorios: faz("l") } });
  }
  return montadas.get(id);
}
/* { id, fonte, rede } quando sabe qual é o plano; { falta } quando não sabe */
function procuraRede(p, e) {
  const op = norm(campo(p, "operadora", e)), linhas = LINHAS_DE_PLANO.find(([r]) => r.test(op))?.[1];
  if (!TEM_REDES || !linhas) return { falta: "plano" };
  const nome = [p.txt.titulo, `${p.nome} ${p.produto}`].map(norm).map(t => linhas.find(([r]) => r.test(t))).find(Boolean);
  if (!nome) return { falta: "plano" };
  const [, lista, plano] = nome, a = norm(campo(p, "acomodacao", e)), ac = /\benf|compartilhad|coletiv/.test(a) ? "E" : /apart|apto|quarto|individual/.test(a) ? "A" : "";
  const cols = REDES.listas[lista].planos.map((x, i) => [...x.split("|"), i]).filter(x => x[0] === plano);
  const servem = cols.filter(x => !ac || !x[1] || x[1] === ac).map(x => montaRede(lista, x[2]));
  if (!servem.length) return { falta: "plano" };
  return servem.length > 1 && REDES.listas[lista].h.concat(REDES.listas[lista].l).some(x => new Set(cols.map(c => x[3][c[2]])).size > 1) ? { falta: "acomodacao" } : servem[0];
}
/* Devolve true se a rede de alguma opção mudou */
function ligaRedes(e) {
  let mudou = false;
  for (const p of e.planos) {
    if (!p.redeFonte && !nadaNaRede(p.rede)) continue; // a própria cotação trouxe a rede
    const r = procuraRede(p, e);
    if ((r.id || "") === (p.redeFonte?.id || "")) continue;
    p.rede = r.rede || redeVazia();
    if (r.id) p.redeFonte = { id: r.id, nome: r.fonte }; else delete p.redeFonte;
    mudou = true;
  }
  return mudou;
}
function semRedeLigada(e) {
  return { ...e, planos: e.planos.map(p => { if (!p.redeFonte) return p; const { redeFonte, ...resto } = p; return { ...resto, rede: redeVazia() }; }) };
}
function avisosDaRede(e) {
  const vistos = new Map();
  for (const p of e.planos) {
    if (!p.origem || (!p.redeFonte && !nadaNaRede(p.rede))) continue;
    const nome = nomeCompleto(p, e), falta = p.redeFonte ? "" : procuraRede(p, e).falta;
    const t = p.redeFonte ? `rede do Rio de Janeiro pela lista ${p.redeFonte.nome}.` : falta === "acomodacao" ? "preencha a acomodação (enfermaria ou apartamento) na opção para eu trazer a rede certa."
      : "não tenho a rede deste plano. Se precisar, escreva os hospitais na opção.";
    if (!vistos.has(t)) vistos.set(t, { ok: !!p.redeFonte, nomes: new Set() });
    vistos.get(t).nomes.add(nome);
  }
  return [...vistos].map(([t, x]) => ({ ok: x.ok, t: `${[...x.nomes].join(", ")}: ${t}` }));
}
