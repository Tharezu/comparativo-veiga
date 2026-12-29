/* Monta a arte a partir dos dados. Usado na prévia e no arquivo final. */
"use strict";

const esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = t => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const reais = v => "R$ " + v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const TIPOS = { hospitais: "Hospitais", clinicas: "Clínicas", laboratorios: "Laboratórios" };
const NUMEROS = ["", "Uma opção", "Duas opções", "Três opções", "Quatro opções", "Cinco opções", "Seis opções"];

const ativos = e => e.planos.filter(p => p.ativo);
const vidas = p => p.precos.reduce((s, x) => s + (Number(x.vidas) || 0), 0);

function total(p) {
  const completos = p.precos.length && p.precos.every(x => x.valor != null && x.valor !== "");
  return completos ? Math.round(p.precos.reduce((s, x) => s + x.valor * x.vidas, 0) * 100) / 100 : p.total;
}

/* Carência resumida, a partir da coluna escolhida na tabela da cotação */
const ITENS_CARENCIA = [
  ["Consultas", /^consulta(?!.*(pronto|urgencia))/],
  ["Exames simples", /^exames.*(basico|simples)/],
  ["Internação", /^interna(?!.*(obstet|parto|psiq))/],
  ["Parto", /parto|obstet/],
];
function carencia(p) {
  if (!p.carencia) return "";
  const col = p.colCarencia || 0;
  return ITENS_CARENCIA.map(([nome, re]) => {
    const l = p.carencia.linhas.find(l => re.test(norm(l.item)));
    return l && l.prazos[col] ? `${nome} ${l.prazos[col]}` : "";
  }).filter(Boolean).join(" • ");
}

function legenda(p, e) {
  const lista = ativos(e);
  if (lista.length < 2) return "";
  const totais = lista.map(total);
  if (totais.every(t => t != null) && total(p) === Math.min(...totais) && totais.filter(t => t === total(p)).length === 1) return "Menor mensalidade";
  const redes = lista.map(x => x.rede.hospitais.length);
  if (redes.every(Boolean) && p.rede.hospitais.length === Math.max(...redes) && redes.filter(n => n === p.rede.hospitais.length).length === 1) return "Rede mais ampla";
  return "";
}

const AUTO = {
  operadora: p => p.operadora,
  titulo: p => p.produto || p.titulo || p.nome,
  tipo: p => p.tipo || "",
  legenda,
  acomodacao: p => ({ Enfermaria: "Enfermaria (quarto compartilhado)", Apartamento: "Apartamento (quarto individual)" }[p.acomodacao] || p.acomodacao || ""),
  coparticipacao: p => p.coparticipacao || "",
  carencia,
  atencao: () => "",
  notaPreco: () => "",
};
/* O que o corretor escreveu vale mais do que o texto automático */
const campo = (p, nome, e) => p.txt[nome] ?? AUTO[nome](p, e);

function sugestoes(p) {
  const s = [];
  const parto = p.carencia?.linhas.find(l => /parto|obstet/.test(norm(l.item)));
  if (parto?.prazos[p.colCarencia || 0]) s.push(`Parto: carência de ${parto.prazos[p.colCarencia || 0]}`);
  const t = (p.regras_copart || []).find(r => /fisio|psico/.test(norm(r.item)) && r.pct && r.limite);
  if (t) s.push(`Terapias: você paga ${t.pct}, até ${t.limite.replace(",00", "")} por item`);
  if (p.area) s.push(`Plano vendido em ${p.area.qtd} municípios: confira o seu`);
  if (p.acomodacao === "Enfermaria") s.push("Internação em quarto compartilhado");
  return s;
}

