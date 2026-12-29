"use strict";
const $ = s => document.querySelector(s);
const guarda = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem espaço: segue sem rascunho */ } };
const le = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const vazio = () => ({
  id: "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
  cliente: "", regioes: [], formato: "vertical", titulo1: "Sua cotação,", titulo2: "sem letra miúda.",
  fecho: "Por que não olhar só o preço: a opção mais barata pode custar mais no uso, ou deixar de fora o hospital que você quer.",
  servicos: true, faixas: true, txt: {}, planos: [], rede: {}, avisos: [], perfil: { ...PERFIL, ...le("perfil") },
});
/* Padrões: o formato e os textos da arte guardados com um nome. Um comparativo novo já começa com o que estiver em uso. */
const DO_PADRAO = ["formato", "titulo1", "titulo2", "fecho", "servicos", "faixas"], TXT_DO_PADRAO = ["sub", "nota"];
let padroes = { lista: [], usar: "", ...le("padroes") };
const tiraPadrao = x => ({ ...Object.fromEntries(DO_PADRAO.map(c => [c, x[c]])), txt: Object.fromEntries(TXT_DO_PADRAO.filter(c => c in x.txt).map(c => [c, x.txt[c]])) });
const padraoDe = nome => padroes.lista.find(p => p.nome === nome)?.arte || tiraPadrao(vazio());
function poePadrao(x, nome) {
  const { txt, ...resto } = padraoDe(nome);
  TXT_DO_PADRAO.forEach(c => delete x.txt[c]);
  return Object.assign(x, resto, { txt: { ...x.txt, ...txt } });
}
const novoComparativo = () => poePadrao(vazio(), padroes.usar);
let e = { ...novoComparativo(), ...le("rascunho") };
/* O aplicativo que chega por atualização vem sem os contatos do corretor: valem os que já estão neste aparelho */
e.perfil = { ...PERFIL, ...e.perfil, ...le("perfil") };
if (e.perfil.nome) guarda("perfil", e.perfil);
let abertos = new Set();

/* ------------------------------------------------------------ avisos */
let relogio;
function avisa(t, tempo = 6000) {
  $("#aviso").textContent = t;
  clearTimeout(relogio);
  if (tempo) relogio = setTimeout(() => { $("#aviso").textContent = ""; }, tempo);
}
/* Pergunta de sim ou não, dentro da própria página */
function pergunta(texto, sim, nao = "Cancelar") {
  const d = $("#pergunta");
  $("#perguntaTexto").textContent = texto;
  $("#perguntaSim").textContent = sim;
  $("#perguntaNao").textContent = nao;
  return new Promise(ok => {
    let r = null; // fechou sem escolher
    $("#perguntaSim").onclick = () => { r = true; d.close(); };
    $("#perguntaNao").onclick = () => { r = false; d.close(); };
    d.onclose = () => ok(r);
    d.showModal();
  });
}

/* O leitor de PDF roda à parte. Na primeira vez em cada aparelho ele precisa ser baixado (uns 30 MB). */
let leitor, esperas = new Map(), nLeitura = 0, leitorPronto = false;
function chamaLeitor(pdf) {
  if (window.Aparelho?.le) { leitorPronto = true; return pdf ? window.Aparelho.le(pdf) : Promise.resolve(); } // o programa do computador tem leitor próprio
  leitor ||= (async () => {
    const r = await fetch("leitor.txt");
    if (!r.ok) throw new Error("Não consegui carregar o leitor de PDF.");
    const w = new Worker("leitor-web.js");
    const falhou = () => { esperas.forEach(x => x.erro(new Error("O leitor de PDF parou. Tente de novo."))); esperas.clear(); leitor = null; };
    w.onerror = falhou;
    w.onmessage = ({ data }) => { const x = esperas.get(data.id); esperas.delete(data.id); if (data.detalhe) console.error(data.detalhe); if (!data.erro) leitorPronto = true; data.erro ? x?.erro(new Error(data.erro)) : x?.ok(data.ok); };
    return { w, codigo: await r.text() };
  })().catch(x => { leitor = null; throw x; });
  return leitor.then(({ w, codigo }) => new Promise((ok, erro) => {
    const id = ++nLeitura;
    esperas.set(id, { ok, erro });
    setTimeout(() => { if (esperas.delete(id)) { leitor = null; w.terminate(); erro(new Error(window.Aparelho ? "A leitura demorou demais. Tente de novo." : "A leitura demorou demais. Confira a internet e tente de novo.")); } }, 180000);
    w.postMessage({ id, codigo, pdf }, pdf ? [pdf] : []); }));
}

