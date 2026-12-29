/* Lê o PDF dentro do próprio aparelho, fora da tela, para nada travar. Usa o mesmo leitor do programa do computador. */
const BASE = new URL("pyodide/", location.href).href; // Pyodide 0.28.3 e PyMuPDF 1.26.3, servidos junto com o app
let pronto;
async function prepara(codigo) {
  importScripts(BASE + "pyodide.js");
  const py = await loadPyodide({ indexURL: BASE, packageBaseUrl: BASE });
  // o carregamento pode falhar no meio sem dar erro: confere e tenta de novo
  const falhas = [], tem = () => py.runPython("import importlib, importlib.util\nimportlib.invalidate_caches()\nimportlib.util.find_spec('pymupdf') is not None");
  let tentativas = 0;
  for (let n = 0; n < 4 && !tem(); n++) {
    tentativas = n + 1;
    if (n) await new Promise(r => setTimeout(r, 400 * n));
    await py.loadPackage("pymupdf", { messageCallback: () => {}, errorCallback: m => falhas.push(m) }).catch(x => falhas.push(String(x)));
  }
  if (tentativas > 1) console.warn(`leitor: carregou na tentativa ${tentativas}`, falhas.join(" | "));
  if (!tem()) throw new Error("pymupdf não carregou: " + falhas.join(" | "));
  py.FS.writeFile("/home/pyodide/leitor.py", codigo);
  await py.runPythonAsync("import json, leitor");
  return py;
}
onmessage = async ({ data: { id, codigo, pdf } }) => {
  try {
    pronto ||= prepara(codigo);
    const py = await pronto;
    if (!pdf) return postMessage({ id, ok: true });
    py.FS.writeFile("/tmp/cotacao.pdf", new Uint8Array(pdf));
    const r = await py.runPythonAsync(`
try:
    saida = json.dumps({"ok": await leitor.le_cotacao("/tmp/cotacao.pdf")}, ensure_ascii=False)
except Exception as x:
    saida = json.dumps({"erro": str(x) or repr(x)}, ensure_ascii=False)
saida`);
    py.FS.unlink("/tmp/cotacao.pdf");
    const d = JSON.parse(r);
    postMessage(d.erro ? { id, erro: d.erro } : { id, ok: d.ok });
  } catch (x) {
    pronto = null;
    postMessage({ id, erro: "Não consegui carregar o leitor de PDF. Tente de novo.", detalhe: String(x) });
  }
};
