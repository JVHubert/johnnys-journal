// Selo das Finanças (financas-selo.mjs): vetor fixo, ida e volta, id trocado, chave errada.
// Uso: node testes/financas-selo.test.mjs
import assert from 'node:assert/strict'
import { selar, abrirSelado, gerarPar, pareceSelo } from '../financas-selo.mjs'

let falhas = 0
const ok = (cond, msg) => { console.log((cond ? 'OK   ' : 'FALHA') + ' ' + msg); if (!cond) { falhas++; process.exitCode = 1 } }
const quebra = async (fn) => { try { await fn(); return false } catch { return true } }

// Chaves FIXAS só de teste (nada disso é segredo de verdade).
const DEST = {
  publica: { kty: 'EC', crv: 'P-256', x: '-ZmEE5WNOL6R5PSYXl735n5cUV6T8PEsMwJHu8fRpL8', y: '6KCx2TSf3-r0FceniXVtoMHy07fpYG6nZqcGVDhqBUA' },
  privada: { kty: 'EC', crv: 'P-256', x: '-ZmEE5WNOL6R5PSYXl735n5cUV6T8PEsMwJHu8fRpL8', y: '6KCx2TSf3-r0FceniXVtoMHy07fpYG6nZqcGVDhqBUA', d: 'FVwpc6-OzDrmHl1EKG3oULmW0ZDX5oT0l3Zzi86m7XA' },
}
const EFEMERA = {
  publica: { kty: 'EC', crv: 'P-256', x: 'K4mVyiDU_sReMGAhUutpn0UaL40l6wfHMCVNQcFBF7o', y: 'LyPXKZKI4qGEISlKFPLrnkUmpbx3gvTcl1yd3_4Novw' },
  privada: { kty: 'EC', crv: 'P-256', x: 'K4mVyiDU_sReMGAhUutpn0UaL40l6wfHMCVNQcFBF7o', y: 'LyPXKZKI4qGEISlKFPLrnkUmpbx3gvTcl1yd3_4Novw', d: 'b7U2Ti2wnwsmEC_-nEBhLNpiTWlonkbPhC0qyx0EjAQ' },
}
const VETOR = 's1.BCuJlcog1P7EXjBgIVLraZ9FGi-NJesHxzAlTUHBQRe6LyPXKZKI4qGEISlKFPLrnkUmpbx3gvTcl1yd3_4Novw.AAAAAAAAAAAAAAAA.Twj_83JS1QxKc6bzwAhLbF76ScCn7lZ0NfsiK_fXmfsDrQ'

// vetor fixo: se este texto mudar, o formato mudou (e os lançamentos já selados na nuvem deixariam de abrir)
const s = await selar(DEST.publica, 'id-fixo', { a: 1, b: 'çã' }, { efemera: EFEMERA, iv: new Uint8Array(12) })
ok(s === VETOR, 'vetor fixo: selar com efêmera e IV fixos dá sempre o mesmo texto')
ok(pareceSelo(s), 'o texto tem a forma de um selo (s1.chave.iv.cifrado)')
ok(!pareceSelo('v1.AAAA.BBBB') && !pareceSelo(null), 'e o que não é selo é reconhecido')
assert.deepEqual(await abrirSelado(DEST.privada, 'id-fixo', VETOR), { a: 1, b: 'çã' })
ok(true, 'abre o vetor fixo com a chave privada de teste')

// ida e volta com chaves novas (o que a nuvem faz de verdade: efêmera nova + IV novo)
const par = await gerarPar()
ok(!('d' in par.publica) && 'd' in par.privada, 'a chave pública não leva o segredo (d)')
const valor = { id: 'x1', valor: -12.5, descricao: 'Pão de queijo', conta: { banco: 'Nubank' } }
const a = await selar(par.publica, 'x1', valor), b = await selar(par.publica, 'x1', valor)
ok(a !== b, 'o mesmo lançamento selado duas vezes dá textos diferentes (efêmera e IV novos)')
assert.deepEqual(await abrirSelado(par.privada, 'x1', a), valor)
assert.deepEqual(await abrirSelado(par.privada, 'x1', b), valor)
ok(true, 'ida e volta: o que a nuvem selou, o aparelho abre com a privada')

// o que NÃO pode abrir
ok(await quebra(() => abrirSelado(par.privada, 'outro-id', a)), 'id trocado: não abre (o selo de um lançamento não vale em outro)')
const outra = await gerarPar()
ok(await quebra(() => abrirSelado(outra.privada, 'x1', a)), 'chave privada errada: não abre')
ok(await quebra(() => abrirSelado(par.privada, 'x1', a.slice(0, -4) + 'AAAA')), 'conteúdo adulterado: não abre')
ok(await quebra(() => abrirSelado(par.privada, 'x1', 'v1.AAAA.BBBB')), 'formato desconhecido: não abre')
ok(!a.includes('Pão') && !a.includes('Nubank'), 'o texto selado não carrega nada aberto')

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTudo certo.')
