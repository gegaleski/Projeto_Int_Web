import { Matrix4 } from 'three'

export interface Ponto {
  x: number
  y: number
}

export type CantosQr = [Ponto, Ponto, Ponto, Ponto]

const CANTOS_OBJETO: CantosQr = [
  { x: -0.5, y: 0.5 },
  { x: 0.5, y: 0.5 },
  { x: 0.5, y: -0.5 },
  { x: -0.5, y: -0.5 },
]

export function focalAproximada(largura: number, altura: number) {
  return Math.max(largura, altura) / (2 * Math.tan((70 * Math.PI) / 360))
}

function resolverSistema(a: number[][], b: number[]) {
  const n = b.length
  const m = a.map((linha, i) => [...linha, b[i]])

  for (let coluna = 0; coluna < n; coluna++) {
    let pivo = coluna
    for (let linha = coluna + 1; linha < n; linha++) {
      if (Math.abs(m[linha][coluna]) > Math.abs(m[pivo][coluna])) pivo = linha
    }

    if (Math.abs(m[pivo][coluna]) < 1e-10) return null
    ;[m[coluna], m[pivo]] = [m[pivo], m[coluna]]

    for (let linha = coluna + 1; linha < n; linha++) {
      const fator = m[linha][coluna] / m[coluna][coluna]
      for (let k = coluna; k <= n; k++) m[linha][k] -= fator * m[coluna][k]
    }
  }

  const x = new Array<number>(n).fill(0)
  for (let linha = n - 1; linha >= 0; linha--) {
    let soma = m[linha][n]
    for (let k = linha + 1; k < n; k++) soma -= m[linha][k] * x[k]
    x[linha] = soma / m[linha][linha]
  }

  return x
}

function homografia(origem: CantosQr, destino: CantosQr) {
  const a: number[][] = []
  const b: number[] = []

  for (let i = 0; i < 4; i++) {
    const { x, y } = origem[i]
    const { x: u, y: v } = destino[i]
    a.push([x, y, 1, 0, 0, 0, -u * x, -u * y])
    b.push(u)
    a.push([0, 0, 0, x, y, 1, -v * x, -v * y])
    b.push(v)
  }

  const h = resolverSistema(a, b)
  return h ? [...h, 1] : null
}

function normalizar(v: number[]) {
  const tamanho = Math.hypot(v[0], v[1], v[2])
  return [v[0] / tamanho, v[1] / tamanho, v[2] / tamanho]
}

function produtoVetorial(a: number[], b: number[]) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ]
}

export function estimarPoseQr(
  cantos: CantosQr,
  largura: number,
  altura: number,
  focal: number,
) {
  const h = homografia(CANTOS_OBJETO, cantos)
  if (!h) return null

  const cx = largura / 2
  const cy = altura / 2

  const coluna = (j: number) => [
    (h[j] - cx * h[6 + j]) / focal,
    (h[3 + j] - cy * h[6 + j]) / focal,
    h[6 + j],
  ]

  const h1 = coluna(0)
  const h2 = coluna(1)
  const h3 = coluna(2)

  let escala = 2 / (Math.hypot(...h1) + Math.hypot(...h2))
  if (h3[2] * escala < 0) escala = -escala

  const r1 = normalizar(h1.map(valor => valor * escala))
  const r3 = normalizar(produtoVetorial(r1, h2.map(valor => valor * escala)))
  const r2 = produtoVetorial(r3, r1)
  const t = h3.map(valor => valor * escala)

  return new Matrix4().set(
    r1[0], r2[0], r3[0], t[0],
    -r1[1], -r2[1], -r3[1], -t[1],
    -r1[2], -r2[2], -r3[2], -t[2],
    0, 0, 0, 1,
  )
}
