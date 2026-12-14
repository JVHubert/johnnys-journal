// Núcleo das Finanças (financas-nucleo.mjs): tudo com lançamentos INVENTADOS. Uso: node testes/financas-nucleo.test.mjs
import {
  classificar, analisar, chaveDe, rotulo, ladoDoPix, parcelaDe, respostaDoJV, resumoSemana, resumoMeses, filaDeRevisao, contraMedia,
  domingoDe, sabadoDe, somarDias, diaDaSemana, reais, baldePadrao, sugerirLigacao, SEM_LIGACAO, CATEGORIAS, idRevisao, idRegra,
} from '../financas-nucleo.mjs'

let falhas = 0
const ok = (cond, msg) => { console.log((cond ? 'OK   ' : 'FALHA') + ' ' + msg); if (!cond) { falhas++; process.exitCode = 1 } }
const igual = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), msg + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  (veio ${JSON.stringify(a)}, esperava ${JSON.stringify(b)})`))

let n = 0
const NU_CONTA = { id: 'c1', banco: 'Nubank', tipo: 'BANK', subtipo: 'CHECKING_ACCOUNT', nome: 'Conta' }
const NU_CARTAO = { id: 'c2', banco: 'Nubank', tipo: 'CREDIT', subtipo: 'CREDIT_CARD', nome: 'Cartão' }
const L = (o) => ({ id: 'L' + ++n, conta: NU_CONTA, data: '2026-10-10', valor: -10, descricao: 'Lançamento', descricaoBruta: '', categoriaPluggy: null, tipoOp: null, status: 'POSTED', parcela: null, comerciante: null, pix: null, ...o })
const cartao = (o) => L({ conta: NU_CARTAO, valor: 10, ...o })

// ---------------------------------------------------------------- sinal: cartão x conta
{
  const compra = classificar(cartao({ valor: 42.5, descricao: 'Padaria Boa Massa', categoriaPluggy: 'Eating out' }))
  igual([compra.tipo, compra.valor, compra.categoria], ['gasto', 42.5, 'Alimentação'], 'cartão: compra positiva vira gasto positivo')
  const estorno = classificar(cartao({ valor: -30, descricao: 'Estorno Loja Teste', categoriaPluggy: 'Shopping' }))
  igual([estorno.tipo, estorno.valor], ['gasto', -30], 'cartão: estorno negativo abate (gasto negativo)')
  const saida = classificar(L({ valor: -42.5, descricao: 'Padaria Boa Massa', categoriaPluggy: 'Eating out' }))
  igual([saida.tipo, saida.valor], ['gasto', 42.5], 'conta: saída negativa vira gasto positivo')
  const entrou = classificar(L({ valor: 200, descricao: 'Pix recebido - Maria Teste' }))
  igual([entrou.tipo, entrou.valor], ['entrada', 200], 'conta: valor positivo é entrada')
  const iof = analisar([cartao({ id: 'iof1', valor: 3.2, descricao: 'IOF compra internacional', categoriaPluggy: 'Taxes' }), cartao({ id: 'iof2', valor: -3.2, descricao: 'IOF de volta de Loja Fictícia', categoriaPluggy: 'Taxes' })])
  igual(resumoMeses(iof).meses[0].gasto, 0, 'IOF que volta inteiro soma zero')
}

// ---------------------------------------------------------------- exclusões
{
  const fora = (o, msg) => igual(classificar(L(o)).tipo, 'fora', msg)
  fora({ valor: -500, descricao: 'Pagamento de fatura', categoriaPluggy: 'Credit card payment' }, 'fora: pagamento da fatura (conta)')
  igual(classificar(cartao({ valor: -500, descricao: 'Pagamento recebido' })).tipo, 'fora', 'fora: "pagamento recebido" no cartão')
  fora({ valor: -80, descricao: 'Dinheiro reservado' }, 'fora: caixinha "Dinheiro reservado"')
  fora({ valor: 80, descricao: 'Dinheiro retirado' }, 'fora: caixinha "Dinheiro retirado"')
  fora({ valor: -300, descricao: 'Transferência para outra conta minha', categoriaPluggy: 'Same person transfer' }, 'fora: Same person transfer')
  fora({ valor: -300, descricao: 'Aplicação', categoriaPluggy: 'Investments' }, 'fora: Investments')
  fora({ valor: 1.9, descricao: 'Rendimento líquido', categoriaPluggy: 'Proceeds interests and dividends' }, 'fora: rendimentos')
  fora({ valor: 5, descricao: 'Evento B3 provento' }, 'fora: evento B3')
  fora({ valor: -150, descricao: 'Transferência enviada pelo Pix|JOAO VICTOR HUBERT 111.222.333-44' }, 'fora: Pix para o próprio nome (Nubank)')
  fora({ valor: -150, descricao: 'Pix enviado - João Victor Hubert' }, 'fora: Pix para o próprio nome (Inter/MP)')
  igual(classificar(L({ valor: -150, descricao: 'Pix enviado - João Luiz Hubert' })).tipo, 'gasto', 'Pix para o pai NÃO é fora')
  const forcado = L({ valor: -500, descricao: 'Pagamento de fatura' })
  igual(classificar(forcado, { revisoes: { [forcado.id]: { fora: false, categoria: 'Casa', origem: 'jv' } } }).tipo, 'gasto', 'o JV pode forçar a contar (fora: false)')
  const naoConta = L({ valor: -90, descricao: 'Loja Teste', categoriaPluggy: 'Shopping' })
  igual(classificar(naoConta, { revisoes: { [naoConta.id]: { fora: true, origem: 'jv' } } }).tipo, 'fora', 'e para não contar (fora: true)')
}

// ---------------------------------------------------------------- entradas: salário, pai, IR, reembolso
{
  igual([classificar(L({ valor: 5000, descricao: 'Salário Empresa Teste', tipoOp: 'PORTABILIDADE_SALARIO' })).tipo, classificar(L({ valor: 5000, descricao: 'Crédito', tipoOp: 'PORTABILIDADE_SALARIO' })).subtipo], ['entrada', 'salario'], 'salário: PORTABILIDADE_SALARIO')
  igual(classificar(L({ valor: 300, descricao: 'Pix recebido - JOAO LUIZ HUBERT' })).subtipo, 'pai', 'entrada do pai')
  igual(classificar(L({ valor: 1200, descricao: 'Receita Federal restituição' })).subtipo, 'ir', 'entrada do IR')
  igual(classificar(L({ valor: 40, descricao: 'Reembolso Loja Teste' })).subtipo, 'estorno', 'estorno de loja')
  igual(classificar(L({ valor: 70, descricao: 'Pix recebido - Carlos Amigo' })).subtipo, 'pessoa', 'Pix de pessoa = candidato a reembolso')
  igual(classificar(L({ valor: 70, descricao: 'Transferência Recebida|CARLOS AMIGO 123.456.789-00' })).subtipo, 'pessoa', 'Pix de pessoa no formato Nubank')
}

// ---------------------------------------------------------------- Pix: nome do outro lado, chave e rótulo
{
  igual(ladoDoPix(L({ descricao: 'Transferência enviada pelo Pix|MARIA DA SILVA 123.456.789-00' })), 'MARIA DA SILVA', 'lado do Pix (Nubank, sem CPF)')
  igual(ladoDoPix(L({ descricao: 'Pix enviado - Maria da Silva' })), 'Maria da Silva', 'lado do Pix (Inter/MP)')
  igual(ladoDoPix(L({ descricao: 'Pix recebido - Maria da Silva' })), 'Maria da Silva', 'lado do Pix recebido')
  igual(ladoDoPix(L({ descricao: 'Padaria', pix: 'Fulano' })), 'Fulano', 'o campo pix da nuvem tem prioridade')
  igual(ladoDoPix(L({ descricao: 'Padaria Boa Massa' })), '', 'compra comum não tem lado de Pix')
  const a = chaveDe(L({ descricao: 'Transferência enviada pelo Pix|MARIA DA SILVA 123.456.789-00' }))
  const b = chaveDe(L({ descricao: 'Pix enviado - Maria da Silva' }))
  const c = chaveDe(L({ descricao: 'Pix enviado - MARÍA DA SILVA 99.888.777/0001-00' }))
  ok(a === 'pix:maria da silva' && b === a && c === a, 'mesma pessoa em três formatos = mesma chave: ' + a)
  igual(rotulo(L({ descricao: 'Transferência enviada pelo Pix|MARIA DA SILVA 123.456.789-00' })), 'Maria da Silva', 'rótulo bonito do Pix')
}

// ---------------------------------------------------------------- cartão: chave do comerciante e parcela
{
  igual(chaveDe(cartao({ descricao: 'Amazon 1/5' })), 'loja:amazon', 'chave tira a parcela x/y')
  igual(chaveDe(cartao({ descricao: 'Amazon 3/5' })), 'loja:amazon', 'e a parcela seguinte tem a mesma chave')
  igual(chaveDe(cartao({ descricao: 'Mercadolivre*3AB92X' })), 'loja:mercadolivre', 'chave tira o "*código"')
  igual(chaveDe(cartao({ descricao: 'Loja Teste - NuPay' })), 'loja:loja teste', 'chave tira "- NuPay"')
  igual(chaveDe(cartao({ descricao: 'XPTO', comerciante: 'Loja Bonita Ltda' })), 'loja:loja bonita ltda', 'o comerciante do banco vale mais que o texto')
  igual(parcelaDe(cartao({ descricao: 'Amazon 1/5' })), { n: 1, total: 5 }, 'parcela "1/5" no texto')
  igual(parcelaDe(cartao({ descricao: 'Amazon', parcela: { n: 2, total: 10 } })), { n: 2, total: 10 }, 'parcela dos metadados do banco')
  igual(parcelaDe(cartao({ descricao: 'Loja 1/1' })), null, '"1/1" não é parcelado')
  igual(parcelaDe(cartao({ descricao: 'Compra dia 12/05 teste' })), null, 'data no meio do texto não é parcela')
  igual(classificar(cartao({ valor: 99, descricao: 'Amazon 2/5', categoriaPluggy: 'Online shopping' })).parcela, { n: 2, total: 5 }, 'classificar devolve a parcela')
}

// ---------------------------------------------------------------- categorias e baldes pelo banco
{
  const cat = (o) => classificar(cartao(o))
  const casos = [
    ['Groceries', 'Mercado Bairro', 'Alimentação', 'Dia a dia'], ['Online shopping', 'Loja Online', 'Compras', 'Dia a dia'],
    ['Digital services', 'Serviço Digital', 'Assinaturas', 'Fixos'], ['Airport and airlines', 'Cia Aérea', 'Viagem', 'Porquinho'],
    ['Education', 'Escola Teste', 'Educação', 'Fixos'], ['Housing', 'Imobiliária', 'Casa', 'Fixos'],
    ['Pharmacy', 'Drogaria Teste', 'Saúde e terapia', 'Dia a dia'], ['Gas stations', 'Posto Teste', 'Transporte', 'Dia a dia'],
    ['Leisure', 'Parque Teste', 'Rolês e lazer', 'Dia a dia'],
  ]
  for (const [pl, desc, esperada, balde] of casos) { const r = cat({ descricao: desc, categoriaPluggy: pl }); igual([r.categoria, r.balde, r.origem], [esperada, balde, 'banco'], `${pl} -> ${esperada} / ${balde}`) }
  igual(cat({ descricao: 'Airbnb Casa Praia', categoriaPluggy: 'Shopping' }).categoria, 'Viagem', 'texto forte (Airbnb) vale mais que a categoria do banco')
  igual(cat({ descricao: 'Plano NuCel', categoriaPluggy: 'Services' }).categoria, 'Assinaturas', '"Plano NuCel" é assinatura')
  igual(cat({ descricao: 'Barbearia do Zé', categoriaPluggy: 'Services' }).categoria, 'Cuidados pessoais', 'barbearia = cuidados pessoais')
  const terapia = cat({ descricao: 'Clínica Terapia Mente', categoriaPluggy: 'Healthcare' })
  igual([terapia.categoria, terapia.balde], ['Saúde e terapia', 'Fixos'], 'terapia é Fixos')
  const palpite = cat({ descricao: 'Pizzaria do Bairro', categoriaPluggy: null })
  igual([palpite.categoria, palpite.origem], ['Alimentação', 'palpite'], 'sem categoria do banco: palpite pelo texto')
  igual([cat({ descricao: 'Coisa Sem Nome', categoriaPluggy: null }).categoria, cat({ descricao: 'Coisa Sem Nome', categoriaPluggy: null }).origem], ['Outros', 'palpite'], 'sem pista nenhuma: Outros (palpite)')
  ok(CATEGORIAS.length === 12 && baldePadrao('Viagem') === 'Porquinho', '12 categorias e Viagem é do Porquinho')
}

// ---------------------------------------------------------------- prioridade: revisão > regra > planilha > banco > palpite
{
  const l = cartao({ id: 'P1', valor: 50, descricao: 'Loja Prioridade 1/2', categoriaPluggy: 'Shopping', data: '2026-10-05' })
  const chave = chaveDe(l)
  const regras = { [chave]: { categoria: 'Presentes', balde: 'Dia a dia' } }
  const planilha = { P1: { categoria: 'Casa', balde: 'Fixos', origem: 'planilha' } }
  const jv = { P1: { categoria: 'Viagem', balde: 'Porquinho', origem: 'jv' } }
  igual(classificar(l, {}).origem + '/' + classificar(l, {}).categoria, 'banco/Compras', 'só o banco: Compras')
  igual(classificar(l, { revisoes: planilha }).origem + '/' + classificar(l, { revisoes: planilha }).categoria, 'planilha/Casa', 'planilha vence o banco')
  igual(classificar(l, { regras, revisoes: planilha }).origem + '/' + classificar(l, { regras, revisoes: planilha }).categoria, 'regra/Presentes', 'regra vence a planilha')
  igual(classificar(l, { regras, revisoes: jv }).origem + '/' + classificar(l, { regras, revisoes: jv }).categoria, 'revisao/Viagem', 'revisão do JV vence a regra')
  igual(classificar(l, { revisoes: { P1: { categoria: 'Casa', origem: 'jv' } } }).balde, 'Fixos', 'revisão sem balde usa o balde padrão da categoria')
  igual(classificar(l, { revisoes: { P1: { balde: 'Porquinho', origem: 'jv' } } }).categoria + '/' + classificar(l, { revisoes: { P1: { balde: 'Porquinho', origem: 'jv' } } }).balde, 'Compras/Porquinho', 'revisão só do balde mantém a categoria do banco')
  // a regra vale para a parcela seguinte (mesma chave)
  const prox = cartao({ valor: 50, descricao: 'Loja Prioridade 2/2', categoriaPluggy: 'Shopping' })
  igual(classificar(prox, { regras }).categoria, 'Presentes', 'a regra aprendida vale para outros lançamentos da mesma loja')
  const pixA = L({ valor: -80, descricao: 'Pix enviado - Dona Marta', data: '2026-10-02' })
  const pixB = L({ valor: -35, descricao: 'Transferência enviada pelo Pix|DONA MARTA 111.222.333-44', data: '2026-10-09' })
  const regraPix = { [chaveDe(pixA)]: { categoria: 'Casa', balde: 'Fixos' } }
  igual([classificar(pixA, { regras: regraPix }).categoria, classificar(pixB, { regras: regraPix }).categoria], ['Casa', 'Casa'], 'regra de Pix vale para a mesma pessoa em outro formato de texto')
}

// ---------------------------------------------------------------- dúvidas: só de 01/11/2026 em diante, só sem resposta
{
  const ant = L({ valor: -60, descricao: 'Pix enviado - Pedro Teste', data: '2026-10-31' })
  const dep = L({ valor: -60, descricao: 'Pix enviado - Pedro Teste', data: '2026-11-01' })
  ok(classificar(ant).duvida === null, 'Pix de 31/10 não gera dúvida (o passado fica com a sugestão)')
  ok(classificar(dep).duvida?.motivo === 'pix', 'Pix de 01/11 gera dúvida')
  ok(/Pedro Teste/.test(classificar(dep).duvida.pergunta) && /R\$ 60,00/.test(classificar(dep).duvida.pergunta), 'a pergunta cita o nome e o valor: ' + classificar(dep).duvida.pergunta)
  ok(classificar(dep, { revisoes: { [dep.id]: { categoria: 'Outros', origem: 'jv' } } }).duvida === null, 'depois de responder, a dúvida some')
  ok(classificar(dep, { regras: { [chaveDe(dep)]: { categoria: 'Outros', balde: 'Dia a dia' } } }).duvida === null, 'com regra aprendida, não pergunta de novo')
  ok(classificar(dep, { revisoes: { [dep.id]: { categoria: 'Casa', origem: 'planilha' } } }).duvida === null, 'a semente da planilha também resolve a dúvida')
  const gen = classificar(cartao({ valor: 20, descricao: 'Coisa Estranha', categoriaPluggy: 'Services', data: '2026-11-05' }))
  ok(gen.duvida?.motivo === 'categoria', 'categoria genérica (Services) sem pista no texto: pergunta')
  const vazia = classificar(cartao({ valor: 20, descricao: 'Outra Coisa', categoriaPluggy: null, data: '2026-11-05' }))
  ok(vazia.duvida?.motivo === 'categoria', 'categoria do banco vazia: pergunta')
  ok(classificar(cartao({ valor: 20, descricao: 'Barbearia Nova', categoriaPluggy: 'Services', data: '2026-11-05' })).duvida === null, 'genérica MAS com pista forte no texto (barbearia): não pergunta')
  const grande = classificar(cartao({ valor: 450, descricao: 'Loja de Móveis', categoriaPluggy: 'Houseware', data: '2026-11-10' }))
  ok(grande.duvida?.motivo === 'grande' && /Dia a dia ou Porquinho/.test(grande.duvida.pergunta), 'gasto de R$ 450 fora de Viagem/Casa: "Dia a dia ou Porquinho?"')
  ok(classificar(cartao({ valor: 450, descricao: 'Cia Aérea', categoriaPluggy: 'Airport and airlines', data: '2026-11-10' })).duvida === null, 'R$ 450 em Viagem não pergunta')
  ok(classificar(cartao({ valor: 450, descricao: 'Imobiliária', categoriaPluggy: 'Housing', data: '2026-11-10' })).duvida === null, 'R$ 450 em Casa não pergunta')
  ok(classificar(cartao({ valor: 299.9, descricao: 'Loja de Móveis', categoriaPluggy: 'Houseware', data: '2026-11-10' })).duvida === null, 'R$ 299,90 não chega no limite')
  ok(classificar(cartao({ valor: 12, descricao: 'Padaria', categoriaPluggy: 'Eating out', data: '2026-11-10' })).duvida === null, 'compra comum e conhecida não pergunta')
  const rec = classificar(L({ valor: 90, descricao: 'Pix recebido - Carlos Amigo', data: '2026-11-12' }))
  ok(rec.duvida?.motivo === 'reembolso' && /De qual gasto/.test(rec.duvida.pergunta), 'Pix recebido de pessoa sem ligação: "De qual gasto é este reembolso?"')
  ok(classificar(L({ valor: 90, descricao: 'Pix recebido - Carlos Amigo', data: '2026-10-12' })).duvida === null, 'e antes de 01/11 não pergunta')
  const folga = L({ valor: 5000, descricao: 'Salário', tipoOp: 'PORTABILIDADE_SALARIO', data: '2026-11-05' })
  ok(classificar(folga).duvida === null, 'salário não gera dúvida')
}

// ---------------------------------------------------------------- semana de domingo a sábado
{
  igual(diaDaSemana('2026-11-22'), 0, '22/11/2026 é domingo')
  igual(domingoDe('2026-11-22'), '2026-11-22', 'o domingo é o começo da própria semana')
  igual(domingoDe('2026-11-28'), '2026-11-22', 'sábado 28/11 pertence à semana que começou em 22/11')
  igual(domingoDe('2026-11-29'), '2026-11-29', 'domingo 29/11 começa outra semana')
  igual(sabadoDe('2026-11-25'), '2026-11-28', 'o sábado da semana de quarta 25/11')
  igual(somarDias('2026-12-30', 3), '2027-01-02', 'somar dias atravessa o ano')
}

// ---------------------------------------------------------------- semana: Dia a dia contra a verba
{
  const itens = analisar([
    cartao({ id: 's1', valor: 100, descricao: 'Almoço Teste', categoriaPluggy: 'Eating out', data: '2026-11-22' }),
    cartao({ id: 's2', valor: 60, descricao: 'Mercado Teste', categoriaPluggy: 'Groceries', data: '2026-11-24' }),
    cartao({ id: 's3', valor: 150, descricao: 'Plano NuCel', categoriaPluggy: 'Telecom', data: '2026-11-24' }),
    cartao({ id: 's4', valor: 900, descricao: 'Passagem Teste', categoriaPluggy: 'Airport and airlines', data: '2026-11-25' }),
    cartao({ id: 's5', valor: 40, descricao: 'Cinema Teste', categoriaPluggy: 'Cinema theater and concerts', data: '2026-11-28' }),
    cartao({ id: 's6', valor: 33, descricao: 'Fora da semana', categoriaPluggy: 'Eating out', data: '2026-11-29' }),
    cartao({ id: 's7', valor: 77, descricao: 'Semana anterior', categoriaPluggy: 'Eating out', data: '2026-11-21' }),
  ], { hoje: '2026-11-25' })
  const s = resumoSemana(itens, '2026-11-22')
  igual([s.domingo, s.sabado, s.verba], ['2026-11-22', '2026-11-28', 500], 'semana de 22/11 a 28/11, verba de R$ 500')
  igual(s.diaADia, 200, 'Dia a dia = 100 + 60 + 40 (domingo a sábado, nada de fora)')
  igual(s.sobra, 300, 'sobram R$ 300')
  igual([s.fixos, s.porquinho], [150, 900], 'Fixos (assinatura) e Porquinho (passagem) separados')
  igual(s.dias.map((d) => d.valor), [100, 0, 60, 0, 0, 0, 40], 'valores por dia, dom a sáb')
  igual(s.itens.length, 5, 'lista da semana: 5 lançamentos')
  igual(resumoSemana(itens, '2026-11-22', { verba: 150 }).estourou, true, 'verba editável: com R$ 150 estourou')
}

// ---------------------------------------------------------------- reembolso abate no mês/semana do GASTO
{
  const jantar = cartao({ id: 'J1', valor: 300, descricao: 'Restaurante Teste', categoriaPluggy: 'Eating out', data: '2026-10-30' })
  const volta = L({ id: 'R1', valor: 200, descricao: 'Pix recebido - Carlos Amigo', data: '2026-11-03' })
  // ligado de propósito
  const itens = analisar([jantar, volta], { revisoes: { R1: { ligacao: 'J1', origem: 'jv' } } })
  const gasto = itens.find((x) => x.l.id === 'J1'), entrada = itens.find((x) => x.l.id === 'R1')
  igual([gasto.liquido, gasto.abate, entrada.ligadoA], [100, 200, 'J1'], 'pagou 300, voltaram 200: conta 100; a entrada sabe de qual gasto é')
  const m = resumoMeses(itens, { hoje: '2026-12-10' })
  const out = m.meses.find((x) => x.mes === '2026-10'), nov = m.meses.find((x) => x.mes === '2026-11')
  igual([out.categorias['Alimentação'], out.baldes['Dia a dia']], [100, 100], 'abate em Alimentação e no balde, no mês do GASTO (outubro)')
  ok(!nov || !nov.categorias[SEM_LIGACAO], 'novembro não ganha linha de reembolso solto')
  igual(resumoSemana(itens, domingoDe('2026-10-30')).diaADia, 100, 'e a semana do gasto também conta só 100')
  igual(nov.reembolsos, 200, 'o mês da entrada registra os reembolsos recebidos (informativo)')
  // sem ligação, depois de 01/11: sugere, pergunta, e entra na linha solta
  const sol = analisar([jantar, volta])
  const e = sol.find((x) => x.l.id === 'R1')
  ok(e.ligadoA === null && e.sugestoes[0] === 'J1' && e.c.duvida?.motivo === 'reembolso', 'sem ligação em novembro: sugere o jantar e pergunta')
  igual(filaDeRevisao(sol).map((x) => x.l.id), ['R1'], 'a fila de revisão tem só o reembolso')
  const ms = resumoMeses(sol, { hoje: '2026-12-10' })
  igual(ms.meses.find((x) => x.mes === '2026-11').categorias[SEM_LIGACAO], -200, 'enquanto isso, a linha "Reembolsos sem gasto ligado" mostra -200 em novembro')
  igual(sol.find((x) => x.l.id === 'J1').liquido, 300, 'e o jantar continua inteiro até o JV ligar')
  const naoE = analisar([jantar, volta], { revisoes: { R1: { naoReembolso: true, origem: 'jv' } } })
  igual(naoE.find((x) => x.l.id === 'R1').c.subtipo, 'outro', '"Não é reembolso" vira entrada comum')
  // antes de 01/11: sem ligação clara -> linha solta, sem pergunta
  const antes = analisar([cartao({ id: 'A1', valor: 120, descricao: 'Bar Teste', categoriaPluggy: 'Eating out', data: '2026-09-12' }), L({ id: 'A2', valor: 50, descricao: 'Pix recebido - Gente Qualquer', data: '2026-09-20' })])
  ok(filaDeRevisao(antes).length === 0, 'antes de 01/11 não pergunta')
  igual(resumoMeses(antes).meses.find((x) => x.mes === '2026-09').categorias[SEM_LIGACAO], -50, 'antes de 01/11 sem ligação clara: linha "Reembolsos sem gasto ligado"')
  // antes de 01/11 com ligação clara (mesmo nome, valor que cobre): liga sozinho
  const claro = analisar([L({ id: 'C1', valor: -90, descricao: 'Pix enviado - Dona Ana', data: '2026-09-10' }), L({ id: 'C2', valor: 60, descricao: 'Pix recebido - Dona Ana', data: '2026-09-12' })])
  igual([claro.find((x) => x.l.id === 'C2').ligadoA, claro.find((x) => x.l.id === 'C1').liquido], ['C1', 30], 'antes de 01/11, mesmo nome e valor que cobre: liga sozinho')
  // candidatos: só os 10 dias antes
  const velho = cartao({ id: 'V1', valor: 500, descricao: 'Muito antigo', categoriaPluggy: 'Eating out', data: '2026-10-01' })
  const cands = sugerirLigacao(analisar([velho, jantar, volta]).find((x) => x.l.id === 'R1'), analisar([velho, jantar, volta]))
  igual(cands.map((x) => x.l.id), ['J1'], 'candidatos: só gastos dos 10 dias antes do reembolso')
}

// ---------------------------------------------------------------- resumo mês x categoria
{
  const itens = analisar([
    L({ id: 'm1', valor: 5000, descricao: 'Salário', tipoOp: 'PORTABILIDADE_SALARIO', data: '2026-09-05' }),
    cartao({ id: 'm2', valor: 200, descricao: 'Mercado A', categoriaPluggy: 'Groceries', data: '2026-09-06' }),
    cartao({ id: 'm3', valor: 800, descricao: 'Imobiliária', categoriaPluggy: 'Housing', data: '2026-09-10' }),
    L({ id: 'm4', valor: 5000, descricao: 'Salário', tipoOp: 'PORTABILIDADE_SALARIO', data: '2026-10-05' }),
    cartao({ id: 'm5', valor: 400, descricao: 'Mercado A', categoriaPluggy: 'Groceries', data: '2026-10-06' }),
    cartao({ id: 'm6', valor: 800, descricao: 'Imobiliária', categoriaPluggy: 'Housing', data: '2026-10-10' }),
    L({ id: 'm7', valor: 1000, descricao: 'Pagamento de fatura', categoriaPluggy: 'Credit card payment', data: '2026-10-11' }),
    cartao({ id: 'm8', valor: 300, descricao: 'Mercado A', categoriaPluggy: 'Groceries', data: '2026-11-03' }),
  ], { hoje: '2026-11-10' })
  const r = resumoMeses(itens, { hoje: '2026-11-10' })
  igual(r.meses.map((m) => m.mes), ['2026-09', '2026-10', '2026-11'], 'um mês por coluna, em ordem')
  igual([r.meses[0].categorias['Alimentação'], r.meses[1].categorias['Alimentação']], [200, 400], 'célula mês x categoria')
  igual(r.meses[1].baldes, { Fixos: 800, 'Dia a dia': 400, Porquinho: 0 }, 'totais por balde do mês')
  igual([r.meses[1].gasto, r.meses[1].entrou, r.meses[1].sobrou], [1200, 5000, 3800], 'gastou, entrou e sobrou (a fatura paga não conta)')
  igual(r.media['Alimentação'], 300, 'média = só meses completos (set e out; novembro ainda corre)')
  igual(r.completos, 2, 'dois meses completos')
  igual(contraMedia(400, 300), '+33% que a média', 'comparação com a média: +33%')
  igual(contraMedia(150, 300), '50% abaixo da média', 'e abaixo da média')
  igual(contraMedia(0, 300), '', 'sem gasto, sem comparação')
}

// ---------------------------------------------------------------- respostas do JV viram revisão e regra
{
  const l = cartao({ id: 'Q1', valor: 80, descricao: 'Loja Nova 1/3', categoriaPluggy: 'Services', data: '2026-11-08' })
  const r = respostaDoJV(l, { categoria: 'Presentes', balde: 'Dia a dia', nota: 'presente do Lu', usarSempre: true }, 1000)
  igual([r.revisao.id, r.revisao.valor.categoria, r.revisao.valor.origem, r.revisao.valor.mudou], [idRevisao('Q1'), 'Presentes', 'jv', 1000], 'resposta vira revisão com o id fin:rev:<id>')
  igual([r.regra.id, r.regra.valor.categoria, r.regra.valor.nome], [idRegra('loja:loja nova'), 'Presentes', 'Loja Nova'], '"Usar sempre" cria a regra pela chave da loja')
  ok(respostaDoJV(l, { categoria: 'Presentes' }, 1).regra === null, 'sem "Usar sempre" não cria regra')
  const depois = classificar(l, { revisoes: { Q1: r.revisao.valor }, regras: { 'loja:loja nova': r.regra.valor } })
  ok(depois.categoria === 'Presentes' && depois.duvida === null && depois.origem === 'revisao', 'depois de responder: categoria certa, sem dúvida')
  igual(reais(1234.5), 'R$ 1.234,50', 'reais formata em português')
  igual(reais(-30), '−R$ 30,00', 'e valor negativo leva o sinal')
}

// ---------------------------------------------------------------- estorno e IOF seguem a compra de origem (caso Localiza, inventado)
{
  const C = (id, data, valor, descricao, o = {}) => cartao({ id, data, valor, descricao, ...o })
  const itens = analisar([
    C('loc', '2026-12-02', 134.02, 'Locadora Teste', { categoriaPluggy: 'Travel' }),
    C('iofg', '2026-12-03', 4.69, 'IOF gerado por compra em moeda estrangeira', { categoriaPluggy: 'Taxes' }),
    C('iofv', '2026-12-03', -4.69, 'IOF de volta de Locadora Teste'),
    C('iofe', '2026-12-03', -4.69, 'Estorno de IOF de compra internacional', { tipoOp: 'ESTORNO' }),
    C('est', '2026-12-03', -134.02, 'Estorno de compra', { tipoOp: 'ESTORNO', categoriaPluggy: 'Shopping' }),
    C('aj', '2026-12-07', 4.69, 'Ajuste a débito', { tipoOp: 'ESTORNO' }),
    C('caf', '2026-12-08', 12, 'Café Teste', { categoriaPluggy: 'Eating out' }),
  ])
  const por = Object.fromEntries(itens.map((x) => [x.l.id, x.c]))
  const loc = por.loc
  ok(['iofg', 'iofv', 'iofe', 'est', 'aj'].every((id) => por[id].categoria === loc.categoria && por[id].balde === loc.balde), 'estorno, IOF e ajuste ficam com a categoria e o balde da compra')
  ok(['iofg', 'iofv', 'iofe', 'est', 'aj'].every((id) => !por[id].duvida && por[id].origem === 'compra'), 'e não viram pergunta')
  const sem = resumoSemana(itens, '2026-11-29'), sem2 = resumoSemana(itens, '2026-12-06')
  igual([sem.diaADia, sem2.diaADia], [0, 12], 'compra cancelada não mexe no Dia a dia: só o café conta')
  igual(dinheiro2(itens.filter((x) => x.c.categoria === loc.categoria).reduce((a, x) => a + x.liquido, 0)), 0, 'a compra cancelada soma zero na categoria dela')
  const rev = analisar([C('l2', '2026-12-02', 50, 'Loja X'), C('e2', '2026-12-03', -50, 'Estorno de compra')], { revisoes: { e2: { categoria: 'Outros', balde: 'Dia a dia' } } })
  igual(rev[1].c.categoria, 'Outros', 'se o JV escolheu a categoria do estorno, ela vale')
}

// ---------------------------------------------------------------- saldo do Porquinho (inventado)
{
  const { saldoPorquinho } = await import('../financas-nucleo.mjs')
  const C = (id, data, valor, descricao, o = {}) => cartao({ id, data, valor, descricao, ...o })
  const base = [
    C('bike', '2026-11-19', 900, 'Loja de Bicicleta Teste', { categoriaPluggy: 'Shopping' }),
    C('pao1', '2026-11-20', 100, 'Padaria Teste', { categoriaPluggy: 'Eating out' }),
    C('voo', '2026-11-21', 700, 'Companhia Aerea Teste', { categoriaPluggy: 'Airport and airlines' }),
    C('pao2', '2026-11-24', 600, 'Padaria Teste', { categoriaPluggy: 'Eating out' }),
    C('cel', '2026-11-25', 2000, 'Loja de Celular Teste', { categoriaPluggy: 'Shopping' }),
    C('pao3', '2026-12-08', 50, 'Padaria Teste', { categoriaPluggy: 'Eating out' }),
  ]
  const revisoes = { bike: { categoria: 'Compras', balde: 'Porquinho', origem: 'jv' }, cel: { categoria: 'Compras', balde: 'Porquinho', deReserva: true, origem: 'planilha' } }
  const itens = analisar(base, { revisoes })
  const ps = saldoPorquinho(itens, '2026-12-09', { verba: 500, inicio: '2026-11-15' })
  igual(ps.semanas.map((w) => w.domingo), ['2026-11-15', '2026-11-22', '2026-11-29', '2026-12-06'], 'Porquinho: uma linha por semana desde o início')
  igual(ps.semanas.map((w) => w.saldo), [-500, -600, -100, -100], 'bike desconta, sobras quitam, estouro desconta, semana atual só soma no domingo')
  igual(ps.semanas[1].compras, 0, 'compra paga com a reserva não pesa no Porquinho')
  ok(!itens.find((x) => x.l.id === 'voo').c.balde || saldoPorquinho(itens, '2026-11-21', { inicio: '2026-11-15' }).semanas[0].compras === 900, 'viagem não pesa no Porquinho (sai da caixinha de Viagens)')
  igual(saldoPorquinho(itens, '2026-11-10', { inicio: '2026-11-15' }).semanas.length, 0, 'antes do início não há saldo')
}

function dinheiro2(v) { return Math.round(v * 100) / 100 }

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTudo certo.')
