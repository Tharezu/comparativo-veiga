/* Monta a arte a partir dos dados. Usado na prévia e no arquivo final. */
"use strict";

const esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = t => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const reais = v => "R$\u00a0" + v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const TIPOS = { hospitais: "Hospitais", clinicas: "Clínicas", laboratorios: "Laboratórios" };
const NUMEROS = ["", "Uma opção", "Duas opções", "Três opções", "Quatro opções", "Cinco opções", "Seis opções"];

const ativos = e => e.planos.filter(p => p.ativo);
const vidas = p => p.precos.reduce((s, x) => s + (Number(x.vidas) || 0), 0);

function total(p) {
  const completos = p.precos.length && p.precos.every(x => x.valor != null && x.valor !== "");
  return completos ? centavos((somaVidas(p) + (p.taxa || 0)) * (1 + (p.iof || 0))) : p.total;
}
const centavos = v => Math.round((v + 1e-7) * 100) / 100;
const somaVidas = p => p.precos.reduce((s, x) => s + x.valor * x.vidas, 0);
/* O total é sempre o da cotação. O que ele tem além da soma das pessoas vai num adendo bem pequeno, sem valores. */
function adendo(p) {
  const l = [p.iof && "IOF", p.taxa && "inscrição", p.dental && "plano dental"].filter(Boolean);
  return l.length && total(p) != null ? "inclui " + l.join(" + ") : "";
}
/* A opção mostra algum hospital, clínica ou laboratório na arte? */
const temRede = (p, e) => !!(p.redeExtra || "").trim() || (p.redeFonte ? Object.keys(TIPOS).some(t => p.rede[t].some(i => chave(t, i) in e.rede)) : p.rede.hospitais.length > 0);

function legenda(p, e) {
  const lista = ativos(e);
  if (lista.length < 2) return "";
  const totais = lista.map(total);
  if (totais.every(t => t != null) && total(p) === Math.min(...totais) && totais.filter(t => t === total(p)).length === 1) return "Menor mensalidade";
  const redes = lista.map(x => x.rede.hospitais.length);
  // só compara listas do mesmo tipo: a de uma operadora pode ser resumo e a de outra, completa
  if (new Set(lista.map(x => x.redeFonte ? x.redeFonte.id.split("|")[0] : "")).size === 1 && redes.every(Boolean) && p.rede.hospitais.length === Math.max(...redes) && redes.filter(n => n === p.rede.hospitais.length).length === 1) return "Rede mais ampla";
  return "";
}

const AUTO = {
  operadora: p => p.operadora,
  titulo: p => p.produto || p.titulo || p.nome,
  tipo: p => p.tipo || "",
  legenda,
  acomodacao: p => ({ Enfermaria: "Enfermaria (quarto compartilhado)", Apartamento: "Apartamento (quarto individual)" }[p.acomodacao] || p.acomodacao || ""),
  coparticipacao: p => (p.coparticipacao || "").replace(/\s*\([^)]*\)$/, ""), // sem o percentual e o limite: ele passa isso à parte
  atencao: () => "",
  notaPreco: () => "", // a arte mostra só valores: desconto ele passa ao cliente ou escreve no texto
  adendo,
};
/* O que o corretor escreveu vale mais do que o texto automático */
const campo = (p, nome, e) => p.txt[nome] ?? AUTO[nome](p, e);

function sugestoes(p) {
  const s = [];
  if (p.area) s.push(`Plano vendido em ${p.area.qtd} municípios: confira o seu`);
  if (p.acomodacao === "Enfermaria") s.push("Internação em quarto compartilhado");
  return s;
}

const ESPECIALIDADES = { ECARD: "cardiologia", EORT: "ortopedia", EONC: "oncologia", EOFT: "oftalmologia", EPSIQ: "psiquiatria", EURO: "urologia" };
/* "PS/PSI/PSO/H" em linguagem de cliente */
function servicos(cods) {
  const tem = c => cods.includes(c), s = [];
  if (tem("PS")) s.push("pronto-socorro");
  else {
    const esp = [["PSI", "infantil"], ["PSO", "ortopédico"], ["PSOBST", "obstétrico"], ["PSCARD", "cardiológico"], ["PSGIN", "ginecológico"], ["PSOFT", "oftalmológico"]].filter(([c]) => tem(c)).map(x => x[1]);
    if (esp.length) s.push("pronto-socorro " + esp.join(", ").replace(/, ([^,]*)$/, " e $1"));
    if (tem("PA")) s.push("pronto atendimento");
  }
  if (tem("H")) s.push("internação eletiva"); else if (tem("HP")) s.push("internação pediátrica");
  if (tem("M")) s.push("maternidade");
  if (!tem("H") && !tem("HP")) s.push(...Object.entries(ESPECIALIDADES).filter(([c]) => tem(c)).map(x => x[1]));
  if (!s.length && tem("HD")) s.push("hospital-dia");
  return s.join(", ");
}
function local(regiao) {
  const [cidade, zona = ""] = regiao.split(" - ");
  if (/^(outras|v[áa]rias|interior)/i.test(zona)) return cidade;
  return cidade === "Rio de Janeiro" ? zona : zona ? `${cidade}, ${zona}` : cidade;
}
const chaves = new WeakMap(); // cada item da rede tem uma chave só: guarda para não recalcular a cada tecla
function chave(tipo, i) {
  if (!chaves.has(i)) chaves.set(i, `${tipo[0]}|${norm(i.nome)}|${norm(i.regiao)}`);
  return chaves.get(i);
}
function rotulo(i, comServicos) {
  const s = comServicos ? servicos(i.servicos) : "", l = local(i.regiao);
  return i.nome.replace(/ - v[áa]rias regi[õo]es$/i, "") + (l && !norm(i.nome).includes(norm(l)) ? ` — ${l}` : "") + (s ? ` (${s})` : "");
}

