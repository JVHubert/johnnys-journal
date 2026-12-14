// Finanças no celular (2.99.0): os lançamentos do banco chegam sozinhos, o app sugere a categoria e pergunta só o que tem dúvida.
// Carregado sob demanda (novo.js -> import('./financas.js')). Telas: Semana (o anel dos R$ 500), Revisar (um cartão por vez), Meses (o macro),
// folha de edição e o cartão da Início. A lógica está em financas-nucleo.mjs e financas-sync.mjs (cópias iguais às do PC); aqui só a tela.
// Guarda local: IndexedDB "jj-financas" (cada lançamento aberto fica cifrado com a chave dos dados de armazem.js).
import { esc as e } from './tiptap-html.mjs'
import * as A from './armazem.js'
import { criarFinancas, criarArmazemIDB } from './financas-sync.mjs'
import * as N from './financas-nucleo.mjs'
import { hojeTexto } from './datas.js'

const MES3 = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const MES_NOME = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const DIA3 = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const FLAG = 'jj-fin'
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild }
const reduz = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const lerFlag = () => { try { return localStorage.getItem(FLAG) === '1' } catch { return false } }
const gravarFlag = () => { try { localStorage.setItem(FLAG, '1') } catch { /* sem armazenamento */ } }
const hoje = () => hojeTexto()
const dataCurta = (d) => `${Number(d.slice(8, 10))} ${MES3[Number(d.slice(5, 7)) - 1]}`
const diaLongo = (d) => `${DIA3[N.diaDaSemana(d)]} ${Number(d.slice(8, 10))}`
const reaisInt = (v) => N.reais(v, { inteiro: true })

const F = {
  ctx: null, api: null, abrindo: null, caixa: null, sincronizando: false, ultimoAviso: '',
  V: { tela: 'semana', domingo: null, mes: null, catAberta: null, adiados: new Set(), respondidos: 0, vistoRevisao: false },
}

// ---------------------------------------------------------------- dados
async function garantirApi() {
  if (F.api) return F.api
  if (F.abrindo) return F.abrindo
  F.abrindo = (async () => {
    const chave = await A.lerChave()
    if (!chave) return null
    const api = criarFinancas({ nuvem: (rota, corpo, metodo) => F.ctx.nuvem(rota, corpo, metodo), chave, armazem: criarArmazemIDB('jj-financas') })
    await api.carregar()
    F.api = api
    return api
  })().finally(() => { F.abrindo = null })
  return F.abrindo
}
const analise = () => F.api.analise(hoje())
const ajustes = () => F.api.dados().ajustes

async function trocar({ forcar = false, agora = false } = {}) {
  if (!F.api || F.sincronizando) return null
  F.sincronizando = true
  pintarRodape()
  try {
    const r = agora ? await F.api.atualizarAgora() : await F.api.sincronizar()
    if (r.ok) gravarFlag()
    F.ultimoAviso = r.ok ? (r.pedido?.status === 429 ? 'A nuvem deixa buscar no banco só de 10 em 10 minutos. Já trouxe o que tinha.' : '') : r.offline ? 'Sem internet agora. Mostrando o que está guardado aqui.' : r.erro || ''
    return r
  } finally { F.sincronizando = false; repintar(); pintarCartao() }
}

// ---------------------------------------------------------------- pedaços de desenho
const NOMES_CAT_CURTO = { 'Saúde e terapia': 'Saúde', 'Cuidados pessoais': 'Cuidados', 'Rolês e lazer': 'Rolês' }
const curtoCat = (c) => NOMES_CAT_CURTO[c] || c

/** O anel: `frac` = quanto resta (0 a 1). */
function anelSvg(frac, { grande = true, estourou = false, id = 'a' } = {}) {
  const R = 92, C = 2 * Math.PI * R
  // estourou: o anel fica inteiro, em coral (um ponto só pareceria erro de desenho)
  const resta = estourou ? 1 : Math.max(0, Math.min(1, frac))
  return `<svg class="fin-anel-svg${estourou ? ' estourou' : ''}" viewBox="0 0 220 220" aria-hidden="true">
    <defs><filter id="fin-brilho-${id}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${grande ? 5 : 3}"/></filter></defs>
    <circle class="trilho" cx="110" cy="110" r="${R}"/>
    <circle class="luz" cx="110" cy="110" r="${R}" filter="url(#fin-brilho-${id})" style="--c:${C.toFixed(1)};--p:${(resta * C).toFixed(1)}"/>
    <circle class="arco" cx="110" cy="110" r="${R}" style="--c:${C.toFixed(1)};--p:${(resta * C).toFixed(1)}"/>
  </svg>`
}
function contar(el, ate, { ms = 700, formato = reaisInt } = {}) {
  if (!el) return
  if (reduz() || !Number.isFinite(ate)) { el.textContent = formato(ate); return }
  const t0 = performance.now()
  const passo = (t) => {
    const p = Math.min(1, (t - t0) / ms), q = 1 - Math.pow(1 - p, 3)
    el.textContent = formato(ate * q)
    if (p < 1 && el.isConnected) requestAnimationFrame(passo)
  }
  requestAnimationFrame(passo)
}
const segmento = (atual, itens) => `<div class="fin-seg" role="tablist" aria-label="Seções das finanças">${itens.map(([id, nome, n]) => `<button type="button" role="tab" data-a="tela" data-t="${id}" aria-selected="${atual === id}">${nome}${n ? `<em>${n}</em>` : ''}</button>`).join('')}</div>`

