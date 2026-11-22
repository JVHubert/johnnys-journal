// Montagem dos testes das Finanças (celular e PC): uma NUVEM FALSA em memória (o código de verdade da nuvem, `ditado-nuvem/financas.js`,
// sobre um banco de mentira com node:sqlite) + a Pluggy FALSA. Tudo com dados INVENTADOS; nada de banco real, nada de internet.
import { DatabaseSync } from 'node:sqlite'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import fs from 'node:fs'

const aqui = path.dirname(fileURLToPath(import.meta.url))
export const APP = path.resolve(aqui, '..')
export const BLOCO = path.resolve(aqui, '../../../../2026.10.03 Bloco de Notas/01 Projeto')
export const NUVEM_PASTA = path.join(BLOCO, 'ditado-nuvem')
const nuvemMod = (f) => import(pathToFileURL(path.join(NUVEM_PASTA, f)).href)
export const SEGREDO = 'teste'

/** O "dia de hoje" dos dados inventados: domingo 22/11/2026 é a semana de referência dos prints (o relógio real não importa). */
export const somarDias = (d, n) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) + n * 86400000).toISOString().slice(0, 10)

// ---------------------------------------------------------------- um mundo inventado grande (jan a hoje)
function sorteador(semente) { let s = semente >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296) }
const LOJAS = [
  ['Mercado Bela Vista', 'Groceries', [40, 190]], ['Padaria Boa Massa', 'Eating out', [9, 38]], ['Restaurante Sabor Caseiro', 'Eating out', [38, 120]],
  ['Cafeteria Grão Dourado', 'Eating out', [12, 34]], ['Drogaria Saúde Viva', 'Pharmacy', [22, 90]], ['Posto Rota 7', 'Gas stations', [90, 210]],
  ['Cinema Estrela', 'Cinema theater and concerts', [28, 70]], ['Livraria Páginas', 'Bookstore', [35, 110]], ['Barbearia do Tonho', 'Services', [45, 70]],
  ['Loja Casa & Cia', 'Houseware', [60, 240]], ['App de Corrida Teste', 'Taxi and ride-hailing', [14, 48]], ['Mercado Livre Teste', 'Online shopping', [40, 260]],
]
/** Devolve { itens, contas, lanc } no formato da Pluggy falsa. `hoje` = AAAA-MM-DD (o último dia com lançamentos). */
export function mundoGrande(hoje, { semente = 7 } = {}) {
  const rnd = sorteador(semente)
  const entre = ([a, b]) => Math.round((a + rnd() * (b - a)) * 100) / 100
  const lanc = []
  let n = 0
  const add = (conta, date, amount, description, extra = {}) => lanc.push({ id: 'inv' + String(++n).padStart(4, '0'), accountId: conta, date: date + 'T00:00:00.000Z', amount, description, descriptionRaw: description, status: 'POSTED', category: null, operationType: null, ...extra })
  for (let m = 1; m <= 11; m++) {
    const mm = String(m).padStart(2, '0'), d = (x) => `2026-${mm}-${String(x).padStart(2, '0')}`
    if (d(1) > hoje) break
    add('nu-conta', d(5), 6200, 'Crédito de salário Empresa Teste', { operationType: 'PORTABILIDADE_SALARIO', category: 'Salary' })
    add('mp-conta', d(6), -1650, 'Pix enviado - Imobiliária Horizonte', { category: 'Transfers' })
    add('nu-cartao', d(8), 55.9, 'Plano NuCel', { category: 'Telecom' }); add('nu-cartao', d(9), 39.9, 'Netflix Teste', { category: 'Video streaming' })
    add('nu-cartao', d(10), 420, 'Clínica Terapia Mente', { category: 'Healthcare' }); add('nu-cartao', d(11), 189, 'Curso Online Alura Teste', { category: 'Education' })
    add('nu-conta', d(14), -(900 + Math.round(rnd() * 400)), 'Pagamento de fatura', { category: 'Credit card payment' })
    for (let k = 0; k < 16; k++) { const [nome, cat, faixa] = LOJAS[Math.floor(rnd() * LOJAS.length)]; const dia = 1 + Math.floor(rnd() * 28); if (m === 11 && d(dia) > somarDias(hoje, -13)) continue; add('nu-cartao', d(dia), entre(faixa), nome, { category: cat, merchant: { name: nome } }) }
    if (m === 3 || m === 8) { add('nu-cartao', d(18), m === 3 ? 980 : 1450, 'Cia Aérea Voa Bem', { category: 'Airport and airlines' }); add('nu-cartao', d(19), 760, 'Airbnb Casa na Serra', { category: 'Accomodation' }) }
    if (m === 6) { add('mp-conta', d(21), -300, 'Pix enviado - Carlos Amigo', { category: 'Transfers' }); add('mp-conta', d(24), 150, 'Pix recebido - Carlos Amigo', { category: 'Transfers' }) }
    add('mp-conta', d(27), 2.4 + m, 'Rendimentos', { category: 'Proceeds interests and dividends' })
  }
  // as três últimas semanas: bastante coisa, inclusive o que gera pergunta (a partir de 01/11)
  const dd = (volta) => somarDias(hoje, -volta)
  const R = [
    [0, 'nu-cartao', 31.9, 'Padaria Boa Massa', 'Eating out'], [0, 'nu-cartao', 74.3, 'Mercado Bela Vista', 'Groceries'], [1, 'nu-cartao', 52, 'Restaurante Sabor Caseiro', 'Eating out'],
    [1, 'nu-cartao', 18.5, 'App de Corrida Teste', 'Taxi and ride-hailing'], [2, 'nu-cartao', 46, 'Cinema Estrela', 'Cinema theater and concerts'], [3, 'nu-cartao', 22.4, 'Cafeteria Grão Dourado', 'Eating out'],
    [7, 'nu-cartao', 149.9, 'Loja Casa & Cia', 'Houseware'], [4, 'nu-cartao', 38.7, 'Drogaria Saúde Viva', 'Pharmacy'], [8, 'nu-cartao', 88.1, 'Mercado Bela Vista', 'Groceries'], [9, 'nu-cartao', 61, 'Posto Rota 7', 'Gas stations'],
  ]
  for (const [v, c, val, nome, cat] of R) add(c, dd(v), val, nome, { category: cat, merchant: { name: nome } })
  add('nu-cartao', dd(2), 389.9, 'Loja de Móveis Lar Doce Lar', { category: 'Houseware' })                       // pergunta: Dia a dia ou Porquinho?
  add('nu-cartao', dd(3), 27.5, 'Serviço Misterioso 123', { category: 'Services' })                              // pergunta: categoria genérica
  add('nu-conta', dd(1), -120, 'Transferência enviada pelo Pix|PEDRO FICTICIO SOUZA 111.222.333-44', { category: 'Transfers', paymentData: { receiver: { name: 'Pedro Ficticio Souza' } } }) // pergunta: Pix
  add('mp-conta', dd(4), -86, 'Pix enviado - Dona Ana', { category: 'Transfers' })                                // pergunta: Pix
  add('nu-conta', dd(5), 90, 'Transferência Recebida|CARLOS AMIGO 123.456.789-00', { category: 'Transfers', paymentData: { payer: { name: 'Carlos Amigo' } } }) // pergunta: de qual gasto?
  add('nu-cartao', dd(5), 214, 'Restaurante Sabor Caseiro', { category: 'Eating out', merchant: { name: 'Restaurante Sabor Caseiro' } })            // o jantar que o amigo ajudou a pagar
  add('nu-cartao', dd(8), 1290, 'Passagem Cia Aérea Voa Bem', { category: 'Airport and airlines' })
  add('nu-cartao', dd(12), 129.9, 'Amazon 2/4', { category: 'Online shopping' })
  const mundoBase = {
    itens: { 'item-nu': { id: 'item-nu', status: 'UPDATED', lastUpdatedAt: hoje + 'T09:00:00.000Z', connector: { name: 'MeuPluggy' } }, 'item-mp': { id: 'item-mp', status: 'UPDATED', lastUpdatedAt: somarDias(hoje, -1) + 'T09:10:00.000Z', connector: { name: 'MeuPluggy' } } },
    contas: {
      'item-nu': [{ id: 'nu-conta', itemId: 'item-nu', type: 'BANK', subtype: 'CHECKING_ACCOUNT', name: 'NU PAGAMENTOS Conta', marketingName: 'Conta Nu', balance: 2810.4 }, { id: 'nu-cartao', itemId: 'item-nu', type: 'CREDIT', subtype: 'CREDIT_CARD', name: 'Nubank Ultravioleta', marketingName: 'Cartão Nu', balance: 1980, creditData: { creditLimit: 12000, availableCreditLimit: 10020 } }],
      'item-mp': [{ id: 'mp-conta', itemId: 'item-mp', type: 'BANK', subtype: 'CHECKING_ACCOUNT', name: 'Mercado Pago', marketingName: 'Mercado Pago', balance: 312.55 }],
    },
    lanc: lanc.filter((x) => x.date.slice(0, 10) <= hoje),
  }
  return mundoBase
}