/* ------------------------------------------------------------ cotação */
let seq = Date.now();
const novoPlano = d => ({
  id: "p" + seq++, ativo: true, destaque: false, operadora: "", produto: "", tipo: "", nome: "", acomodacao: "", coparticipacao: "", regras_copart: [],
  area: null, mes: "", precos: [], total: null, conferido: true, iof: 0, taxa: 0, dental: false,
  rede: { hospitais: [], clinicas: [], laboratorios: [] }, redeExtra: "", txt: {}, ...d,
});
function comparaVidas() {
  const grupos = new Set(e.planos.filter(p => p.origem).map(p => p.precos.filter(x => x.vidas).map(x => `${/\d+/.exec(x.faixa)}:${x.vidas}`).sort().join("|")));
  return grupos.size > 1 ? ["As cotações têm vidas ou idades diferentes. Confira se são todas do mesmo cliente."] : [];
}
/* Algumas propostas não dizem a acomodação ou a coparticipação, mas o nome do arquivo diz ("EFETIVO QC - SEM COPART") */
function completaPeloNome(planos, arq) {
  const n = norm(arq.replace(/\.pdf$/i, "")), achou = new Set();
  const ac = /\b(qc|enfermaria|enf)\b/.test(n) ? "Enfermaria" : /\b(qp|apartamento|apto)\b/.test(n) ? "Apartamento" : "";
  const cop = /\bsem copar/.test(n) ? "Sem coparticipação" : /\bcopar\w* parcial/.test(n) ? "Parcial" : /\bcopar\w* total/.test(n) ? "Total" : /\bcom copar/.test(n) ? "Com coparticipação" : "";
  for (const p of planos) {
    if (!p.acomodacao && ac) { p.acomodacao = ac; achou.add(ac.toLowerCase()); }
    if (!p.coparticipacao && cop) { p.coparticipacao = cop; achou.add(/^(Parcial|Total)$/.test(cop) ? `coparticipação ${cop.toLowerCase()}` : cop.toLowerCase()); }
  }
  const nomes = [...new Set(planos.map(p => `${p.operadora} ${p.produto}`))].join(", ");
  const falta = [["acomodacao", "a acomodação"], ["coparticipacao", "a coparticipação"]].filter(([c]) => planos.some(p => !p[c])).map(x => x[1]);
  return [achou.size ? `${nomes}: a cotação não diz, então tirei do nome do arquivo: ${[...achou].join(", ")}. Confira.` : "",
    falta.length ? `${nomes}: a cotação não informa ${falta.join(" nem ")}. Preencha na opção.` : ""].filter(Boolean);
}
async function lerArquivos(lista) {
  document.querySelector('[data-secao="cotacao"]').open = true; // é onde aparecem o andamento e os avisos
  const solta = $("#solta"), texto = solta.querySelector("b"), antes = texto.textContent, dica = solta.querySelector("span"), dicaAntes = dica.textContent;
  let leu = false;
  solta.classList.add("lendo");
  for (const [i, arq] of [...lista].entries()) {
    texto.textContent = `Lendo ${arq.name}${lista.length > 1 ? ` (${i + 1} de ${lista.length})` : ""}…`;
    dica.textContent = leitorPronto ? "" : window.Aparelho ? "Preparando o leitor…" : "Preparando o leitor. Na primeira vez neste aparelho pode levar até um minuto.";
    try {
      const bytes = await arq.arrayBuffer();
      if (!new TextDecoder("latin1").decode(bytes.slice(0, 1024)).includes("%PDF")) throw new Error("este arquivo não é um PDF.");
      const d = await chamaLeitor(bytes);
      e.avisos = e.avisos.filter(a => a.arq !== arq.name);
      [...d.avisos, ...completaPeloNome(d.planos, arq.name)].forEach(t => e.avisos.push({ arq: arq.name, t }));
      if (d.planos.length) {
        const nomes = d.planos.map(p => `${p.operadora} ${p.produto}`).join(", ");
        e.avisos.push({ arq: arq.name, ok: d.planos.every(p => p.conferido), t: d.planos.every(p => p.conferido)
          ? `${nomes}: li os preços e a soma bate com o total da cotação.` : `${nomes}: confira os preços antes de enviar.` });
      }
      // reler a mesma cotação, mesmo com outro nome de arquivo, substitui as opções em vez de duplicar
      const marca = p => norm([p.operadora, p.nome, p.tabela, p.mes, ...p.precos.map(x => x.faixa + x.vidas)].join(" "));
      const novas = new Set(d.planos.map(marca));
      e.planos = e.planos.filter(p => p.origem !== arq.name && !(p.origem && novas.has(marca(p))));
      d.planos.forEach(p => e.planos.push(novoPlano({ ...p, rede: { ...p.rede, laboratorios: juntaLaboratorios(p.rede.laboratorios) }, origem: arq.name })));
      if (!e.cliente && d.cliente) e.cliente = d.cliente;
      // sequência de números no nome do arquivo costuma ser CPF ou CNPJ: não vai para a arte
      if (!e.cliente && !/proposta|cotacao|simula|calculo|orcamento/.test(norm(arq.name))) e.cliente = arq.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").replace(/\s*\(\d+\)$/, "").replace(/\d{5,}/g, "").replace(/\s+/g, " ").trim();
      if (d.planos.some(p => !p.tipo)) e.avisos.push({ arq: arq.name, t: `${arq.name}: não achei o tipo do plano (empresarial ou pessoa física). Escolha em cada opção.` });
      leu ||= d.planos.length > 0;
    } catch (x) { e.avisos.push({ arq: arq.name, t: `${arq.name}: ${x.message}` }); }
  }
  texto.textContent = antes;
  dica.textContent = dicaAntes;
  solta.classList.remove("lendo");
  tudo();
  if (leu && catalogo().length) abreGuia(1);
}

