// 2.104.0: compromissos do Google Agenda no celular (Início > Hoje, Tarefas > Hoje e Próximos).
// Nuvem de mentira (node http) que responde /agenda com eventos INVENTADOS; o app servido pelo python.
import { createRequire } from 'node:module'
import http from 'node:http'
import { spawn, execSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const aqui = path.dirname(fileURLToPath(import.meta.url))
const APP = path.resolve(aqui, '..')
const { chromium } = createRequire(path.resolve(APP, '../../../2026.10.03 Journal no PC/01 Projeto/bloco-de-notas-2/package.json'))('playwright-core')
let ok = true
const conf = (c, m) => { console.log((c ? 'OK  ' : 'FALHOU ') + m); if (!c) ok = false }
const k = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const hoje = new Date(), amanha = new Date(Date.now() + 864e5), depois = new Date(Date.now() + 3 * 864e5)
const eventos = [
  { titulo: 'Dentista inventado', inicio: k(hoje) + 'T14:00', fim: k(hoje) + 'T15:00', diaInteiro: false, lugar: 'Rua Teste', agenda: 'Pessoal' },
  { titulo: 'Viagem inventada', inicio: k(amanha), fim: k(depois), diaInteiro: true, lugar: '', agenda: 'Pessoal' },
]
let pedidos = 0
const nuvem = http.createServer((req, res) => {
  res.setHeader('access-control-allow-origin', '*'); res.setHeader('access-control-allow-headers', 'content-type, x-segredo')
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end() }
  res.setHeader('content-type', 'application/json')
  if (req.url.startsWith('/agenda')) { pedidos++; return res.end(JSON.stringify({ configurada: true, eventos })) }
  if (req.url.startsWith('/tarefas/sincronizar')) return res.end(JSON.stringify({ tarefas: [], desde: 1, recusadas: [] }))
  res.end('{}')
}).listen(8863, '127.0.0.1')
const app = spawn('python', ['-m', 'http.server', '8864', '--bind', '127.0.0.1'], { cwd: APP, stdio: 'ignore' })
await new Promise((r) => setTimeout(r, 1500))
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' })
try {
  const ctx = await browser.newContext({ viewport: { width: 384, height: 820 }, serviceWorkers: 'block', colorScheme: 'dark' })
  await ctx.addInitScript(() => { if (!localStorage.getItem('jj-nuvem')) localStorage.setItem('jj-nuvem', JSON.stringify({ url: 'http://127.0.0.1:8863', segredo: 'teste' })) })
  const page = await ctx.newPage()
  const erros = []
  page.on('pageerror', (e) => erros.push(e.message))
  await page.goto('http://127.0.0.1:8864/'); await page.waitForTimeout(2500)
  conf(pedidos >= 1, 'o app pediu a agenda à nuvem ao abrir')
  const hojeTxt = await page.locator('#ini-hoje .ev-linha').allInnerTexts()
  conf(hojeTxt.some((t) => /14:00\s*Dentista inventado/.test(t)), 'Início > Hoje mostra o compromisso de hoje com a hora: ' + hojeTxt.join(' | '))
  await page.screenshot({ path: path.join(process.env.TEMP || aqui, 'agenda-cel-inicio.png') })
  await page.click('.barra button[data-tela="tarefas"]'); await page.waitForTimeout(500)
  await page.click('#tar-abas [data-v="proximos"]'); await page.waitForTimeout(500)
  const prox = await page.locator('.ev-linha').allInnerTexts()
  conf(prox.filter((t) => t.includes('Viagem inventada')).length === 3, 'Próximos: a viagem aparece nos 3 dias (dia todo)')
  conf(await page.locator('.ev-linha').first().getAttribute('href').then((h) => h.startsWith('https://calendar.google.com/calendar/r/day/')), 'tocar abre o dia no Google Agenda')
  await page.screenshot({ path: path.join(process.env.TEMP || aqui, 'agenda-cel-proximos.png') })
  conf(!erros.length, 'sem erros de script ' + erros.join(' | '))
} finally {
  await browser.close(); nuvem.close()
  try { execSync(`taskkill /PID ${app.pid} /T /F`, { stdio: 'ignore' }) } catch { /* já saiu */ }
}
process.exit(ok ? 0 : 1)
