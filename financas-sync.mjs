// Camada de dados das Finanças, a mesma no celular e no PC (cópia idêntica; a mestra mora em etapa2-dados).
// Cuida de: achar/criar o par de chaves (a privada vive cifrada com a chave dos dados na nuvem), trocar revisões e regras com a nuvem,
// baixar os lançamentos selados e abri-los, e guardar tudo no aparelho (cada lançamento aberto fica cifrado com a chave dos dados).
// Sem tela e sem relógio fixo: quem usa passa `nuvem(rota, corpo, metodo)` (resposta JSON; lança erro com `.status`),
// `chave` (a chave dos dados: CryptoKey ou texto cru) e um `armazem` (criarArmazemIDB no aparelho, criarArmazemMemoria nos testes).
//
// Chaves do armazém: 'meta' {lancSeq, itensSeq, ultima, par?}, 'a:<idLanc>' (lançamento aberto, cifrado), 'i:<id>' (item da nuvem: revisão,
// regra, ajustes, chave), 'p:<id>' (item que ainda não subiu).
import { cifrar, decifrar } from './cifra.mjs'
import { gerarPar, abrirSelado } from './financas-selo.mjs'
import { analisar, idRevisao, idRegra, ID_AJUSTES, ID_CHAVE, VERBA_SEMANA } from './financas-nucleo.mjs'

// ---------------------------------------------------------------- armazéns
export function criarArmazemMemoria() {
  const m = new Map()
  return {
    ler: async (k) => (m.has(k) ? structuredClone(m.get(k)) : null),
    gravarVarios: async (obj) => { for (const [k, v] of Object.entries(obj)) { if (v === undefined) m.delete(k); else m.set(k, structuredClone(v)) } },
    listar: async (prefixo) => [...m.entries()].filter(([k]) => k.startsWith(prefixo)).map(([k, v]) => ({ k, v: structuredClone(v) })),
    limpar: async () => m.clear(),
  }
}
/** IndexedDB próprio (um por app: 'jj-financas'). Valor guardado em { k, v }. */
export function criarArmazemIDB(nome = 'jj-financas') {
  let abrindo = null
  const abrir = () => abrindo || (abrindo = new Promise((ok, falha) => {
    const r = indexedDB.open(nome, 1)
    r.onupgradeneeded = () => r.result.createObjectStore('kv', { keyPath: 'k' })
    r.onsuccess = () => ok(r.result)
    r.onerror = () => { abrindo = null; falha(r.error) }
  }))
  const pedido = (req) => new Promise((ok, falha) => { req.onsuccess = () => ok(req.result); req.onerror = () => falha(req.error) })
  const trans = async (modo, fn) => {
    const db = await abrir()
    return new Promise((ok, falha) => {
      const t = db.transaction('kv', modo)
      let saida
      t.oncomplete = () => ok(saida); t.onerror = () => falha(t.error); t.onabort = () => falha(t.error)
      Promise.resolve(fn(t.objectStore('kv'))).then((v) => { saida = v }, falha)
    })
  }
  return {
    ler: async (k) => (await trans('readonly', (s) => pedido(s.get(k))))?.v ?? null,
    gravarVarios: (obj) => trans('readwrite', (s) => { for (const [k, v] of Object.entries(obj)) { if (v === undefined) s.delete(k); else s.put({ k, v }) } }),
    listar: (prefixo) => trans('readonly', (s) => pedido(s.getAll(IDBKeyRange.bound(prefixo, prefixo + '￿')))).then((l) => l.map((x) => ({ k: x.k, v: x.v }))),
    limpar: () => trans('readwrite', (s) => { s.clear() }),
  }
}

const soPublica = (j) => ({ kty: j.kty, crv: j.crv, x: j.x, y: j.y })

/**
 * @param nuvem   (rota, corpo?, metodo?) => Promise<json>
 * @param chave   chave dos dados (CryptoKey ou texto)
 * @param armazem criarArmazemIDB() ou criarArmazemMemoria()
 */