/* Regiões escolhidas para o cliente. "Várias Regiões" acompanha qualquer zona da mesma cidade. */
const cidade = r => r.split(" - ")[0];
const naRegiao = (e, r) => e.regioes.includes(r) || (/v[áa]rias regi/i.test(r) && e.regioes.some(x => cidade(x) === cidade(r)));
/* Nome completo do plano, para distinguir opções nas telas de escolha */
const nomeCompleto = (p, e) => [campo(p, "operadora", e), campo(p, "titulo", e)].filter(Boolean).join(" ") || "Nova opção";

/* Linhas do cartão, na ordem em que aparecem; a rede vai por último, ocupando a largura toda. No horizontal, todas as opções usam as mesmas linhas, para ficarem alinhadas. */
const LINHAS = [["tipo", "Tipo"], ["coparticipacao", "Coparticipação"], ["atencao", "Atenção"], ["hospitais", "Rede"], ["clinicas", "Clínicas"], ["laboratorios", "Laboratórios"]];
function linhasDe(p, e) {
  const item = t => {
    const [, nome, onde, oque] = /^(.*?)(?:\s—\s(.*?))?(?:\s\(([^)]*)\))?$/.exec(t), detalhe = [onde, oque].filter(Boolean).join(" • ");
    return `<li><b>${esc(nome)}</b>${detalhe ? `<span>${esc(detalhe)}</span>` : ""}</li>`;
  };
  const r = { tipo: tiposDe(e).length > 1 ? esc(campo(p, "tipo", e)) : "" };
  for (const tipo in TIPOS) {
    const itens = p.rede[tipo].filter(i => chave(tipo, i) in e.rede).map(i => e.rede[chave(tipo, i)] || rotulo(i, e.servicos));
    if (tipo === "hospitais") itens.push(...(p.redeExtra || "").split("\n").map(x => x.trim()).filter(Boolean));
    r[tipo] = itens.length ? `<ul>${itens.map(item).join("")}</ul>` : "";
  }
  if (!r.hospitais && !r.clinicas && !r.laboratorios && !p.redeFonte && p.rede.hospitais.length)
    r.hospitais = Object.entries(TIPOS).filter(([t]) => p.rede[t].length)
      .map(([t, n]) => `${p.rede[t].length} ${p.rede[t].length === 1 ? { hospitais: "hospital", clinicas: "clínica", laboratorios: "laboratório" }[t] : n.toLowerCase()}`).join(", ");
  for (const c of ["coparticipacao", "atencao"]) r[c] = esc(campo(p, c, e));
  return r;
}

/* Um quadrinho por pessoa: duas pessoas de 19 a 23 anos aparecem duas vezes, nunca somadas */
function pessoasHtml(p, e, porLinha) {
  if (!e.faixas) return "";
  const q = p.precos.filter(x => x.valor != null && x.valor !== "" && x.vidas > 0).flatMap(x => Array(x.vidas).fill(x));
  if (!q.length) return "";
  // divide em fileiras parecidas: 6 pessoas viram 3 + 3, não 5 + 1
  const colunas = Math.ceil(q.length / Math.ceil(q.length / porLinha));
  return `<ul class="pessoas" style="grid-template-columns:repeat(${colunas},minmax(0,1fr))">${q.map(x =>
    `<li><span>${esc(x.faixa.replace(/^(\d+) a (\d+)/, "$1–$2"))}</span><b>${reais(+x.valor)}</b></li>`).join("")}</ul>`;
}

const tiposDe = e => [...new Set(ativos(e).map(p => campo(p, "tipo", e)).filter(Boolean))];

