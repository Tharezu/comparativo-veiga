/* Guarda os comparativos na conta da pessoa, para o celular e o computador verem a mesma coisa. */
"use strict";
const APARELHO = Math.random().toString(36).slice(2);
const nuvem = { db: null, ligada: null, id: "", salvo: "", sujo: false, gravando: false, lista: [], pronta: false, relogio: 0, solta: null };
const soEstado = () => { const { perfil, ...resto } = semRedeLigada(e); return JSON.stringify(resto); };
function situacao(t, ruim) { $("#situacao").textContent = t; $("#situacao").classList.toggle("ruim", !!ruim); }

/* Cotações grandes vão compactadas, porque cada registro tem limite de tamanho */
async function embala(t) {
  if (t.length < 60000) return { texto: t };
  const b = new Uint8Array(await new Response(new Blob([t]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
  let s = "";
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return { gz: btoa(s) };
}
async function desembala(d) {
  if (d.texto) return d.texto;
  const b = Uint8Array.from(atob(d.gz), c => c.charCodeAt(0));
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
}

const docEstado = id => nuvem.db.doc(`comparativos/${id}/partes/estado`);
/* Chamado a cada mudança: espera a pessoa parar de mexer e grava */
function agenda() {
  if (!nuvem.db || nuvem.id !== e.id || !(e.planos.length || nuvem.salvo) || soEstado() === nuvem.salvo) return;
  nuvem.sujo = true;
  guarda("pendente", e.id);
  situacao("Salvando…");
  clearTimeout(nuvem.relogio);
  nuvem.relogio = setTimeout(grava, 1200);
}
async function grava() {
  clearTimeout(nuvem.relogio);
  if (nuvem.gravando || !nuvem.sujo) return nuvem.gravando;
  nuvem.gravando = (async () => {
    const id = e.id, t = soEstado(), quando = Date.now();
    const ficha = { nome: e.cliente.trim() || "Sem nome", resumo: e.planos.map(p => nomeCompleto(p, e)).join(", ").slice(0, 300), quando };
    try {
      await docEstado(id).set({ aparelho: APARELHO, quando, ...await embala(t) });
      await nuvem.db.doc(`comparativos/${id}`).set(ficha);
      if (e.id !== id) return;
      nuvem.salvo = t;
      if (soEstado() === t) { nuvem.sujo = false; guarda("pendente", null); situacao("Salvo"); }
      else nuvem.relogio = setTimeout(grava, 600);
    } catch (x) {
      situacao(x?.code === "quota_exceeded" ? "Sem espaço: exclua comparativos antigos" : "Ainda não salvou. Tentando de novo…", true);
      nuvem.relogio = setTimeout(grava, 6000);
    }
  })();
  await nuvem.gravando;
  nuvem.gravando = false;
}
/* Enquanto o comparativo não chega, a tela fica travada, para ninguém mexer no que vai ser trocado */
function abrindo(sim) { $("main").inert = sim; if (sim) situacao("Abrindo…"); }
/* Passa a acompanhar um comparativo; o que mudar no outro aparelho aparece aqui */
function acompanha(id, manterMeu) {
  nuvem.solta?.();
  nuvem.id = id;
  nuvem.salvo = "";
  nuvem.sujo = false;
  if (!nuvem.db) return;
  if (manterMeu) agenda();
  nuvem.solta = docEstado(id).onSnapshot(async s => {
    if (!s.metadata.fromCache && !s.exists) abrindo(false);
    if (!s.exists) {
      if (!s.metadata.fromCache && nuvem.id === id && nuvem.salvo && !nuvem.sujo && !nuvem.gravando) { avisa("Este comparativo foi excluído no outro aparelho."); comeca(novoComparativo()); }
      return;
    }
    const d = s.data();
    if ((d.aparelho === APARELHO && nuvem.salvo) || nuvem.sujo || nuvem.gravando || nuvem.id !== id) return;
    try {
      const lido = JSON.parse(await desembala(d));
      if (nuvem.id !== id || nuvem.sujo) return;
      e = { ...vazio(), ...lido, id, perfil: e.perfil };
      nuvem.salvo = soEstado();
      abrindo(false);
      situacao("Salvo");
      tudo();
      if ($("#guia").open) desenhaGuia();
    } catch { abrindo(false); avisa("Não consegui abrir este comparativo."); }
  }, () => { abrindo(false); situacao("Sem conexão com os salvos. Recarregue a página", true); });
}
/* Troca o comparativo da tela, gravando antes o que estava aberto */
async function troca(novo) {
  if (nuvem.sujo) { avisa("Salvando o que estava aberto…", 0); await grava(); if (nuvem.sujo) await grava(); avisa("", 0); }
  if (nuvem.sujo) return avisa("Não consegui salvar o comparativo aberto. Confira a internet antes de trocar.");
  comeca(novo);
  return true;
}
function comeca(novo) {
  e = novo;
  abertos.clear();
  abrindo(false);
  acompanha(e.id);
  situacao(nuvem.db ? "" : "Só neste aparelho");
  tudo();
}

async function ligaNuvem() {
  situacao("Conectando…");
  const db = await window.claude?.use?.("db").catch(() => null);
  if (!db) return situacao("Só neste aparelho", true);
  nuvem.db = db;
  const pendente = le("pendente") === e.id;
  const temRascunho = e.planos.length > 0;
  if (temRascunho) acompanha(e.id, pendente);
  const demora = setTimeout(() => situacao("Sem resposta da internet. Tentando…", true), 10000);
  db.collection("comparativos").orderBy("quando", "desc").onSnapshot(s => {
    nuvem.lista = s.docs.map(d => ({ id: d.id, ...d.data() }));
    if ($("#meus").open) desenhaMeus();
    if (s.metadata.fromCache || nuvem.pronta) return;
    nuvem.pronta = true;
    clearTimeout(demora);
    if (!nuvem.sujo) situacao(e.planos.length ? "Salvo" : "");
    if (e.planos.length && nuvem.id !== e.id) return acompanha(e.id, true); // começou a mexer antes de conectar
    if (!e.planos.length) nuvem.lista[0] ? (abrindo(true), acompanha(nuvem.lista[0].id)) : acompanha(e.id);
    else if (!nuvem.lista.some(x => x.id === e.id)) agenda(); // comparativo que só existia neste aparelho
  }, () => { clearTimeout(demora); situacao("Sem conexão com os salvos. Recarregue a página", true); });
  db.doc("ajustes/perfil").onSnapshot(s => {
    if (!s.exists || s.data().aparelho === APARELHO) return;
    e.perfil = { ...PERFIL, ...s.data().perfil };
    guarda("perfil", e.perfil);
    sincroniza();
  }, () => {});
  db.doc("ajustes/padroes").onSnapshot(s => {
    if (!s.exists || s.data().aparelho === APARELHO) return;
    padroes = { lista: s.data().lista, usar: s.data().usar };
    guarda("padroes", padroes);
    desenhaPadroes();
  }, () => {});
}
function gravaPadroes() {
  guarda("padroes", padroes);
  nuvem.db?.doc("ajustes/padroes").set({ aparelho: APARELHO, ...padroes }).catch(() => {});
}
let relogioPerfil;
function gravaPerfil() {
  guarda("perfil", e.perfil);
  clearTimeout(relogioPerfil);
  relogioPerfil = setTimeout(() => nuvem.db?.doc("ajustes/perfil").set({ aparelho: APARELHO, perfil: e.perfil }).catch(() => {}), 1500);
}

/* ------------------------------------------------------------ meus comparativos */
let excluindo = "";
function desenhaMeus() {
  const quando = t => new Date(t).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  $("#meusLista").innerHTML = nuvem.lista.map(x => `<div class="salvo ${x.id === e.id ? "atual" : ""}"><button data-abre="${esc(x.id)}"><b>${esc(x.nome)}</b><small>${esc(x.resumo)}</small><small>${x.id === e.id ? "Aberto agora" : esc(quando(x.quando))}</small></button>
    <button data-exclui="${esc(x.id)}">${excluindo === x.id ? "Excluir mesmo?" : "Excluir"}</button></div>`).join("")
    || `<p class="dica">${nuvem.db ? "Nenhum comparativo ainda. Eles ficam guardados aqui sozinhos." : "Os salvos não estão disponíveis agora. Abra o app entrando na sua conta do Claude."}</p>`;
}
$("#meusAbre").onclick = () => { excluindo = ""; desenhaMeus(); $("#meus").showModal(); };
$("#meusLista").onclick = async ev => {
  const b = ev.target.closest("button"), d = b?.dataset;
  if (!d) return;
  if (d.abre) {
    $("#meus").close();
    if (d.abre !== e.id && await troca({ ...vazio(), id: d.abre }) && !e.planos.length) abrindo(true);
  } else if (excluindo !== d.exclui) { excluindo = d.exclui; desenhaMeus(); }
  else {
    excluindo = "";
    const id = d.exclui;
    try {
      if (id === e.id) { nuvem.sujo = false; clearTimeout(nuvem.relogio); guarda("pendente", null); comeca(novoComparativo()); }
      await nuvem.db.doc(`comparativos/${id}`).delete();
      await docEstado(id).delete();
    } catch { avisa("Não consegui excluir. Tente de novo."); }
  }
};
document.addEventListener("visibilitychange", () => { if (document.hidden && nuvem.sujo) grava(); });

/* No computador, o app do Claude pode instalar esta página como um programa, com janela e ícone próprios */
window.claude?.use?.("desktop").then(async d => {
  if (!d?.install) return;
  if (await d.install.state() === "available") $("#instalar").hidden = false;
  $("#instalar").onclick = () => d.install.request().then(() => { $("#instalar").hidden = true; }, () => {});
}).catch(() => {});

document.fonts.ready.then(previa);
tudo();
ligaNuvem();
window.Aparelho?.pronto(); // chegou até aqui: esta versão abre bem