// ---------------------------------------------------------------- tela: sem a chave dos dados
function desenharSemChave(caixa) {
  caixa.innerHTML = `<div class="fin-convite"><div class="fin-convite-anel">${anelSvg(0.72, { id: 'c' })}</div>
    <h2>Seus gastos chegam sozinhos do banco</h2>
    <p>Para ver as finanças, abra os dados do PC com a sua senha. Os lançamentos ficam cifrados: só este aparelho e o PC abrem.</p>
    <button type="button" class="botao menta grande" data-a="abrir-dados">Abrir os dados</button></div>`
  caixa.querySelector('[data-a="abrir-dados"]').onclick = () => F.ctx.abrirDesbloqueio()
}

// ---------------------------------------------------------------- tela: Semana
const nomeDaSemana = (dom) => {
  const sab = N.somarDias(dom, 6)
  const mesmo = dom.slice(5, 7) === sab.slice(5, 7)
  return mesmo ? `${Number(dom.slice(8, 10))} a ${Number(sab.slice(8, 10))} ${MES3[Number(dom.slice(5, 7)) - 1]}` : `${dataCurta(dom)} a ${dataCurta(sab)}`
}
function linhaLancamento(x) {
  const d = x.c.duvida ? '<i class="fin-ponto" title="Precisa de revisão"></i>' : ''
  const abatido = x.abate > 0 ? `<small class="fin-abate">−${N.reais(x.abate).replace('R$ ', 'R$ ')} de reembolso</small>` : ''
  const parc = x.c.parcela ? ` · ${x.c.parcela.n}/${x.c.parcela.total}` : ''
  return `<button type="button" class="fin-lin" data-a="editar" data-id="${e(x.l.id)}">
    <span class="fin-lin-t"><b>${d}${e(N.rotulo(x.l))}</b><small>${e(diaLongo(x.l.data))} · ${e(curtoCat(x.c.categoria))}${parc}${x.c.balde !== 'Dia a dia' ? ' · ' + e(x.c.balde) : ''}</small></span>
    <span class="fin-val">${N.reais(x.liquido)}${abatido}</span></button>`
}
// Os gastos da semana agrupados por balde, cada um com a sua cor (pedido do JV, 13/12): só o Dia a dia conta na verba.
const CLASSE_BALDE = { 'Dia a dia': 'b-dia', Fixos: 'b-fix', Porquinho: 'b-porq' }
const NOTA_BALDE = { 'Dia a dia': 'conta na verba da semana', Fixos: 'mensalidades, fora da verba', Porquinho: 'compras grandes, saem do Porquinho' }
function gruposDaSemana(lista) {
  return ['Dia a dia', 'Fixos', 'Porquinho'].map((b) => {
    const doBalde = lista.filter((x) => x.c.balde === b)
    if (!doBalde.length) return ''
    const total = doBalde.reduce((a, x) => a + x.liquido, 0)
    const linhas = doBalde.map((x) => {
      const extra = b !== 'Porquinho' ? '' : x.c.categoria === 'Viagem' ? '<small class="fin-tag">sai da caixinha de Viagens</small>' : x.c.deReserva ? '<small class="fin-tag">pago com a reserva</small>' : ''
      return linhaLancamento(x).replace('class="fin-lin"', `class="fin-lin ${CLASSE_BALDE[b]}"`).replace('</small></span>\n    <span class="fin-val">', `</small>${extra}</span>\n    <span class="fin-val">`)
    }).join('')
    return `<div class="fin-grupo ${CLASSE_BALDE[b]}"><h4><i aria-hidden="true"></i><b>${b}</b><small>${NOTA_BALDE[b]}</small><span class="fin-val">${N.reais(total)}</span></h4>${linhas}</div>`
  }).join('')
}
// O saldo do Porquinho: a sobra de cada semana quita as compras grandes; o que passa disso é dinheiro livre.
function cartaoPorquinho(itens, dom, eAtual) {
  const ps = N.saldoPorquinho(itens, hoje(), { verba: ajustes().verba })
  const sem = ps.semanas.find((w) => w.domingo === dom)
  if (!sem) return ''
  const v = sem.saldo, neg = v < 0
  const frase = neg ? `Faltam ${reaisInt(-v)} de sobras para quitar as compras grandes` : v > 0 ? 'Livre para gastar como quiser' : 'Tudo quitado, nada sobrando'
  const quando = eAtual ? 'A sobra desta semana entra no domingo.' : `Saldo no fim da semana de ${nomeDaSemana(dom)}.`
  const hist = ps.semanas.filter((w) => w.domingo <= dom).slice(-6).reverse().map((w) => `<li><span>${nomeDaSemana(w.domingo)}</span><span>${w.fechada ? (w.sobra >= 0 ? '+' : '−') + reaisInt(Math.abs(w.sobra)).replace('R$ ', 'R$ ') + ' da semana' : 'em andamento'}${w.compras ? ` · −${reaisInt(w.compras).replace('R$ ', 'R$ ')} em compras` : ''}</span><b class="${w.saldo < 0 ? 'neg' : ''}">${reaisInt(w.saldo)}</b></li>`).join('')
  return `<details class="fin-porq${neg ? ' neg' : ''}"><summary><span class="fin-porq-t"><small>Porquinho</small><b class="fin-grande">${neg ? '−' : ''}${reaisInt(Math.abs(v))}</b><small>${frase}</small></span><small class="fin-porq-q">${quando} Toque para ver semana a semana.</small></summary>
    <ul class="fin-porq-hist">${hist}</ul><p class="fin-fonte">Começou em ${dataCurta(ps.inicio)}. Viagens saem da caixinha de Viagens e não entram aqui.</p></details>`
}
function htmlSemana() {
  const dom = F.V.domingo, itens = analise()
  const s = N.resumoSemana(itens, dom, { verba: ajustes().verba })
  const hj = hoje(), eAtual = dom === N.domingoDe(hj)
  const revisar = N.contarRevisar(itens)
  const frac = s.verba > 0 ? s.sobra / s.verba : 0
  const maxDia = Math.max(60, ...s.dias.map((d) => d.valor))
  const titulo = s.estourou ? `Passou ${reaisInt(-s.sobra)} da verba${eAtual ? ' desta semana' : ' dessa semana'}` : eAtual ? `Ainda dá para gastar ${reaisInt(s.sobra)} esta semana` : `Sobraram ${reaisInt(s.sobra)} da verba dessa semana`
  const dias = s.dias.map((d) => {
    const futuro = d.data > hj, ehHoje = d.data === hj
    return `<div class="fin-dia${futuro ? ' futuro' : ''}${ehHoje ? ' hoje' : ''}"><span class="fin-barra"><i style="--h:${(d.valor / maxDia).toFixed(3)}"></i></span><b>${d.valor > 0 ? reaisInt(d.valor).replace('R$ ', '') : '·'}</b><small>${DIA3[N.diaDaSemana(d.data)]}</small></div>`
  }).join('')
  const linhas = s.itens.length ? gruposDaSemana(s.itens) : '<p class="vazio">Nenhum gasto nessa semana ainda.</p>'
  const porq = cartaoPorquinho(itens, dom, eAtual)
  return `<section class="fin-semana">
    <div class="fin-sem-nav"><button type="button" class="icone-b" data-a="sem" data-d="-7" aria-label="Semana anterior"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5-7 7 7 7"/></svg></button>
      <div><b>${nomeDaSemana(dom)}</b><small>${eAtual ? 'esta semana · domingo a sábado' : 'domingo a sábado'}</small></div>
      <button type="button" class="icone-b" data-a="sem" data-d="7" aria-label="Próxima semana" ${eAtual ? 'disabled' : ''}><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 5 7 7-7 7"/></svg></button></div>
    <h2 class="fin-manchete">${e(titulo)}</h2>
    <div class="fin-anel" role="img" aria-label="${e(titulo)}">${anelSvg(frac, { estourou: s.estourou, id: 's' })}
      <div class="fin-anel-texto"><small>${s.estourou ? 'acima da verba' : 'sobram'}</small><b class="fin-grande" data-ate="${s.sobra}">${reaisInt(s.sobra)}</b><small>de ${reaisInt(s.verba)} no dia a dia</small></div></div>
    <div class="fin-dias" aria-label="Gasto do dia a dia por dia">${dias}</div>
    ${porq}
    ${revisar ? `<button type="button" class="botao menta grande fin-revisar-btn" data-a="tela" data-t="revisar">${revisar} para revisar</button>` : ''}
    <h3 class="fin-sub">Tudo o que saiu na semana</h3>
    <div class="fin-lista">${linhas}</div>
  </section>`
}

