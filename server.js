const express = require("express");
const path = require("path");
const app = express();

// Os 4 mercados.
// "osuper": Superkoch e Fort. O número do meio do endereço (1415 e 1666) é a LOJA usada nos preços.
// "vtex": Atacadão e Giassi.
const LOJAS = [
  { id: "superkoch", nome: "Superkoch", tipo: "osuper", base: "https://superkoch.com.br",
    api: "https://sense.osuper.com.br/295/1415/v2/instant_search" },
  { id: "atacadao", nome: "Atacadão", tipo: "vtex", base: "https://www.atacadao.com.br" },
  { id: "fort", nome: "Fort Atacadista", tipo: "osuper", base: "https://www.fortatacadista.com.br",
    api: "https://sense.osuper.com.br/334/1666/v2/instant_search" },
  { id: "giassi", nome: "Giassi", tipo: "vtex", base: "https://www.giassi.com.br" },
];

const HEADERS = {
  "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  accept: "application/json",
  "accept-language": "pt-BR,pt;q=0.9",
};

async function getJson(url, base) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 12000);
  try {
    const h = base ? { ...HEADERS, origin: base, referer: base + "/" } : HEADERS;
    const r = await fetch(url, { headers: h, signal: ctrl.signal });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

// ---------- Osuper (Superkoch e Fort) ----------
async function buscarOsuper(loja, termo) {
  const j = await getJson(`${loja.api}?search=${encodeURIComponent(termo)}`, loja.base);
  return (Array.isArray(j) ? j : [])
    .map((p) => ({
      nome: p.name,
      ean: "",
      preco: p.pricing && (p.pricing.promotionalPrice || p.pricing.price),
      disponivel: !p.quantity || p.quantity.inStock > 0,
      link: `${loja.base}/produtos/${p.id}/${p.slug}`,
      imagem: p.image || "",
    }))
    .filter((x) => x.nome && x.preco > 0 && x.disponivel);
}

// ---------- VTEX (Atacadão e Giassi) ----------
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

async function buscarVtex(loja, termo) {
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
      if (r.length) return r;
      erro = "";
    } catch (e) {
      erro = e.message;
    }
  }
  if (erro) throw new Error(erro);
  return [];
}

async function buscarLoja(loja, termo) {
  try {
    const produtos = loja.tipo === "osuper" ? await buscarOsuper(loja, termo) : await buscarVtex(loja, termo);
    return { ok: true, produtos };
  } catch (e) {
    return { ok: false, produtos: [], erro: e.message };
  }
}

// ---------- Juntar o mesmo produto de mercados diferentes ----------
const norm = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9,. ]+/g, " ").replace(/\s+/g, " ").trim();

// Tamanho da embalagem em g ou ml (ex.: "5kg" -> "5000g")
function tamanho(nome) {
  const m = norm(nome).match(/(\d+(?:[.,]\d+)?)\s*(kg|g|ml|lt|l)\b/);
  if (!m) return "";
  const n = parseFloat(m[1].replace(",", "."));
  const u = m[2];
  if (u === "kg") return Math.round(n * 1000) + "g";
  if (u === "g") return Math.round(n) + "g";
  if (u === "l" || u === "lt") return Math.round(n * 1000) + "ml";
  return Math.round(n) + "ml";
}

const IGNORAR = new Set(["pacote", "pct", "tipo", "de", "da", "do", "com", "sem", "e", "un", "unid", "unidade", "kg", "g", "ml", "l", "lt", "embalagem"]);
function palavras(nome) {
  return new Set(
    norm(nome)
      .split(" ")
      .filter((w) => w && !IGNORAR.has(w) && !/^\d+([.,]\d+)?(kg|g|ml|l|lt)?$/.test(w))
  );
}
function parecidos(a, b) {
  if (a.tam !== b.tam) return false;
  let inter = 0;
  for (const w of a.pal) if (b.pal.has(w)) inter++;
  const uniao = a.pal.size + b.pal.size - inter;
  return uniao > 0 && inter / uniao >= 0.6;
}

const cache = new Map(); // guarda resultados por 5 minutos
app.get("/api/buscar", async (req, res) => {
  const termo = String(req.query.q || "").trim();
  if (termo.length < 2) return res.json({ grupos: [], lojas: {}, ordem: [] });
  const chave = norm(termo);
  const hit = cache.get(chave);
  if (hit && Date.now() - hit.t < 5 * 60 * 1000) return res.json(hit.data);

  const resultados = await Promise.all(LOJAS.map((l) => buscarLoja(l, termo)));
  const grupos = [];
  const lojas = {};
  LOJAS.forEach((l, i) => {
    const r = resultados[i];
    lojas[l.id] = { nome: l.nome, ok: r.ok, erro: r.erro || "", qtd: r.produtos.length };
    for (const p of r.produtos) {
      const info = { tam: tamanho(p.nome), pal: palavras(p.nome) };
      let g = grupos.find((x) => (p.ean && x.eans.has(p.ean)) || (!x.precos[l.id] || true) && parecidos(x.info, info) && !x.precos[l.id]);
      if (!g) {
        g = { nome: p.nome, imagem: p.imagem, info, eans: new Set(), precos: {} };
        grupos.push(g);
      }
      if (p.ean) g.eans.add(p.ean);
      if (!g.imagem && p.imagem) g.imagem = p.imagem;
      if (!g.precos[l.id] || p.preco < g.precos[l.id].preco) g.precos[l.id] = { preco: p.preco, link: p.link };
    }
  });
  const lista = grupos
    .map((g) => ({ nome: g.nome, imagem: g.imagem, precos: g.precos }))
    .sort((a, b) => Object.keys(b.precos).length - Object.keys(a.precos).length || a.nome.localeCompare(b.nome));
  const data = { grupos: lista.slice(0, 80), lojas, ordem: LOJAS.map((l) => ({ id: l.id, nome: l.nome })) };
  cache.set(chave, { t: Date.now(), data });
  res.json(data);
});

app.use(express.static(path.join(__dirname, "public")));
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log("Rodando em http://localhost:" + PORT));
