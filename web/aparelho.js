/* Liga a tela ao aplicativo Android e ao programa do computador (Aparelho.pc). No navegador este arquivo não faz nada. */
"use strict";
if (window.Aparelho) {
  /* Os comparativos ficam guardados no próprio aparelho */
  const base = new Promise((ok, no) => {
    const r = indexedDB.open("comparativos", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("docs");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
  const usa = async (modo, f) => {
    const t = (await base).transaction("docs", modo), r = f(t.objectStore("docs"));
    return new Promise((ok, no) => { t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); });
  };
  const ouvintes = new Set();
  const avisaTodos = caminho => ouvintes.forEach(o => { if (o.serve(caminho)) o.conta(); });
  const ouve = (serve, conta) => { const o = { serve, conta }; ouvintes.add(o); conta(); return () => ouvintes.delete(o); };
  const metadata = { fromCache: false, hasPendingWrites: false };
  const foto = (caminho, d) => ({ id: caminho.split("/").pop(), exists: d !== undefined, data: () => d, metadata });
  const db = {
    doc: c => ({
      set: async d => { await usa("readwrite", s => s.put(JSON.parse(JSON.stringify(d)), c)); avisaTodos(c); },
      delete: async () => { await usa("readwrite", s => s.delete(c)); avisaTodos(c); },
      onSnapshot: (cb, erro = () => {}) => ouve(x => x === c, () => usa("readonly", s => s.get(c)).then(d => cb(foto(c, d)), erro)),
    }),
    collection: c => ({ orderBy: campo => ({ onSnapshot: (cb, erro = () => {}) => {
      const dentro = x => x.startsWith(c + "/") && x.split("/").length === c.split("/").length + 1;
      return ouve(dentro, async () => {
        try {
          const chaves = (await usa("readonly", s => s.getAllKeys())).filter(dentro);
          const docs = (await Promise.all(chaves.map(async k => foto(k, await usa("readonly", s => s.get(k)))))).filter(d => d.exists);
          cb({ docs: docs.sort((a, b) => b.data()[campo] - a.data()[campo]), metadata });
        } catch (x) { erro(x); }
      });
    } }) }),
  };

  const emTexto = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(",")[1]); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
  const entrega = async (acao, { filename, data }) => {
    const erro = await Aparelho[acao](filename, data.type, await emTexto(data));
    if (erro) throw new Error(erro);
  };
  const downloads = { save: a => entrega("salva", a), ...(!Aparelho.pc && { share: a => entrega("compartilha", a) }) };
  window.claude = { use: async n => ({ db, downloads })[n] || null };

  /* Botão voltar do celular: fecha a janela aberta, depois volta da arte para os dados */
  window.voltar = () => {
    const j = [...document.querySelectorAll("dialog[open]")].pop();
    if (j) { j.close(); return true; }
    const dados = document.querySelector('[data-aba="dados"]');
    if (dados.offsetParent && dados.getAttribute("aria-pressed") !== "true") { dados.click(); return true; }
    return false;
  };

  document.querySelector("#meus .dica").textContent = Aparelho.pc ? "Guardados neste computador." : "Guardados neste aparelho.";
  if (!Aparelho.pc) {
    document.querySelector("#solta b").textContent = "Escolher o PDF da cotação";
    document.querySelector("#solta span").textContent = "Pode ser mais de um, de operadoras diferentes.";
  }
  const pe = document.createElement("p");
  pe.className = "dica versao";
  pe.innerHTML = `Versão ${Number(Aparelho.versao())} · <button type="button" class="link">Procurar atualização</button>`;
  pe.querySelector("button").onclick = () => Aparelho.procura();
  document.querySelector("#editor").append(pe);
}
