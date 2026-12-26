import {fetchSeguro} from "./rede-segura";
import {extrairPrecos,extrairUrls} from "./parser";
import {identidade,normal} from "./qualidade-pepper";
import type {PostTelegram} from "./telegram-publico";

export function fotoDoMesmoPost(post:PostTelegram,oferta:{url_original:string,preco:number,titulo:string}){
 if(!/^https:\/\/cdn\d+\.telesco\.pe\//i.test(post.foto)||!post.data)return false;
 const sku=identidade(oferta.url_original);
 if(!sku || !(oferta.preco>0) || !oferta.titulo.trim())return false;
 const texto=post.texto.normalize("NFKC");
 if(/\b(?:lista de ofertas|lista de produtos|sele[cç][aã]o de ofertas|links abaixo|v[aá]rios produtos|ofertas do dia)\b/i.test(texto) ||
    /^(?:lista\b|cupom\b|cupons\b|oferta sem titulo)/.test(normal(oferta.titulo)))return false;
 // Desconsiderar unicamente os rodapés de convite conhecidos. Não seguir esses endereços.
 const urls=extrairUrls(texto).filter(u=>!/^https?:\/\/(?:ofertascriticalhits\.com\.br\/?|promoloucas\.com\/grupos\/?)$/i.test(u));
 if(urls.length!==1 || !/^https?:\/\/(?:[\w-]+\.)*(?:amazon\.com\.br|link\.amazon|amzn\.to|amzn\.divulgador\.link|amzlink\.to|shopee\.com\.br|shope\.ee|meli\.la|mercadolivre\.com(?:\.br)?|magazineluiza\.com\.br|magazinevoce\.com\.br|magalu\.com\.br|magazineluiza\.onelink\.me|divulgador\.magalu\.com|magalu\.lu)\//i.test(urls[0]))return false;
 const original=identidade(urls[0]);
 if(original && original!==sku)return false;
 if((texto.match(/\bpor\s*:?\s*R\$/gi)||[]).length>1)return false;
 return extrairPrecos(texto).preco===oferta.preco;
}

/** Confirma o destino antes de excluir um link de cupom marcado da associação da foto. */
const destinosShopee = new Set(["s.shopee.com.br", "shopee.com.br", "www.shopee.com.br"]);
const cuponsDaPagina = new Map<string, {verificacao: Promise<boolean>; ate: number}>();

function linkShopee(valor: string) {
  try {
    const url = new URL(valor);
    return url.protocol === "https:" && !url.username && !url.password && !url.port &&
      destinosShopee.has(url.hostname);
  } catch {
    return false;
  }
}

async function destinoConfirmadoShopee(link: string) {
  const sinal = AbortSignal.timeout(4500);
  let atual = link;
  for (let pulo = 0; pulo <= 3; pulo++) {
    if (!linkShopee(atual)) return "";
    const resposta = await fetchSeguro(atual, {redirect: "manual", signal: sinal});
    const local = resposta.headers.get("location");
    await resposta.body?.cancel();
    if (resposta.status < 300 || resposta.status >= 400 || !local) return resposta.ok ? atual : "";
    atual = new URL(local, atual).href;
  }
  return "";
}

function cupomOficial(link: string) {
  const cache = cuponsDaPagina.get(link);
  const agora = Date.now();
  if (cache && cache.ate > agora) return cache.verificacao;
  if (cuponsDaPagina.size >= 64) {
    const primeiro = cuponsDaPagina.keys().next().value;
    if (primeiro) cuponsDaPagina.delete(primeiro);
  }
  const verificacao = destinoConfirmadoShopee(link)
    .then(url => /^https:\/\/(?:www\.)?shopee\.com\.br\/m\/cupom-de-desconto\/?(?:[?#]|$)/i.test(url))
    .catch(() => false);
  cuponsDaPagina.set(link, {verificacao, ate: agora + 120_000});
  return verificacao;
}

export async function origemFotoDoPost(
  canal: string,
  post: PostTelegram,
  oferta: {url_original: string; preco: number; titulo: string},
): Promise<"post" | "post_rodape" | "post_cupom" | ""> {
  if (fotoDoMesmoPost(post, oferta)) return "post";
  const ch = canal.toLowerCase();
  if (ch === "catty_moda_feminina" && /^https:\/\/cdn\d+\.telesco\.pe\//i.test(post.foto) && post.data) {
    const sku = identidade(oferta.url_original);
    const urls = extrairUrls(post.texto.normalize("NFKC"));
    const m = urls.length === 1 ? urls[0].match(/^https:\/\/selvapromo\.com\.br\/(mercadolivre|amazon|shopee)\/[A-Za-z0-9_-]+\/?$/i) : null;
    if (m && sku.startsWith(m[1].toLowerCase() + ":") && oferta.preco > 0 && extrairPrecos(post.texto.normalize("NFKC")).preco === oferta.preco) {
      return "post";
    }
  }
  if (ch === "clubekotas" && post.foto) {
    const linhas = post.texto.split("\n").map(linha =>
      /encaminhe pra um amigo participar do grupo\s*:/i.test(linha)
        ? linha.replace(/https:\/\/promo\.clubekotas\.com\.br\/EntreNoClube\/?(?=\s|$)/gi, "").trim()
        : linha
    );
    if (fotoDoMesmoPost({...post, texto: linhas.join("\n")}, oferta)) return "post_rodape";
  }
  if (ch !== "promoloucas" || !post.foto) return "";

  // Rodapé deste canal, com o parâmetro de convite observado. O endereço não é aberto.
  const linhas = post.texto.split("\n").map(linha =>
    /convide os amigos para o grupo\s*:/i.test(linha)
      ? linha.replace(/https:\/\/promoloucas\.com\/grupos\?r=[a-z0-9_-]{1,120}(?=\s|$)/gi, "").trim()
      : linha
  );
  const texto = linhas.join("\n");
  if (fotoDoMesmoPost({...post, texto}, oferta)) return "post_rodape";
  const urlsPl = extrairUrls(texto.normalize("NFKC")).filter(u => !/^https?:\/\/(?:promoloucas\.com\/grupos|t\.me\/promoloucas)\/?$/i.test(u));
  if (
    urlsPl.length === 1 &&
    /^https:\/\/promoloucas\.com\/p\/[A-Za-z0-9_-]+\/?$/i.test(urlsPl[0]) &&
    /^https:\/\/cdn\d+\.telesco\.pe\//i.test(post.foto) &&
    post.data &&
    identidade(oferta.url_original).startsWith("amazon:") &&
    oferta.preco > 0 &&
    (texto.normalize("NFKC").match(/\bpor\s*:?\s*R\$/gi) || []).length <= 1 &&
    extrairPrecos(texto.normalize("NFKC")).preco === oferta.preco
  ) {
    return "post_rodape";
  }

  const rotulo = /^\s*(?:[>»]\s*)?resgate (?:os )?cupons? da p[aá]gina\s*:\s*$/i;
  const posicao = linhas.findIndex(linha => rotulo.test(linha));
  if (posicao < 0 || linhas.filter(linha => rotulo.test(linha)).length !== 1) return "";
  const linkCupom = linhas[posicao + 1]?.trim() || "";
  if (!linkShopee(linkCupom) || /\s/.test(linkCupom)) return "";

  linhas.splice(posicao, 2);
  const textoProduto = linhas.join("\n");
  if (!fotoDoMesmoPost({...post, texto: textoProduto}, oferta)) return "";
  const identidadeOferta = identidade(oferta.url_original);
  if (!identidadeOferta.startsWith("shopee:")) return "";
  const linksProduto = extrairUrls(textoProduto).filter(linkShopee);
  if (linksProduto.length !== 1 || linksProduto[0] === linkCupom) return "";

  try {
    const [ehCupom, sku] = await Promise.all([
      cupomOficial(linkCupom),
      identidade(linksProduto[0])
        ? Promise.resolve(identidade(linksProduto[0]))
        : destinoConfirmadoShopee(linksProduto[0]).then(identidade),
    ]);
    return ehCupom && sku === identidadeOferta ? "post_cupom" : "";
  } catch {
    return "";
  }
}

