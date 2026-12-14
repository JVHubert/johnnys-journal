// Núcleo das Finanças: classificar lançamentos do banco, achar dúvidas, ligar reembolsos e somar por semana e por mês.
// Funções PURAS (sem tela, sem rede, sem relógio): o MESMO arquivo roda no celular, no PC (WebView2) e no Node (testes).
// Fonte da verdade do desenho: PLANO-financas.md. Dados de teste: sempre inventados.
//
// Lançamento normalizado (o que a nuvem sela; ver ditado-nuvem/financas.js):
//   { id, conta: { id, banco, tipo: 'BANK'|'CREDIT', subtipo, nome }, data: 'AAAA-MM-DD', valor (como o banco manda), descricao,
//     descricaoBruta, categoriaPluggy, tipoOp, status, parcela: { n, total } | null, comerciante, pix (nome do outro lado) }
//   Sinal do banco: no CARTÃO a compra é positiva (estorno/pagamento, negativo); na CONTA a saída é negativa.
//
// Resultado de classificar(): { tipo: 'gasto'|'entrada'|'fora', subtipo?, categoria, balde, valor, origem, duvida, chave, parcela }
//   - gasto: `valor` positivo = saiu dinheiro (negativo = estorno que abate a categoria)
//   - entrada: `valor` positivo = entrou; subtipo = salario | pai | ir | estorno | pessoa | outro
//   - fora: não entra em nenhuma conta (fatura do cartão, caixinhas, investimentos, Pix para si mesmo...)

export const CATEGORIAS = ['Alimentação', 'Compras', 'Assinaturas', 'Viagem', 'Educação', 'Casa', 'Saúde e terapia', 'Transporte', 'Rolês e lazer', 'Presentes', 'Cuidados pessoais', 'Outros']
export const BALDES = ['Fixos', 'Dia a dia', 'Porquinho']
export const INICIO_REVISAO = '2026-11-01'
export const VERBA_SEMANA = 500
export const INICIO_PORQUINHO = '2026-11-15'
export const LIMITE_GRANDE = 300
export const SEM_LIGACAO = 'Reembolsos sem gasto ligado'
export const idRevisao = (idLanc) => `fin:rev:${idLanc}`
export const idRegra = (chave) => `fin:regra:${chave}`
export const ID_AJUSTES = 'fin:ajustes'
export const ID_CHAVE = 'fin:chave'