/* ------------------------------------------------------------ editor */
const TIPOS_PLANO = ["Empresarial (MEI)", "Empresarial", "Pessoa física", "Coletivo por adesão"];
const volta = (c, id) => `<button type="button" class="volta" data-volta="${c}" data-id="${id}" title="Voltar ao texto automático">automático</button>`;
const entrada = (p, c, nome, area) => `<label>${nome}${volta(c, p.id)}${area ? `<textarea rows="2" data-c="${c}" data-id="${p.id}"></textarea>` : `<input data-c="${c}" data-id="${p.id}">`}</label>`;

function desenhaPlanos() {
  $("#planos").innerHTML = e.planos.map((p, i) => `<details class="plano ${p.destaque ? "destaque" : ""}" data-id="${p.id}" ${abertos.has(p.id) ? "open" : ""}>
    <summary><input type="checkbox" data-ativo="${p.id}" ${p.ativo ? "checked" : ""} aria-label="Mostrar na arte"><span class="n"><span data-nome="${p.id}"></span><small data-resumo="${p.id}"></small></span></summary>
    <div class="corpo">
      <div class="ferramentas"><button data-destaque="${p.id}" aria-pressed="${p.destaque}">Minha leitura</button>
        <button data-sobe="${p.id}" ${i ? "" : "disabled"}>Subir</button><button data-desce="${p.id}" ${i < e.planos.length - 1 ? "" : "disabled"}>Descer</button><button data-remove="${p.id}">Remover</button></div>
      <div class="dupla">${entrada(p, "operadora", "Operadora")}${entrada(p, "titulo", "Produto")}
        <label>Tipo do plano${volta("tipo", p.id)}<select data-c="tipo" data-id="${p.id}"><option value="">Não informado</option>${TIPOS_PLANO.map(t => `<option>${t}</option>`).join("")}</select></label>${entrada(p, "legenda", "Frase em dourado")}</div>
      ${p.precos.map((x, k) => `<div class="preco-linha"><label>Faixa etária<input data-preco="faixa" data-k="${k}" data-id="${p.id}" value="${esc(x.faixa)}"></label>
        <label>Vidas<input type="number" min="0" data-preco="vidas" data-k="${k}" data-id="${p.id}" value="${esc(x.vidas)}"></label>
        <label>Valor por vida<input inputmode="decimal" data-preco="valor" data-k="${k}" data-id="${p.id}" value="${x.valor == null ? "" : esc(Number(x.valor).toFixed(2).replace(".", ","))}"></label>
        <button data-tira="${k}" data-id="${p.id}" aria-label="Remover faixa">×</button></div>`).join("")}
      <button class="link" data-faixa="${p.id}">Adicionar faixa etária</button>
      ${entrada(p, "notaPreco", "Observação do preço (só aparece se você escrever)")}
      ${entrada(p, "adendo", "Adendo do total, em letra bem pequena")}
      <div class="dupla">${entrada(p, "acomodacao", "Acomodação")}${entrada(p, "coparticipacao", "Coparticipação")}</div>
      ${entrada(p, "atencao", "Ponto de atenção", 1)}
      <div class="chips" data-chips="${p.id}"></div>
      <label>Outros itens da rede (um por linha)<textarea rows="2" data-extra="${p.id}">${esc(p.redeExtra)}</textarea></label>
    </div></details>`).join("") || `<p class="dica">As opções aparecem aqui depois que você colocar a cotação.</p>`;
}

const naBusca = (i, busca) => !busca || norm(`${i.nome} ${i.bairro || ""} ${i.tb || ""}`).includes(busca);
function catalogo() {
  const m = new Map(), nomes = new Map(e.planos.map(p => [p, nomeCompleto(p, e)]));
  for (const p of e.planos) for (const tipo in TIPOS) for (const i of p.rede[tipo]) {
    const k = chave(tipo, i);
    if (!m.has(k)) m.set(k, { k, tipo, i, planos: [], faz: new Map() });
    const c = m.get(k);
    if (i.bairro && i.bairro !== c.i.bairro) c.i = { ...c.i, bairro: [...new Set([c.i.bairro, i.bairro].filter(Boolean).join(", ").split(", "))].join(", ") };
    if (!c.planos.includes(nomes.get(p))) c.planos.push(nomes.get(p));
    c.faz.set(nomes.get(p), servicos(i.servicos));
  }
  return [...m.values()];
}
const varia = c => new Set(c.faz.values()).size > 1; // o mesmo hospital pode ser só pronto-socorro em um plano e internação em outro
/* Ordem na escolha: Rio primeiro, cidades em ordem, laboratórios conhecidos antes dos outros */
const CONHECIDOS = new Set(TEM_REDES ? REDES.conhecidos.map(x => norm(x[1])) : []);
const naOrdem = (a, b) => (cidade(b.i.regiao) === "Rio de Janeiro") - (cidade(a.i.regiao) === "Rio de Janeiro") || a.i.regiao.localeCompare(b.i.regiao, "pt")
  || CONHECIDOS.has(norm(b.i.nome)) - CONHECIDOS.has(norm(a.i.nome)) || a.i.nome.localeCompare(b.i.nome, "pt");
