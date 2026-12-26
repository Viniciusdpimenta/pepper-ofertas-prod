import {chamadaComercial,motivoForaDoFoco} from "./prioridade-comercial";
/** Regras comuns à coleta, fila e texto. Sem rede nem acesso ao banco. */
export type Produto = {
 titulo:string; preco:number; preco_antigo?:number|null; cupom:string; loja:string;
 criado_em:string; texto_original:string; url_original:string; url_afiliado:string;
};
export const hora=3600000;
export function idade(o:Pick<Produto,"criado_em">,agora=Date.now()){
 const ms=agora-Date.parse(o.criado_em);
 return Number.isFinite(ms)&&ms>=-60000?Math.max(ms,0):Infinity;
}
export function recencia(ms:number){return ms<900000?0:ms<=hora?1:ms<=3*hora?2:ms<=6*hora?3:4}
export function identidade(link:string){
 try{
  const u=new URL(link),p=u.pathname;
  if(u.protocol!=="https:"||u.username||u.password||u.port)return "";
  if(/^(?:www\.|produto\.)?mercadolivre\.com\.br$/.test(u.hostname)){
    const id=p.match(/(?:^|\/)MLB-?(\d{7,14})(?=[/-]|$)/i);
    if(id && !/^\/(?:cupons?|ofertas|social|sec|lista|busca)\//.test(p))return "mercadolivre:"+id[1];
    const up=p.match(/\/up\/(MLBU\d{7,14})(?:\/|$)/i);
    if(up && !/^\/(?:cupons?|ofertas|social|sec|lista|busca)\//.test(p))return "mercadolivre:"+up[1].toUpperCase();
  }
  if(/^(?:www\.)?amazon\.com\.br$/.test(u.hostname)){
    const id=p.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([a-z0-9]{10})(?:\/|$)/i);
    if(id)return "amazon:"+id[1].toUpperCase();
  }
  if(/^(?:www\.)?shopee\.com\.br$/.test(u.hostname)){
    const id=p.match(/^\/(?:opaanlp|product)\/(\d+)\/(\d+)\/?$/)||p.match(/^\/[^/]*-i\.(\d+)\.(\d+)\/?$/);
    if(id)return "shopee:"+id[1]+":"+id[2];
  }
  if(/^(?:www\.)?(?:magazineluiza|magazinevoce|magalu)\.com\.br$/.test(u.hostname)){
    const id=p.match(/\/p\/([a-z0-9]{6,14})(?:\/|$)/i);
    if(id)return "magalu:"+id[1].toLowerCase();
  }
 }catch{}
 return "";
}
// Só inferir moeda num total explícito em linha própria de uma única oferta brasileira.
export function normalizarTotal(raw:string){
 const s=raw.normalize("NFKC");
 if(!/a partir de/i.test(s)){
  const par=/^[ \t]*[^\p{L}\p{N}\n]*R\$\s*(\d{1,5})\.(\d{2})[ \t]*\r?\n[ \t]*R\$\s*(\d{1,5})\.(\d{2})[ \t]*[—–-][ \t]*(\d{1,2})\s*%\s*OFF[ \t]*$/imu;
  const mp=s.match(par);
  if(mp && !/R\s*\$/i.test(s.replace(par,""))){
   const atual=Number(mp[1]+"."+mp[2]), antigo=Number(mp[3]+"."+mp[4]), pct=Number(mp[5]);
   if(atual>0 && antigo>atual && Math.abs(Math.round((1-atual/antigo)*100)-pct)<=1){
    return s.replace(par,`De R$ ${mp[3]},${mp[4]}\nPor R$ ${mp[1]},${mp[2]}`);
   }
  }
  const dePorPonto=/^[ \t]*[^\p{L}\p{N}\n]*de[ \t]+R\$\s*(\d{1,5})\.(\d{2})[ \t]*[^\p{L}\p{N}\n]*\r?\n[ \t]*[^\p{L}\p{N}\n]*por[ \t]+R\$\s*(\d{1,5})\.(\d{2})[ \t]*[^\p{L}\p{N}\n]*$/imu;
  const mdp=s.match(dePorPonto);
  if(mdp && !/R\s*\$/i.test(s.replace(dePorPonto,""))){
   const antigo=Number(mdp[1]+"."+mdp[2]), atual=Number(mdp[3]+"."+mdp[4]);
   if(atual>0 && antigo>atual && antigo<=atual*10){
    return s.replace(dePorPonto,`De R$ ${mdp[1]},${mdp[2]}\nPor R$ ${mdp[3]},${mdp[4]}`);
   }
  }
 }
 if(/R\s*\$/i.test(s))return s;
 const links=s.match(/https?:\/\/[^\s]+/gi)||[];
 if(links.length!==1||!/^https:\/\/(?:[\w-]+\.)*(?:shopee\.com\.br|mercadolivre\.com\.br|amazon\.com\.br|link\.amazon|meli\.la|amzn\.to|shope\.ee|amzn\.divulgador\.link|magazineluiza\.com\.br|magazinevoce\.com\.br|magalu\.com\.br|divulgador\.magalu\.com|magalu\.lu)\//i.test(links[0]))return s;
 const t=s.replace(/[*~]/g,"");
 const semLink=normal(t.replace(/https?:\/\/\S+/gi,""));
 if(/(?:\boff\b|cashback|compra minima|(?:acima|a partir) de|limitado|resgat|frete pago|cupom por seguir|desconto de|por unidade|\bcada\b|parcela|\d\s*x\s*(?:de\s*)?\d|reembolso|ganhe|moeda|assinatura|programe e poupe|recorrent|(?:cupom|codigo)[^\n]*(?:\bou\b|\+)|\d+\s*%)/i.test(semLink))return s;
 if((semLink.match(/\bpor\s*:?\s*\d/g)||[]).length!==1)return s;
 const linha=/^[ \t]*(?:de[ \t]+(\d{1,5},\d{2})[ \t]+)?por[ \t]*:?[ \t]*((?:\d{1,3}(?:\.\d{3})+|\d{1,5}),\d{2})([ \t]+(?:no pix|via pix|à vista|a vista|em [1-9]\d?x sem juros))[ \t]*\r?$/imu;
 const m=t.match(linha);
 if(m && !(t.replace(linha,"").replace(/https?:\/\/\S+/gi,"").match(/\d+,\d{2}\b/))){
  return t.replace(linha,(_,antes:string,valor:string,forma:string)=>(antes?"De R$ "+antes+" ":"")+"Por R$ "+valor+forma);
 }
 const linhaPipe=/^[ \t]*[^\p{L}\p{N}\n]*(?:de[ \t]+((?:\d{1,3}(?:\.\d{3})+|\d{1,5})(?:,\d{2})?)[ \t]*(?:\||\/|[-–—→])[ \t]*)?por[ \t]*:?[ \t]*((?:\d{1,3}(?:\.\d{3})+|\d{1,5})(?:,\d{2})?)([ \t]+(?:no pix|via pix|à vista|a vista|(?:em[ \t]+)?(?:at[eé][ \t]+)?[1-9]\d?x(?:[ \t]+sem juros)?))?[ \t]*[^\p{L}\p{N}\n]*\r?$/imu;
 const mp2=t.match(linhaPipe);
 if(!mp2 || (t.replace(linhaPipe,"").replace(/https?:\/\/\S+/gi,"").match(/\d+,\d{2}\b/)))return s;
 const toNum=(v?:string)=>v?Number(v.replace(/\./g,"").replace(",",".")):0;
 const vAtual=toNum(mp2[2]), vAntigo=toNum(mp2[1]);
 if(!(vAtual>0) || (mp2[1] && !(vAntigo>vAtual)))return s;
 return t.replace(linhaPipe,(_,antes:string,valor:string,forma:string)=>(antes?"De R$ "+antes+" | ":"")+"Por R$ "+valor+(forma||""));
}

export function limparValores(texto:string){
 return texto.normalize("NFKC").replace(/[\u0336\u0335\u200b\ufe0f*_~]/g,"")
 .replace(/a partir de\s*:?\s*R\$\s*[\d.,]+\s*(?:\r?\n\s*)?R\$\s*[\d.,]+\s*[—–-]\s*\d{1,2}\s*%\s*OFF/giu," ")
 .replace(/R\$\s*[\d.,]+\s*(?:off|de desconto)\s*(?:de|em|acima de|a partir de)\s*R\$\s*[\d.,]+/gi," ")
 .replace(/(?:limitad[oa]s?\s+(?:a|em)|limite(?:\s+de desconto)?\s*(?:de|:)?|teto(?: de desconto)?(?: de)?|desconto m[aá]ximo(?: de)?|at[eé]|(?:off|desconto)\s+(?:de|em|a partir de)|(?:compras?|pedidos?)\s+(?:acima de|a partir de|de|m[ií]nim[oa]s? de)|m[ií]nim[oa](?: de)?|(?:receba|ganhe|economize|cashback)(?: de)?|frete(?: de)?|a partir de|parcela(?:s)? de|\d+\s*x\s*(?:de)?)\s*:?\s*R\$\s*[\d.,]+/giu," ")
 .replace(/R\$\s*[\d.,]+\s*(?:(?:de|em)\s+)?(?:off|desconto|cashback|de volta|de frete|de economia)\b/gi," ");
}
export const normal=(s:string)=>s.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
export function condicoes(o:Produto){
 const s=normal((o.texto_original||"").normalize("NFKC").replace(/[*_~]/g,"")).replace(/https?:\/\/\S+/g,"");
 const sSemFrete=s.replace(/\bfrete gratis\s+(?:acima de|a partir de)\s*:?\s*r\$\s*[\d.,]*\d/gi," ");
 const min=sSemFrete.match(/(?:compras?|pedidos?)?\s*(acima de|a partir de|minim[oa](?: de)?|compras? de|off de)\s*:?\s*r\$\s*([\d.,]*\d)/i);
 const limite=s.match(/(?:limitad[oa] a|limite de|teto de)\s*r\$\s*([\d.,]*\d)/i);
 const frases:string[]=[];
 if(/\bpix\b/.test(s))frases.push("Pagamento via Pix");
 if(/\b(?:assinantes?|assinatura|recorrencia|compra recorrente|programe e poupe|recorrente)\b/.test(s))frases.push("Exige assinatura ou compra recorrente");
 if(/\b(?:primeira compra|novos usuarios|novo usuario)\b/.test(s))frases.push("Primeira compra");
 if(/\b(?:so|apenas|somente|exclusiv[oa]) (?:no |pelo )?app\b/.test(s))frases.push("Exclusivo no app");
 if(/\b(?:regional|regioes selecionadas)\b/.test(s))frases.push("Disponibilidade regional");
 if(min)frases.push((min[1]==="acima de"?"Compras acima de R$ ":"Compra mínima de R$ ")+min[2]);
 if(limite)frases.push("Desconto limitado a R$ "+limite[1]);
 return frases;
}
export function tituloLimpo(raw:string){
 let s=raw.normalize("NFKC").replace(/https?:\/\/\S+|[@#]\S+/g,"").replace(/[*~\x60\u200b]/g,"").replace(/\s+/g," ").trim()
 .replace(/^\[(?:amazon|shopee|mercado livre|magalu)\]\s*/i,"").replace(/^d[eê]\s+uma\s+olhada\s+em\s+/i,"")
 .replace(/^(?:(?:corre+|baixou+|pre[cç][aã]o|oferta do dia|imperd[ií]vel|menor pre[cç]o|promo[cç][aã]o|s[oó] hoje|aproveite|voltou)\b[!\s:.,–—-]*)+/i,"").trim();
 if(s.length>112)s=s.slice(0,110).replace(/\s+\S*$/,"")+"…";
 if(s===s.toUpperCase()) s=s.split(" ").map((v,i)=>v.length<=3||/\d/.test(v)?v:i?v.toLocaleLowerCase("pt-BR"):v[0]+v.slice(1).toLocaleLowerCase("pt-BR")).join(" ");
 return s;
}
export type Exclusoes={semJogos?:boolean;descontoTech?:number;quedaTech?:number};

// O nome da fonte e o rodapé da mensagem não identificam o produto.
export function tipoProduto(titulo:string):"jogo"|"tech"|"outro"{
 const t=normal((titulo||"").normalize("NFKC")).replace(/https?:\/\/\S+/g," ").replace(/[^a-z0-9]+/g," ").trim()
   .replace(/^(?:(?:amazon|mercado livre|mercadolivre|shopee|magalu|ali ?express|kabum|oferta|promo|promocao|brasil|nacional|menor preco|regional|frete gratis) )+/,"");
 if(/\b(?:camera bag|monitor (?:de )?pressao|monitor (?:de )?glicose|processador de alimentos|mixer de alimentos|gabinete (?:de |para )?(?:banheiro|cozinha)|jogo (?:de )?(?:cama|toalhas?|panelas?|talheres|frigideiras|chaves?|copos|pratos|lencol|americano|tabuleiro)|(?:mesa|escrivaninha) (?:de |para )?(?:pc|computador)|(?:furadeira|parafusadeira|aspirador|compressor|refrigerador|geladeira|lava e seca|ar condicionado|air fryer|balanca digital))\b/.test(t)||/\bprojetor\b.*\b(?:farol|automotivo)\b/.test(t))return "outro";
 const plataforma=/\b(?:play ?station(?: ?[2345])?|ps ?[2345]|psn|x ?box(?:360|one)?|nintendo|xcloud|switch [12]|switch oled)\b/.test(t);
 if(/\b(?:jogos? (?:para |de )?(?:consoles?|videogame)|(?:licenca|chave) (?:digital )?(?:de jogo|steam)|jogo (?:para )?(?:xbox|ps ?[2345]|playstation|nintendo))\b/.test(t))return "jogo";
 const consoleFisico=/\b(?:console|videogames?|video games?|steam deck|rog ally|legion go|playstation portal)\b/.test(t)
  || /^(?:sony |microsoft )?(?:play ?station ?[45]|ps ?[45]|x ?box(?: series [sx]| one)?|nintendo switch(?: 2)?)(?:$| (?:console|bundle|slim|pro|digital edition|digital$|edicao digital|com leitor|com disco|disk|disc|branco|preto|oled|lite|modelo|nacional|internacional|[0-9]+ ?(?:tb|gb)|novo|standard|com controle)\b)/.test(t);
 const acessorio=/\b(?:dualsense|dualshock|joy con|gamepad|joystick|controle|volante|headset|teclado|mouse|cabo|case|carregador|suporte|base de carregamento|dock|adaptador|capa|bateria)\b/.test(t);
 const assinatura=/\b(?:game ?pass|ps plus|play ?station plus|psn plus|xbox live gold|nintendo switch online|ea play|assinatura (?:xbox|playstation)|steam key|ubisoft connect|epic games|gog com|robux|v bucks|dlc)\b/.test(t);
 const jogo=/\b(?:jogos? (?:para computador|de computador|digital|digitais|de pc|para pc|pc|para console)|pc games?|the last of us|bloodborne|gta [ivx]+|red dead redemption|forza horizon|edicao jogo do ano|midia fisica|midia digital|minecraft|fortnite|grand theft auto|ea sports fc)\b/.test(t)
   || (/\bsteam\b/.test(t)&&!/\b(?:deck|ferro|vapor|lavadora|passadeira|higienizador|escova|limpeza|panela|secadora)\b/.test(t));
 // TVs e celulares podem citar Xbox, Game Pass, CPU ou RAM nas especificações.
 // Só consoles, PCs, peças e acessórios gamer exigem o desconto especial.
 // Títulos sem plataforma, como os anúncios de mídia física da Amazon.
 const nomeJogo=/\b(?:a ascensao do ronin|rise of (?:the )?ronin|astro bot|stellar blade|returnal|until dawn|demon s souls|god of war(?: ragnarok)?|ghost of (?:yotei|tsushima)|horizon (?:zero dawn|forbidden west)|uncharted|death stranding|helldivers ?2|elden ring|gran turismo 7|super mario (?:odyssey|bros|wonder)|mario kart|legend of zelda|ratchet (?:e |and )?clank|sackboy|the last of us|resident evil [0-9]+|assassin s creed (?:shadows|mirage|valhalla)|cyberpunk 2077|baldur s gate 3)(?:tm)?\b/.test(t);
 const derivado=/\b(?:livro|box de livros|action figure|bonec[oa]|funko|lego|poster|quadro|camiseta|moletom|caneca|caderno|pelucia|manga|quadrinhos|chaveiro|filme|blu ray|trilha sonora|controle|dualsense|capa|case|headset|mousepad|fantasia|jogo de tabuleiro|quebra cabeca)\b/.test(t);
 if(!consoleFisico && nomeJogo && !derivado)return "jogo";
 const aparelho=/\b(?:smart ?tv|tvs?|televis(?:or|ores|ao)|smart ?phones?|celular(?:es)?|iphone ?\d*|tablet[s]?|ipad|galaxy (?:[samfz]\d+|tab|watch|buds)|redmi|moto [ge]\d+|poco [a-z]\d+|smart ?watch|smart ?band|projetor)\b/.test(t);
 const computador=/\b(?:notebooks?|laptop|ultrabook|macbook|chromebook|computador(?:es)?|desktop|mini pc|all in one|workstation|pc (?:completo|gamer|intel|amd|ryzen|core))\b/.test(t);
 if(aparelho&&!computador&&!/^(?:console|controle|gamepad|joystick|headset gamer|game pass|jogo|assinatura)\b/.test(t))return "outro";
 if(/\b(?:game ?pass|ps plus|play ?station plus|nintendo switch online)\b/.test(t)&&!/\b(?:console|slim|[0-9]+ ?(?:tb|gb))\b/.test(t))return "jogo";
 if(!consoleFisico && (assinatura||(!derivado&&jogo)||plataforma&&/\b(?:gift card|cartao presente|jogo|games?)\b/.test(t)))return "jogo";
 if(consoleFisico||/\b(?:gamer|gaming|joystick|gamesir|gamepad|dualsense|dualshock|joy con|steam deck)\b/.test(t))return "tech";
 if(plataforma && acessorio)return "tech";
 if(plataforma && !/\b(?:notebook|monitor|fones?|headphones?|ssd|hd|soundbar)\b/.test(t))return "jogo";
 if(computador && !/\b(?:suporte|base|carregador|mochila|bolsa|case|capa|mouse|teclado|adaptador|cabo|hub|webcam|fone|headset|monitor|mesa)\b.{0,36}\b(?:notebook|laptop|macbook|computador|desktop)\b/.test(t))return "tech";
 if(/\b(?:placas? (?:de video|mae|grafica|de som|de captura)|motherboard|water ?cooler|air cooler|cooler (?:para |de )?(?:cpu|processador|gabinete|pc)|pasta termica|dissipador (?:para |de )?(?:cpu|processador|ssd)|gabinete (?:para |de )?(?:pc|atx|micro atx|gamer|computador|mid tower)|fontes? (?:de alimentacao )?(?:atx|sfx|(?:para |de )?(?:pc|computador)|(?:real )?\d{3,4} ?w)|kit upgrade|processador (?:amd|intel|ryzen|core|xeon)|ddr ?[345]|gddr[56]|memorias? ram|ssd(?:\d+gb)?|nvme|disco (?:rigido|solido)|hd (?:interno|externo|sata|portatil|\d+ ?(?:gb|tb))|hdd|cpu|gpu|geforce|radeon|rtx ?\d{4}|gtx ?\d{3,4}|rx ?\d{3,4}|ryzen|intel core|intel i[3579]|athlon|xeon|fonte .{0,35}80 plus|gabinete .{0,30}(?:atx|tower))\b/.test(t))return "tech";
 return /^(?:pc|hd)(?: |$)/.test(t)?"tech":"outro";
}
export function categoriaExcluida(titulo:string,grupo:Exclusoes){
 return grupo.semJogos && tipoProduto(titulo)==="jogo"?"Jogos e assinaturas excluídos neste grupo":motivoForaDoFoco(titulo);
}
export function descontoSuficiente(preco:number,base:number,minimo:number){
 const p=Math.round(preco*100), b=Math.round(base*100);
 return Number.isSafeInteger(p)&&Number.isSafeInteger(b)&&p>0&&b>p&&p*100<=b*(100-minimo);
}

// Produtos, não palavras dentro de marcas ou de outros substantivos (Elgin, sérum).
export function bebidaForte(titulo:string){
 const t=normal(titulo).replace(/[^a-z0-9+]+/g," ").trim();
 const base=/\b(?:colonia|perfume|fragrancia|eau de parfum|eau de toilette|deo parfum|body splash|edp|edt|sabonete|shampoo|condicionador|mascara capilar|serum|oleo capilar|hidratante|desodorante|geranio|baunilha|cafe|vanilla)\b/.test(t)?t.replace(/\bbourbon\b/g," "):t;
 const semUtensilios=base.replace(/\b(?:copos?|tacas?|canecas?|dosador(?:es)?|garrafas? vazias?|garrafas? de vidro|formas? de gelo|pedras? de gelo|baldes? de gelo|kits? de copos?|decanter|licoreiras?|cantil|chocolates?|bombom|bombons|trufas?|essencias?|aromas?|vinagre|perfume|creme|shampoo|sabonete|camisetas?)\s+(?:(?:de|do|da|para|pra|com|p|sabor|recheado|recheada|cristal|vidro|inox|long|drink|baixo|alta|alto|premium|cristalino|tradicional|transparente|bico|jaca|aco|\d+ml)\s+)*(?:whisk(?:e?y|ies)|uisque|gin|gim|vodka|vodca|rum|licor|tequila|conhaque|cachaca|bourbon|brandy|jack daniel s|johnnie walker)\b/g," ");
 const tipo=/\b(?:whisk(?:e?ys?|ies)|uisques?|gins?|gim|vodkas?|vodcas?|rums?|runs|rhum|cachacas?|aguardentes?|pinga (?:artesanal|prata|ouro|mineira)|tequilas?|mezcal|conhaques?|brandy|cognac|licor(?:es)?|bourbon|absinto|bebida destilada|bebida alcoolica destilada|aperitivo (?:amargo|alcoolico))\b/;
 if(tipo.test(semUtensilios))return true;
 const marca=/\b(?:johnnie walker|jack daniel s|jack daniels|chivas regal|old parr|jim beam|ballantine s|ballantines|jagermeister|smirnoff|absolut|tanqueray|bombay sapphire|bacardi|jose cuervo|cointreau|campari|cynar|baileys|amarula|hennessy|aperol|jack daniel|velho barreiro|white horse|fireball|51 ice)\b/;
 return marca.test(semUtensilios) && /\b(?:\d{2,4}\s*ml|\d+\s*(?:l|litros?)|garrafas?|dose|anos|red label|blue label|black label)\b/.test(t)
   && !/\b(?:tacas?|copos?|canecas?|camisetas?|chocolate|bombom|perfume|eau de parfum|deo parfum|colonia|body splash|shampoo|condicionador|mascara|leave in|tratamento|creme|oleo capilar|serum|hidratante|reparacao|absolut repair)\b/.test(t);
}
export const motivoBebida="Bebida forte fora do perfil da Pepper";
export function impedimento(o:Produto,agora=Date.now()){
 if(bebidaForte(o.titulo))return motivoBebida;
 const a=idade(o,agora);
 if(a>6*hora)return "Fora da janela automática de 6 horas";
 const id=identidade(o.url_original);
 const curtoShopee=o.loja==="shopee" && /^https:\/\/s\.shopee\.com\.br\/[A-Za-z0-9_-]{4,24}\/?$/i.test(o.url_afiliado||"");
 if(!id || !id.startsWith(o.loja+":") || (!curtoShopee && id!==identidade(o.url_afiliado)))return "Cupom avulso ou link sem produto correspondente";
 if(!(Number.isFinite(o.preco)&&o.preco>0))return "Preço não identificado";
 const t=normal(tituloLimpo(o.titulo));
 if(t.length<6||/^(?:pra |para deixar |olha |gente |voce |quem |eu |essa e |agora |bora )|([a-z])\1{3}/.test(t)||/^(?:cupom|cupons|resgate|oferta sem titulo|para assinantes|saiu cupom|lista\b)|\d+\s*%\s*off\b|grupo de ofertas|entre (?:no|pro) grupo|clique aqui|meu nobre|ta dado|^\W*$/.test(t))return "Conferir título ou cupom avulso";
 const s=normal((o.texto_original||"").normalize("NFKC").replace(/[*_~]/g,"")).replace(/https?:\/\/\S+/g,"");
 if(/\b(cashback|dinheiro de volta|resgate sua moeda|apos moedas|com moedas|sacola da live|shopee vip|cartao da loja|cartao exclusivo|mercado pago|cash back|prime exclusivo|exclusivo prime|cupom do anuncio)\b/.test(s))return "Benefício ou condição sem confirmação";
 if(o.cupom&&!/^[a-zA-Z0-9_-]{4,40}$/.test(o.cupom))return "Código de cupom inválido";
 const sSemRodape=s.replace(/^[^\p{L}\p{N}]*o nosso adm [a-z]{2,24} conferiu manualmente o cupom e a oferta\s*$/gmu," ");
 if(!o.cupom&&/\b(cupom|cupons|use o codigo)\b/.test(sSemRodape))return "Cupom sem código confirmado";
 return "";
}
export const moeda=(v:number)=>v.toLocaleString("pt-BR",{style:"currency",currency:"BRL"}).replace(/\u00a0/g," ");
export function textoPepper(o:Produto,link:string,canal:"wa"|"tg",ref=0,fonte=false){
 const titulo=tituloLimpo(o.titulo);
 const destaque=(s:string)=>canal==="wa"?"*"+s+"*":s;
 const loja=({amazon:"Amazon",mercadolivre:"Mercado Livre",shopee:"Shopee",magalu:"Magalu"} as Record<string,string>)[o.loja]||o.loja;
 const icone=/\b(tv|televisao)\b/.test(normal(titulo))?"📺":/caderno|caneta|escolar/i.test(titulo)?"✏️":"🛍️";
 const preco=moeda(o.preco);
 const caiu=!fonte && ref>o.preco;
 const destaqueComercial=chamadaComercial(titulo,o.preco);
 const cab=caiu?"🔥 Preço abaixo do histórico":o.preco<=10?"🌶️ Achadinho até R$ 10":destaqueComercial || (o.preco<=50?"🌶️ Achadinho do dia":"🌶️ Oferta "+(o.loja==="mercadolivre"?"no ":"na ")+loja);
 const linhas=[cab+" · #publi","",icone+" "+destaque(titulo),"💰 "+destaque(preco)+(o.cupom?" com cupom":"")];
 if(caiu)linhas.push("Economia de "+moeda(ref-o.preco)+" sobre a referência de "+moeda(ref));
 if(o.cupom)linhas.push("🎟️ Cupom "+o.cupom+" · confira se aplica no carrinho");
 if(fonte)linhas.push(o.cupom?"⚠️ Preço e cupom sujeitos a alteração na loja.":"⚠️ Preço e estoque sujeitos a alteração na loja.");
 linhas.push(...condicoes(o),"","🛒 "+loja,link);
 return linhas.join("\n");
}

export function paraTelegram(mensagem:string){
 return mensagem.split(/\r?\n/).map(l=>l.includes("https://")?l:l.replace(/\*([^*\n]+)\*/g,"$1").replace(/~([^~\n]+)~/g,"$1").replace(/\x60([^\x60\n]+)\x60/g,"$1")).join("\n");
}
export function falhaAntesDoEnvio(e:unknown){
 return ["ENOTFOUND","EAI_AGAIN","ECONNREFUSED","UND_ERR_CONNECT_TIMEOUT","ENETUNREACH","EHOSTUNREACH"].includes(String((e as {cause?:{code?:string}})?.cause?.code||""));
}
