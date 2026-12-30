import sharp from "sharp";
import {execFile} from "node:child_process";
import {createHash} from "node:crypto";
import {existsSync} from "node:fs";
import path from "node:path";

// OCR local, sem salvar o conteúdo dos anúncios nem sair da máquina.
// Trabalho limitado e resultado por hash: outra foto na mesma URL exige nova leitura.
const memoria=new Map<string,Promise<boolean>>();
let fila=Promise.resolve();
let naFila=0;

const tesseractBin = process.env.TESSERACT_BIN || (process.platform === "win32" ? "C:\\Program Files\\Tesseract-OCR\\tesseract.exe" : "/usr/bin/tesseract");
let wasmWorkerPromise: Promise<{ recognize: (b: Buffer) => Promise<{ data: { text: string } }> }> | null = null;

async function lerWasm(b: Buffer): Promise<string> {
 if (!wasmWorkerPromise) {
  wasmWorkerPromise = (async () => {
   const { createWorker } = await import("tesseract.js");
   const langDir = process.env.TESSDATA_PREFIX || path.resolve(process.cwd(), "..", "tessdata");
   const worker = await createWorker("por", 1, { langPath: langDir, gzip: false, cachePath: langDir });
   await worker.setParameters({ tessedit_pageseg_mode: "11" as never });
   return worker;
  })();
 }
 try {
  const worker = await wasmWorkerPromise;
  const res = await worker.recognize(b);
  return res.data.text || "";
 } catch (e) {
  wasmWorkerPromise = null;
  throw e;
 }
}

