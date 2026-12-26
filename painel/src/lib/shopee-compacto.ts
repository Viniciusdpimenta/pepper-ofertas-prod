// Reduz apenas URLs brasileiras de produto com identificadores inequívocos.
// Conserva parâmetros desconhecidos (variação, voucher etc.) e a atribuição.
export function compactoShopee(link:string):string {
  if(!link || !link.includes("shopee.com.br/"))return link;
  try {
    const u=new URL(link);
    if(u.protocol!=="https:" || !/^(www\.)?shopee\.com\.br$/.test(u.hostname)
      || u.port || u.username || u.password)return link;
    const ids=u.pathname.match(/^\/(?:opaanlp|product)\/(\d+)\/(\d+)\/?$/)
      ||u.pathname.match(/^\/[^/]*-i\.(\d+)\.(\d+)\/?$/);
    const fontes=u.searchParams.getAll("utm_source");
    if(!ids || fontes.length!==1 || !/^an_\d+$/.test(fontes[0]) ||
       u.searchParams.get("utm_medium")!=="affiliates")return link;
    u.hostname="shopee.com.br";
    u.pathname="/product/"+ids[1]+"/"+ids[2];
    for(const k of ["__mobile__","exp_group","gads_t_sig","credential_token","d_id","image_ids","incoming_source","af_sub1","af_sub2","af_sub3","af_sub4","af_sub5","mmp_pid","smtt","sp_atk","xptdk"])u.searchParams.delete(k);
    return u.toString();
  } catch { return link }
}
