// 2.101.0: página da pessoa no celular. Nuvem de mentira local + "PC" de mentira sobre uma CÓPIA dos dados (etapa2-ajuda.mjs).
// A pessoa e as páginas que citam ela são inventadas (nome que não existe no diário), então a tela só mostra dados de teste.
// Uso: node testes/pagina-pessoa.test.mjs [--prints]  (prints na pasta temporária do teste, apagada no fim)
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { APP, temp, subirServidores, prepararPc, nuvemJson, nuvemDoPc, SENHA, PORTA_APP, NUVEM, SEGREDO } from './etapa2-ajuda.mjs'

const PW = path.resolve(APP, '../../../2026.10.03 Journal no PC/01 Projeto/bloco-de-notas-2/package.json')
const { chromium } = createRequire(PW)('playwright-core')
const PRINTS = process.argv.includes('--prints') ? (process.env.PASTA_PRINTS || temp) : null
const vigia = setTimeout(() => { console.log('FALHA tempo máximo do teste esgotado'); process.exit(3) }, 420_000)
let falhas = 0
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FALHA') + ' ' + m); if (!c) { falhas++; process.exitCode = 1 } }
const URL_APP = `http://127.0.0.1:${PORTA_APP}/`
const hoje = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` })()
const DADOS_CEL = JSON.parse(fs.readFileSync(path.resolve(APP, '../registros/dados.json'), 'utf8'))

let browser
try {
  await subirServidores()
  const pc = await prepararPc()
  // pessoa inventada: aniversário daqui a 10 dias, com ano; um apelido; notas
  const [a, m, d] = hoje.split('-').map(Number)
  const niver = new Date(a, m - 1, d + 10)
  const nasc = `1991-${String(niver.getMonth() + 1).padStart(2, '0')}-${String(niver.getDate()).padStart(2, '0')}`
  pc.pessoas.lista.push({ id: 'zz-teste', nome: 'Zuleica Testeira', apelidos: ['Zuzu'], nascimento: nasc, notas: 'Gosta de café coado.' })
  const doc = (titulo, texto) => ({ type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: titulo }] }, { type: 'paragraph', content: [{ type: 'text', text: texto }] }] })
  const paginas = [
    ['zz-p1', 'Almoço inventado', 'Almocei com a Zuleica Testeira e rimos muito.', '2023-05-04'],
    ['zz-p2', 'Viagem inventada', 'Um parágrafo bem comprido antes. '.repeat(20) + 'No fim a zuzu ligou.', '2025-02-10'],
    ['zz-p3', 'Revisão inventada', 'Comprar o presente da Zuleica Testeira.', '2026-11-20'],
  ]
  for (const [id, t, x, data] of paginas) await pc.fonte.gravarPagina(id, { titulo: t, criada: Date.now(), atualizada: Date.now(), espaco: 'journal', data, doc: doc(t, x) })

  const { cifra, modulo } = pc
  const { cofre, chaveDados } = await cifra.criarCofre(SENHA)
  await nuvemJson('/dados/cofre', { cofre })
  const chavePc = await cifra.paraCryptoKey(chaveDados, false)
  await modulo.sincronizar({ chave: chavePc, fonte: pc.fonte, nuvem: nuvemDoPc, estado: modulo.estadoVazio(), salvarEstado: async () => {} })

  browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' })
  const ctx = await browser.newContext({ viewport: { width: 384, height: 820 }, serviceWorkers: 'block', colorScheme: 'dark' })
  await ctx.addInitScript(([url, segredo, dados]) => {
    if (!localStorage.getItem('jj-teste-semeado')) {
      localStorage.setItem('jj-teste-semeado', '1')
      localStorage.setItem('johnnys-journal-v1', JSON.stringify(dados))
      localStorage.setItem('jj-nuvem', JSON.stringify({ url, segredo }))
    }
  }, [NUVEM, SEGREDO, DADOS_CEL])
  const page = await ctx.newPage()
  const erros = []
  page.on('pageerror', (e) => erros.push(e.message))
  await page.goto(URL_APP); await page.waitForTimeout(1500)
  await page.click('.barra button[data-tela="journal"]'); await page.waitForSelector('#jor-espacos [role="tab"]')
  await page.click('#jor-pc [data-a="abrir"]'); await page.waitForSelector('#pc-senha')
  await page.fill('#pc-senha', SENHA); await page.click('#pc-enviar')
  await page.waitForFunction(() => { const s = window.JJ_PC?.estado(); return s && !s.sinc.rodando && s.contagem && s.contagem.paginas >= 3 }, null, { timeout: 240_000 })
  await page.waitForTimeout(1000)

  // abre a página inventada e toca no nome sublinhado
  await page.evaluate(() => import('./paginas.js').then((m) => m.abrirPagina('zz-p3')))
  await page.waitForSelector('.pc-leitura .mencao-pessoa', { timeout: 15_000 })
  ok((await page.textContent('.pc-leitura .mencao-pessoa')) === 'Zuleica Testeira', 'na leitura, o nome aparece sublinhado')
  await page.click('.pc-leitura .mencao-pessoa')
  await page.waitForSelector('.pessoa-vista .pessoa-idade', { timeout: 15_000 })
  await page.waitForTimeout(2200)
  const anos = a - 1991 - (niver.getFullYear() > a ? 1 : 0) - (niver.getFullYear() === a ? 1 : 0)
  ok((await page.textContent('.pessoa-idade')).trim() === String(anos), `mostra a idade calculada (${anos})`)
  ok(/Faz \d+ em 10 dias/.test(await page.textContent('.pessoa-frase')), 'diz quantos anos vai fazer e em quantos dias: ' + await page.textContent('.pessoa-frase'))
  ok((await page.textContent('.pessoa-numeros b')).trim() === '3', 'conta 3 páginas (nome e apelido, até no fim de um texto longo)')
  ok(await page.$$eval('.pessoa-barra', (x) => x.length) === 4, 'fita de 2023 a 2026')
  ok(/café coado/.test(await page.textContent('.pessoa-notas')), 'mostra o que foi anotado no PC (chega pela nuvem, cifrado)')
  ok(await page.$$eval('#pessoa-linhas .men-dia', (x) => x.length) === 3, 'linha do tempo com as 3 páginas')
  ok(await page.$$eval('#pessoa-linhas mark', (x) => x.length) >= 2, 'nome marcado nos trechos')
  if (PRINTS) await page.screenshot({ path: path.join(PRINTS, 'pessoa-celular-1.png') })
  await page.fill('.pessoa-nova-tarefa', 'comprar presente sexta')
  await page.click('.pessoa-nova button'); await page.waitForTimeout(500)
  const tarefas = await page.$$eval('.pessoa-tarefas li span', (x) => x.map((y) => y.textContent))
  ok(tarefas.some((t) => t.includes('comprar presente (Zuleica Testeira)')), 'tarefa nova aparece com o nome: ' + tarefas.join(' | '))
  await page.click('.pessoa-caixa'); await page.waitForTimeout(700)
  ok(await page.$$eval('.pessoa-tarefas li', (x) => x.length) === 0, 'concluir tira da lista')
  await page.evaluate(() => document.querySelector('#pessoa-linhas').scrollIntoView())
  await page.waitForTimeout(600)
  if (PRINTS) await page.screenshot({ path: path.join(PRINTS, 'pessoa-celular-2.png') })
  const larg = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, j: innerWidth }))
  ok(larg.doc <= larg.j, `sem rolagem de lado (${larg.doc}/${larg.j})`)
  await page.click('#pessoa-linhas .men-dia:has-text("Almoço inventado")'); await page.waitForTimeout(900)
  ok(/Almocei com a/.test(await page.textContent('.pc-leitura .pc-doc')), 'tocar numa linha abre a página')
  // a aba Pessoas e lugares abre a mesma tela
  ok(erros.length === 0, 'sem erros de script' + (erros.length ? ': ' + erros.join(' | ') : ''))
  if (PRINTS) console.log('Prints em', PRINTS)
} catch (e) {
  console.log('FALHA', e.stack || e.message)
  process.exitCode = 1
} finally {
  await browser?.close()
  clearTimeout(vigia)
  console.log(falhas ? `${falhas} falha(s)` : 'tudo certo')
}