// ---------------------------------------------------------------- tela: Revisar
function filaAtual() {
  const f = N.filaDeRevisao(analise())
  return [...f.filter((x) => !F.V.adiados.has(x.l.id)), ...f.filter((x) => F.V.adiados.has(x.l.id))]
}
function htmlRevisar() {
  const fila = filaAtual()
  if (!fila.length) {
    return `<section class="fin-tudo"><div class="fin-tudo-anel">${anelSvg(1, { id: 'ok' })}<svg class="fin-check" viewBox="0 0 48 48" aria-hidden="true"><path d="m13 25 8 8 15-17"/></svg></div>
      <h2>Tudo revisado</h2><p>${F.V.respondidos ? `Você respondeu ${F.V.respondidos} ${F.V.respondidos === 1 ? 'dúvida' : 'dúvidas'} agora.` : 'Nenhuma dúvida pendente.'} Os próximos gastos que o banco mandar e precisarem de você aparecem aqui.</p>
      <button type="button" class="botao contorno" data-a="tela" data-t="semana">Ver a semana</button></section>`
  }
  const x = fila[0], l = x.l, c = x.c
  const total = fila.length + F.V.respondidos
  const ehReembolso = c.duvida.motivo === 'reembolso'
  const eh = F.V.card || (F.V.card = { id: null })
  if (eh.id !== l.id) { Object.assign(eh, { id: l.id, categoria: c.categoria, balde: c.balde, manual: false, usar: !ehReembolso, ligar: ehReembolso ? (x.sugestoes[0] || null) : null }) }
  const chips = N.CATEGORIAS.map((cat) => `<button type="button" class="fin-chip${eh.categoria === cat ? ' on' : ''}${c.categoria === cat && !ehReembolso ? ' sug' : ''}" data-a="cat" data-c="${e(cat)}" aria-pressed="${eh.categoria === cat}">${e(cat)}</button>`).join('')
  const baldes = N.BALDES.map((b) => `<button type="button" class="fin-bal${eh.balde === b ? ' on' : ''}" data-a="balde" data-b="${e(b)}" aria-pressed="${eh.balde === b}">${b}</button>`).join('')
  let corpo
  if (ehReembolso) {
    const por = new Map(analise().map((q) => [q.l.id, q]))
    const cand = x.sugestoes.map((id) => por.get(id)).filter(Boolean)
    corpo = `<p class="fin-pergunta">${e(c.duvida.pergunta)}</p>
      <div class="fin-cands" role="radiogroup" aria-label="Gastos prováveis">${cand.map((q) => `<button type="button" class="fin-cand${eh.ligar === q.l.id ? ' on' : ''}" role="radio" aria-checked="${eh.ligar === q.l.id}" data-a="ligar" data-id="${e(q.l.id)}"><span><b>${e(N.rotulo(q.l))}</b><small>${e(diaLongo(q.l.data))} · ${e(curtoCat(q.c.categoria))}</small></span><span class="fin-val">${N.reais(q.c.valor)}</span></button>`).join('')}
        <button type="button" class="fin-cand${eh.ligar === 'nenhum' ? ' on' : ''}" role="radio" aria-checked="${eh.ligar === 'nenhum'}" data-a="ligar" data-id="nenhum"><span><b>Não é reembolso</b><small>É dinheiro que entrou por outro motivo</small></span></button></div>`
  } else {
    corpo = `<p class="fin-pergunta">${e(c.duvida.pergunta)}</p>
      <div class="fin-chips" role="group" aria-label="Categoria">${chips}</div>
      <div class="fin-baldes-sel" role="group" aria-label="Balde">${baldes}</div>
      <label class="fin-usar"><input type="checkbox" data-a="usar" ${eh.usar ? 'checked' : ''}><span>Usar sempre para <b>${e(N.rotulo(l))}</b></span></label>`
  }
  const rotuloBotao = ehReembolso ? (eh.ligar === 'nenhum' ? 'Não é reembolso' : eh.ligar ? 'Ligar a este gasto' : 'Escolha o gasto') : `Confirmar ${eh.categoria} · ${eh.balde}`
  const bloqueado = ehReembolso && !eh.ligar
  return `<section class="fin-revisar">
    <div class="fin-prog"><span>${F.V.respondidos + 1} de ${total}</span><i><b style="width:${Math.round((F.V.respondidos / total) * 100)}%"></b></i></div>
    <article class="fin-cartao${F.V.entrando ? ' entra' : ''}" data-id="${e(l.id)}">
      <header><b class="fin-grande">${N.reais(c.tipo === 'entrada' ? c.valor : c.valor)}</b><span>${e(N.rotulo(l))}</span><small>${e(diaLongo(l.data))} · ${e(l.conta?.banco || '')}${c.tipo === 'entrada' ? ' · entrou' : ''}${c.parcela ? ` · parcela ${c.parcela.n}/${c.parcela.total}` : ''}</small></header>
      ${corpo}
      <button type="button" class="botao menta grande" data-a="confirmar" ${bloqueado ? 'disabled' : ''}>${e(rotuloBotao)}</button>
      <button type="button" class="link fin-pular" data-a="pular">Responder depois</button>
    </article></section>`
}
async function confirmarCartao() {
  const fila = filaAtual(); if (!fila.length) return
  const x = fila[0], eh = F.V.card, agora = Date.now()
  if (x.c.duvida.motivo === 'reembolso') {
    if (eh.ligar === 'nenhum') await F.api.aplicarResposta(N.respostaDoJV(x.l, { naoReembolso: true }, agora))
    else await F.api.aplicarResposta(N.respostaDoJV(x.l, { ligacao: eh.ligar }, agora))
  } else await F.api.aplicarResposta(N.respostaDoJV(x.l, { categoria: eh.categoria, balde: eh.balde, usarSempre: eh.usar }, agora))
  F.V.respondidos++
  F.V.card = null
  try { navigator.vibrate?.(18) } catch { /* sem vibração */ }
  const cartao = F.caixa.querySelector('.fin-cartao')
  if (cartao && !reduz()) { cartao.classList.add('sai'); await new Promise((r) => setTimeout(r, 260)) }
  F.V.entrando = true
  repintar()
  F.V.entrando = false
  trocar() // sobe a resposta (e traz o que houver)
}