function desenhaRede() {
  const cat = catalogo(), marcados = cat.filter(c => c.k in e.rede);
  $("#secaoRede").hidden = !cat.length;
  $("#resumoRegioes").textContent = e.regioes.length ? `Regiões: ${[...new Set(e.regioes.map(local))].join(", ")}.` : "Nenhuma região escolhida.";
  $("#escolhidos").innerHTML = marcados.length ? `<p class="dica">Na arte (${marcados.length}). Você pode ajustar o texto:</p>` + marcados.map(c =>
    `<div class="escolhido"><input data-rotulo="${esc(c.k)}" aria-label="Texto na arte" value="${esc(e.rede[c.k] || rotulo(c.i, e.servicos && !varia(c)))}"><button data-desmarca="${esc(c.k)}" aria-label="Desmarcar">×</button></div>`).join("") : "";
}

/* ------------------------------------------------------------ perguntas: regiões e hospitais */
let passo = 1;
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
function abreGuia(n) {
  if (!catalogo().length) return avisa("Ainda não há rede credenciada nas opções.");
  passo = n;
  $("#busca").value = "";
  desenhaGuia();
  if (!$("#guia").open) $("#guia").showModal();
  $("#guiaLista").scrollTop = 0;
}
function desenhaGuia() {
  const cat = catalogo(), y = $("#guiaLista").scrollTop;
  $("#guiaPasso").textContent = `Passo ${passo} de 2`;
  $("#busca").hidden = passo === 1;
  $("#guiaVolta").textContent = passo === 1 ? "Fechar" : "Voltar";
  $("#guiaSegue").textContent = passo === 1 ? "Ver hospitais" : "Montar comparativo";
  $("#guiaLista").innerHTML = passo === 1 ? listaRegioes(cat) : listaHospitais(cat);
  $("#guiaLista").scrollTop = y;
  contaGuia(cat);
}
function contaGuia(cat) {
  const n = passo === 1 ? e.regioes.length : cat.filter(c => c.k in e.rede).length;
  $("#guiaConta").textContent = passo === 1 ? plural(n, "região escolhida", "regiões escolhidas") : plural(n, "item na arte", "itens na arte");
  $("#guiaSegue").disabled = passo === 1 && !n;
}
function listaRegioes(cat) {
  $("#guiaTitulo").textContent = "Quais são as regiões de interesse?";
  $("#guiaDica").textContent = "Depois eu mostro só os hospitais dessas regiões.";
  const regs = new Map();
  for (const c of cat) { const r = regs.get(c.i.regiao) || { hospitais: 0, clinicas: 0, laboratorios: 0 }; r[c.tipo]++; regs.set(c.i.regiao, r); }
  const nomes = [...regs.keys()].filter(r => !/v[áa]rias regi/i.test(r));
  const cidades = [...new Set(nomes.map(cidade))].sort((a, b) => (b === "Rio de Janeiro") - (a === "Rio de Janeiro") || a.localeCompare(b, "pt"));
  const ficha = (r, nome) => {
    const n = regs.get(r), q = n.hospitais ? plural(n.hospitais, "hospital", "hospitais") : n.clinicas ? plural(n.clinicas, "clínica", "clínicas") : plural(n.laboratorios, "laboratório", "laboratórios");
    return `<label><input type="checkbox" data-regiao="${esc(r)}" ${e.regioes.includes(r) ? "checked" : ""}><span>${esc(nome)} <small>${q}</small></span></label>`;
  };
  const doLugar = c => nomes.filter(r => cidade(r) === c).sort((a, b) => /outras regi/i.test(a) - /outras regi/i.test(b) || a.localeCompare(b, "pt"));
  const comZonas = cidades.filter(c => doLugar(c).length > 1), soltas = cidades.filter(c => doLugar(c).length === 1);
  return comZonas.map(c => `<h3>${esc(c)}</h3><div class="regioes">${doLugar(c).map(r => ficha(r, r.slice(c.length + 3))).join("")}</div>`).join("")
    + (soltas.length ? `<h3>${comZonas.length ? "Outras cidades" : "Cidades"}</h3><div class="regioes">${soltas.map(c => ficha(doLugar(c)[0], /outras regi|interior/i.test(doLugar(c)[0]) ? c : doLugar(c)[0])).join("")}</div>` : "");
}
const guiaAbertos = new Set(); // clínicas e laboratórios começam recolhidos: são muitos
$("#guiaLista").addEventListener("toggle", ev => { const t = ev.target.dataset?.tipo; if (t && !$("#busca").value) guiaAbertos[ev.target.open ? "add" : "delete"](t); }, true);
const marcadosDe = cs => { const n = cs.filter(c => c.k in e.rede).length; return n ? `, ${plural(n, "marcado", "marcados")}` : ""; };
const detalhe = c => [c.i.tb && `também chamado ${c.i.tb}`, c.i.bairro, !varia(c) && servicos(c.i.servicos)].filter(Boolean).join(" · ");
function listaHospitais(cat) {
  $("#guiaTitulo").textContent = "Quais hospitais aparecem na cotação?";
  $("#guiaDica").textContent = "Cada opção vai mostrar só os que ela cobre.";
  const busca = norm($("#busca").value), nomes = new Set(e.planos.map(p => nomeCompleto(p, e)));
  const lista = cat.filter(c => naRegiao(e, c.i.regiao) && naBusca(c.i, busca)).sort(naOrdem);
  let h = "";
  for (const tipo in TIPOS) {
    const doTipo = lista.filter(c => c.tipo === tipo);
    if (!doTipo.length) { if (tipo === "hospitais" && !busca) h += `<p class="dica">Não há hospitais nestas regiões. Volte e escolha outra.</p>`; continue; }
    if (tipo !== "hospitais") h += `<details class="outros" data-tipo="${tipo}" ${busca || guiaAbertos.has(tipo) ? "open" : ""}><summary>${TIPOS[tipo]} <small>${plural(doTipo.length, "item", "itens")}${marcadosDe(doTipo)}</small></summary>`;
    for (const r of [...new Set(doTipo.map(c => c.i.regiao))]) {
      const daqui = doTipo.filter(c => c.i.regiao === r), todos = daqui.every(c => c.k in e.rede);
      h += `<h3>${esc(r)}<button type="button" data-todos="${tipo}|${esc(r)}" data-marca="${todos ? "" : "1"}">${todos ? "Desmarcar todos" : "Marcar todos"}</button></h3>` + daqui.map(c => {
        const todas = c.planos.length === nomes.size;
        return `<label class="item"><input type="checkbox" data-rede="${esc(c.k)}" ${c.k in e.rede ? "checked" : ""}><span>${esc(c.i.nome)}${detalhe(c) ? `<small class="detalhe">${esc(detalhe(c))}</small>` : ""}${nomes.size > 1 ? `<small class="cobre ${todas ? "" : "parcial"}">${todas ? "Em todas as opções" : "Só em " + esc(c.planos.join(", "))}</small>` : ""}${varia(c) ? [...c.faz].map(([n, s]) => `<small>${esc(n)}: ${esc(s || "não informado")}</small>`).join("") : ""}</span></label>`;
      }).join("");
    }
    if (tipo !== "hospitais") h += "</details>";
  }
  return h || `<p class="dica">Nenhum resultado para essa busca.</p>`;
}
/* Hospital de região que saiu da escolha também sai da arte */
function limpaForaDaRegiao() {
  for (const c of catalogo()) if (c.k in e.rede && !naRegiao(e, c.i.regiao)) delete e.rede[c.k];
}
$("#guiaSegue").onclick = () => { if (passo === 1) { limpaForaDaRegiao(); abreGuia(2); } else $("#guia").close(); };
$("#guiaVolta").onclick = () => { if (passo === 2) abreGuia(1); else $("#guia").close(); };
$("#guia").addEventListener("close", () => { limpaForaDaRegiao(); tudo(); });