/* "PS/PSI/PSO/H" em linguagem de cliente */
function servicos(cods) {
  const tem = c => cods.includes(c), s = [];
  if (tem("PS")) s.push("pronto-socorro");
  else {
    const esp = [["PSI", "infantil"], ["PSO", "ortopédico"], ["PSOBST", "obstétrico"], ["PSCARD", "cardiológico"]].filter(([c]) => tem(c)).map(x => x[1]);
    if (esp.length) s.push("pronto-socorro " + esp.join(", ").replace(/, ([^,]*)$/, " e $1"));
    if (tem("PA")) s.push("pronto atendimento");
  }
  if (tem("H")) s.push("internação eletiva"); else if (tem("HP")) s.push("internação pediátrica");
  if (tem("M")) s.push("maternidade");
  return s.join(", ");
}
function local(regiao) {
  const [cidade, zona = ""] = regiao.split(" - ");
  if (/^(outras|v[áa]rias|interior)/i.test(zona)) return cidade;
  return cidade === "Rio de Janeiro" ? zona : zona ? `${cidade}, ${zona}` : cidade;
}
const chave = (tipo, i) => `${tipo[0]}|${norm(i.nome)}|${norm(i.regiao)}`;
function rotulo(i, comServicos) {
  const s = comServicos ? servicos(i.servicos) : "", l = local(i.regiao);
  return i.nome.replace(/ - v[áa]rias regi[õo]es$/i, "") + (l && !norm(i.nome).includes(norm(l)) ? ` — ${l}` : "") + (s ? ` (${s})` : "");
}

/* Regiões escolhidas para o cliente. "Várias Regiões" acompanha qualquer zona da mesma cidade. */
const cidade = r => r.split(" - ")[0];
const naRegiao = (e, r) => e.regioes.includes(r) || (/v[áa]rias regi/i.test(r) && e.regioes.some(x => cidade(x) === cidade(r)));
/* Nome completo do plano, para distinguir opções nas telas de escolha */
const nomeCompleto = (p, e) => [campo(p, "operadora", e), campo(p, "titulo", e)].filter(Boolean).join(" ") || "Nova opção";

/* Linhas do cartão, na ordem em que aparecem. No horizontal, todas as opções usam as mesmas linhas, para ficarem alinhadas. */
const LINHAS = [["tipo", "Tipo"], ["hospitais", "Rede"], ["clinicas", "Clínicas"], ["laboratorios", "Laboratórios"], ["acomodacao", "Acomodação"], ["coparticipacao", "Coparticipação"], ["carencia", "Carência"], ["atencao", "Atenção"]];
function linhasDe(p, e) {
  const item = t => {
    const m = /^(.*?)(\s—\s.*|\s\([^)]*\))?$/.exec(t);
    return `<li>${esc(m[1])}${m[2] ? `<span>${esc(m[2])}</span>` : ""}</li>`;
  };
  const r = { tipo: tiposDe(e).length > 1 ? esc(campo(p, "tipo", e)) : "" };
  for (const tipo in TIPOS) {
    const itens = p.rede[tipo].filter(i => chave(tipo, i) in e.rede).map(i => e.rede[chave(tipo, i)] || rotulo(i, e.servicos));
    if (tipo === "hospitais") itens.push(...(p.redeExtra || "").split("\n").map(x => x.trim()).filter(Boolean));
    r[tipo] = itens.length ? `<ul>${itens.map(item).join("")}</ul>` : "";
  }
  if (!r.hospitais && !r.clinicas && !r.laboratorios && p.rede.hospitais.length)
    r.hospitais = Object.entries(TIPOS).filter(([t]) => p.rede[t].length)
      .map(([t, n]) => `${p.rede[t].length} ${p.rede[t].length === 1 ? { hospitais: "hospital", clinicas: "clínica", laboratorios: "laboratório" }[t] : n.toLowerCase()}`).join(", ");
  for (const c of ["acomodacao", "coparticipacao", "carencia", "atencao"]) r[c] = esc(campo(p, c, e));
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
  // lado a lado, a rede vai por último: quem cobre menos hospitais não fica com um buraco no meio do cartão
  const ordem = lado ? [...LINHAS.filter(([id]) => !(id in TIPOS)), ...LINHAS.filter(([id]) => id in TIPOS)] : LINHAS;
  const usadas = ordem.filter(([id]) => dados.some(d => d[id]));
  const porLinha = lado ? { 1: 8, 2: 5, 3: 3 }[ops.length] || 2 : 5;
  // lado a lado, os preços ficam na mesma altura mesmo se só uma opção tem frase
  const reserva = lado && ops.some(x => campo(x, "legenda", e));
  const cartoes = ops.map((p, k) => {
    const t = total(p), n = vidas(p), leg = campo(p, "legenda", e), nota = campo(p, "notaPreco", e), oper = campo(p, "operadora", e);
    return `<section class="opcao${p.destaque ? " destaque" : ""}">
    ${p.destaque ? `<div class="selo">Minha leitura</div>` : ""}
    <div class="topo"><div>${oper ? `<div class="operadora">${esc(oper)}</div>` : ""}<h2>${esc(campo(p, "titulo", e))}</h2>${leg || reserva ? `<div class="legenda">${esc(leg) || "&nbsp;"}</div>` : ""}</div>
      <div class="preco">${t != null ? `${reais(t)}/mês` : "A confirmar"}${n ? `<small>${n === 1 ? "1 vida" : `total das ${n} vidas`}</small>` : ""}${nota ? `<small>${esc(nota)}</small>` : ""}</div></div>
    <div class="faixa">${pessoasHtml(p, e, porLinha)}</div>
    <dl>${usadas.filter(([id]) => lado || dados[k][id]).map(([id, nome]) => `<div class="linha"><dt>${nome}</dt><dd class="${id}">${dados[k][id] || "—"}</dd></div>`).join("")}</dl>
  </section>`;
  }).join("");
  const grade = lado ? ` style="grid-template-columns:repeat(${ops.length},minmax(0,1fr));grid-template-rows:repeat(${usadas.length + 2},auto) 1fr"` : "";
  return `<div class="opcoes"${grade}>${cartoes}</div>`;
}

