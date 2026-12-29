/* Transforma a arte da tela em imagem e em PDF, igual em qualquer aparelho. */
"use strict";
const LIMITE_PIXELS = 16_000_000; // acima disso o iPhone se recusa a desenhar

function pinta(arte, vezes) {
  const b = arte.getBoundingClientRect(), largura = Math.round(b.width), altura = Math.ceil(b.height);
  const escala = Math.min(vezes, Math.sqrt(LIMITE_PIXELS / (largura * altura)));
  const tela = Object.assign(document.createElement("canvas"), { width: Math.round(largura * escala), height: Math.round(altura * escala) });
  const c = tela.getContext("2d");
  c.fillStyle = getComputedStyle(arte).backgroundColor;
  c.fillRect(0, 0, tela.width, tela.height); // a altura foi arredondada para cima: sem isso sobra um risco embaixo
  c.scale(escala, escala);
  c.translate(-b.left, -b.top);
  c.textBaseline = "alphabetic";
  caixa(c, arte);
  return { tela, largura, altura };
}
const visivel = cor => cor && cor !== "transparent" && !/, 0\)$/.test(cor);
function forma(c, x, y, l, a, raio, cor) {
  if (l <= 0 || a <= 0) return;
  c.fillStyle = cor;
  c.beginPath();
  c.roundRect(x, y, l, a, Math.max(0, Math.min(raio, l / 2, a / 2)));
  c.fill();
}
const raioDe = (s, l) => s.borderTopLeftRadius.includes("%") ? l * parseFloat(s.borderTopLeftRadius) / 100 : parseFloat(s.borderTopLeftRadius) || 0;
function caixa(c, el) {
  const s = getComputedStyle(el), r = el.getBoundingClientRect();
  if (s.display === "none") return;
  const raio = raioDe(s, r.width), borda = s.borderTopStyle === "none" ? 0 : parseFloat(s.borderTopWidth) || 0;
  const contorno = /^(rgba?\([^)]*\)) 0px 0px 0px ([\d.]+)px inset$/.exec(s.boxShadow);
  const grosso = borda || (contorno ? +contorno[2] : 0), corBorda = borda ? s.borderTopColor : contorno?.[1];
  if (grosso) forma(c, r.left, r.top, r.width, r.height, raio, corBorda);
  if (visivel(s.backgroundColor)) forma(c, r.left + grosso, r.top + grosso, r.width - 2 * grosso, r.height - 2 * grosso, raio - grosso, s.backgroundColor);
  for (const qual of ["::before", "::after"]) {
    const p = getComputedStyle(el, qual);
    if (p.content === "none" || p.content === "normal" || p.position !== "absolute") continue;
    const l = parseFloat(p.width), a = parseFloat(p.height), px = v => Number.isNaN(parseFloat(v)) ? null : parseFloat(v);
    const x = px(p.left) ?? r.width - 2 * borda - px(p.right) - l, y = px(p.top) ?? r.height - 2 * borda - px(p.bottom) - a;
    forma(c, r.left + borda + x, r.top + borda + y, l, a, raioDe(p, l), p.backgroundColor);
  }
  for (const n of el.childNodes) n.nodeType === 1 ? caixa(c, n) : n.nodeType === 3 && escreve(c, n, s);
}
function escreve(c, no, s) {
  const maiusculas = s.textTransform === "uppercase", faixa = document.createRange();
  c.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
  c.fillStyle = s.color;
  const m = c.measureText("Ág"), sobe = m.fontBoundingBoxAscent, alto = sobe + m.fontBoundingBoxDescent;
  const retangulos = (i, f) => { faixa.setStart(no, i); faixa.setEnd(no, f); return [...faixa.getClientRects()].filter(r => r.width > 0); };
  const poe = (t, r) => c.fillText(maiusculas ? t.toLocaleUpperCase("pt-BR") : t, r.left, r.top + (r.height - alto) / 2 + sobe);
  for (const p of no.data.matchAll(/\S+/g)) {
    const rs = retangulos(p.index, p.index + p[0].length);
    if (rs.length === 1) poe(p[0], rs[0]);
    else if (rs.length) [...p[0]].reduce((i, letra) => { const r = retangulos(i, i + letra.length)[0]; if (r) poe(letra, r); return i + letra.length; }, p.index);
  }
}