/* Atualiza campos e prévia sem tirar o cursor de onde a pessoa está digitando */
function sincroniza() {
  if (ligaRedes(e)) desenhaRede(); // mudou o produto ou a acomodação
  const foco = document.activeElement, por = id => e.planos.find(p => p.id === id);
  const poe = (el, v) => { if (el !== foco && el.value !== v) el.value = v; };
  document.querySelectorAll("[data-g]").forEach(el => el.type === "checkbox" ? el.checked = e[el.dataset.g] : poe(el, e[el.dataset.g]));
  document.querySelectorAll("[data-f]").forEach(el => poe(el, e.perfil[el.dataset.f] || ""));
  document.querySelectorAll("[data-t]").forEach(el => poe(el, geral(e, el.dataset.t)));
  document.querySelectorAll("[data-c]").forEach(el => poe(el, campo(por(el.dataset.id), el.dataset.c, e)));
  document.querySelectorAll("[data-volta]").forEach(b => { b.hidden = !(b.dataset.volta in por(b.dataset.id).txt); });
  document.querySelectorAll("[data-nome]").forEach(el => { el.textContent = nomeCompleto(por(el.dataset.nome), e); });
  document.querySelectorAll("[data-resumo]").forEach(el => { const p = por(el.dataset.resumo), t = total(p); el.textContent = [t != null ? reais(t) + "/mês" : "sem preço", p.tabela].filter(Boolean).join(" · "); });
  document.querySelectorAll("[data-chips]").forEach(el => { el.innerHTML = sugestoes(por(el.dataset.chips)).map(s => `<button data-sugere="${el.dataset.chips}">${esc(s)}</button>`).join(""); });
  document.querySelectorAll("[data-formato]").forEach(b => b.setAttribute("aria-pressed", b.dataset.formato === e.formato));
  $("#avisos").innerHTML = [...e.avisos.filter(a => !/não traz a lista de hospitais/.test(a.t)), ...avisosDaRede(e), ...comparaVidas().map(t => ({ t }))].map(a => `<p class="${a.ok ? "ok" : ""}">${esc(a.t)}</p>`).join("");
  const nada = !ativos(e).length;
  $("#png").disabled = $("#pdf").disabled = nada;
  desenhaPadroes();
  previa();
  guarda("rascunho", semRedeLigada(e));
  agenda();
}
let divisao = Number(le("divisao")) || 0;
function poeDivisao() {
  // o limite fica no CSS, para a arte não sumir quando a janela diminui
  if (divisao) $("main").style.setProperty("--dados", `clamp(320px, ${divisao}px, calc(100vw - 372px))`);
  else $("main").style.removeProperty("--dados");
}
poeDivisao();
function previa() {
  const alvo = $("#arte");
  alvo.innerHTML = arteHtml(e).join("");
  ajustaZoom();
}
function ajustaZoom() {
  const alvo = $("#arte"), larg = e.formato === "horizontal" ? 1920 : 1080;
  const z = Math.min(1, (alvo.clientWidth || 600) / larg, e.formato === "vertical" && !divisao ? .62 : 1); // quem ajustou a barra escolhe o tamanho da arte
  alvo.querySelectorAll(".arte").forEach(a => { a.style.zoom = z; });
}
function tudo() { ligaRedes(e); desenhaPlanos(); desenhaRede(); sincroniza(); }