const AUTO_GERAL = {
  regiao: e => {
    const nomes = [...new Set(e.regioes.map(local))];
    return nomes.length > 4 ? `${nomes.slice(0, 3).join(", ")} e mais ${nomes.length - 3}` : nomes.join(", ").replace(/, ([^,]*)$/, " e $1");
  },
  sub: e => !ativos(e).length ? "Preço, rede, carência e o ponto de atenção de cada opção." : `${NUMEROS[ativos(e).length] || ativos(e).length + " opções"}${ativos(e).length > 1 ? " lado a lado" : ""}: preço, rede, carência e o ponto de atenção${ativos(e).length > 1 ? " de cada uma" : ""}.`,
  nota: e => {
    const meses = [...new Set(ativos(e).map(p => p.mes).filter(Boolean))];
    const reduzida = ativos(e).some(p => p.carencia && p.colCarencia > 0 && campo(p, "carencia", e));
    return `${meses.length ? `Tabela de ${meses.join(", ").toLowerCase().replace(/(\D) (\d{4})/g, "$1 de $2")}. ` : ""}Preços, rede e carências podem mudar sem aviso da operadora.${reduzida ? " Redução de carência sujeita à análise da operadora." : ""}`;
  },
};
const geral = (e, nome) => e.txt[nome] ?? AUTO_GERAL[nome](e);

function arteHtml(e) {
  const lista = ativos(e), porPagina = e.formato === "horizontal" ? 4 : 3, paginas = [];
  const grupos = Math.max(1, Math.ceil(lista.length / porPagina)), tam = Math.ceil(lista.length / grupos) || 1;
  for (let g = 0; g < grupos; g++) paginas.push(lista.slice(g * tam, (g + 1) * tam));
  const n = lista.length ? Math.max(...lista.map(vidas)) : 0;
  const pilulas = [[e.cliente, ""], [[n ? `${n} ${n === 1 ? "vida" : "vidas"}` : "", tiposDe(e).length === 1 ? tiposDe(e)[0] : ""].filter(Boolean).join(" • "), "clara"], [geral(e, "regiao"), "clara"]]
    .filter(x => x[0]).map(([t, c]) => `<span class="pilula ${c}">${esc(t)}</span>`).join("");
  const f = e.perfil;
  return paginas.map((ops, i) => `<div class="arte ${e.formato}">
    <header><div class="marca">${esc(f.marca)}</div><h1>${esc(e.titulo1)} <em>${esc(e.titulo2)}</em></h1>
      ${geral(e, "sub") ? `<p class="sub">${esc(geral(e, "sub"))}</p>` : ""}<div class="pilulas">${pilulas}</div></header>
    ${opcoesHtml(ops, e)}
    ${e.fecho.trim() ? `<div class="fecho">${esc(e.fecho.trim())}</div>` : ""}
    <footer><b>${esc([f.nome, f.cargo].filter(Boolean).join("  •  "))}</b><p>${esc([f.telefone, f.email, f.instagram].filter(Boolean).join("  •  "))}</p>
      ${f.endereco ? `<p>${esc(f.endereco)}</p>` : ""}<p class="nota">${esc(geral(e, "nota"))}${grupos > 1 ? ` Página ${i + 1} de ${grupos}.` : ""}</p></footer>
  </div>`);
}