// ---------------------------------------------------------------- tela: Meses
function htmlMeses() {
  const itens = analise()
  const r = N.resumoMeses(itens, { hoje: hoje() })
  if (!r.meses.length) return '<p class="vazio">Ainda não há lançamentos. Toque em "Atualizar agora" lá embaixo.</p>'
  if (!F.V.mes || !r.meses.some((m) => m.mes === F.V.mes)) F.V.mes = r.meses[r.meses.length - 1].mes
  const m = r.meses.find((q) => q.mes === F.V.mes)
  const chips = r.meses.map((q) => `<button type="button" class="fin-mes${q.mes === F.V.mes ? ' on' : ''}" data-a="mes" data-m="${q.mes}" aria-pressed="${q.mes === F.V.mes}">${MES3[Number(q.mes.slice(5)) - 1]}</button>`).join('')
  const cats = Object.entries(m.categorias).filter(([, v]) => v !== 0).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
  const maxV = Math.max(1, ...cats.map(([, v]) => Math.abs(v)))
  const parcial = m.mes === hoje().slice(0, 7)
  const barras = cats.map(([cat, v]) => {
    const media = r.media[cat] || 0
    const acima = !parcial && media > 0 && v > media * 1.25
    const cmp = parcial ? '' : N.contraMedia(v, media)
    const aberta = F.V.catAberta === cat
    return `<div class="fin-cat${aberta ? ' aberta' : ''}"><button type="button" class="fin-cat-b${acima ? ' acima' : ''}" data-a="cat-mes" data-c="${e(cat)}" aria-expanded="${aberta}">
        <span class="fin-cat-barra"><i style="--w:${(Math.abs(v) / maxV).toFixed(3)}"></i></span>
        <span class="fin-cat-t"><b>${e(cat)}</b>${cmp ? `<small>${e(cmp)}</small>` : ''}</span><span class="fin-val">${N.reais(v)}</span></button>
      ${aberta ? `<div class="fin-cat-lista">${itens.filter((x) => x.c.tipo === 'gasto' && x.l.data.slice(0, 7) === m.mes && x.c.categoria === cat).sort((a, b) => b.l.data.localeCompare(a.l.data)).map(linhaLancamento).join('') || (cat === N.SEM_LIGACAO ? itens.filter((x) => x.c.tipo === 'entrada' && x.c.subtipo === 'pessoa' && !x.ligadoA && x.l.data.slice(0, 7) === m.mes).map((x) => `<button type="button" class="fin-lin" data-a="editar" data-id="${e(x.l.id)}"><span class="fin-lin-t"><b>${e(N.rotulo(x.l))}</b><small>${e(diaLongo(x.l.data))} · reembolso sem gasto ligado</small></span><span class="fin-val">−${N.reais(x.c.valor)}</span></button>`).join('') : '')}</div>` : ''}</div>`
  }).join('')
  const titulo = m.sobrou >= 0 ? `Em ${MES_NOME[Number(m.mes.slice(5)) - 1]} sobraram ${reaisInt(m.sobrou)}` : `Em ${MES_NOME[Number(m.mes.slice(5)) - 1]} faltaram ${reaisInt(-m.sobrou)}`
  return `<section class="fin-meses"><div class="faixa-rola fin-meses-chips" role="group" aria-label="Mês">${chips}</div>
    <h2 class="fin-manchete">${e(titulo)}${parcial ? ' <small>(mês em andamento)</small>' : ''}</h2>
    <div class="fin-totais"><div><small>gastou</small><b>${reaisInt(m.gasto)}</b></div><div><small>entrou</small><b>${reaisInt(m.entrou)}</b></div><div class="${m.sobrou >= 0 ? 'bom' : 'ruim'}"><small>sobrou</small><b>${reaisInt(m.sobrou)}</b></div></div>
    <p class="fin-baldes"><span>Fixos <b>${reaisInt(m.baldes.Fixos)}</b></span><span>Dia a dia <b>${reaisInt(m.baldes['Dia a dia'])}</b></span><span>Porquinho <b>${reaisInt(m.baldes.Porquinho)}</b></span></p>
    <h3 class="fin-sub">Para onde foi o dinheiro</h3>
    <div class="fin-cats">${barras || '<p class="vazio">Sem gastos neste mês.</p>'}</div>
    ${r.completos ? `<p class="fin-fonte">Comparação com a média dos ${r.completos} meses completos. Fonte: lançamentos do banco (Open Finance, via Meu Pluggy).</p>` : ''}</section>`
}