function opcoesHtml(ops, e) {
  const lado = e.formato === "horizontal", dados = ops.map(p => linhasDe(p, e));
  const usadas = LINHAS.filter(([id]) => dados.some(d => d[id]));
  const porLinha = lado ? { 1: 8, 2: 5, 3: 3 }[ops.length] || 2 : 5;
  // lado a lado, os preços ficam na mesma altura mesmo se só uma opção tem frase
  const linhaTopo = (p, c) => { const t = campo(p, c, e); return t || (lado && ops.some(x => campo(x, c, e))) ? `<div class="${c}">${esc(t) || "&nbsp;"}</div>` : ""; };
  const cartoes = ops.map((p, k) => {
    const t = total(p), n = vidas(p), nota = campo(p, "notaPreco", e), mais = campo(p, "adendo", e), oper = campo(p, "operadora", e);
    return `<section class="opcao${p.destaque ? " destaque" : ""}">
    ${p.destaque ? `<div class="selo">Minha leitura</div>` : ""}
    <div class="topo"><div>${oper ? `<div class="operadora">${esc(oper)}</div>` : ""}<h2>${esc(campo(p, "titulo", e))}</h2>${linhaTopo(p, "acomodacao")}${linhaTopo(p, "legenda")}</div>
      <div class="preco">${t != null ? `${reais(t)}/mês` : "A confirmar"}${n ? `<small>${n === 1 ? "1 vida" : `total das ${n} vidas`}</small>` : ""}${mais ? `<small class="adendo">${esc(mais)}</small>` : ""}${nota ? `<small>${esc(nota)}</small>` : ""}</div></div>
    <div class="faixa">${pessoasHtml(p, e, porLinha)}</div>
    <dl>${usadas.filter(([id]) => lado || dados[k][id]).map(([id, nome]) => `<div class="linha${id in TIPOS ? " rede" : ""}"><dt>${nome}</dt><dd class="${id}">${dados[k][id] || "—"}</dd></div>`).join("")}</dl>
  </section>`;
  }).join("");
  const grade = lado ? ` style="--colunas:${ops.length < 3 ? 2 : 1};grid-template-columns:repeat(${ops.length},minmax(0,1fr));grid-template-rows:repeat(${usadas.length + 3},auto) 1fr"` : "";
  return `<div class="opcoes"${grade}>${cartoes}</div>`;
}

const AUTO_GERAL = {
  regiao: e => {
    const nomes = [...new Set(e.regioes.map(local))];
    return nomes.length > 4 ? `${nomes.slice(0, 3).join(", ")} e mais ${nomes.length - 3}` : nomes.join(", ").replace(/, ([^,]*)$/, " e $1");
  },
  sub: e => !ativos(e).length ? "Preço, acomodação e rede de cada opção." : `${NUMEROS[ativos(e).length] || ativos(e).length + " opções"}${ativos(e).length > 1 ? " lado a lado" : ""}: ${ativos(e).some(p => temRede(p, e)) ? "preço, acomodação e rede" : "preço e acomodação"}.`,
  nota: e => {
    const meses = [...new Set(ativos(e).map(p => p.mes).filter(Boolean))];
    return `${meses.length ? `Tabela de ${meses.join(", ").toLowerCase().replace(/(\D) (\d{4})/g, "$1 de $2")}. ` : ""}Preços e rede podem mudar sem aviso da operadora.`;
  },
};
const geral = (e, nome) => e.txt[nome] ?? AUTO_GERAL[nome](e);

function arteHtml(e) {
  const lista = ativos(e), porPagina = e.formato === "horizontal" || !lista.some(p => temRede(p, e)) ? 4 : 3, paginas = [];
  const grupos = Math.max(1, Math.ceil(lista.length / porPagina)), tam = Math.ceil(lista.length / grupos) || 1;
  for (let g = 0; g < grupos; g++) paginas.push(lista.slice(g * tam, (g + 1) * tam));
  const n = lista.length ? Math.max(...lista.map(vidas)) : 0;
  const pilulas = [[e.cliente, ""], [[n ? `${n} ${n === 1 ? "vida" : "vidas"}` : "", tiposDe(e).length === 1 ? tiposDe(e)[0] : ""].filter(Boolean).join(" • "), "clara"], [geral(e, "regiao"), "clara"]]
    .filter(x => x[0]).map(([t, c]) => `<span class="pilula ${c}">${esc(t)}</span>`).join("");
  const f = e.perfil;
  return paginas.map((ops, i) => `<div class="arte ${e.formato}${ops.length > (ops.some(p => temRede(p, e)) ? 1 : 2) ? " cheia" : ""}">
    <header><div class="marca">${esc(f.marca)}</div><h1>${esc(e.titulo1)} <em>${esc(e.titulo2)}</em></h1>
      ${geral(e, "sub") ? `<p class="sub">${esc(geral(e, "sub"))}</p>` : ""}<div class="pilulas">${pilulas}</div></header>
    ${opcoesHtml(ops, e)}
    ${e.fecho.trim() ? `<div class="fecho">${esc(e.fecho.trim())}</div>` : ""}
    <footer><b>${esc([f.nome, f.cargo].filter(Boolean).join("  •  "))}</b><p>${esc([f.telefone, f.email, f.instagram].filter(Boolean).join("  •  "))}</p>
      ${f.endereco ? `<p>${esc(f.endereco)}</p>` : ""}<p class="nota">${esc(geral(e, "nota"))}${grupos > 1 ? ` Página ${i + 1} de ${grupos}.` : ""}</p></footer>
  </div>`);
}