/* ------------------------------------------------------------ padrões */
function desenhaPadroes() {
  const atual = JSON.stringify(tiraPadrao(e)), igual = a => JSON.stringify(a) === atual;
  $("#padroes").innerHTML = [{ nome: "", arte: tiraPadrao(vazio()) }, ...padroes.lista].map(({ nome, arte }) => `<div class="salvo ${igual(arte) ? "atual" : ""}">
    <button type="button" data-padrao="${esc(nome)}"><b>${esc(nome || "Original")}</b><small>${[arte.formato === "horizontal" ? "Horizontal" : "Vertical", padroes.usar === nome ? "os novos começam com este" : ""].filter(Boolean).join(" · ")}</small></button>
    ${nome ? `<button type="button" data-tirapadrao="${esc(nome)}">Excluir</button>` : ""}</div>`).join("");
}
function mudaPadroes(d) { padroes = { ...padroes, ...d }; gravaPadroes(); desenhaPadroes(); }
$("#padraoSalva").onclick = async () => {
  const nome = $("#padraoNome").value.trim();
  if (!nome) { $("#padraoNome").focus(); return avisa("Dê um nome para este padrão."); }
  if (padroes.lista.some(p => p.nome === nome) && !await pergunta(`Já existe o padrão "${nome}". Trocar pelo que está na tela?`, "Trocar")) return;
  mudaPadroes({ lista: [...padroes.lista.filter(p => p.nome !== nome), { nome, arte: tiraPadrao(e) }], usar: nome });
  $("#padraoNome").value = "";
  avisa(`Padrão "${nome}" salvo. Os próximos comparativos já começam com ele.`);
};
$("#padroes").onclick = async ev => {
  const d = ev.target.closest("button")?.dataset;
  if (!d) return;
  if ("padrao" in d) { poePadrao(e, d.padrao); mudaPadroes({ usar: d.padrao }); tudo(); }
  else if (d.tirapadrao && await pergunta(`Excluir o padrão "${d.tirapadrao}"?`, "Excluir"))
    mudaPadroes({ lista: padroes.lista.filter(p => p.nome !== d.tirapadrao), usar: padroes.usar === d.tirapadrao ? "" : padroes.usar });
};

