const express = require("express");
const path = require("path");
const app = express();

// Os 4 mercados. Se um site mudar de endereço, ajuste aqui.
const LOJAS = [
  { id: "superkoch", nome: "Superkoch", base: "https://superkoch.com.br" },
  { id: "atacadao", nome: "Atacadão", base: "https://www.atacadao.com.br" },
  { id: "fort", nome: "Fort Atacadista", base: "https://www.fortatacadista.com.br" },
  { id: "giassi", nome: "Giassi", base: "https://www.giassi.com.br" },
];

const HEADERS = {
  "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  accept: "application/json",
  "accept-language": "pt-BR,pt;q=0.9",
};

async function getJson(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 12000);
  try {
    const r = await fetch(url, { headers: HEADERS, signal: ctrl.signal });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

// Lojas feitas na plataforma VTEX respondem nesses dois formatos de busca.
function mapVtex(base, arr) {
  return (Array.isArray(arr) ? arr : [])
    .map((p) => {
      const item = (p.items || [])[0] || {};
      const offer = ((item.sellers || [])[0] || {}).commertialOffer || {};
      let link = p.link || "/" + p.linkText + "/p";
      if (!/^https?:/.test(link)) link = base + link;
      return {
        nome: p.productName,
        ean: item.ean || "",
        preco: offer.Price,
        disponivel: (offer.AvailableQuantity || 0) > 0,
        link,
        imagem: ((item.images || [])[0] || {}).imageUrl || "",
      };
    })
    .filter((x) => x.nome && x.preco > 0 && x.disponivel);
}

async function buscarLoja(loja, termo) {
  const q = encodeURIComponent(termo);
  const tentativas = [
    async () => mapVtex(loja.base, await getJson(`${loja.base}/api/catalog_system/pub/products/search?ft=${q}&_from=0&_to=23`)),
    async () => {
      const j = await getJson(`${loja.base}/api/io/_v/api/intelligent-search/product_search?query=${q}&count=24&page=1`);
      return mapVtex(loja.base, j.products);
    },
  ];
  let erro = "";
  for (const t of tentativas) {
    try {
      const r = await t();
      if (r.length) return { ok: true, produtos: r };
      erro = "";
    } catch (e) {
      erro = e.message;
    }
  }
  return { ok: !erro, produtos: [], erro };
}

const norm = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const cache = new Map(); // guarda resultados por 5 minutos
app.get("/api/buscar", async (req, res) => {
  const termo = String(req.query.q || "").trim();
  if (termo.length < 2) return res.json({ grupos: [], lojas: {} });
  const chave = norm(termo);
  const hit = cache.get(chave);
  if (hit && Date.now() - hit.t < 5 * 60 * 1000) return res.json(hit.data);

  const resultados = await Promise.all(LOJAS.map((l) => buscarLoja(l, termo)));
  const grupos = new Map();
  const lojas = {};
  LOJAS.forEach((l, i) => {
    const r = resultados[i];
    lojas[l.id] = { nome: l.nome, ok: r.ok, erro: r.erro || "", qtd: r.produtos.length };
    for (const p of r.produtos) {
      const k = p.ean || norm(p.nome); // mesmo código de barras = mesmo produto
      if (!grupos.has(k)) grupos.set(k, { nome: p.nome, imagem: p.imagem, precos: {} });
      const g = grupos.get(k);
      if (!g.imagem && p.imagem) g.imagem = p.imagem;
      if (!g.precos[l.id] || p.preco < g.precos[l.id].preco) g.precos[l.id] = { preco: p.preco, link: p.link };
    }
  });
  const lista = [...grupos.values()].sort(
    (a, b) => Object.keys(b.precos).length - Object.keys(a.precos).length || a.nome.localeCompare(b.nome)
  );
  const data = { grupos: lista.slice(0, 60), lojas, ordem: LOJAS.map((l) => ({ id: l.id, nome: l.nome })) };
  cache.set(chave, { t: Date.now(), data });
  res.json(data);
});

app.use(express.static(path.join(__dirname, "public")));
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log("Rodando em http://localhost:" + PORT));