// ---------------------------------------------------------------- rodapé: bancos e "Atualizar agora"
function htmlRodape() {
  const est = F.api.estado()
  const en = est.estadoNuvem
  const bancos = (en?.bancos || []).map((b) => {
    const ruim = ['LOGIN_ERROR', 'OUTDATED', 'WAITING_USER_INPUT', 'USER_INPUT_TIMEOUT', 'ERROR', 'CONSENT_EXPIRED'].includes(b.status)
    return `<li class="${ruim ? 'ruim' : ''}"><b>${e(b.nome)}</b><span>${ruim ? 'precisa reconectar no Meu Pluggy' : b.dadosDe ? 'dados de ' + e(quando(b.dadosDe)) : 'sem data'}</span></li>`
  }).join('')
  const avisos = []
  if (en && !en.configurado) avisos.push('A busca no banco ainda não foi ligada na nuvem. No PC, rode <b>ligar-pluggy-na-nuvem.cmd</b>.')
  else if (en && en.ok === false) avisos.push(`A busca no banco está falhando: ${e(en.erro || 'erro')}.`)
  if (en?.emAndamento) avisos.push(`Trazendo os lançamentos do banco… faltam ${en.restantes || 'alguns'}.`)
  if (F.ultimoAviso) avisos.push(e(F.ultimoAviso))
  if (est.ilegiveis) avisos.push(`${est.ilegiveis} ${est.ilegiveis === 1 ? 'lançamento não abriu' : 'lançamentos não abriram'} com a chave deste aparelho.`)
  const ultima = est.meta.ultima ? `Atualizado ${haQuanto(est.meta.ultima)}` : 'Ainda não atualizou'
  return `<footer class="fin-rodape">${avisos.map((a) => `<p class="fin-aviso">${a}</p>`).join('')}
    <ul class="fin-bancos">${bancos}</ul>
    <div class="fin-rodape-linha"><small>${ultima}${est.pendentes ? ` · ${est.pendentes} ${est.pendentes === 1 ? 'resposta' : 'respostas'} para subir` : ''}</small>
      <button type="button" class="botao contorno pequeno fin-atualizar${F.sincronizando ? ' girando' : ''}" data-a="atualizar" ${F.sincronizando ? 'disabled' : ''}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.5-4M4 5v4h4M4 13a8 8 0 0 0 14.5 4M20 19v-4h-4"/></svg>${F.sincronizando ? 'Buscando…' : 'Atualizar agora'}</button></div></footer>`
}
const haQuanto = (ms) => { const s = Math.max(0, (Date.now() - ms) / 1000); return s < 60 ? 'agora' : s < 3600 ? `há ${Math.floor(s / 60)} min` : s < 86400 ? `há ${Math.floor(s / 3600)} h` : `há ${Math.floor(s / 86400)} dias` }
function quando(iso) { const t = Date.parse(iso); if (!t) return ''; const d = new Date(t), h0 = hoje(), k = d.toISOString().slice(0, 10); const hh = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; return k === h0 ? `hoje ${hh}` : k === N.somarDias(h0, -1) ? `ontem ${hh}` : `${dataCurta(k)}` }

