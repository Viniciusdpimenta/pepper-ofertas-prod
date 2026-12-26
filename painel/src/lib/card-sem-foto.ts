import sharp from "sharp";

const normalizar=(valor:string)=>valor.replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim();
const xml=(s:string)=>s.replace(/[<>&"']/g,c=>({"<":"&lt;",">":"&gt;","&":"&amp;",'"':"&quot;","'":"&apos;"}[c]!));
function quebrar(titulo:string){
 const linhas:string[]=[];
 let atual="";
 for(const termo of normalizar(titulo).slice(0,112).split(" ")){
  const palavra=termo.length>26?termo.slice(0,25)+"…":termo;
  if(atual && atual.length+palavra.length+1>27){linhas.push(atual);atual=palavra}
  else atual=atual?(atual+" "+palavra):palavra;
 }
 if(atual)linhas.push(atual);
 return linhas.length>3?[...linhas.slice(0,2),linhas[2].slice(0,25)+"…"]:linhas;
}
export async function cardSemFoto(dados:{titulo:string;preco:number;loja:string;exemplo?:boolean}){
 if(!(dados.preco>0&&Number.isFinite(dados.preco)))throw new Error("Preço inválido");
 const linhas=quebrar(dados.titulo);
 const preco=dados.preco.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900" viewBox="0 0 900 900">'
 +'<rect width="900" height="900" rx="34" fill="#2b0c15"/>'
 +'<path d="M45 22h106c14 0 25 11 25 25v38H45z" fill="#df2248"/>'
 +'<rect x="44" y="44" width="812" height="812" rx="30" fill="#fff3e7"/>'
 +'<rect x="44" y="44" width="812" height="160" rx="30" fill="#c8183d"/>'
 +'<text x="92" y="143" font-family="sans-serif" font-size="58" font-weight="700" fill="#fffdfa">Pepper Ofertas</text>'
 +'<text x="92" y="266" font-family="sans-serif" font-size="23" font-weight="700" fill="#8c1737">'+(dados.exemplo?"PRÉVIA • DADOS DE EXEMPLO":"ACHADINHO DO DIA")+'</text>'
 +linhas.map((s,i)=>'<text x="92" y="'+(340+i*58)+'" font-family="sans-serif" font-size="46" font-weight="700" fill="#2b0c15">'+xml(s)+'</text>').join("")
 +'<text x="92" y="618" font-family="sans-serif" font-size="93" font-weight="700" fill="#bb183b">'+xml(preco)+'</text>'
 +'<line x1="92" y1="661" x2="806" y2="661" stroke="#ead2cc" stroke-width="2"/>'
 +'<text x="92" y="725" font-family="sans-serif" font-size="35" fill="#2b0c15">'+xml(normalizar(dados.loja).slice(0,32))+'</text>'
 +'<text x="92" y="790" font-family="sans-serif" font-size="24" fill="#69434c">Foto indisponível • confira o produto na loja</text></svg>';
 return sharp(Buffer.from(svg)).jpeg({quality:90}).toBuffer();
}