// ---------------------------------------------------------------- a nuvem falsa
function criarDB() {
  const db = new DatabaseSync(':memory:')
  const prep = (sql, args = []) => ({
    bind: (...a) => prep(sql, a),
    async run() { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } } },
    async all() { return { results: db.prepare(sql).all(...args).map((x) => ({ ...x })) } },
    async first() { const r = db.prepare(sql).get(...args); return r ? { ...r } : null },
  })
  db.exec('CREATE TABLE IF NOT EXISTS saude_canais (chave TEXT PRIMARY KEY, desde INTEGER NOT NULL, erro TEXT, avisado INTEGER NOT NULL DEFAULT 0, resolvido INTEGER)')
  db.exec('CREATE TABLE IF NOT EXISTS config (chave TEXT PRIMARY KEY, valor TEXT)')
  db.exec('CREATE TABLE IF NOT EXISTS inscricoes (endpoint TEXT PRIMARY KEY, p256dh TEXT, auth TEXT, aparelho TEXT, criada INTEGER)')
  return { db, DB: { prepare: prep, async batch(l) { db.exec('BEGIN'); try { for (const s of l) await s.run(); db.exec('COMMIT') } catch (e) { db.exec('ROLLBACK'); throw e } } } }
}

/**
 * Nuvem falsa pronta: { env, nuvem(rota, corpo, metodo), responder(rota, metodo, corpo) -> {status, json}, buscar(agoraMs), pluggy, fechar() }.
 * `mundo` = o que a Pluggy falsa entrega (padrão: o mundo pequeno do teste da nuvem).
 */
