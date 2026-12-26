"use client";
import { useCallback,useEffect,useState,type FormEvent } from "react";
type Status={gemini:boolean;limiteIa:number;consultasIa:number;resultados:{resultado:string;total:number;media_ms:number}[]};
const endpoint="/api/recuperacao-imagens";

export default function Imagens(){
 const [status,setStatus]=useState<Status|null>(null);
 const [chave,setChave]=useState("");
 const [msg,setMsg]=useState("");
 const [busy,setBusy]=useState(false);
 const ler=useCallback(async()=>{
  const r=await fetch(endpoint,{cache:"no-store"});
  if(r.ok)setStatus(await r.json());
  else setMsg("Entre no painel para acessar estas configurações.");
 },[]);
 useEffect(()=>{void ler().catch(()=>setMsg("Painel indisponível."))},[ler]);
 async function salvar(e:FormEvent){
  e.preventDefault();setBusy(true);setMsg("");
  try{
   const r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chave})});
   const d=await r.json();
   setMsg(r.ok?"Chave validada. A próxima recuperação já pode usar o Gemini.":d.erro||"Falha ao validar a chave.");
   if(r.ok){setChave("");await ler()}
  }catch{setMsg("Falha ao conectar ao painel.")}
  finally{setBusy(false)}
 }
 return <main className="mx-auto max-w-4xl space-y-6 p-6">
  <section>
   <h1 className="text-2xl font-bold">Recuperação de imagens</h1>
   <p className="mt-2">A Pepper procura fotos em páginas da loja com o mesmo identificador de produto. Quando conectado, o Gemini ajuda na conferência da imagem.</p>
  </section>
  <section className="space-y-3 rounded-xl border border-current/20 p-5">
   <h2 className="font-semibold">Conferência com Gemini</h2>
   <p>{status ? status.gemini?"Conectado":"Chave ainda não configurada" : "Verificando conexão…"}</p>
   <form onSubmit={salvar} className="space-y-2">
    <label htmlFor="chave-gemini" className="block text-sm">Chave da API do Google AI Studio</label>
    <input id="chave-gemini" type="password" autoComplete="off" spellCheck={false} maxLength={512} required value={chave} onChange={e=>setChave(e.target.value)} className="mr-2 w-full max-w-md rounded border p-2 text-black"/>
    <button type="submit" disabled={busy} className="mt-2 rounded bg-rose-700 px-3 py-2 font-semibold text-white">{busy?"Validando…":"Validar e salvar"}</button>
   </form>
   <p role="status" className="text-sm">{msg}</p>
   {status && <p className="text-sm">{status.consultasIa} de {status.limiteIa} conferências com IA nas últimas 24 horas.</p>}
  </section>
  <section className="space-y-2">
   <h2 className="font-semibold">Resultados das últimas 24 horas</h2>
   {status?.resultados.length ? <ul>{status.resultados.map(r=><li key={r.resultado}>{r.resultado} · {r.total} · média de {r.media_ms} ms</li>)}</ul> : <p>Aguardando as primeiras ofertas.</p>}
  </section>
  <section className="space-y-2">
   <h2 className="font-semibold">Prévia do card sem foto</h2>
   <p>Exemplo para revisão. Este card ainda está fora dos disparos.</p>
   {/* eslint-disable-next-line @next/next/no-img-element */}
   <img className="max-w-full rounded-xl" width="420" height="420" src={endpoint+"?preview=1"} alt="Prévia Pepper Ofertas para um kit de potes sem foto"/>
  </section>
 </main>;
}