// ---------------------------------------------------------------- texto
export const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
const baixo = (s) => semAcento(s).toLowerCase()
/** Nome de pessoa/empresa em forma comparável: sem acento, minúsculo, sem CPF/CNPJ/números e sem pontuação solta. */
export const nomeNorm = (s) => baixo(s).replace(/[\d.\-/*]{3,}/g, ' ').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim()
const tituloDe = (s) => String(s).toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()).replace(/\b(Da|De|Do|Dos|Das|E)\b/g, (m) => m.toLowerCase())

/** O nome do outro lado de um Pix, a partir do texto do banco ("" se não for Pix). */
export function ladoDoPix(l) {
  if (l.pix) return String(l.pix)
  const d = String(l.descricao || l.descricaoBruta || '')
  if (d.includes('|')) { const [antes, resto] = [d.split('|')[0], d.split('|')[1]]; return /pix|transfer/i.test(antes) ? resto.replace(/\s+[\d.\-/*]{6,}.*$/, '').trim() : '' }
  const m = d.match(/^(?:Pix|Transfer[eê]ncia)\s+(?:recebid[oa]|enviad[oa]|realizad[oa])?\s*(?:pelo Pix)?\s*[-:]\s*(.+)$/i) || d.match(/^Pix\s+(?:recebido|enviado)\s+(.+)$/i)
  return m ? m[1].replace(/\s+[\d.\-/*]{6,}.*$/, '').trim() : ''
}
const ehPix = (l) => !!ladoDoPix(l) || /\bpix\b|transfer[eê]ncia/i.test(l.descricao || '')

/** Parcela "x/y" do banco ou do texto ("Amazon 1/5"). */
export function parcelaDe(l) {
  if (l.parcela && l.parcela.total > 1) return { n: l.parcela.n, total: l.parcela.total }
  const m = String(l.descricao || '').match(/(?:^|\s)(\d{1,2})\/(\d{1,2})\s*$/)
  return m && Number(m[2]) > 1 && Number(m[1]) <= Number(m[2]) ? { n: Number(m[1]), total: Number(m[2]) } : null
}

const limparComerciante = (s) => String(s || '').replace(/\|.*$/, '').replace(/\s*[-–]?\s*nupay\b.*$/i, '').replace(/\s+\d{1,2}\/\d{1,2}\s*$/, '').replace(/\s*\*\s*\w*\d\w*\s*$/, '').replace(/\s*\*\s*$/, '').replace(/\s+/g, ' ').trim()

/** A chave da regra aprendida: Pix -> nome do outro lado; cartão e resto -> comerciante, tudo normalizado. */
export function chaveDe(l) {
  const lado = ladoDoPix(l)
  if (lado) return 'pix:' + nomeNorm(lado)
  const nome = nomeNorm(limparComerciante(l.comerciante || l.descricao))
  return 'loja:' + (nome || nomeNorm(l.descricao) || 'sem-nome')
}
/** O nome para mostrar na tela ("Maria da Silva", "Amazon"). */
export function rotulo(l) {
  const lado = ladoDoPix(l)
  if (lado) return tituloDe(nomeNorm(lado)) || lado
  const nome = limparComerciante(l.comerciante || l.descricao)
  const base = nome && nome === nome.toUpperCase() ? tituloDe(nome) : nome
  return base || String(l.descricao || 'Lançamento')
}

// ---------------------------------------------------------------- o que não conta
const FORA_CAT = /^(Same person transfer|Same person transfer - CASH|Investments|Credit card payment|Transfer - Internal|Proceeds interests and dividends)$/
const FORA_TEXTO = /pagamento de fatura|fatura cart|pagamento recebido|aplica[cç][aã]o|resgate|rendimento|dinheiro (reservado|retirado)|cofrinho|caixinha|investimento|evento b3|cashback/i
const SEU_NOME = 'joao victor hubert'
const PAI = 'joao luiz hubert'

function ehFora(l) {
  if (FORA_CAT.test(l.categoriaPluggy || '')) return true
  if (FORA_TEXTO.test(l.descricao || '') || FORA_TEXTO.test(l.descricaoBruta || '')) return true
  const lado = nomeNorm(ladoDoPix(l))
  return !!lado && lado.includes(SEU_NOME)
}

// ---------------------------------------------------------------- categoria pelo banco e pelo texto
const MAPA_PLUGGY = [
  ['Alimentação', /^(Groceries|Eating out|Food delivery|Food and drinks)$/],
  ['Compras', /^(Shopping|Online shopping|Clothing|Bookstore|Sports goods|Houseware|Electronics|Kids and toys)$/],
  ['Assinaturas', /^(Digital services|TV|Video streaming|Internet|Telecom)$/],
  ['Viagem', /^(Accomodation|Accommodation|Airport and airlines|Bus tickets|Travel|Car rental)$/],
  ['Educação', /^(Education|School)$/],
  ['Casa', /^(Housing|Water|Electricity|Rent)$/],
  ['Saúde e terapia', /^(Healthcare|Pharmacy|Hospital clinics and labs|Gyms and fitness centers)$/],
  ['Transporte', /^(Transportation|Gas stations|Public transportation|Taxi and ride-hailing|Parking|Vehicle maintenance|Automotive|Bicycle)$/],
  ['Rolês e lazer', /^(Leisure|Cinema theater and concerts|Sports practice|Tickets|Gambling)$/],
  ['Presentes', /^(Gifts?)$/],
  ['Cuidados pessoais', /^(Wellness|Beauty|Personal care)$/],
]
const GENERICAS = /^(Transfers|Services|Third party transfers|Transfer - PIX)$/
const TEXTO_FORTE = [
  ['Viagem', /airbnb|iata|gol linhas|latam|azul linhas|buser|booking|decolar|hotel|pousada/i],
  ['Alimentação', /ifood|99food|rappi/i],
  ['Assinaturas', /nucel|netflix|spotify|youtube|linkedin|openai|anthropic|claude|deepseek|icloud|google one|disney|hbo/i],
  ['Cuidados pessoais', /barbearia|barbeiro|cabeleire|sal[aã]o de beleza|manicure/i],
  ['Saúde e terapia', /terapia|psic[oó]log|psiquiatr|drogaria|farm[aá]cia|droga raia|pacheco/i],
  ['Transporte', /\buber\b|99 ?pop|99app|\bposto\b|ipiranga|sem parar|veloe/i],
  ['Compras', /mercado ?livre|mercadolivre|amazon|aliexpress|shopee|netshoes/i],
  ['Educação', /\bcurso\b|udemy|alura|coursera|faculdade/i],
  ['Casa', /aluguel|condom[ií]nio|\biptu\b|cemig|copasa/i],
]
const TEXTO_PALPITE = [
  ['Alimentação', /mercado|supermercado|padaria|restaurante|lanchonete|pizza|churrasc|a[cç]ougue|sorvete|cafe|caf[eé]\b/i],
  ['Rolês e lazer', /cinema|ingresso|show\b|teatro|boliche|balada|\bbar\b/i],
  ['Presentes', /presente/i],
]
const primeiro = (lista, texto) => (lista.find(([, re]) => re.test(texto)) || [])[0] || null

function categoriaDoBanco(l) {
  const texto = `${l.descricao || ''} ${l.comerciante || ''}`
  const forte = primeiro(TEXTO_FORTE, texto)
  if (forte) return { categoria: forte, origem: 'banco' }
  const cat = l.categoriaPluggy || ''
  const mapa = MAPA_PLUGGY.find(([, re]) => re.test(cat))
  if (mapa) return { categoria: mapa[0], origem: 'banco' }
  return { categoria: primeiro(TEXTO_PALPITE, texto) || 'Outros', origem: 'palpite' }
}

/** Fixos = Casa, Assinaturas, Educação e terapia; Porquinho = Viagem; o resto = Dia a dia. */
export function baldePadrao(categoria, l = null) {
  if (categoria === 'Casa' || categoria === 'Assinaturas' || categoria === 'Educação') return 'Fixos'
  if (categoria === 'Saúde e terapia' && l && /terapia|psic[oó]log|psiquiatr/i.test(`${l.descricao || ''} ${l.comerciante || ''}`)) return 'Fixos'
  if (categoria === 'Viagem') return 'Porquinho'
  return 'Dia a dia'
}

// ---------------------------------------------------------------- classificar
const ehCartao = (l) => l.conta?.tipo === 'CREDIT'
const dinheiro = (n) => Math.round(Number(n) * 100) / 100

/**
 * @param l lançamento normalizado
 * @param ctx { regras: { chave: {categoria, balde} }, revisoes: { idLanc: {categoria, balde, nota, ligacao, naoReembolso, fora, origem} }, hoje }
 */
export function classificar(l, { regras = {}, revisoes = {}, hoje = null } = {}) {
  const chave = chaveDe(l)
  const parcela = parcelaDe(l)
  const rev = revisoes[l.id] || null
  const emRevisao = (l.data || '') >= INICIO_REVISAO
  const cartao = ehCartao(l)
  const saiu = cartao ? Number(l.valor) : -Number(l.valor)
  const base = { chave, parcela, duvida: null }

  // 1. o que não conta (o JV pode forçar nos dois sentidos)
  let fora = ehFora(l)
  const ehSalario = l.tipoOp === 'PORTABILIDADE_SALARIO' && !cartao && saiu < 0
  if (ehSalario) fora = false
  if (rev && rev.fora === true) fora = true
  else if (rev && rev.fora === false) fora = false
  if (fora) return { ...base, tipo: 'fora', categoria: null, balde: null, valor: dinheiro(Math.abs(saiu)), origem: 'banco' }

  // 2. entrada de dinheiro (conta com valor positivo)
  if (!cartao && saiu < 0) {
    const texto = baixo(`${l.descricao || ''} ${l.descricaoBruta || ''}`)
    let subtipo = 'outro'
    if (ehSalario) subtipo = 'salario'
    else if (texto.includes(PAI)) subtipo = 'pai'
    else if (/receita federal/.test(texto)) subtipo = 'ir'
    else if (/reembolso|estorno|devolvido|devolucao/.test(texto)) subtipo = 'estorno'
    else if (ehPix(l)) subtipo = 'pessoa'
    if (subtipo === 'pessoa' && rev && rev.naoReembolso) subtipo = 'outro'
    const c = { ...base, tipo: 'entrada', subtipo, categoria: null, balde: null, valor: dinheiro(-saiu), origem: rev ? 'revisao' : 'banco' }
    if (subtipo === 'pessoa' && emRevisao && !rev) c.duvida = { motivo: 'reembolso', pergunta: `${rotulo(l)} te mandou ${reais(c.valor)}. De qual gasto é este reembolso?` }
    return c
  }

  // 3. gasto: revisão > regra > planilha > banco > palpite
  const regra = regras[chave] || null
  const noBanco = categoriaDoBanco(l)
  let categoria, balde, origem
  const completa = (cat, bal) => [cat, bal || baldePadrao(cat, l)]
  if (rev && rev.origem !== 'planilha' && rev.categoria) { [categoria, balde] = completa(rev.categoria, rev.balde); origem = 'revisao' }
  else if (regra && regra.categoria) { [categoria, balde] = completa(regra.categoria, regra.balde); origem = 'regra' }
  else if (rev && rev.categoria) { [categoria, balde] = completa(rev.categoria, rev.balde); origem = 'planilha' }
  else { [categoria, balde] = completa(noBanco.categoria); origem = noBanco.origem }
  // revisão só do balde (sem categoria)
  if (rev && !rev.categoria && rev.balde && rev.origem !== 'planilha') balde = rev.balde
  const c = { ...base, tipo: 'gasto', categoria, balde, valor: dinheiro(saiu), origem }
  if (rev && rev.deReserva) c.deReserva = true // pago com a reserva: não pesa no saldo do Porquinho

  // 4. dúvidas: só a partir de 01/11/2026 e só se ninguém respondeu antes
  if (emRevisao && !rev && !regra && saiu > 0) {
    const nome = rotulo(l)
    const generica = !l.categoriaPluggy || GENERICAS.test(l.categoriaPluggy)
    if (ehPix(l)) c.duvida = { motivo: 'pix', pergunta: `Pix de ${reais(saiu)} para ${nome}. Que gasto é esse?` }
    else if (generica && noBanco.origem === 'palpite') c.duvida = { motivo: 'categoria', pergunta: `${nome}, ${reais(saiu)}. Que gasto é esse?` }
    else if (saiu >= LIMITE_GRANDE && categoria !== 'Viagem' && categoria !== 'Casa') c.duvida = { motivo: 'grande', pergunta: `${nome}, ${reais(saiu)}. Dia a dia ou Porquinho?` }
  }
  void hoje
  return c
}

// ---------------------------------------------------------------- dinheiro em texto
/** "R$ 1.234,50" (sem centavos se `inteiro`). */
export function reais(v, { inteiro = false } = {}) {
  const n = Math.abs(Number(v) || 0)
  const t = n.toLocaleString('pt-BR', inteiro ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return (Number(v) < 0 ? '−' : '') + 'R$ ' + t
}

// ---------------------------------------------------------------- datas (texto AAAA-MM-DD, sem fuso)
const ms = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))
export const somarDias = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10)
export const diaDaSemana = (d) => new Date(ms(d)).getUTCDay() // 0 = domingo
/** O domingo da semana de `d` (a semana vai de domingo a sábado). */
export const domingoDe = (d) => somarDias(d, -diaDaSemana(d))
export const sabadoDe = (d) => somarDias(domingoDe(d), 6)
export const mesDe = (d) => d.slice(0, 7)

// ---------------------------------------------------------------- reembolsos
/** Candidatos a "gasto que este reembolso cobre": gastos dos 10 dias antes; primeiro o do mesmo nome, depois os que cobrem o valor, do mais recente para o mais antigo (até 6). Devolve itens de `analisar`. */
export function sugerirLigacao(entrada, itens) {
  const e = entrada.l, lado = nomeNorm(ladoDoPix(e))
  const de = somarDias(e.data, -10)
  const cand = itens.filter((x) => x.c.tipo === 'gasto' && x.c.valor > 0 && x.l.data >= de && x.l.data <= e.data)
  const pontos = (x) => (lado && nomeNorm(ladoDoPix(x.l)) === lado ? 100 : 0) + (x.c.valor >= entrada.c.valor ? 20 : 0)
  return cand.map((x) => ({ x, p: pontos(x), d: Math.abs(x.c.valor - entrada.c.valor) }))
    .sort((a, b) => b.p - a.p || b.x.l.data.localeCompare(a.x.l.data) || a.d - b.d)
    .slice(0, 6).map((q) => q.x)
}

/**
 * Estorno e IOF no cartão seguem a compra de origem (categoria e balde), para uma compra cancelada sumir da conta
 * em vez de virar crédito no Dia a dia (caso Localiza, 12/2026: compra, IOF, "IOF de volta", estorno da compra,
 * estorno do IOF e "Ajuste a débito" que toma de volta o IOF devolvido: tudo soma zero).
 *   - "Estorno de compra": a compra do mesmo cartão e mesmo valor, até 30 dias antes.
 *   - "IOF de volta de X": a compra de X no mesmo cartão, até 10 dias antes.
 *   - outros IOF e "Ajuste a débito": o "IOF de volta" de mesmo valor mais perto (7 dias), e dele a compra.
 * O que o JV escolheu (origem 'revisao') nunca muda.
 */
const RE_IOF = /\biof\b/i, RE_ESTORNO_COMPRA = /estorno de compra/i, RE_AJUSTE = /ajuste a d[eé]bito/i, RE_VOLTA = /iof de volta de (.+)/i
function seguirACompra(itens) {
  const desc = (x) => String(x.l.descricao || '')
  const noCartao = itens.filter((x) => x.c.tipo === 'gasto' && ehCartao(x.l))
  const mesmoCartao = (a, b) => (a.l.conta?.id || '') === (b.l.conta?.id || '')
  const diasEntre = (a, b) => (Date.parse(a) - Date.parse(b)) / 864e5
  const compras = noCartao.filter((x) => x.c.valor > 0 && !RE_IOF.test(desc(x)) && !RE_ESTORNO_COMPRA.test(desc(x)) && !RE_AJUSTE.test(desc(x)))
  const compraAntes = (x, janela, serve) => compras
    .filter((c) => mesmoCartao(c, x) && diasEntre(x.l.data, c.l.data) >= 0 && diasEntre(x.l.data, c.l.data) <= janela && serve(c))
    .sort((a, b) => b.l.data.localeCompare(a.l.data))[0] || null
  const compraDe = (volta) => {
    const nome = nomeNorm(desc(volta).match(RE_VOLTA)[1])
    return nome ? compraAntes(volta, 10, (c) => { const n = nomeNorm(c.l.descricao); return !!n && (n.startsWith(nome) || nome.startsWith(n)) }) : null
  }
  const voltas = noCartao.filter((x) => RE_VOLTA.test(desc(x)))
  for (const x of noCartao) {
    if (x.c.origem === 'revisao') continue
    const d = desc(x)
    let origem = null
    if (RE_ESTORNO_COMPRA.test(d)) origem = compraAntes(x, 30, (c) => Math.abs(c.c.valor - Math.abs(x.c.valor)) < 0.005)
    else if (RE_VOLTA.test(d)) origem = compraDe(x)
    else if (RE_IOF.test(d) || RE_AJUSTE.test(d)) {
      const volta = voltas
        .filter((v) => v !== x && mesmoCartao(v, x) && Math.abs(Math.abs(v.c.valor) - Math.abs(x.c.valor)) < 0.005 && Math.abs(diasEntre(x.l.data, v.l.data)) <= 7)
        .sort((a, b) => Math.abs(diasEntre(x.l.data, a.l.data)) - Math.abs(diasEntre(x.l.data, b.l.data)))[0]
      if (volta) origem = compraDe(volta)
    }
    if (origem && origem.c.categoria) x.c = { ...x.c, categoria: origem.c.categoria, balde: origem.c.balde, duvida: null, origem: 'compra', compraDeOrigem: origem.l.id }
  }
}

/**
 * Classifica tudo e liga os reembolsos. Devolve [{ l, c, abate, liquido, ligadoA, sugestoes, filhos }]
 *   - `liquido` (gastos): valor - reembolsos ligados; conta no mês e na semana do GASTO
 *   - `ligadoA` (entrada 'pessoa'): id do gasto que ela cobre, ou null
 *   - `sugestoes` (entrada 'pessoa' sem ligação): ids dos gastos prováveis, para a pergunta
 */
export function analisar(lancs, { regras = {}, revisoes = {}, hoje = null } = {}) {
  const itens = lancs.map((l) => ({ l, c: classificar(l, { regras, revisoes, hoje }), abate: 0, liquido: 0, ligadoA: null, sugestoes: [], filhos: [] }))
  seguirACompra(itens)
  const porId = new Map(itens.map((x) => [x.l.id, x]))
  for (const x of itens) if (x.c.tipo === 'gasto') x.liquido = x.c.valor
  for (const e of itens) {
    if (e.c.tipo !== 'entrada' || e.c.subtipo !== 'pessoa') continue
    const rev = revisoes[e.l.id]
    let alvo = rev && rev.ligacao ? porId.get(rev.ligacao) : null
    if (alvo && alvo.c.tipo !== 'gasto') alvo = null
    if (!alvo) {
      const sug = sugerirLigacao(e, itens)
      e.sugestoes = sug.map((s) => s.l.id)
      // antes da revisão, só liga sozinho quando é claro (mesmo nome do outro lado e valor que cobre); senão vira a linha "sem gasto ligado"
      const lado = nomeNorm(ladoDoPix(e.l))
      const claro = sug[0] && lado && nomeNorm(ladoDoPix(sug[0].l)) === lado && sug[0].c.valor >= e.c.valor
      if (e.l.data < INICIO_REVISAO && !rev && claro) alvo = sug[0]
    }
    if (alvo) { e.ligadoA = alvo.l.id; alvo.abate = dinheiro(alvo.abate + e.c.valor); alvo.filhos.push(e.l.id); alvo.liquido = dinheiro(alvo.c.valor - alvo.abate) }
  }
  return itens
}

/** A fila de perguntas, da mais nova para a mais antiga. */
export const filaDeRevisao = (itens) => itens.filter((x) => x.c.duvida).sort((a, b) => b.l.data.localeCompare(a.l.data) || String(b.l.id).localeCompare(String(a.l.id)))
export const contarRevisar = (itens) => filaDeRevisao(itens).length

// ---------------------------------------------------------------- somas
const soma = (l, f) => dinheiro(l.reduce((a, x) => a + f(x), 0))

/** A semana (domingo a sábado) que começa em `domingo`: Dia a dia contra a verba, por dia, mais Fixos e Porquinho. */
export function resumoSemana(itens, domingo, { verba = VERBA_SEMANA } = {}) {
  const sabado = somarDias(domingo, 6)
  const gastos = itens.filter((x) => x.c.tipo === 'gasto' && x.l.data >= domingo && x.l.data <= sabado)
  const dias = Array.from({ length: 7 }, (_, i) => {
    const data = somarDias(domingo, i)
    return { data, valor: soma(gastos.filter((x) => x.l.data === data && x.c.balde === 'Dia a dia'), (x) => x.liquido) }
  })
  const diaADia = soma(dias, (d) => d.valor)
  return {
    domingo, sabado, verba, diaADia, sobra: dinheiro(verba - diaADia), estourou: diaADia > verba, dias,
    fixos: soma(gastos.filter((x) => x.c.balde === 'Fixos'), (x) => x.liquido),
    porquinho: soma(gastos.filter((x) => x.c.balde === 'Porquinho'), (x) => x.liquido),
    itens: gastos.slice().sort((a, b) => b.l.data.localeCompare(a.l.data) || String(b.l.id).localeCompare(String(a.l.id))),
  }
}

/**
 * Saldo do Porquinho (pedido do JV, 13/12/2026): começa em `inicio` (domingo de 15/11/2026). Cada semana FECHADA soma o
 * que sobrou da verba do Dia a dia (ou desconta o que estourou); cada compra do Porquinho desconta. Fora da conta: Viagem
 * (sai da caixinha de Viagens) e o que foi pago com a reserva (`deReserva`). A semana em andamento desconta as compras,
 * mas a sobra dela só entra quando ela fecha (no domingo seguinte).
 * Devolve { saldo, inicio, semanas: [{ domingo, sobra, compras, saldo, fechada, itens }] } (semanas da mais antiga à atual).
 */
export const contaNoPorquinho = (x) => x.c.tipo === 'gasto' && x.c.balde === 'Porquinho' && x.c.categoria !== 'Viagem' && !x.c.deReserva
export function saldoPorquinho(itens, hoje, { verba = VERBA_SEMANA, inicio = INICIO_PORQUINHO } = {}) {
  const atual = domingoDe(hoje), primeiro = domingoDe(inicio)
  const semanas = []
  let saldo = 0
  for (let dom = primeiro; dom <= atual; dom = somarDias(dom, 7)) {
    const r = resumoSemana(itens, dom, { verba })
    const doPorquinho = r.itens.filter(contaNoPorquinho)
    const compras = soma(doPorquinho, (x) => x.liquido)
    const fechada = dom < atual
    const sobra = fechada ? r.sobra : 0
    saldo = dinheiro(saldo + sobra - compras)
    semanas.push({ domingo: dom, sobra, compras, saldo, fechada, itens: doPorquinho })
  }
  return { saldo, inicio: primeiro, semanas }
}

/**
 * Matriz mês x categoria (líquida) + totais por balde + entradas. Reembolsos sem gasto ligado entram como uma linha negativa
 * (`SEM_LIGACAO`) no mês da própria entrada. `media`: média por categoria dos meses completos (antes do mês de `hoje`).
 * `sobrou` = salário + outras entradas - gasto líquido (os reembolsos já estão dentro do gasto líquido).
 */
export function resumoMeses(itens, { hoje = null } = {}) {
  const mesAtual = hoje ? mesDe(hoje) : null
  const meses = new Map()
  const mes = (m) => {
    if (!meses.has(m)) meses.set(m, { mes: m, categorias: {}, baldes: { Fixos: 0, 'Dia a dia': 0, Porquinho: 0 }, gasto: 0, entradas: { salario: 0, pai: 0, ir: 0, estorno: 0, outro: 0 }, reembolsos: 0, semLigacao: 0 })
    return meses.get(m)
  }
  for (const x of itens) {
    const m = mes(mesDe(x.l.data))
    if (x.c.tipo === 'gasto') {
      m.categorias[x.c.categoria] = dinheiro((m.categorias[x.c.categoria] || 0) + x.liquido)
      m.baldes[x.c.balde] = dinheiro(m.baldes[x.c.balde] + x.liquido)
      m.gasto = dinheiro(m.gasto + x.liquido)
    } else if (x.c.tipo === 'entrada') {
      if (x.c.subtipo === 'pessoa') {
        m.reembolsos = dinheiro(m.reembolsos + x.c.valor)
        if (!x.ligadoA) { m.semLigacao = dinheiro(m.semLigacao + x.c.valor); m.categorias[SEM_LIGACAO] = dinheiro((m.categorias[SEM_LIGACAO] || 0) - x.c.valor); m.gasto = dinheiro(m.gasto - x.c.valor) }
      } else m.entradas[x.c.subtipo] = dinheiro((m.entradas[x.c.subtipo] || 0) + x.c.valor)
    }
  }
  const lista = [...meses.values()].sort((a, b) => a.mes.localeCompare(b.mes))
  for (const m of lista) { m.entrou = dinheiro(m.entradas.salario + m.entradas.pai + m.entradas.ir + m.entradas.estorno + m.entradas.outro); m.sobrou = dinheiro(m.entrou - m.gasto) }
  const completos = lista.filter((m) => !mesAtual || m.mes < mesAtual)
  const todasCats = [...new Set([...CATEGORIAS, ...lista.flatMap((m) => Object.keys(m.categorias))])]
  const categorias = todasCats.filter((c) => c !== SEM_LIGACAO || lista.some((m) => m.categorias[SEM_LIGACAO]))
  const media = {}
  for (const c of categorias) media[c] = completos.length ? dinheiro(completos.reduce((a, m) => a + (m.categorias[c] || 0), 0) / completos.length) : 0
  return { meses: lista, categorias, media, completos: completos.length }
}

/** "+32% que a média" / "12% abaixo da média" / "" (sem média para comparar). */
export function contraMedia(valor, media) {
  if (!(media > 0) || !(valor > 0)) return ''
  const p = Math.round((valor / media - 1) * 100)
  return p === 0 ? 'na média' : p > 0 ? `+${p}% que a média` : `${-p}% abaixo da média`
}

// ---------------------------------------------------------------- respostas do JV (viram revisão e regra)
/**
 * O que gravar quando o JV responde um cartão (ou edita um lançamento). Devolve { revisao: {id, valor}, regra: {id, valor} | null }.
 * `usarSempre` cria a regra pela chave (Pix: nome; cartão: comerciante). `valor.mudou` = agora (vale o mais novo).
 */
export function respostaDoJV(l, { categoria, balde, nota, ligacao, naoReembolso, fora, usarSempre = false }, agora) {
  const rev = { origem: 'jv', mudou: agora }
  if (categoria) rev.categoria = categoria
  if (balde) rev.balde = balde
  if (nota) rev.nota = String(nota).slice(0, 200)
  if (ligacao) rev.ligacao = ligacao
  if (naoReembolso) rev.naoReembolso = true
  if (typeof fora === 'boolean') rev.fora = fora
  const chave = chaveDe(l)
  const regra = usarSempre && categoria ? { id: idRegra(chave), valor: { categoria, balde: balde || baldePadrao(categoria, l), nome: rotulo(l), mudou: agora } } : null
  return { revisao: { id: idRevisao(l.id), valor: rev }, regra }
}
