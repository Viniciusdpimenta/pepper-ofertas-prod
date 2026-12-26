
import {fotoSemPropaganda} from "./revisar-foto";
import sharp from "sharp";
import fs from "node:fs";
import path from "node:path";
import { fetchSeguro } from "./rede-segura";

export async function gerarImagemPublicacao(input: Buffer) {
    return sharp(input, { limitInputPixels: 40000000 })
        .rotate()
        .resize(960, 960, {
            fit: "contain",
            background: "#ffffff"
        })
        .flatten({ background: "#ffffff" })
        .extend({
            top: 60, bottom: 60,
            left: 60, right: 60,
            background: "#ffffff"
        })
        .jpeg({ quality: 88 })
        .toBuffer();
}

export async function prepararImagemPublicacao(url: string) {
    try {
        const localMatch = url.match(/^local:(espelho-imagens\/[a-f0-9]{64}\.jpg)$/);
        if (localMatch) {
            const baseDir = process.env.PEGA_DADOS_DIR || "/app/dados";
            const fullPath = path.join(baseDir, localMatch[1]);
            if (!fs.existsSync(fullPath)) return null;
            const dados = fs.readFileSync(fullPath);
            if (!dados.length || dados.length > 8000000) return null;
            if (!await fotoSemPropaganda(dados)) return null;
            return await gerarImagemPublicacao(dados);
        }
        if (new URL(url).protocol !== "https:") return null;

        const resposta = await fetchSeguro(url, {
            redirect:"manual",signal: AbortSignal.timeout(8000)
        });

        if (!resposta.ok || !resposta.body) return null;

        const leitor = resposta.body.getReader();
        const partes: Uint8Array[] = [];
        let tamanho = 0;

        try {
            while (true) {
                const { done, value } = await leitor.read();
                if (done) break;
                tamanho += value.length;

                if (tamanho > 8000000) {
                    await leitor.cancel();
                    return null;
                }
                partes.push(value);
            }
        } finally {
            leitor.releaseLock();
        }

        const dados=Buffer.concat(partes);
        // Sempre analisar os próprios bytes que serão enviados, inclusive no envio manual.
        if(!await fotoSemPropaganda(dados))return null;
        return await gerarImagemPublicacao(dados);
    } catch {
        return null;
    }
}
