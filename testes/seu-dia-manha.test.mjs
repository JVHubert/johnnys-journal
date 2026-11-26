// 2.100.1: "Seu dia" não abre sozinho ao terminar o boletim; de manhã mostra só os hábitos da Manhã;
// a entrevista oferecida é a de ontem (se faltou) e a de hoje só depois das 18h.
// Uso, na pasta do app do celular:  timeout 200 node testes/seu-dia-manha.test.mjs [--prints]
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { APP, subirServidores, NUVEM, SEGREDO, PORTA_APP } from './etapa2-ajuda.mjs'

const PW = process.env.PW_DE || path.resolve(APP, '../../../2026.10.03 Journal no PC/01 Projeto/bloco-de-notas-2/package.json')
const { chromium } = createRequire(PW)('playwright-core')
const PRINTS = process.argv.includes('--prints')
const PASTA_PRINTS = path.resolve(APP, '../prints-claude-design/seu-dia')
if (PRINTS) fs.mkdirSync(PASTA_PRINTS, { recursive: true })
const vigia = setTimeout(() => { console.log('FALHA tempo máximo do teste esgotado'); process.exit(3) }, 180_000)
let falhas = 0
const ok = (cond, msg) => { console.log((cond ? 'OK   ' : 'FALHA') + ' ' + msg); if (!cond) { falhas++; process.exitCode = 1 } }
const URL_APP = `http://127.0.0.1:${PORTA_APP}/`
const chave = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

async function rodar(browser, hora, ontemFeita) {
  const agora = new Date(); agora.setHours(hora, 5, 0, 0)
  const ontem = new Date(agora); ontem.setDate(ontem.getDate() - 1)
  const dados = { dias: {} }
  if (ontemFeita) dados.dias[chave(ontem)] = { h: {}, entrevista: { modo: 'dia', data: chave(ontem), respostas: ['foi bom'], t: Date.now() } }
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })
  await ctx.addInitScript(([url, segredo, dados, t]) => {
    const D = Date, desl = t - D.now()
    // relógio adiantado/atrasado para a hora do teste
    globalThis.Date = class extends D { constructor(...a) { super(...(a.length ? a : [D.now() + desl])) } static now() { return D.now() + desl } }
    if (!localStorage.getItem('jj-teste-semeado')) {
      localStorage.setItem('jj-teste-semeado', '1')
      localStorage.setItem('johnnys-journal-v1', JSON.stringify(dados))
      localStorage.setItem('jj-nuvem', JSON.stringify({ url, segredo }))
      localStorage.setItem('jj-jv11', JSON.stringify({ k: 'chave-teste' }))
    }
  }, [NUVEM, SEGREDO, dados, agora.getTime()])
  const hojeK = chave(agora)
  await ctx.route('https://jv11-news.jvhubert.workers.dev/**', (r) => {
    const u = new URL(r.request().url())
    if (u.pathname === '/b/lista.json') return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ edicoes: [{ data: hojeK, minutos: 4, manchete: 'Manchete' }] }) })
    if (u.pathname === '/b/hoje.json') return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ data: hojeK, minutos: 4, manchete: 'Manchete' }) })
    // boletim simulado: avisa que a leitura chegou ao fim
    return r.fulfill({ status: 200, contentType: 'text/html', body: `<body style="background:#16191F;color:#eee">Boletim<script>setTimeout(()=>parent.postMessage({jv11:'progresso',v:1},'*'),300)</script></body>` })
  })
  const page = await ctx.newPage()
  const erros = []
  page.on('pageerror', (e) => erros.push(e.message))
  await page.goto(URL_APP + `#boletim=${hojeK}&k=chave-teste`); await page.waitForSelector('.boletim iframe', { timeout: 10000 })
  await page.waitForTimeout(2500)
  const nome = `${hora}h, ontem ${ontemFeita ? 'feita' : 'faltando'}`
  ok(!(await page.$('.seu-dia')), `${nome}: terminar o boletim não abre "Seu dia" sozinho`)
  await page.click('.bol-dia'); await page.waitForSelector('.seu-dia')
  await page.waitForTimeout(600)
  const titulo = await page.textContent('.seu-dia h2.secao')
  const chips = await page.$$eval('#sd-habitos .chip-habito', (x) => x.map((b) => b.textContent.trim()))
  const botaoEnt = await page.$('#sd-entrevista') ? (await page.textContent('#sd-entrevista')).trim() : null
  console.log(`     ${nome}: "${titulo}" [${chips.join(', ')}] · entrevista: ${botaoEnt}`)
  if (hora < 12) {
    ok(titulo === 'Hábitos da manhã', `${nome}: título "Hábitos da manhã"`)
    ok(chips.every((c) => /Acordei|Exercício/.test(c)) && chips.length > 0, `${nome}: só hábitos da manhã`)
  } else ok(titulo === 'Hábitos que faltam' && chips.length > 2, `${nome}: à noite, todos os que faltam`)
  const esperado = !ontemFeita ? 'Fazer a entrevista de ontem' : hora >= 18 ? 'Fazer a entrevista de hoje' : null
  ok(botaoEnt === esperado, `${nome}: botão da entrevista = ${esperado}`)
  if (PRINTS) await page.screenshot({ path: path.join(PASTA_PRINTS, `${hora}h-${ontemFeita ? 'ok' : 'falta'}.png`) })
  if (esperado === 'Fazer a entrevista de ontem') {
    await page.click('#sd-entrevista'); await page.waitForTimeout(800)
    ok(!(await page.$('.folha-pergunta')), `${nome}: vai direto para a entrevista de ontem, sem perguntar o dia`)
    if (PRINTS) await page.screenshot({ path: path.join(PASTA_PRINTS, `${hora}h-entrevista.png`) })
  }
  ok(erros.length === 0, `${nome}: nenhum erro de script` + (erros.length ? ': ' + erros[0] : ''))
  await ctx.close()
}

let browser
try {
  await subirServidores()
  browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' })
  await rodar(browser, 8, false)
  await rodar(browser, 8, true)
  await rodar(browser, 20, true)
} catch (err) {
  console.log('FALHA erro no teste:', err.stack || err.message || err)
  falhas++; process.exitCode = 1
} finally {
  clearTimeout(vigia)
  try { await browser?.close() } catch { /* já fechou */ }
  console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTudo certo.')
  process.exit(falhas ? 1 : 0)
}