// ---------------------------------------------------------------- folha de edição
function abrirEdicao(id) {
  const x = analise().find((q) => q.l.id === id); if (!x) return
  const l = x.l, c = x.c
  const rev = F.api.dados().revisoes[l.id], regra = F.api.dados().regras[c.chave]
  const origem = c.tipo !== 'gasto' ? '' : { revisao: 'Você escolheu', regra: `Regra: sempre ${c.categoria} para ${N.rotulo(l)}`, planilha: 'Veio da sua planilha', banco: 'Sugestão do banco', palpite: 'Palpite pelo nome', compra: 'Segue a compra de origem' }[c.origem]
  const eh = { categoria: c.categoria, balde: c.balde, manual: false, usar: !!regra && regra.categoria === c.categoria, nota: rev?.nota || '', ligar: x.ligadoA || null, fora: c.tipo === 'fora' }
  const ehPessoa = c.tipo === 'entrada' && c.subtipo === 'pessoa'
  const caixa = h(`<div class="fin-folha"><header><b class="fin-grande">${N.reais(c.valor)}</b><span>${e(N.rotulo(l))}</span><small>${e(dataCurta(l.data))} · ${e(l.conta?.banco || '')} · ${e(l.conta?.nome || '')}${c.tipo === 'fora' ? ' · não entra nas contas' : c.tipo === 'entrada' ? ' · entrou' : ''}</small></header><div class="fin-f-corpo"></div></div>`)
  const corpo = caixa.querySelector('.fin-f-corpo')
  const desenhar = () => {
    const por = new Map(analise().map((q) => [q.l.id, q]))
    const sug = ehPessoa ? [...new Set([...(x.ligadoA ? [x.ligadoA] : []), ...x.sugestoes])].map((i) => por.get(i)).filter(Boolean) : []
    corpo.innerHTML = c.tipo === 'gasto' ? `
      ${origem ? `<p class="fin-origem">${e(origem)}</p>` : ''}
      <div class="fin-chips" role="group" aria-label="Categoria">${N.CATEGORIAS.map((cat) => `<button type="button" class="fin-chip${eh.categoria === cat ? ' on' : ''}" data-c="${e(cat)}" aria-pressed="${eh.categoria === cat}">${e(cat)}</button>`).join('')}</div>
      <div class="fin-baldes-sel" role="group" aria-label="Balde">${N.BALDES.map((b) => `<button type="button" class="fin-bal${eh.balde === b ? ' on' : ''}" data-b="${e(b)}" aria-pressed="${eh.balde === b}">${b}</button>`).join('')}</div>
      <label class="fin-usar"><input type="checkbox" data-a="usar" ${eh.usar ? 'checked' : ''}><span>Usar sempre para <b>${e(N.rotulo(l))}</b></span></label>
      <input class="campo fin-nota" data-a="nota" maxlength="200" placeholder="Nota curta (opcional)" value="${e(eh.nota)}" aria-label="Nota">
      ${x.abate ? `<p class="fin-origem">Reembolsos ligados: ${N.reais(x.abate)}. Conta ${N.reais(x.liquido)}.</p>` : ''}
      <button type="button" class="link fin-nao-conta" data-a="fora">Este lançamento não conta nas contas</button>`
    : ehPessoa ? `<p class="fin-origem">Reembolso de amigo: abate do gasto que você escolher, no mês e na semana dele.</p>
      <div class="fin-cands" role="radiogroup">${sug.map((q) => `<button type="button" class="fin-cand${eh.ligar === q.l.id ? ' on' : ''}" role="radio" aria-checked="${eh.ligar === q.l.id}" data-id="${e(q.l.id)}"><span><b>${e(N.rotulo(q.l))}</b><small>${e(diaLongo(q.l.data))} · ${e(curtoCat(q.c.categoria))}</small></span><span class="fin-val">${N.reais(q.c.valor)}</span></button>`).join('')}
        <button type="button" class="fin-cand${eh.ligar === 'nenhum' ? ' on' : ''}" role="radio" aria-checked="${eh.ligar === 'nenhum'}" data-id="nenhum"><span><b>Não é reembolso</b><small>Entrada comum</small></span></button></div>`
    : c.tipo === 'fora' ? `<p class="fin-origem">Este lançamento não entra nas contas (fatura, caixinha, investimento ou Pix para você mesmo).</p><button type="button" class="link fin-nao-conta" data-a="dentro">Contar como gasto mesmo assim</button>`
    : `<p class="fin-origem">Entrada de dinheiro (${e({ salario: 'salário', pai: 'do seu pai', ir: 'restituição do IR', estorno: 'estorno', outro: 'outra entrada' }[c.subtipo] || c.subtipo)}).</p>`
    corpo.insertAdjacentHTML('beforeend', `<button type="button" class="botao menta grande" data-a="salvar">${c.tipo === 'gasto' || ehPessoa ? 'Salvar' : 'Fechar'}</button>`)
  }
  desenhar()
  caixa.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button'); if (!b) return
    if (b.dataset.c) { eh.categoria = b.dataset.c; if (!eh.manual) eh.balde = N.baldePadrao(eh.categoria, l); desenhar(); return }
    if (b.dataset.b) { eh.balde = b.dataset.b; eh.manual = true; desenhar(); return }
    if (b.classList.contains('fin-cand')) { eh.ligar = b.dataset.id; desenhar(); return }
    if (b.dataset.a === 'fora') { await F.api.gravarRevisao(l.id, { fora: true, origem: 'jv', mudou: Date.now() }); F.ctx.fecharCamada(); repintar(); trocar(); return }
    if (b.dataset.a === 'dentro') { await F.api.gravarRevisao(l.id, { fora: false, categoria: 'Outros', balde: 'Dia a dia', origem: 'jv', mudou: Date.now() }); F.ctx.fecharCamada(); repintar(); trocar(); return }
    if (b.dataset.a === 'salvar') {
      const nota = corpo.querySelector('[data-a="nota"]')?.value.trim() || ''
      const usar = corpo.querySelector('[data-a="usar"]')?.checked || false
      if (c.tipo === 'gasto') await F.api.aplicarResposta(N.respostaDoJV(l, { categoria: eh.categoria, balde: eh.balde, nota, usarSempre: usar }, Date.now()))
      else if (ehPessoa && eh.ligar) await F.api.aplicarResposta(N.respostaDoJV(l, eh.ligar === 'nenhum' ? { naoReembolso: true } : { ligacao: eh.ligar }, Date.now()))
      if (c.tipo === 'gasto' && !usar && regra && regra.categoria !== eh.categoria) { /* a regra antiga continua; só some se o JV tirar o "Usar sempre" abaixo */ }
      if (c.tipo === 'gasto' && !usar && regra && corpo.querySelector('[data-a="usar"]') && !corpo.querySelector('[data-a="usar"]').checked && eh.usar) await F.api.apagarRegra(c.chave)
      F.ctx.fecharCamada(); repintar(); trocar()
    }
  })
  F.ctx.abrirFolha(caixa)
}