export function criarFinancas({ nuvem, chave, armazem, agora = () => Date.now() }) {
  const S = {
    meta: { lancSeq: 0, itensSeq: 0, ultima: 0 }, privada: null,
    lancs: new Map(), itens: new Map(), pendentes: new Map(), saldos: null, estadoNuvem: null, versao: 0, carregado: false, erro: null, analiseCache: null,
  }
  const mudou = () => { S.versao++; S.analiseCache = null }

  // ---- ler do armazém para a memória
  async function carregar() {
    S.meta = { ...S.meta, ...((await armazem.ler('meta')) || {}) }
    S.lancs = new Map(); S.saldos = null
    let ilegiveis = 0
    for (const { k, v } of await armazem.listar('a:')) {
      try {
        const l = await decifrar(chave, k, v)
        if (k === 'a:saldos') S.saldos = l; else S.lancs.set(l.id, l)
      } catch { ilegiveis++ }
    }
    S.itens = new Map()
    for (const { v } of await armazem.listar('i:')) S.itens.set(v.id, v)
    for (const { v } of await armazem.listar('p:')) { S.pendentes.set(v.id, v); if (!S.itens.has(v.id) || S.itens.get(v.id).mudou < v.mudou) S.itens.set(v.id, v) }
    S.privada = null
    const c = S.itens.get(ID_CHAVE)
    if (c && !c.apagado) { try { S.privada = await decifrar(chave, ID_CHAVE, c.blob) } catch { S.privada = null } }
    S.carregado = true
    S.ilegiveis = ilegiveis
    mudou()
  }

  // ---- derivar regras/revisões/ajustes a partir dos itens (abre cada blob com a chave dos dados)
  const cacheItens = new Map() // id -> { blob, valor }
  async function valorDoItem(it) {
    const c = cacheItens.get(it.id)
    if (c && c.blob === it.blob) return c.valor
    let valor = null
    try { valor = await decifrar(chave, it.id, it.blob) } catch { valor = null }
    cacheItens.set(it.id, { blob: it.blob, valor })
    return valor
  }
  async function montarVisao() {
    const regras = {}, revisoes = {}
    let ajustes = { verba: VERBA_SEMANA }
    for (const it of S.itens.values()) {
      if (it.apagado || it.id === ID_CHAVE) continue
      const v = await valorDoItem(it)
      if (!v) continue
      if (it.id.startsWith('fin:rev:')) revisoes[it.id.slice(8)] = v
      else if (it.id.startsWith('fin:regra:')) regras[it.id.slice(10)] = v
      else if (it.id === ID_AJUSTES) ajustes = { ...ajustes, ...v }
    }
    return { regras, revisoes, ajustes }
  }
  let visao = { regras: {}, revisoes: {}, ajustes: { verba: VERBA_SEMANA } }
  async function refazerVisao() { visao = await montarVisao(); mudou() }

  // ---- a chave de selar: acha a que existe ou cria a primeira
  async function puxarItens(ate = 50) {
    let voltas = 0, r
    do {
      r = await nuvem(`/financas/itens?desde=${S.meta.itensSeq}`, undefined, 'GET')
      const grava = {}
      for (const x of r.itens || []) {
        const antigo = S.itens.get(x.id)
        if (antigo && antigo.mudou >= x.mudou && !antigo.apagado === !x.apagado) continue
        const it = { id: x.id, mudou: x.mudou, apagado: !!x.apagado, blob: x.blob }
        S.itens.set(x.id, it)
        grava['i:' + x.id] = it
        if (S.pendentes?.has(x.id) && S.pendentes.get(x.id).mudou <= x.mudou) { grava['p:' + x.id] = undefined; S.pendentes.delete(x.id) }
      }
      S.meta.itensSeq = r.seq || S.meta.itensSeq
      grava.meta = S.meta
      await armazem.gravarVarios(grava)
      voltas++
    } while (r.mais && voltas < ate)
  }
  async function garantirChave() {
    if (!S.privada) await puxarItens()
    if (!S.privada) {
      const c = S.itens.get(ID_CHAVE)
      if (c && !c.apagado) { try { S.privada = await decifrar(chave, ID_CHAVE, c.blob) } catch { throw Object.assign(new Error('A chave das Finanças não abre com esta senha dos dados.'), { codigo: 'chave-ilegivel' }) } }
    }
    if (!S.privada) {
      const par = await gerarPar()
      const it = { id: ID_CHAVE, mudou: agora(), blob: await cifrar(chave, ID_CHAVE, par.privada) }
      const r = await nuvem('/financas/itens', { itens: [it] })
      if ((r.recusados || []).some((x) => x.id === ID_CHAVE)) {
        // outro aparelho chegou primeiro: vale a chave dele
        const venc = (r.maisNovos || []).find((x) => x.id === ID_CHAVE)
        if (venc) { S.itens.set(ID_CHAVE, { id: ID_CHAVE, mudou: venc.mudou, apagado: false, blob: venc.blob }); await armazem.gravarVarios({ ['i:' + ID_CHAVE]: S.itens.get(ID_CHAVE) }) }
        S.privada = await decifrar(chave, ID_CHAVE, S.itens.get(ID_CHAVE).blob)
      } else {
        S.itens.set(ID_CHAVE, { ...it, apagado: false })
        await armazem.gravarVarios({ ['i:' + ID_CHAVE]: S.itens.get(ID_CHAVE) })
        S.privada = par.privada
      }
    }
    // a nuvem precisa da PÚBLICA igual à da privada que temos
    const publica = soPublica(S.privada)
    const atual = (await nuvem('/financas/chave-publica', undefined, 'GET')).publica
    if (!atual) await nuvem('/financas/chave-publica', { publica })
    else if (atual.x !== publica.x || atual.y !== publica.y) throw Object.assign(new Error('A nuvem tem outra chave de selar. Peça ajuda antes de continuar.'), { codigo: 'chave-diferente' })
  }

  // ---- uma troca com a nuvem
  let rodando = null
  async function sincronizar() {
    if (rodando) return rodando
    rodando = (async () => {
      const resumo = { novos: 0, itens: 0, enviados: 0 }
      try {
        if (!S.carregado) await carregar()
        await garantirChave()
        // 1. o que mudou aqui sobe
        const subir = [...S.pendentes.values()]
        for (let i = 0; i < subir.length; i += 200) {
          const lote = subir.slice(i, i + 200)
          const r = await nuvem('/financas/itens', { itens: lote.map(({ id, mudou: m, apagado, blob }) => ({ id, mudou: m, ...(apagado ? { apagado: true } : { blob }) })) })
          const recusados = new Set((r.recusados || []).filter((x) => !/vai na próxima/.test(x.motivo)).map((x) => x.id))
          const grava = {}
          for (const it of lote) if (!(r.recusados || []).some((x) => x.id === it.id && /vai na próxima/.test(x.motivo))) { grava['p:' + it.id] = undefined; S.pendentes.delete(it.id); resumo.enviados++ }
          for (const x of r.maisNovos || []) { if (x.id === ID_CHAVE) continue; const it = { id: x.id, mudou: x.mudou, apagado: !!x.apagado, blob: x.blob }; S.itens.set(x.id, it); grava['i:' + x.id] = it }
          void recusados
          await armazem.gravarVarios(grava)
        }
        // 2. revisões, regras e ajustes de fora
        const antesItens = S.meta.itensSeq
        await puxarItens()
        resumo.itens = S.meta.itensSeq !== antesItens ? 1 : 0
        // 3. lançamentos selados
        let r, voltas = 0
        do {
          r = await nuvem(`/financas/lancamentos?desde=${S.meta.lancSeq}`, undefined, 'GET')
          const grava = {}
          for (const x of r.itens || []) {
            let l
            try { l = await abrirSelado(S.privada, x.id, x.selado) } catch { S.ilegiveis = (S.ilegiveis || 0) + 1; continue }
            grava['a:' + x.id] = await cifrar(chave, 'a:' + x.id, l)
            if (x.id === 'saldos') S.saldos = l; else { S.lancs.set(l.id, l); resumo.novos++ }
          }
          S.meta.lancSeq = r.seq || S.meta.lancSeq
          grava.meta = { ...S.meta, ultima: agora() }
          await armazem.gravarVarios(grava)
          voltas++
        } while (r.mais && voltas < 60)
        S.meta.ultima = agora()
        await armazem.gravarVarios({ meta: S.meta })
        try { S.estadoNuvem = await nuvem('/financas/estado', undefined, 'GET') } catch { /* sem estado agora */ }
        await refazerVisao()
        S.erro = null
        return { ok: true, ...resumo }
      } catch (e) {
        S.erro = e.message || String(e)
        return { erro: S.erro, codigo: e.codigo, offline: e.status === undefined && !e.codigo, status: e.status }
      }
    })().finally(() => { rodando = null })
    return rodando
  }

  /** "Atualizar agora": pede a busca no banco e depois baixa o que chegou. A nuvem deixa 1 pedido a cada 10 min. */
  async function atualizarAgora() {
    let pedido = null
    try { pedido = await nuvem('/financas/buscar-agora', {}) } catch (e) { pedido = { erro: e.message, status: e.status, espereSegundos: e.espereSegundos } }
    const r = await sincronizar()
    return { ...r, pedido }
  }

  // ---- gravar uma mudança do JV (vale na hora; sobe na próxima troca)
  async function gravarItem(id, valor) {
    const it = { id, mudou: valor.mudou || agora(), apagado: false, blob: await cifrar(chave, id, valor) }
    S.itens.set(id, it); S.pendentes.set(id, it); cacheItens.set(id, { blob: it.blob, valor })
    await armazem.gravarVarios({ ['i:' + id]: it, ['p:' + id]: it })
    await refazerVisao()
  }
  async function apagarItem(id) {
    const it = { id, mudou: agora(), apagado: true, blob: null }
    S.itens.set(id, it); S.pendentes.set(id, it)
    await armazem.gravarVarios({ ['i:' + id]: it, ['p:' + id]: it })
    await refazerVisao()
  }
  const gravarRevisao = (idLanc, valor) => gravarItem(idRevisao(idLanc), valor)
  const gravarRegra = (chaveRegra, valor) => gravarItem(idRegra(chaveRegra), valor)
  const apagarRegra = (chaveRegra) => apagarItem(idRegra(chaveRegra))
  const gravarAjustes = (valor) => gravarItem(ID_AJUSTES, { ...valor, mudou: agora() })
  /** Grava o que `respostaDoJV` devolveu: { revisao: {id, valor}, regra }. */
  async function aplicarResposta(r) {
    await gravarItem(r.revisao.id, r.revisao.valor)
    if (r.regra) await gravarItem(r.regra.id, r.regra.valor)
  }
  /**
   * Semente (arquivo do PC, fora do git): cada item vira uma revisão com origem 'planilha' (abaixo de qualquer resposta do JV).
   *   - { idLanc, categoria?, balde?, nota?, ligacao?, naoReembolso?, fora?, deReserva? } -> revisão do lançamento;
   *     se já houver revisão vinda da semente e o item mudou, ela é atualizada (resposta do JV nunca é tocada);
   *   - { regra: '<chave>', categoria, balde?, nome? } -> regra "usar sempre", só se ainda não houver regra para a chave.
   */
  async function importarSemente(lista) {
    if (!S.carregado) await carregar()
    if (!S.privada) await puxarItens().catch(() => {})
    await refazerVisao()
    let n = 0
    const gravarSemente = async (id, valor) => {
      const it = { id, mudou: valor.mudou, apagado: false, blob: await cifrar(chave, id, valor) }
      S.itens.set(id, it); S.pendentes.set(id, it)
      await armazem.gravarVarios({ ['i:' + id]: it, ['p:' + id]: it })
      n++
    }
    const semMudou = (v) => JSON.stringify(Object.keys(v || {}).filter((k) => k !== 'mudou').sort().map((k) => [k, v[k]]))
    for (const x of Array.isArray(lista) ? lista : []) {
      if (!x) continue
      if (x.regra) {
        if (!x.categoria || visao.regras[x.regra]) continue
        const valor = { categoria: x.categoria, mudou: 1 }
        if (x.balde) valor.balde = x.balde
        if (x.nome) valor.nome = String(x.nome).slice(0, 80)
        await gravarSemente(idRegra(x.regra), valor)
        visao.regras[x.regra] = valor
        continue
      }
      const temAlgo = x.categoria || x.ligacao || x.naoReembolso || x.deReserva || typeof x.fora === 'boolean'
      if (!x.idLanc || !temAlgo) continue
      const valor = { origem: 'planilha' }
      if (x.categoria) valor.categoria = x.categoria
      if (x.balde) valor.balde = x.balde
      if (x.ligacao) valor.ligacao = String(x.ligacao)
      if (x.naoReembolso) valor.naoReembolso = true
      if (x.deReserva) valor.deReserva = true
      if (typeof x.fora === 'boolean') valor.fora = x.fora
      if (x.nota) valor.nota = String(x.nota).slice(0, 200)
      const atual = visao.revisoes[x.idLanc]
      if (atual && (atual.origem !== 'planilha' || semMudou(atual) === semMudou(valor))) continue
      valor.mudou = atual ? (Number(atual.mudou) || 1) + 1 : 1
      await gravarSemente(idRevisao(x.idLanc), valor)
      visao.revisoes[x.idLanc] = valor // o mesmo item repetido na lista não grava de novo
    }
    if (n) await refazerVisao()
    return n
  }

  const api = {
    carregar: async () => { if (!S.carregado) { await carregar(); await refazerVisao() } return api },
    sincronizar, atualizarAgora, gravarRevisao, gravarRegra, apagarRegra, gravarAjustes, aplicarResposta, importarSemente,
    estado: () => ({ meta: S.meta, estadoNuvem: S.estadoNuvem, erro: S.erro, temChave: !!S.privada, carregado: S.carregado, ilegiveis: S.ilegiveis || 0, pendentes: S.pendentes.size, versao: S.versao }),
    /** Tudo aberto, pronto para o núcleo: { lancs, regras, revisoes, ajustes, saldos }. */
    dados: () => ({ lancs: [...S.lancs.values()], ...visao, saldos: S.saldos }),
    analise: (hoje) => (S.analiseCache && S.analiseCache.hoje === hoje ? S.analiseCache.itens : (S.analiseCache = { hoje, itens: analisar([...S.lancs.values()], { regras: visao.regras, revisoes: visao.revisoes, hoje }) }).itens),
    esquecer: async () => { await armazem.limpar(); S.lancs = new Map(); S.itens = new Map(); S.meta = { lancSeq: 0, itensSeq: 0, ultima: 0 }; S.privada = null; S.carregado = false; mudou() },
  }
  return api
}
