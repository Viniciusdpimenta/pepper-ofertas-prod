import { compactoShopee } from "./shopee-compacto";
/**
 * Creates public click URLs only when a separately exposed HTTPS redirector is configured.
 * Without that endpoint, use direct store links.
 */
export function urlPublicaClique(
  ofertaId: string,
  urlAfiliado: string,
  baseUrl = process.env.PEGA_PUBLIC_CLICK_BASE_URL || ""
): string {
  if (!ofertaId || !urlAfiliado || !baseUrl) return compactoShopee(urlAfiliado);

  try {
    const base = new URL(baseUrl);
    if (
      base.protocol !== "https:" || base.username || base.password ||
      base.pathname !== "/" || base.search || base.hash
    ) return compactoShopee(urlAfiliado);

    return new URL(`/ir/${encodeURIComponent(ofertaId)}`, base.origin).toString();
  } catch {
    return compactoShopee(urlAfiliado);
  }
}

export function substituirLinkPorRastreavel(
  mensagem: string,
  ofertaId: string,
  urlAfiliado: string,
  baseUrl?: string
): string {
  const rastreavel = urlPublicaClique(ofertaId, urlAfiliado, baseUrl);
  return rastreavel === urlAfiliado ? mensagem : mensagem.split(urlAfiliado).join(rastreavel);
}