// ---------------------------------------------------------------- pintar tudo
let primeiraPintura = true
function repintar() { if (F.caixa && F.caixa.isConnected && F.api) pintar() }
function pintar() {
  const caixa = F.caixa
  const revisar = N.contarRevisar(analise())
  const t = F.V.tela
  const emRolagem = window.scrollY
  caixa.innerHTML = `${segmento(t, [['semana', 'Semana'], ['revisar', 'Revisar', revisar], ['meses', 'Meses']])}<div class="fin-vista${F.V.trocou ? ' entra' : ''}" data-vista="${t}">${t === 'semana' ? htmlSemana() : t === 'revisar' ? htmlRevisar() : htmlMeses()}</div>${htmlRodape()}`
  F.V.trocou = false
  ligar(caixa)
  const grande = caixa.querySelector('.fin-anel .fin-grande')
  if (grande && primeiraPintura) { contar(grande, Number(grande.dataset.ate)); primeiraPintura = false }
  caixa.querySelector('.fin-anel')?.classList.add('pronto')
  const mesOn = caixa.querySelector('.fin-mes.on') // o mês escolhido fica à vista na faixa que rola
  if (mesOn) { const p = mesOn.parentElement; p.scrollLeft += mesOn.getBoundingClientRect().left - p.getBoundingClientRect().left - (p.clientWidth - mesOn.offsetWidth) / 2 }
  if (t === 'meses' || t === 'semana') window.scrollTo(0, emRolagem)
}
function pintarRodape() { const r = F.caixa?.querySelector('.fin-rodape'); if (r && F.api) r.outerHTML = htmlRodape(), ligar(F.caixa) }