function ler(b:Buffer):Promise<string>{
 if (!existsSync(tesseractBin)) return lerWasm(b);
 return new Promise((resolve,reject)=>{
  const proc=execFile(tesseractBin,["stdin","stdout","-l","por","--psm","11"],{
   env:{...process.env,NODE_ENV:"production",OMP_THREAD_LIMIT:"1",LANG:"C.UTF-8"},timeout:10000,killSignal:"SIGKILL",maxBuffer:131072,encoding:"utf8"
  },(err,stdout)=>err?reject(err):resolve(stdout));
  proc.stdin?.on("error",reject);proc.stdin?.end(b);
 });
}
export function propaganda(texto:string){
 const s=texto.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 const junto=s.replace(/[^a-z0-9]/g,"");
 return /(?:^|[^a-z0-9])(?:t\s*[.,:/]\s*me|wa\s*[.,]\s*me|chat\s*[.]\s*whatsapp|(?:canal|grupo)\s+(?:de|da|do|no|vip)|telegram|whatsapp|siga\s+|participe|faca parte|selecionada por|ofertas|achadinhos|promocoes)\b|@\s*[a-z0-9_.]{4,}/m.test(s)||
 /criticalhit|ofertasportat|portateisoferta|nossogrupo|nossocanal|promodenatal|promonatal|promodena|amelhorescolhaachad|wolfoferta|xetdaspromocoes|xetpromo|thautec|peguepromo|peguepromoc|sdoferta|sddescontos|urubupromo|santostec|promosgerais|promolouca|promocasinha|familiaoferta|promocoesfamilia|achadinhob2|achadinhosshopee|bugspromo|promocoesdemamae|cupombr|lapromotion|ofertanasho|umticopromo|ofertascritical|grupodeofertas|canaldeofertas|ofertaspromo|ofertasvip|tmeofertas|entreemnosso|sigano|linknabio/.test(junto);
}
// Assinatura do selo Promo de Natal no canto superior. Não é usada na publicação.
const selo=Buffer.from("gdTJr5OOqMPQycvLysrKysvLztPTz8zN0M3MzszKyMjHxsbIycfS4OLh4+PYz83Nzs/Pz9DQz9LVxHxWanJYabHQysvN0M7Qzs/R0dDP0cy/ztLP0M7Nx8fLzMbGzdfk4+Xl4NvQztLS09PT0M/Pzsl1W2Zqb2JiYbbOzb+uva65uKqxtra2xKq9tcy6wrqrprW3paWzrrzUzsSxxsHGtLu7u7nQ0NDQpltoYE9QWGtef9DSqIShmp6cl4+Fi5K8gpaPvp+bkJaBio+ehYZ5mIx9lJaBoLeRkJ6ets/Q0NCFXGhXTlVUY2JtxNK0n+rZssXDwMLjsa+zwtbv29vU4N7Wwa+/veDRrrm2tb/lwqXEucjEztPQ0HlhZVBWV0hfZGfAzszW59/Tz9LQ8f/zztjT8/b3/vzz+fbO0MHm//fT09bO5//e0dPX1dXNyM/QiF5hTldad2RdednH0oyrnIjPtsb46OPUsczIusLg79KxwcnBULX65dy+u8jY4N+dXsa7ycFU0M+tW11TTG/Aa1Kg/NK1eqGAfHhOba1TmXFhZodDVWiLglVeeFlHnGtfmktPb8h+Ync5pnpNmFTPztyIVWFWV2xab9f877R5pHSFeF9/fk3wW31IbGVjnmlVcFBNZVp/OV6NSYZYlFQ7kFaiQDFwUc7P8M2TZ2BdXozgyuj65Yisn8Z9RbLJg+Tad7KpmpnJtMZvmb2FnMWYhd6gp5TApJe7f5iJiqWUz85yzM3DsKu+9/HEze/43OHa0KG6/+Hj3fv50dPU1PX8z9TRxvD/49/n+PjT0eT/5MvZ1dnZ1NjO0A==","base64");
async function seloConhecido(input:Buffer){
 const pixels=await sharp(input,{limitInputPixels:40000000}).rotate().resize(400,400,{fit:"fill"}).greyscale().raw().toBuffer();
 const amostra=await sharp(pixels,{raw:{width:400,height:400,channels:1}}).extract({left:269,top:17,width:112,height:22}).resize(56,11).greyscale().raw().toBuffer();
 let erro=0;
 for(let i=0;i<selo.length;i++)erro+=Math.abs(selo[i]-amostra[i]);
 return erro/selo.length<23;
}
export async function avaliarFoto(input:Buffer){
 if(await seloConhecido(input))return false;
 const {data,info}=await sharp(input,{limitInputPixels:40000000}).rotate().flatten({background:"#fff"}).toColourspace("srgb").removeAlpha().resize(1060,1060,{fit:"inside"}).raw().toBuffer({resolveWithObject:true});
 const {width,height}=info;
 if(width<220||height<220)return false;
 // Cabeçalho azul recorrente de Ofertas Portáteis, inclusive em JPEG com texto degradado.
 let faixa=0;
 for(let y=0;y<height*.29;y+=4){
  let azuis=0;
  for(let x=0;x<width;x+=4){
   const j=(y*width+x)*3;
   if(data[j]<50&&data[j+1]>75&&data[j+1]<165&&data[j+2]>data[j+1]+25&&data[j+2]<214)azuis++;
  }
  faixa=azuis*4>width*.72?faixa+4:0;
  if(faixa>height*.067)return false;
 }
 const img=()=>sharp(data,{raw:{width,height,channels:3}}).greyscale();
 const principal=await img().normalize().jpeg({quality:90}).toBuffer();
 if(propaganda(await ler(principal)))return false;
 // Faixas de rodapé e cabeçalho ampliadas capturam selos pequenos.
 const h=Math.floor(height*.19),largura=Math.min(width*2,1660),alt=Math.round(h*largura/width);
 const partes=await Promise.all([0,height-h].map(top=>img().extract({left:0,top,width,height:h}).resize(largura,alt,{fit:"fill"}).sharpen().jpeg({quality:90}).toBuffer()));
 const bordas=await sharp({create:{width:largura,height:alt*2+30,channels:3,background:"white"}}).composite(partes.map((input,i)=>({input,left:0,top:i*(alt+30)}))).jpeg({quality:90}).toBuffer();
 return !propaganda(await ler(bordas));
}
export async function fotoSemPropaganda(bytes:Buffer){
 const k=createHash("sha256").update(bytes).digest("hex");
 const pronta=memoria.get(k);
 if(pronta)return pronta;
 if(naFila>=8)return false;
 naFila++;
 const trabalho=fila.then(()=>avaliarFoto(bytes)).catch(()=>{memoria.delete(k);console.warn("[Pepper] Não foi possível conferir a foto. Envio retido.");return false}).finally(()=>{naFila--});
 fila=trabalho.then(()=>{});
 memoria.set(k,trabalho);
 if(memoria.size>900)memoria.delete(memoria.keys().next().value!);
 return trabalho;
}
