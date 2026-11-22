// Selo das Finanças: a nuvem guarda lançamentos que ela mesma não consegue reabrir.
// "Selar" = cifrar para uma chave PÚBLICA (ECDH P-256). Só quem tem a privada (celular e PC, guardada cifrada com a chave
// dos dados) abre. O MESMO arquivo roda na nuvem (Cloudflare Worker), no celular, no PC (WebView2) e no Node.
//
// Formato do texto: `s1.<chave-efêmera-pública-crua-b64url>.<iv-b64url>.<cifrado-b64url>`
//   - chave efêmera nova P-256 a cada selo (65 bytes crus, 0x04 + X + Y)
//   - segredo = ECDH(efêmera privada, pública do destino) -> HKDF-SHA256 (sal vazio, info "jj-financas-v1") -> AES-GCM-256
//   - AES-GCM com IV de 12 bytes; dado adicional = id do lançamento (não dá para trocar o conteúdo de um lançamento pelo de outro)
//   - conteúdo = JSON UTF-8
const te = new TextEncoder()
const td = new TextDecoder()
const cr = globalThis.crypto
const INFO = te.encode('jj-financas-v1')
const CURVA = { name: 'ECDH', namedCurve: 'P-256' }

const paraB64 = (u8) => {
  let s = ''
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000))
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const deB64 = (t) => {
  const s = atob(String(t).replace(/-/g, '+').replace(/_/g, '/'))
  const u = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i)
  return u
}

/** Par novo. `publica` e `privada` são JWK (objetos JSON). A privada nunca sai do aparelho (só cifrada com a chave dos dados). */
export async function gerarPar() {
  const par = await cr.subtle.generateKey(CURVA, true, ['deriveBits'])
  const pub = await cr.subtle.exportKey('jwk', par.publicKey), priv = await cr.subtle.exportKey('jwk', par.privateKey)
  return { publica: { kty: pub.kty, crv: pub.crv, x: pub.x, y: pub.y }, privada: { kty: priv.kty, crv: priv.crv, x: priv.x, y: priv.y, d: priv.d } }
}

const soPublica = (jwk) => ({ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, ext: true })
const importarPublica = (jwk) => cr.subtle.importKey('jwk', soPublica(jwk), CURVA, true, [])
const importarPrivada = (jwk) => cr.subtle.importKey('jwk', { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d, ext: true }, CURVA, false, ['deriveBits'])

async function chaveAes(privadaKey, publicaKey) {
  const bits = await cr.subtle.deriveBits({ name: 'ECDH', public: publicaKey }, privadaKey, 256)
  const base = await cr.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey'])
  return cr.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: INFO }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

/**
 * Sela `valor` (qualquer JSON) para a chave pública `publica` (JWK). `id` entra como dado adicional.
 * `efemera` ({publica, privada} JWK) e `iv` só são passados em testes (vetor fixo).
 */
export async function selar(publica, id, valor, { efemera = null, iv = null } = {}) {
  const par = efemera || await gerarPar()
  const efPriv = await importarPrivada(par.privada)
  const aes = await chaveAes(efPriv, await importarPublica(publica))
  const nonce = iv || cr.getRandomValues(new Uint8Array(12))
  const ct = await cr.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: te.encode(String(id)) }, aes, te.encode(JSON.stringify(valor)))
  const raw = new Uint8Array(await cr.subtle.exportKey('raw', await importarPublica(par.publica)))
  return `s1.${paraB64(raw)}.${paraB64(nonce)}.${paraB64(new Uint8Array(ct))}`
}

/**
 * Selador de uma rodada: UMA chave efêmera e UMA derivação para vários selos (cada um com IV sorteado próprio).
 * O formato não muda (cada texto carrega a mesma efêmera). Serve à nuvem, onde o tempo de processamento por chamada é curto:
 * a derivação ECDH é a parte cara; o AES por lançamento é barato.
 */
export async function criarSelador(publica) {
  const par = await gerarPar()
  const aes = await chaveAes(await importarPrivada(par.privada), await importarPublica(publica))
  const epk = paraB64(new Uint8Array(await cr.subtle.exportKey('raw', await importarPublica(par.publica))))
  return async (id, valor) => {
    const nonce = cr.getRandomValues(new Uint8Array(12))
    const ct = await cr.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: te.encode(String(id)) }, aes, te.encode(JSON.stringify(valor)))
    return `s1.${epk}.${paraB64(nonce)}.${paraB64(new Uint8Array(ct))}`
  }
}

// Chaves AES já derivadas (por privada + efêmera): selos da mesma rodada abrem sem refazer o ECDH.
const derivadas = new Map()
/** Abre um selo com a privada (JWK). Lança erro se a privada, o id ou o conteúdo estiverem errados. */
export async function abrirSelado(privada, id, texto) {
  const [v, epk, iv, ct] = String(texto).split('.')
  if (v !== 's1' || !epk || !iv || !ct) throw new Error('formato desconhecido')
  const k = privada.x + '.' + epk
  let aes = derivadas.get(k)
  if (!aes) {
    const efPub = await cr.subtle.importKey('raw', deB64(epk), CURVA, true, [])
    aes = await chaveAes(await importarPrivada(privada), efPub)
    if (derivadas.size > 200) derivadas.clear()
    derivadas.set(k, aes)
  }
  const pt = await cr.subtle.decrypt({ name: 'AES-GCM', iv: deB64(iv), additionalData: te.encode(String(id)) }, aes, deB64(ct))
  return JSON.parse(td.decode(pt))
}

/** Só confere a forma do texto (a nuvem usa para recusar o que não é selo). */
export const pareceSelo = (t) => typeof t === 'string' && /^s1\.[\w-]{86,90}\.[\w-]{16}\.[\w-]+$/.test(t)