/* ------------------------------------------------------------ eventos */
const plano = id => e.planos.find(p => p.id === id);
document.addEventListener("input", ev => {
  const el = ev.target, d = el.dataset;
  if (d.g) { e[d.g] = el.type === "checkbox" ? el.checked : el.value; if (d.g === "servicos") desenhaRede(); }
  else if (d.f) { e.perfil[d.f] = el.value; gravaPerfil(); }
  else if (d.t) e.txt[d.t] = el.value;
  else if (d.c) plano(d.id).txt[d.c] = el.value;
  else if (d.preco) {
    const x = plano(d.id).precos[d.k];
    if (d.preco === "valor") { const n = parseFloat(el.value.replace(/[^\d.,]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")); x.valor = Number.isFinite(n) ? n : null; }
    else x[d.preco] = d.preco === "vidas" ? Math.max(0, parseInt(el.value) || 0) : el.value;
  }
  else if (d.extra) plano(d.extra).redeExtra = el.value;
  else if (d.ativo) plano(d.ativo).ativo = el.checked;
  else if (d.rede) { if (el.checked) e.rede[d.rede] = ""; else delete e.rede[d.rede]; contaGuia(catalogo()); }
  else if (d.regiao) { e.regioes = el.checked ? [...e.regioes, d.regiao] : e.regioes.filter(r => r !== d.regiao); contaGuia(catalogo()); }
  else if (d.rotulo) e.rede[d.rotulo] = el.value;
  else if (el.id === "busca") return desenhaGuia();
  else return;
  sincroniza();
});
document.addEventListener("click", async ev => {
  const b = ev.target.closest("button");
  if (!b) return;
  const d = b.dataset, move = (id, s) => { const i = e.planos.findIndex(p => p.id === id); [e.planos[i], e.planos[i + s]] = [e.planos[i + s], e.planos[i]]; };
  if (d.passo) return abreGuia(d.passo === "2" && !e.regioes.length ? 1 : +d.passo);
  if ("todos" in d) {
    const busca = norm($("#busca").value);
    catalogo().filter(c => `${c.tipo}|${c.i.regiao}` === d.todos && naBusca(c.i, busca)).forEach(c => { if (d.marca) e.rede[c.k] ??= ""; else delete e.rede[c.k]; });
    sincroniza();
    return desenhaGuia();
  }
  if (d.volta) { ev.preventDefault(); delete plano(d.id).txt[d.volta]; }
  else if (d.formato) e.formato = d.formato;
  else if (d.destaque) { const v = !plano(d.destaque).destaque; e.planos.forEach(p => { p.destaque = v && p.id === d.destaque; }); }
  else if (d.sobe) move(d.sobe, -1);
  else if (d.desce) move(d.desce, 1);
  else if (d.remove) { if (!await pergunta(`Remover "${nomeCompleto(plano(d.remove), e)}" do comparativo?`, "Remover")) return; e.planos = e.planos.filter(p => p.id !== d.remove); }
  else if (d.faixa) plano(d.faixa).precos.push({ faixa: "", vidas: 1, valor: null });
  else if (d.tira) plano(d.id).precos.splice(+d.tira, 1);
  else if (d.sugere) { const t = plano(d.sugere).txt; t.atencao = [t.atencao, b.textContent].filter(Boolean).join(". "); }
  else if (d.desmarca) delete e.rede[d.desmarca];
  else return;
  tudo();
});
/* Seções recolhidas ficam assim neste aparelho */
const secoes = { ...le("secoes") };
document.querySelectorAll("[data-secao]").forEach(s => { if (s.dataset.secao in secoes) s.open = secoes[s.dataset.secao]; });
document.addEventListener("toggle", ev => { const s = ev.target.dataset?.secao; if (s) { secoes[s] = ev.target.open; guarda("secoes", secoes); } }, true);
document.addEventListener("toggle", ev => { const id = ev.target.dataset?.id; if (id) ev.target.open ? abertos.add(id) : abertos.delete(id); }, true);
$("#manual").onclick = () => { const p = novoPlano({ precos: (e.planos[0]?.precos || [{ faixa: "", vidas: 1 }]).map(x => ({ faixa: x.faixa, vidas: x.vidas, valor: null })) }); e.planos.push(p); abertos.add(p.id); tudo(); };
$("#arquivo").onchange = ev => { const f = [...ev.target.files]; ev.target.value = ""; if (f.length) lerArquivos(f); };
["dragover", "dragleave", "drop"].forEach(t => document.addEventListener(t, ev => {
  ev.preventDefault();
  $("#solta").classList.toggle("sobre", t === "dragover");
  if (t === "drop" && !$("#solta").classList.contains("lendo") && ev.dataTransfer.files.length) lerArquivos([...ev.dataTransfer.files]);
}));
addEventListener("resize", previa);

/* Barra entre os dados e a arte: a largura escolhida fica guardada neste aparelho */
function divide(px) {
  divisao = px && Math.round(Math.max(320, Math.min(px, innerWidth - 372)));
  poeDivisao();
  ajustaZoom();
}
$("#divisor").addEventListener("pointerdown", ev => {
  if (ev.button) return;
  const b = ev.currentTarget, folga = ev.clientX - b.getBoundingClientRect().left;
  let mexeu = false;
  b.setPointerCapture(ev.pointerId);
  const puxa = m => { if (!mexeu && Math.abs(m.clientX - ev.clientX) < 3) return; mexeu = true; divide(m.clientX - folga); };
  const solta = () => { b.removeEventListener("pointermove", puxa); b.classList.remove("puxando"); document.body.classList.remove("ajustando"); if (mexeu) guarda("divisao", divisao); };
  b.classList.add("puxando");
  document.body.classList.add("ajustando");
  b.addEventListener("pointermove", puxa);
  b.addEventListener("lostpointercapture", solta, { once: true });
});
$("#divisor").addEventListener("dblclick", () => { divide(0); guarda("divisao", 0); });
$("#divisor").addEventListener("keydown", ev => {
  const passo = { ArrowLeft: -24, ArrowRight: 24 }[ev.key];
  if (!passo) return;
  ev.preventDefault();
  divide($("#editor").getBoundingClientRect().width + passo);
  guarda("divisao", divisao);
});

/* ------------------------------------------------------------ novo e baixar */
$("#novo").onclick = async () => {
  if (!e.planos.length) return comeca(novoComparativo());
  if (nuvem.db) return troca(novoComparativo());
  if (await pergunta("Começar outro comparativo? O atual não está salvo e será perdido.", "Começar outro")) comeca(novoComparativo());
};
$("#solta").addEventListener("click", () => { chamaLeitor().catch(() => {}); }); // já vai preparando enquanto a pessoa escolhe o arquivo

/* Cotação que chegou de fora: "Abrir com" ou "Compartilhar" no celular */
let recebendo = false;
window.recebe = async () => {
  if (recebendo) return;
  recebendo = true;
  try {
    while (!nuvem.pronta || $("main").inert || $("#solta").classList.contains("lendo")) await new Promise(r => setTimeout(r, 200));
    for (let l; (l = JSON.parse(window.Aparelho.chegou())).length;) {
      const arqs = await Promise.all(l.map(async ({ id, nome }) => new File([await (await fetch(`chegou/${id}`)).blob()], nome)));
      document.querySelectorAll("dialog[open]").forEach(d => d.close());
      document.querySelector('[data-aba="dados"]').click();
      if (e.planos.length) {
        const junta = await pergunta(`Esta cotação é para o comparativo aberto${e.cliente ? ` (${e.cliente})` : ""}?`, "Sim, juntar", "Não, começar outro");
        if (junta === null || (!junta && !await troca(novoComparativo()))) continue;
      }
      await lerArquivos(arqs);
    }
  } catch { avisa("Não consegui abrir a cotação. Tente escolher o arquivo por aqui."); }
  recebendo = false;
};

let prontos = [];
async function baixar(tipo) {
  const bts = [$("#png"), $("#pdf")];
  bts.forEach(b => { b.disabled = true; });
  avisa("Gerando o arquivo…", 0);
  try {
    prontos = (await geraArquivos(e, tipo)).map(a => ({ ...a, url: URL.createObjectURL(a.blob) }));
    const salvar = await window.claude?.use?.("downloads").catch(() => null);
    $("#prontoDica").textContent = salvar?.share || window.Aparelho ? (tipo === "png" ? "A imagem está pronta." : "O PDF está pronto.") : tipo === "png" ? `${salvar ? "Toque em Salvar, ou segure" : "Segure"} o dedo na imagem para guardar ou compartilhar. No computador, use o botão direito do mouse.` : salvar ? "O PDF está pronto para salvar." : "Este aparelho não deixa salvar o PDF por aqui. Use a imagem ou abra o app no computador.";
    $("#prontoLista").innerHTML = prontos.map((p, i) => `${tipo === "png" ? `<img src="${p.url}" alt="${esc(p.nome)}">` : ""}${salvar ? `<button type="button" class="forte" data-salva="${i}">Salvar ${tipo === "png" ? "imagem" : "PDF"}${prontos.length > 1 ? ` ${i + 1}` : ""}</button>` : ""}${salvar?.share ? `<button type="button" data-salva="${i}" data-envia="1">Compartilhar</button>` : ""}`).join("");
    if (window.Aparelho?.pc) await salvaNoPc(salvar, tipo);
    avisa("", 0);
    $("#pronto").showModal();
  } catch (x) { avisa(x.message, 10000); }
  bts.forEach(b => { b.disabled = false; });
}
/* No computador o arquivo já vai direto para Downloads */
async function salvaNoPc(salvar, tipo) {
  for (const p of prontos) await salvar.save({ filename: p.nome, data: p.blob });
  const nome = window.Aparelho.ultimo;
  $("#prontoDica").textContent = `${tipo === "pdf" ? "PDF salvo" : prontos.length > 1 ? "Imagens salvas" : "Imagem salva"} em Downloads: ${prontos.length > 1 ? `${prontos.length} arquivos` : nome}`;
  $("#prontoLista").querySelectorAll("button").forEach(b => b.remove());
  const b = Object.assign(document.createElement("button"), { type: "button", className: "forte", textContent: "Abrir a pasta" });
  b.onclick = () => window.Aparelho.mostra(nome);
  $("#prontoLista").prepend(b);
}
$("#prontoLista").onclick = async ev => {
  const b = ev.target.closest("[data-salva]"), p = prontos[b?.dataset.salva];
  if (!p) return;
  try {
    const salvar = await window.claude.use("downloads");
    if (b.dataset.envia) return await salvar.share({ filename: p.nome, data: p.blob });
    await salvar.save({ filename: p.nome, data: p.blob });
    $("#prontoDica").textContent = !window.Aparelho ? "Arquivo salvo." : p.blob.type === "application/pdf" ? "PDF salvo em Downloads." : "Imagem salva na galeria.";
  } catch (x) {
    if (x?.code !== "declined") $("#prontoDica").textContent = window.Aparelho ? x.message : x?.code === "rate_limited" ? "Já há um pedido de salvar aberto. Responda a ele primeiro." : "Este aparelho não deixou salvar. Segure o dedo na imagem, ou abra o app no navegador.";
  }
};
$("#prontoFecha").onclick = () => $("#pronto").close();
$("#pronto").addEventListener("close", () => { $("#prontoLista").innerHTML = ""; prontos.forEach(p => URL.revokeObjectURL(p.url)); prontos = []; });
$("#meusFecha").onclick = () => $("#meus").close();
$("#png").onclick = () => baixar("png");
$("#pdf").onclick = () => baixar("pdf");

/* Em tela estreita, os dados e a arte ficam em abas */
document.querySelectorAll("[data-aba]").forEach(b => b.onclick = () => {
  document.body.classList.toggle("vendo-arte", b.dataset.aba === "arte");
  document.querySelectorAll("[data-aba]").forEach(x => x.setAttribute("aria-pressed", x === b));
  scrollTo(0, 0);
  previa();
});
if (matchMedia("(pointer:coarse)").matches) {
  $("#solta b").textContent = "Toque para escolher o PDF da cotação";
  $("#solta span").textContent = "Pode ser mais de um, de operadoras diferentes.";
}
