// Camada de dados das Finanças (financas-sync.mjs) contra o código de verdade da nuvem (banco de mentira + Pluggy falsa).
// Dois "aparelhos" com a mesma chave dos dados. Uso: node testes/financas-sync.test.mjs
import { criarNuvemFalsa } from './financas-ajuda.mjs'
import { criarFinancas, criarArmazemMemoria } from '../financas-sync.mjs'
import { paraCryptoKey, paraB64 } from '../cifra.mjs'
import { respostaDoJV, filaDeRevisao, resumoSemana, domingoDe } from '../financas-nucleo.mjs'

let falhas = 0
const ok = (cond, msg) => { console.log((cond ? 'OK   ' : 'FALHA') + ' ' + msg); if (!cond) { falhas++; process.exitCode = 1 } }
const igual = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), msg + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  (veio ${JSON.stringify(a)}, esperava ${JSON.stringify(b)})`))

const N = await criarNuvemFalsa({ porta: 8881 })
try {
  const dados = paraB64(crypto.getRandomValues(new Uint8Array(32)))
  const chave = await paraCryptoKey(dados, false)
  const maisUm = () => 1
  let relogio = Date.UTC(2026, 10, 22, 15)
  const agora = () => (relogio += maisUm())
  const mk = (armazem = criarArmazemMemoria(), nuvem = N.nuvem, k = chave) => criarFinancas({ nuvem, chave: k, armazem, agora })

  // ---- aparelho A: primeira abertura cria o par de chaves
  const armA = criarArmazemMemoria()
  const A = mk(armA)
  let r = await A.sincronizar()
  ok(r.ok, 'A: primeira troca funciona (sem lançamentos ainda)')
  ok(A.estado().temChave, 'A: criou o par de chaves e guardou a privada')
  const pub = (await N.nuvem('/financas/chave-publica')).publica
  ok(pub && !('d' in pub), 'a nuvem recebeu só a chave pública')
  igual(A.dados().lancs.length, 0, 'A: ainda sem lançamentos')

  // ---- a nuvem busca no banco; A baixa
  await N.buscar(Date.UTC(2026, 10, 22, 15))
  r = await A.sincronizar()
  igual([r.ok, r.novos], [true, 8], 'A: baixou os 8 lançamentos e abriu com a privada')
  ok(A.dados().saldos?.contas?.length === 3, 'A: tem os saldos das 3 contas')
  const lanc3 = A.dados().lancs.find((l) => l.id === 't3')
  igual([lanc3.pix, lanc3.valor], ['Carlos Amigo', 90], 'A: o Pix recebido veio com o nome')
  ok(!JSON.stringify([...(await armA.listar(''))]).match(/Carlos|Amazon|Padaria|Maria/), 'o que A guarda no aparelho não tem nada legível (tudo cifrado)')

  // ---- aparelho B com a mesma chave dos dados: reaproveita a chave que já existe
  const armB = criarArmazemMemoria()
  const B = mk(armB)
  r = await B.sincronizar()
  igual([r.ok, r.novos, B.dados().lancs.length], [true, 8, 8], 'B: usa a chave que já existe e baixa tudo')
  const itensNuvem = (await N.nuvem('/financas/itens?desde=0')).itens.filter((x) => x.id === 'fin:chave')
  igual(itensNuvem.length, 1, 'só existe UMA chave privada na nuvem')

  // ---- dois aparelhos novos ao mesmo tempo: ninguém cria uma chave diferente
  {
    const N2 = await criarNuvemFalsa({ porta: 8882 })
    try {
      const X = criarFinancas({ nuvem: N2.nuvem, chave, armazem: criarArmazemMemoria(), agora })
      const Y = criarFinancas({ nuvem: N2.nuvem, chave, armazem: criarArmazemMemoria(), agora })
      const [rx, ry] = await Promise.all([X.sincronizar(), Y.sincronizar()])
      ok(rx.ok && ry.ok, 'dois aparelhos novos juntos: os dois funcionam')
      await N2.buscar(Date.UTC(2026, 10, 22, 15))
      const [sx, sy] = await Promise.all([X.sincronizar(), Y.sincronizar()])
      igual([sx.novos, sy.novos], [8, 8], 'e os dois abrem os selados (mesma chave)')
    } finally { await N2.fechar() }
  }

  // ---- uma chave dos dados errada não abre a privada
  {
    const errada = await paraCryptoKey(paraB64(crypto.getRandomValues(new Uint8Array(32))), false)
    const C = mk(criarArmazemMemoria(), N.nuvem, errada)
    r = await C.sincronizar()
    ok(r.erro && r.codigo === 'chave-ilegivel', 'chave dos dados errada: erro claro, nada é regravado: ' + r.erro)
  }

  // ---- revisões: A responde, B recebe; versão velha não vence
  const analise0 = A.analise('2026-11-22')
  igual(analise0.find((x) => x.l.id === 't4').c.categoria, 'Compras', 'sem resposta, a sugestão do banco vale')
  const t4 = A.dados().lancs.find((l) => l.id === 't4')
  await A.aplicarResposta(respostaDoJV(t4, { categoria: 'Presentes', balde: 'Dia a dia', usarSempre: true }, agora()))
  igual(A.analise('2026-11-22').find((x) => x.l.id === 't4').c.categoria, 'Presentes', 'A: a resposta vale na hora (antes de subir)')
  igual(A.estado().pendentes, 2, 'A: revisão e regra esperando para subir')
  await A.sincronizar()
  igual(A.estado().pendentes, 0, 'A: subiu')
  await B.sincronizar()
  igual(B.analise('2026-11-22').find((x) => x.l.id === 't4').c.categoria, 'Presentes', 'B: recebeu a resposta de A')
  igual(Object.keys(B.dados().regras), ['loja:amazon'], 'B: recebeu a regra aprendida ("Usar sempre")')
  // B responde a mesma coisa com um mudou mais antigo: perde
  await B.gravarRevisao('t4', { categoria: 'Casa', origem: 'jv', mudou: 5 })
  await B.sincronizar(); await A.sincronizar()
  igual(A.analise('2026-11-22').find((x) => x.l.id === 't4').c.categoria, 'Presentes', 'revisão mais velha não sobrescreve a mais nova')
  igual(B.analise('2026-11-22').find((x) => x.l.id === 't4').c.categoria, 'Presentes', 'e quem mandou a velha recebe a nova de volta')
  // apagar regra
  await A.apagarRegra('loja:amazon'); await A.sincronizar(); await B.sincronizar()
  igual(Object.keys(B.dados().regras), [], 'regra apagada some nos dois')
  // ajustes (verba da semana)
  await A.gravarAjustes({ verba: 650 }); await A.sincronizar(); await B.sincronizar()
  igual(B.dados().ajustes.verba, 650, 'a verba semanal mudada em A chega em B')

  // ---- só o que mudou: lançamento novo no banco chega pelo cursor
  await fetch(N.pluggy.url + '/__lancar', { method: 'POST', body: JSON.stringify({ id: 't9', contaId: 'nu-cartao', date: '2026-11-22', amount: 33.3, description: 'Café Teste', extra: { category: 'Eating out' } }) })
  await N.buscar(Date.UTC(2026, 10, 22, 16))
  r = await A.sincronizar()
  igual(r.novos, 1, 'A: a próxima troca traz só o lançamento novo')
  const semana = resumoSemana(A.analise('2026-11-22'), domingoDe('2026-11-22'))
  ok(semana.diaADia >= 33.3, 'e ele entra na conta da semana')

  // ---- semente da planilha (inventada): sobe como revisão 'planilha' e nunca vence uma resposta do JV
  const nSem = await A.importarSemente([{ idLanc: 't5', categoria: 'Alimentação', balde: 'Dia a dia', nota: 'lanche' }, { idLanc: 't4', categoria: 'Casa', balde: 'Fixos' }])
  igual(nSem, 1, 'semente: grava só onde ainda não há revisão (t4 já tinha)')
  await A.sincronizar(); await B.sincronizar()
  igual(B.dados().revisoes.t5.origem, 'planilha', 'a semente chega em B como origem "planilha"')
  igual(B.analise('2026-11-22').find((x) => x.l.id === 't5').c.origem, 'planilha', 'e vale como "planilha" (abaixo de regra e revisão do JV)')
  const nSem2 = await A.importarSemente([{ idLanc: 't9', fora: true, nota: 'transferência minha' }, { idLanc: 't8' }])
  igual(nSem2, 1, 'semente sem categoria: aceita "fora" e ignora item vazio')
  await A.sincronizar(); await B.sincronizar()
  igual(B.dados().revisoes.t9.fora, true, 'e a marca de transferência chega em B')
  igual(B.analise('2026-11-22').find((x) => x.l.id === 't9').c.tipo, 'fora', 'e o lançamento sai da conta')
  const nSem3 = await A.importarSemente([{ idLanc: 't9', fora: true, nota: 'transferência minha', deReserva: true }, { regra: 'pix:pessoa regra teste', categoria: 'Saúde e terapia', balde: 'Fixos', nome: 'Pessoa Regra Teste' }, { idLanc: 't9', fora: true, nota: 'transferência minha', deReserva: true }])
  igual(nSem3, 2, 'semente: atualiza a revisão que veio dela, cria a regra e não repete o que já está igual')
  await A.sincronizar(); await B.sincronizar()
  igual([B.dados().revisoes.t9.deReserva, B.dados().regras['pix:pessoa regra teste']?.balde], [true, 'Fixos'], 'a atualização e a regra chegam em B')
  igual(await A.importarSemente([{ regra: 'pix:pessoa regra teste', categoria: 'Outros' }]), 0, 'regra que já existe não é trocada pela semente')

  // ---- guardado no aparelho: abre sem internet
  {
    const semRede = () => { throw new TypeError('Failed to fetch') }
    const A2 = mk(armA, semRede)
    await A2.carregar()
    igual(A2.dados().lancs.length, 9, 'reabrir sem internet: os 9 lançamentos estão lá (guardados cifrados)')
    r = await A2.sincronizar()
    ok(r.erro && r.offline === true, 'sem internet: a troca diz "offline", não quebra')
    ok(A2.estado().temChave, 'e a chave de selar continua disponível (cifrada com a chave dos dados)')
  }

  // ---- "Atualizar agora"
  {
    const x = await A.atualizarAgora()
    ok(x.ok && x.pedido && !x.pedido.erro, '"Atualizar agora": pede a busca e baixa')
    const y = await A.atualizarAgora()
    ok(y.ok && y.pedido?.status === 429 && y.pedido.espereSegundos > 0, 'segunda vez em seguida: a nuvem pede para esperar, e o app ainda assim baixa o que houver')
  }
  igual(A.estado().estadoNuvem.total, 9, 'o estado da nuvem (bancos, última busca) vem junto')
  void filaDeRevisao; void maisUm
} catch (err) {
  console.log('FALHA erro no teste:', err.stack || err.message || err)
  falhas++; process.exitCode = 1
} finally {
  await N.fechar()
  console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTudo certo.')
}