function ligar(caixa) {
  caixa.querySelectorAll('[data-a="tela"]').forEach((b) => (b.onclick = () => { if (F.V.tela === b.dataset.t) return; F.V.tela = b.dataset.t; F.V.trocou = true; F.V.respondidos = b.dataset.t === 'revisar' ? 0 : F.V.respondidos; if (b.dataset.t === 'revisar') F.V.card = null; repintar(); window.scrollTo({ top: 0 }) }))
  caixa.querySelectorAll('[data-a="sem"]').forEach((b) => (b.onclick = () => { F.V.domingo = N.somarDias(F.V.domingo, Number(b.dataset.d)); F.V.trocou = true; primeiraPintura = true; repintar() }))
  caixa.querySelectorAll('[data-a="editar"]').forEach((b) => (b.onclick = () => abrirEdicao(b.dataset.id)))
  caixa.querySelectorAll('[data-a="mes"]').forEach((b) => (b.onclick = () => { F.V.mes = b.dataset.m; F.V.catAberta = null; repintar() }))
  caixa.querySelectorAll('[data-a="cat-mes"]').forEach((b) => (b.onclick = () => { F.V.catAberta = F.V.catAberta === b.dataset.c ? null : b.dataset.c; repintar() }))
  caixa.querySelector('[data-a="atualizar"]')?.addEventListener('click', () => trocar({ agora: true }))
  caixa.querySelectorAll('.fin-revisar [data-a="cat"]').forEach((b) => (b.onclick = () => { F.V.card.categoria = b.dataset.c; if (!F.V.card.manual) F.V.card.balde = N.baldePadrao(b.dataset.c); repintarCartao() }))
  caixa.querySelectorAll('.fin-revisar [data-a="balde"]').forEach((b) => (b.onclick = () => { F.V.card.balde = b.dataset.b; F.V.card.manual = true; repintarCartao() }))
  caixa.querySelectorAll('.fin-revisar [data-a="ligar"]').forEach((b) => (b.onclick = () => { F.V.card.ligar = b.dataset.id; repintarCartao() }))
  caixa.querySelector('.fin-revisar [data-a="usar"]')?.addEventListener('change', (ev) => { F.V.card.usar = ev.target.checked })
  caixa.querySelector('.fin-revisar [data-a="confirmar"]')?.addEventListener('click', confirmarCartao)
  caixa.querySelector('.fin-revisar [data-a="pular"]')?.addEventListener('click', () => { const f = filaAtual(); if (f.length > 1) { F.V.adiados.add(f[0].l.id); F.V.card = null; repintar() } })
}
/** Trocar categoria/balde no cartão só refaz o cartão (sem animar de novo a entrada). */
function repintarCartao() {
  const v = F.caixa.querySelector('.fin-vista'); if (!v) return
  const rol = window.scrollY
  v.innerHTML = htmlRevisar(); ligar(F.caixa); window.scrollTo(0, rol)
}

// ---------------------------------------------------------------- entrada: a aba @financas
/** Desenha as Finanças dentro de `caixa` (journal-pc.js). */
export async function montar(caixa, ctx) {
  if (ctx) F.ctx = ctx
  F.caixa = caixa
  caixa.className = 'fin-caixa'
  let api = null
  try { api = await garantirApi() } catch (err) { caixa.innerHTML = `<p class="vazio">Não consegui abrir as finanças: ${e(err.message || err)}</p>`; return }
  if (!caixa.isConnected) return
  if (!api) { desenharSemChave(caixa); return }
  if (!F.V.domingo) F.V.domingo = N.domingoDe(hoje())
  if (N.contarRevisar(analise()) && !F.V.vistoRevisao && F.V.tela === 'semana') F.V.vistoRevisao = true
  primeiraPintura = true
  pintar()
  if (!F.sincronizando) trocar()
}

// ---------------------------------------------------------------- cartão da Início
/** Mini-resumo para o Início: null se as Finanças ainda não foram ligadas ou o aparelho não tem a chave. */
export function resumoRapido() {
  if (!F.api) return null
  const itens = analise()
  const s = N.resumoSemana(itens, N.domingoDe(hoje()), { verba: ajustes().verba })
  return { sobra: s.sobra, verba: s.verba, estourou: s.estourou, revisar: N.contarRevisar(itens), temDados: F.api.dados().lancs.length > 0 }
}
export async function pintarCartao() {
  const box = document.getElementById('ini-fin-box')
  if (!box) return
  try { if (!F.api && lerFlag()) await garantirApi() } catch { /* sem dados ainda */ }
  const r = resumoRapido()
  const chave = await A.lerChave().catch(() => null)
  if (!chave) { box.hidden = true; return }
  box.hidden = false
  if (!r || !r.temDados) {
    box.className = 'card fin-card convite'
    box.innerHTML = `<button type="button" class="fin-card-corpo" data-a="abrir"><span class="fin-mini">${anelSvg(0.7, { grande: false, id: 'm0' })}</span><span class="fin-card-t"><b>Finanças</b><small>Seus gastos do banco, por categoria, sem anotar nada.</small></span><span class="fin-card-ir">Abrir</span></button>`
  } else {
    box.className = 'card fin-card'
    box.innerHTML = `<button type="button" class="fin-card-corpo" data-a="abrir"><span class="fin-mini">${anelSvg(r.verba > 0 ? r.sobra / r.verba : 0, { grande: false, estourou: r.estourou, id: 'm1' })}</span><span class="fin-card-t"><b>${r.estourou ? 'Passou ' + reaisInt(-r.sobra) : 'Sobram ' + reaisInt(r.sobra)}</b><small>do dia a dia nesta semana</small></span>${r.revisar ? `<span class="fin-card-n">${r.revisar} para revisar</span>` : ''}</button>`
  }
  box.querySelector('[data-a="abrir"]').onclick = () => F.ctx?.abrirFinancas?.()
}

/** Chamado pelo novo.js uma vez: guarda as ligações e, se as Finanças já foram ligadas, prepara o cartão da Início e a troca em segundo plano. */
export function iniciar(ctx) {
  F.ctx = ctx
  window.JJ_FIN = { montar, pintarCartao, resumoRapido, estado: () => ({ ...F.V, api: !!F.api }), api: () => F.api, tocarSemana: (d) => { F.V.domingo = d }, trocar }
  pintarCartao()
  if (lerFlag()) setTimeout(async () => { try { await garantirApi(); await trocar(); } catch { /* sem rede */ } }, 2500)
}