export async function criarNuvemFalsa({ mundo = null, porta = 8880, pagina = 500, lote = 5000 } = {}) {
  const fin = await nuvemMod('financas.js')
  const reg = await nuvemMod('registros.js')
  const pf = await nuvemMod('pluggy-falsa.mjs')
  const pluggy = await pf.subirPluggyFalsa({ porta, pagina, mundo: mundo || pf.mundoInventado() })
  const { DB } = criarDB()
  const env = { DB, SEGREDO, PLUGGY_CLIENT_ID: pf.CLIENT_ID, PLUGGY_CLIENT_SECRET: pf.CLIENT_SECRET, PLUGGY_ITENS: 'item-nu,item-mp', FIN_MARCA: 'marca-de-teste', FIN_MES_A_MES: '0', PLUGGY_URL: pluggy.url, FIN_LOTE: String(lote) }
  const responder = async (rota, metodo = 'GET', corpo = undefined) => {
    const url = new URL('http://nuvem.teste' + rota)
    const req = new Request(url, { method: metodo, body: corpo === undefined || metodo === 'GET' ? undefined : JSON.stringify(corpo) })
    let r
    if (rota.startsWith('/financas/')) r = await fin.rotaFinancas(url, req, env)
    else if (rota === '/dados/cofre' && metodo === 'GET') r = await reg.lerCofre(env)
    else if (rota === '/dados/cofre' && metodo === 'POST') r = await reg.gravarCofre(env, corpo)
    else if (rota === '/dados/sincronizar') r = await reg.sincronizarRegistros(corpo || {}, env)
    if (!r) r = { erro: 'rota de teste não implementada: ' + rota, status: 404 }
    const status = r.status || (r.erro ? 400 : 200)
    const { status: _s, ...resto } = r
    return { status, json: resto }
  }
  const nuvem = async (rota, corpo, metodo) => {
    const r = await responder(rota, metodo || (corpo === undefined ? 'GET' : 'POST'), corpo)
    if (r.status >= 400) throw Object.assign(new Error(r.json.erro || 'erro ' + r.status), { status: r.status, espereSegundos: r.json.espereSegundos })
    return r.json
  }
  return { env, nuvem, responder, pluggy, fin, buscar: (agora, o = {}) => fin.rodarBuscaFinancas(env, { agora, forcar: true, ...o }), fechar: () => pluggy.fechar() }
}
export const ler = (p) => fs.readFileSync(p, 'utf8')