const emBlob = (tela, tipo, q) => new Promise((ok, erro) => tela.toBlob(b => b ? ok(b) : erro(new Error("O aparelho não conseguiu gerar a imagem.")), tipo, q));

/* PDF com uma página por arte, cada uma do tamanho exato dela */
async function montaPdf(paginas) {
  const txt = new TextEncoder(), partes = [], posicoes = [];
  let tamanho = 0;
  const poe = d => { const x = typeof d === "string" ? txt.encode(d) : d; partes.push(x); tamanho += x.length; };
  const objeto = (n, ...ds) => { posicoes[n] = tamanho; poe(`${n} 0 obj\n`); ds.forEach(poe); poe("\nendobj\n"); };
  poe("%PDF-1.4\n%\u00e2\u00e3\n");
  objeto(1, "<</Type/Catalog/Pages 2 0 R>>");
  objeto(2, `<</Type/Pages/Count ${paginas.length}/Kids[${paginas.map((_, i) => `${3 + i * 3} 0 R`).join(" ")}]>>`);
  for (const [i, { tela, largura, altura }] of paginas.entries()) {
    const n = 3 + i * 3, l = largura * .75, a = altura * .75, desenho = `q ${l} 0 0 ${a} 0 0 cm /I Do Q`;
    const jpg = new Uint8Array(await (await emBlob(tela, "image/jpeg", .95)).arrayBuffer());
    objeto(n, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${l} ${a}]/Resources<</XObject<</I ${n + 2} 0 R>>>>/Contents ${n + 1} 0 R>>`);
    objeto(n + 1, `<</Length ${desenho.length}>>stream\n${desenho}\nendstream`);
    objeto(n + 2, `<</Type/XObject/Subtype/Image/Width ${tela.width}/Height ${tela.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>stream\n`, jpg, "\nendstream");
  }
  const inicio = tamanho, total = posicoes.length;
  poe(`xref\n0 ${total}\n0000000000 65535 f \n${posicoes.slice(1).map(p => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Size ${total}/Root 1 0 R>>\nstartxref\n${inicio}\n%%EOF`);
  return new Blob(partes, { type: "application/pdf" });
}

/* arte(s) -> [{ nome, blob }] */
async function geraArquivos(e, tipo) {
  await Promise.all([["700", "Serif"], ["400", "Serif"], ["italic 400", "Serif"], ["400", "Sans"], ["600", "Sans"], ["700", "Sans"]].map(([p, f]) => document.fonts.load(`${p} 20px "Arte ${f}"`, "aç")));
  const m = document.querySelector("#medida");
  m.innerHTML = arteHtml(e).join("");
  /* A imagem sai na resolução da tela do celular (1080 de largura). Maior do que isso, a galeria a encolhe mal e as letras finas perdem pedaços.
     O PDF, que se amplia para ler, continua com o dobro. */
  const paginas = [...m.children].map(a => pinta(a, tipo === "pdf" ? 2 : 1));
  m.innerHTML = "";
  const base = `Comparativo ${e.cliente || "cliente"} ${e.formato}`.replace(/[\\/:*?"<>|]/g, "");
  const r = tipo === "pdf" ? [{ nome: `${base}.pdf`, blob: await montaPdf(paginas) }]
    : await Promise.all(paginas.map(async (p, i) => ({ nome: `${base}${paginas.length > 1 ? ` ${i + 1}` : ""}.png`, blob: await emBlob(p.tela, "image/png") })));
  paginas.forEach(p => { p.tela.width = 0; }); // devolve a memória, que no celular é pouca
  return r;
}
