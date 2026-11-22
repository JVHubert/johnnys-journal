// Tela das Finanças no celular (390 px), com dados INVENTADOS: nuvem falsa (código de verdade da nuvem + Pluggy falsa), Chrome via Playwright.
// Nada de dados reais, nada de internet. Uso: node testes/financas-tela.test.mjs [--prints]   (prints em ../prints-financas/celular)
import { createRequire } from 'node:module'
import { spawn, execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { criarNuvemFalsa, mundoGrande, APP } from './financas-ajuda.mjs'
import { criarCofre } from '../cifra.mjs'
import * as N from '../financas-nucleo.mjs'

const { chromium } = createRequire('C:/AI/2026.10.31 Quarto Suite 2/01 Projeto/homescape/package.json')('playwright')
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const PRINTS = process.argv.includes('--prints') || true
const PASTA = path.resolve(APP, '../prints-financas/celular')
fs.mkdirSync(PASTA, { recursive: true })
const PORTA_APP = 8883, URL_APP = `http://127.0.0.1:${PORTA_APP}/`, NUVEM = 'http://nuvem.teste', HOJE = '2026-11-26' // quinta-feira
const AGORA = Date.UTC(2026, 10, 26, 15)

let falhas = 0
const ok = (cond, msg) => { console.log((cond ? 'OK   ' : 'FALHA') + ' ' + msg); if (!cond) { falhas++; process.exitCode = 1 } }
const dorme = (ms) => new Promise((r) => setTimeout(r, ms))
const vigia = setTimeout(() => { console.log('FALHA tempo máximo do teste esgotado'); process.exit(3) }, 280_000)

const servidor = spawn('python', ['-m', 'http.server', String(PORTA_APP), '--bind', '127.0.0.1'], { cwd: APP, stdio: 'ignore' })
const limpar = () => { try { execSync(`taskkill /PID ${servidor.pid} /T /F`, { stdio: 'ignore' }) } catch { /* já saiu */ } try { execSync(`powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort ${PORTA_APP} -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"`, { stdio: 'ignore' }) } catch { /* nada */ } }
process.on('exit', limpar)
const esperarApp = async () => { for (let i = 0; i < 60; i++) { try { await new Promise((ok_, f) => http.get(URL_APP, (r) => { r.resume(); r.on('end', ok_) }).on('error', f)); return } catch { await dorme(300) } } throw new Error('o app não subiu') }

const N0 = await criarNuvemFalsa({ mundo: mundoGrande(HOJE), porta: 8884 })
let browser
try {
  await esperarApp()
  const { cofre, chaveDados } = await criarCofre('senha-de-teste')
  await N0.nuvem('/dados/cofre', { cofre })

  browser = await chromium.launch({ executablePath: CHROME })
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', deviceScaleFactor: 2, locale: 'pt-BR' })
  let offline = false
  await ctx.route(NUVEM + '/**', async (rota) => {
    const req = rota.request(), u = new URL(req.url())
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, x-segredo', 'access-control-allow-methods': 'GET, POST, PUT, OPTIONS' }
    if (req.method() === 'OPTIONS') return rota.fulfill({ status: 204, headers: cors })
    if (offline) return rota.abort('failed')
    const corpo = req.postData() ? JSON.parse(req.postData()) : undefined
    const r = await N0.responder(u.pathname + u.search, req.method(), corpo)
    return rota.fulfill({ status: r.status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(r.json) })
  })
  await ctx.addInitScript(([url, segredo]) => {
    if (!localStorage.getItem('jj-teste-semeado')) { localStorage.setItem('jj-teste-semeado', '1'); localStorage.setItem('jj-nuvem', JSON.stringify({ url, segredo })) }
  }, [NUVEM, 'teste'])
  const page = await ctx.newPage()
  await page.clock.setFixedTime(new Date(2026, 10, 26, 12, 0, 0))
  const erros = []
  page.on('pageerror', (e) => erros.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) erros.push(m.text()) })
  const larguraOk = async (nome) => { const l = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); ok(l[0] <= l[1], `sem rolagem lateral: ${nome} (${l[0]} de ${l[1]})`) }
  const foto = async (nome, opc = {}) => { if (PRINTS) await page.screenshot({ path: path.join(PASTA, nome + '.png'), ...opc }) }

  await page.goto(URL_APP + '?demo'); await page.waitForTimeout(1200)
  // ---------------------------------------------------------------- sem a chave dos dados
  await page.click('.barra button[data-tela="journal"]'); await page.waitForTimeout(500)
  ok(!(await page.$('#jor-espacos [data-e="@financas"]')), 'sem a chave dos dados, "Finanças" não aparece no seletor')
  ok(await page.$eval('#ini-fin-box', (x) => x.hidden), 'e o cartão da Início também fica escondido')

  // abre a chave dos dados (o que a senha faz) e recarrega
  await page.evaluate(async (dados) => {
    const A = await import('/armazem.js'), C = await import('/cifra.mjs')
    await A.gravarChave(await C.paraCryptoKey(dados, false))
  }, chaveDados)
  await page.reload(); await page.waitForTimeout(1500)
  await page.click('.barra button[data-tela="inicio"]'); await page.waitForTimeout(600)
  await page.waitForSelector('#ini-fin-box:not([hidden])')
  ok(/Finanças/.test(await page.textContent('#ini-fin-box')) && /Abrir/.test(await page.textContent('#ini-fin-box')), 'com a chave aberta: o cartão da Início convida a abrir as Finanças')
  await page.$eval('#ini-fin-box', (x) => x.scrollIntoView({ block: 'center' })); await page.waitForTimeout(400)
  await foto('00-inicio-convite')

  // ---------------------------------------------------------------- primeira abertura: cria as chaves, ainda sem lançamentos
  await page.click('.barra button[data-tela="journal"]'); await page.waitForSelector('#jor-espacos [data-e="@financas"]', { timeout: 8000 })
  const abas = await page.$$eval('#jor-espacos [role="tab"]', (xs) => xs.map((x) => x.dataset.e))
  ok(abas.at(-1) === '@pessoas' && abas.at(-2) === '@financas', 'Finanças fica logo antes de Pessoas e lugares: ' + abas.join(', '))
  await page.click('#jor-espacos [data-e="@financas"]'); await page.waitForSelector('.fin-seg', { timeout: 10000 })
  await page.waitForFunction(() => window.JJ_FIN?.api()?.estado().temChave, null, { timeout: 15000 })
  ok(true, 'primeira abertura: criou o par de chaves sozinha')
  await page.waitForFunction(() => !window.JJ_FIN.api().estado().pendentes && window.JJ_FIN.api().estado().meta.ultima > 0, null, { timeout: 15000 })
  ok(!!(await N0.nuvem('/financas/chave-publica')).publica, 'a chave pública foi para a nuvem')
  ok(await page.$eval('#jor-busca', (x) => x.hidden) && await page.$eval('#jor-nova', (x) => getComputedStyle(x).display === 'none'), 'dentro das Finanças não há busca nem "+ Nota"')
  await page.waitForTimeout(1200); await foto('01-semana-vazia')

  // ---------------------------------------------------------------- a nuvem busca no banco; o JV toca em "Atualizar agora"
  const r0 = await N0.buscar(AGORA)
  ok(r0.ok, 'a nuvem buscou no banco (Pluggy falsa): ' + r0.gravados + ' selados')
  await page.click('.fin-atualizar')
  await page.waitForFunction(() => (window.JJ_FIN?.api()?.dados().lancs.length || 0) > 100, null, { timeout: 30000 })
  await page.waitForTimeout(1500)
  const dados = await page.evaluate(() => window.JJ_FIN.api().dados())
  ok(dados.lancs.length > 150 && dados.saldos?.contas?.length === 3, `baixou e abriu ${dados.lancs.length} lançamentos e os saldos`)

  // ---------------------------------------------------------------- Semana
  const itens = N.analisar(dados.lancs, { regras: dados.regras, revisoes: dados.revisoes })
  const sem = N.resumoSemana(itens, N.domingoDe(HOJE))
  const sobraTxt = (await page.textContent('.fin-anel .fin-grande')).replace(/\s/g, '')
  ok(sobraTxt === N.reais(sem.sobra, { inteiro: true }).replace(/\s/g, ''), `o número do anel é a sobra da semana (${sobraTxt})`)
  ok((await page.$$('.fin-dia')).length === 7, 'sete dias, de domingo a sábado')
  ok(/dom/.test(await page.textContent('.fin-dia:first-child')) && /sáb/.test(await page.textContent('.fin-dia:last-child')), 'a semana começa no domingo e termina no sábado')
  ok(await page.$eval('.fin-dia.hoje small', (x) => /qui/.test(x.textContent)), 'hoje (quinta) está marcado')
  const nRev = N.contarRevisar(itens)
  ok(nRev >= 5, `há ${nRev} dúvidas para revisar`)
  ok(new RegExp(`${nRev} para revisar`).test(await page.textContent('.fin-revisar-btn')), 'o botão "N para revisar" aparece em destaque')
  ok(/\d+/.test(await page.textContent('.fin-seg button:nth-child(2) em')), 'e o número também está na aba Revisar')
  await larguraOk('Semana')
  await foto('02-semana'); await foto('03-semana-inteira', { fullPage: true })
  // semana anterior
  await page.click('[data-a="sem"][data-d="-7"]'); await page.waitForTimeout(900)
  ok(/Sobraram|Passou/.test(await page.textContent('.fin-manchete')), 'semana passada: a manchete fala no passado')
  await foto('04-semana-anterior')
  await page.click('[data-a="sem"][data-d="7"]'); await page.waitForTimeout(400)

  // ---------------------------------------------------------------- folha de edição
  await page.click('.fin-lin >> nth=0'); await page.waitForSelector('.fin-folha'); await page.waitForTimeout(500)
  await larguraOk('folha de edição')
  await foto('05-folha-edicao')
  const idEditado = await page.evaluate(() => null)
  void idEditado
  await page.click('.fin-folha .fin-chip:has-text("Presentes")'); await page.click('.fin-folha [data-a="salvar"]'); await page.waitForTimeout(700)
  ok(Object.keys(await page.evaluate(() => window.JJ_FIN.api().dados().revisoes)).length >= 1, 'editar um lançamento grava a revisão (vale na hora)')
  ok(!(await page.$('.fin-folha')), 'a folha fecha ao salvar')

  // ---------------------------------------------------------------- Revisar: um cartão por vez
  await page.click('.fin-seg button:nth-child(2)'); await page.waitForSelector('.fin-cartao'); await page.waitForTimeout(700)
  await larguraOk('Revisar')
  ok(/ de \d+/.test(await page.textContent('.fin-prog span')), 'mostra "1 de N"')
  await foto('06-revisar-cartao')
  let rodadas = 0, viuReembolso = false, viuPix = false, viuGrande = false
  while (await page.$('.fin-cartao') && rodadas < 12) {
    const pergunta = await page.textContent('.fin-pergunta')
    if (/reembolso/.test(pergunta)) {
      if (!viuReembolso) {
        viuReembolso = true
        ok((await page.$$('.fin-cand')).length >= 2 && /Restaurante Sabor Caseiro/.test(await page.textContent('.fin-cands')), 'reembolso: lista os gastos candidatos (e "Não é reembolso")')
        await foto('07-revisar-reembolso')
      }
      await page.click('.fin-cand:has-text("214,00")')
    } else {
      if (/Pix de/.test(pergunta) && !viuPix) { viuPix = true; await foto('08-revisar-pix') }
      if (/Dia a dia ou Porquinho/.test(pergunta) && !viuGrande) { viuGrande = true; await page.click('.fin-bal:has-text("Porquinho")'); await foto('09-revisar-grande') }
      await page.click(/Pix de/.test(pergunta) ? '.fin-chip:has-text("Casa")' : '.fin-chip:has-text("Compras")')
    }
    await page.click('[data-a="confirmar"]'); await page.waitForTimeout(650); rodadas++
  }
  ok(viuReembolso && viuPix && viuGrande, 'viu os três tipos de pergunta: reembolso, Pix e valor grande')
  await page.waitForSelector('.fin-tudo', { timeout: 6000 })
  ok(/Tudo revisado/.test(await page.textContent('.fin-tudo h2')), 'ao zerar a fila: "Tudo revisado"')
  await page.waitForTimeout(1400); await larguraOk('Tudo revisado'); await foto('10-tudo-revisado')
  await page.click('.fin-seg button:nth-child(1)'); await page.waitForTimeout(1500); await foto('10b-semana-revisada')
  ok(await page.$eval('.fin-seg button:nth-child(2)', (x) => !x.querySelector('em')), 'a aba Revisar perde o número')
  const depois = await page.evaluate(() => window.JJ_FIN.api().dados())
  const itens2 = N.analisar(depois.lancs, { regras: depois.regras, revisoes: depois.revisoes })
  ok(N.contarRevisar(itens2) === 0, 'a fila ficou vazia no núcleo também')
  const jantar = itens2.find((x) => x.l.descricao === 'Restaurante Sabor Caseiro' && x.l.valor === 214)
  ok(jantar && jantar.liquido === 124 && jantar.filhos.length === 1, 'o reembolso de R$ 90 abateu do jantar de R$ 214: conta R$ 124')
  ok(Object.keys(depois.regras).length >= 1, '"Usar sempre" criou regras para os próximos lançamentos')
  // as respostas sobem para a nuvem (cifradas)
  await page.waitForFunction(() => window.JJ_FIN.api().estado().pendentes === 0, null, { timeout: 15000 })
  const naNuvem = (await N0.nuvem('/financas/itens?desde=0')).itens
  ok(naNuvem.filter((x) => x.id.startsWith('fin:rev:')).length >= 8 && naNuvem.every((x) => !x.blob || /^v1\./.test(x.blob)), `as respostas subiram cifradas (${naNuvem.length} itens na nuvem)`)

  // ---------------------------------------------------------------- Meses
  await page.click('.fin-seg button:nth-child(3)'); await page.waitForSelector('.fin-meses'); await page.waitForTimeout(1000)
  await larguraOk('Meses')
  ok((await page.$$('.fin-mes')).length >= 10, 'um chip por mês (jan a nov)')
  ok(/gastou/.test(await page.textContent('.fin-totais')) && /sobrou/.test(await page.textContent('.fin-totais')), 'totais do mês: gastou, entrou, sobrou')
  ok((await page.$$('.fin-cat-b')).length >= 5, 'barras por categoria')
  await foto('11-meses-mes-atual')
  await page.click('.fin-mes:has-text("out")'); await page.waitForTimeout(900)
  ok(/média/.test(await page.textContent('.fin-cats')), 'a comparação com a média aparece ("+X% que a média")')
  await foto('11b-meses-outubro')
  await page.click('.fin-cat-b >> nth=0'); await page.waitForSelector('.fin-cat-lista .fin-lin'); await page.waitForTimeout(500)
  ok((await page.$$('.fin-cat-lista .fin-lin')).length >= 1, 'tocar numa categoria abre os lançamentos dela')
  await larguraOk('Meses com categoria aberta'); await foto('12-meses-categoria'); await foto('13-meses-inteira', { fullPage: true })

  // ---------------------------------------------------------------- rodapé: bancos, aviso de banco para reconectar
  await page.click('.fin-seg button:nth-child(1)'); await page.waitForTimeout(500)
  ok(/Nubank/.test(await page.textContent('.fin-bancos')) && /Mercado Pago/.test(await page.textContent('.fin-bancos')), 'rodapé mostra cada banco e a data dos dados')
  N0.pluggy.mundo.itens['item-mp'].status = 'LOGIN_ERROR'
  await N0.buscar(AGORA + 3600_000)
  await page.evaluate(() => window.JJ_FIN.api().sincronizar().then(() => window.JJ_FIN.trocar()))
  await page.click('.fin-seg button:nth-child(3)'); await page.click('.fin-seg button:nth-child(1)'); await page.waitForTimeout(600)
  ok(/reconectar/.test(await page.textContent('.fin-bancos')), 'banco com problema: "precisa reconectar no Meu Pluggy"')
  await page.$eval('.fin-rodape', (x) => x.scrollIntoView({ block: 'end' })); await page.waitForTimeout(300); await foto('14-rodape-bancos')
  N0.pluggy.mundo.itens['item-mp'].status = 'UPDATED'

  // ---------------------------------------------------------------- cartão da Início com dados
  await page.click('.barra button[data-tela="inicio"]'); await page.waitForTimeout(900)
  const cartao = await page.textContent('#ini-fin-box')
  ok(/dia a dia nesta semana/.test(cartao) && /(Sobram|Passou) R\$/.test(cartao), 'Início: cartão com a sobra da semana: ' + cartao.replace(/\s+/g, ' ').trim())
  await page.$eval('#ini-fin-box', (x) => x.scrollIntoView({ block: 'center' })); await page.waitForTimeout(500); await foto('15-inicio-cartao')
  await larguraOk('Início')
  await page.click('#ini-fin-box [data-a="abrir"]'); await page.waitForSelector('.fin-seg', { timeout: 6000 })
  ok(await page.$eval('#jor-espacos [data-e="@financas"]', (x) => x.getAttribute('aria-selected') === 'true'), 'tocar no cartão abre a aba Finanças')

  // ---------------------------------------------------------------- sem internet: abre com o que está guardado
  offline = true
  await page.reload(); await page.waitForTimeout(1500)
  await page.click('.barra button[data-tela="journal"]'); await page.waitForSelector('#jor-espacos [data-e="@financas"]')
  await page.click('#jor-espacos [data-e="@financas"]'); await page.waitForSelector('.fin-anel', { timeout: 10000 })
  await page.waitForTimeout(1500)
  ok((await page.$$('.fin-lin')).length >= 1, 'sem internet: os lançamentos guardados aparecem')
  ok(/Sem internet|guardado/.test(await page.textContent('.fin-rodape')), 'e o rodapé explica que está sem internet')
  await foto('16-sem-internet')
  offline = false

  ok(erros.length === 0, 'nenhum erro de script' + (erros.length ? ': ' + erros.slice(0, 2).join(' | ') : ''))
} catch (err) {
  console.log('FALHA erro no teste:', err.stack || err.message || err)
  falhas++; process.exitCode = 1
} finally {
  clearTimeout(vigia)
  try { await browser?.close() } catch { /* já fechou */ }
  await N0.fechar().catch(() => {})
  limpar()
  console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTudo certo.')
  process.exit(falhas ? 1 : 0)
}
