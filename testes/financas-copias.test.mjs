// As cópias das Finanças (celular, PC e nuvem) têm de ser IDÊNTICAS, byte a byte, às mestras em etapa2-dados.
// Se falhar: rode `node copiar-financas.mjs` na pasta etapa2-dados. Uso: node testes/financas-copias.test.mjs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const aqui = path.dirname(fileURLToPath(import.meta.url))
const APP = path.resolve(aqui, '..')
const MESTRAS = path.resolve(aqui, '../../etapa2-dados')
const BLOCO = path.resolve(aqui, '../../../../2026.10.03 Bloco de Notas/01 Projeto')
const PC_SRC = path.join(BLOCO, 'bloco-de-notas-2/src'), NUVEM = path.join(BLOCO, 'ditado-nuvem')
let falhas = 0
const ok = (cond, msg) => { console.log((cond ? 'OK   ' : 'FALHA') + ' ' + msg); if (!cond) { falhas++; process.exitCode = 1 } }

const ONDE = {
  'financas-nucleo.mjs': [['celular', APP], ['PC', PC_SRC]],
  'financas-selo.mjs': [['celular', APP], ['PC', PC_SRC], ['nuvem', NUVEM]],
  'financas-sync.mjs': [['celular', APP], ['PC', PC_SRC]],
}
for (const [arquivo, destinos] of Object.entries(ONDE)) {
  const mestra = path.join(MESTRAS, arquivo)
  if (!fs.existsSync(mestra)) { ok(false, `${arquivo}: a mestra não existe`); continue }
  for (const [nome, pasta] of destinos) {
    const copia = path.join(pasta, arquivo)
    ok(fs.existsSync(copia) && fs.readFileSync(copia).equals(fs.readFileSync(mestra)), `${arquivo}: a cópia do ${nome} é idêntica à mestra`)
  }
}
console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTudo certo.')
