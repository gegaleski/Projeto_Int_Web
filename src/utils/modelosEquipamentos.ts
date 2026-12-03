import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

export type TipoEquipamento =
  | 'monitor'
  | 'notebook'
  | 'computador'
  | 'switch'
  | 'roteador'
  | 'access_point'
  | 'servidor'
  | 'impressora'
  | 'projetor'
  | 'nobreak'
  | 'generico'

export const nomeTipo: Record<TipoEquipamento, string> = {
  monitor: 'Monitor',
  notebook: 'Notebook',
  computador: 'Computador',
  switch: 'Switch',
  roteador: 'Roteador',
  access_point: 'Access point',
  servidor: 'Servidor',
  impressora: 'Impressora',
  projetor: 'Projetor',
  nobreak: 'Nobreak',
  generico: 'Equipamento',
}

const PALAVRAS_CHAVE: [TipoEquipamento, RegExp][] = [
  ['notebook', /\b(notebook|laptop|macbook|ultrabook|chromebook)\b/],
  ['monitor', /\b(monitor|tela|display|lcd|televisao|tv|all[- ]?in[- ]?one)\b/],
  ['servidor', /\b(servidor|server|rack|nas|storage)\b/],
  ['switch', /\b(switch|comutador|hub)\b/],
  ['roteador', /\b(roteador|router|modem|gateway|firewall)\b/],
  ['access_point', /\b(access ?point|ap|wi-?fi|unifi|antena)\b/],
  ['impressora', /\b(impressora|printer|multifuncional|scanner|plotter)\b/],
  ['projetor', /\b(projetor|projector|data ?show)\b/],
  ['nobreak', /\b(no-?break|ups|estabilizador)\b/],
  ['computador', /\b(computador|desktop|cpu|gabinete|pc|workstation|micro)\b/],
]

export function tipoEquipamento(...textos: (string | null | undefined)[]) {
  const texto = textos
    .filter(Boolean)
    .join(' ')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

  return PALAVRAS_CHAVE.find(([, padrao]) => padrao.test(texto))?.[0] ?? 'generico'
}

export interface ModeloEquipamento {
  grupo: THREE.Group
  altura: number
  profundidade: number
  usaTela: boolean
  animar: (tempo: number) => void
}

interface Opcoes {
  corStatus: THREE.Color
  texturaTela: THREE.Texture
}

const cores = {
  corpo: 0x2b2f36,
  corpoClaro: 0xd9dde3,
  detalhe: 0x14171c,
  metal: 0x9aa3ad,
  porta: 0x0b0d10,
  vidro: 0x1c3d6e,
  led: 0x3ddc84,
  papel: 0xf7f7f2,
}

export function criarModelo(
  tipo: TipoEquipamento,
  { corStatus, texturaTela }: Opcoes,
): ModeloEquipamento {
  const grupo = new THREE.Group()
  const leds: { mesh: THREE.Mesh; fase: number; velocidade: number }[] = []

  const material = (cor: THREE.ColorRepresentation, extras = {}) =>
    new THREE.MeshStandardMaterial({
      color: cor,
      roughness: 0.55,
      metalness: 0.15,
      transparent: true,
      ...extras,
    })

  const caixa = (
    largura: number,
    altura: number,
    profundidade: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    raio = 0,
    pai: THREE.Object3D = grupo,
  ) => {
    const geometria =
      raio > 0
        ? new RoundedBoxGeometry(largura, altura, profundidade, 3, raio)
        : new THREE.BoxGeometry(largura, altura, profundidade)
    const mesh = new THREE.Mesh(geometria, mat)
    mesh.position.set(x, y, z)
    pai.add(mesh)
    return mesh
  }

  const led = (
    x: number,
    y: number,
    z: number,
    cor: THREE.ColorRepresentation = cores.led,
    tamanho = 0.035,
    pisca = true,
    pai: THREE.Object3D = grupo,
  ) => {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(tamanho, 10, 8),
      new THREE.MeshBasicMaterial({ color: cor, transparent: true }),
    )
    mesh.position.set(x, y, z)
    pai.add(mesh)
    if (pisca) {
      leds.push({ mesh, fase: Math.random() * 10, velocidade: 0.004 + Math.random() * 0.012 })
    }
    return mesh
  }

  const tela = (largura: number, altura: number, pai: THREE.Object3D) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(largura, altura),
      new THREE.MeshBasicMaterial({
        map: texturaTela,
        transparent: true,
        toneMapped: false,
      }),
    )
    pai.add(mesh)
    return mesh
  }

  const faixaStatus = (largura: number, y: number, z: number) =>
    caixa(largura, 0.04, 0.02, new THREE.MeshBasicMaterial({ color: corStatus, transparent: true }), 0, y, z)

  const corpo = material(cores.corpo)
  const detalhe = material(cores.detalhe)
  const porta = material(cores.porta, { roughness: 0.9 })
  const metal = material(cores.metal, { metalness: 0.7, roughness: 0.35 })

  let altura = 1
  let profundidade = 1
  let usaTela = false

  switch (tipo) {
    case 'monitor': {
      caixa(0.95, 0.05, 0.6, metal, 0, 0.025, 0.3, 0.02)
      caixa(0.14, 0.62, 0.08, metal, 0, 0.36, 0.22, 0.03)
      caixa(2.4, 1.55, 0.1, corpo, 0, 1.4, 0.32, 0.04)
      const painel = tela(2.24, 1.4, grupo)
      painel.position.set(0, 1.42, 0.375)
      faixaStatus(0.5, 0.67, 0.375)
      led(1.08, 0.665, 0.375, corStatus, 0.025, false)
      altura = 2.18
      profundidade = 0.6
      usaTela = true
      break
    }

    case 'notebook': {
      caixa(2.2, 0.08, 1.4, metal, 0, 0.04, 0.7, 0.03)
      caixa(1.95, 0.01, 0.7, detalhe, 0, 0.085, 0.58)
      caixa(0.7, 0.01, 0.35, material(0x5b626c), 0, 0.085, 1.12)
      const tampa = new THREE.Group()
      tampa.position.set(0, 0.08, 0.02)
      tampa.rotation.x = -0.22
      grupo.add(tampa)
      caixa(2.2, 1.4, 0.05, metal, 0, 0.7, 0, 0.03, tampa)
      const painel = tela(2.04, 1.275, tampa)
      painel.position.set(0, 0.72, 0.03)
      led(0.95, 0.12, 1.4, corStatus, 0.025, false)
      altura = 1.45
      profundidade = 1.4
      usaTela = true
      break
    }

    case 'computador': {
      caixa(0.85, 1.75, 1.6, corpo, 0, 0.9, 0.8, 0.05)
      caixa(0.86, 0.06, 1.5, detalhe, 0, 0.03, 0.8)
      caixa(0.7, 0.18, 0.02, detalhe, 0, 1.55, 1.605)
      for (let i = 0; i < 6; i++) caixa(0.55, 0.03, 0.02, porta, 0, 0.45 + i * 0.1, 1.605)
      caixa(0.1, 0.06, 0.02, porta, -0.15, 1.25, 1.605)
      caixa(0.1, 0.06, 0.02, porta, 0.0, 1.25, 1.605)
      led(0.22, 1.25, 1.62, corStatus, 0.05, false)
      led(0.22, 1.12, 1.62, cores.led, 0.02)
      altura = 1.8
      profundidade = 1.6
      break
    }

    case 'switch': {
      caixa(2.7, 0.3, 1.1, material(0x3a4049), 0, 0.15, 0.55, 0.02)
      caixa(0.12, 0.3, 0.06, metal, -1.39, 0.15, 1.05)
      caixa(0.12, 0.3, 0.06, metal, 1.39, 0.15, 1.05)
      for (let fileira = 0; fileira < 2; fileira++) {
        for (let i = 0; i < 12; i++) {
          const x = -1.05 + i * 0.17 + Math.floor(i / 6) * 0.08
          const y = 0.08 + fileira * 0.12
          caixa(0.12, 0.085, 0.04, porta, x, y, 1.1)
          led(x + 0.04, y + 0.05, 1.12, cores.led, 0.012)
        }
      }
      for (let i = 0; i < 2; i++) caixa(0.16, 0.1, 0.04, metal, 1.0 + i * 0.2, 0.14, 1.1)
      led(-1.2, 0.2, 1.12, corStatus, 0.03, false)
      altura = 0.3
      profundidade = 1.1
      break
    }

    case 'roteador': {
      caixa(1.8, 0.3, 1.2, corpo, 0, 0.2, 0.6, 0.08)
      for (const x of [-0.6, 0.6]) caixa(0.15, 0.05, 0.15, detalhe, x, 0.025, 0.6)
      ;[-0.65, 0, 0.65].forEach((x, i) => {
        const antena = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.2, 12), detalhe)
        antena.position.set(x, 0.9, 0.1)
        antena.rotation.z = (1 - i) * 0.18
        grupo.add(antena)
      })
      for (let i = 0; i < 6; i++) led(-0.5 + i * 0.2, 0.26, 1.21, i === 0 ? corStatus : cores.led, 0.025, i > 0)
      altura = 1.5
      profundidade = 1.2
      break
    }

    case 'access_point': {
      const disco = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.9, 0.18, 48), material(cores.corpoClaro))
      disco.rotation.x = Math.PI / 2
      disco.position.set(0, 0.9, 0.09)
      grupo.add(disco)
      const anel = new THREE.Mesh(
        new THREE.TorusGeometry(0.35, 0.03, 12, 48),
        new THREE.MeshBasicMaterial({ color: corStatus, transparent: true }),
      )
      anel.position.set(0, 0.9, 0.19)
      grupo.add(anel)
      leds.push({ mesh: anel, fase: 0, velocidade: 0.002 })
      altura = 1.8
      profundidade = 0.2
      break
    }

    case 'servidor': {
      caixa(1.5, 2.4, 1.2, material(0x1d2026), 0, 1.2, 0.6, 0.03)
      for (let u = 0; u < 5; u++) {
        const y = 0.35 + u * 0.42
        caixa(1.3, 0.34, 0.05, material(0x3a4049), 0, y, 1.2)
        for (let d = 0; d < 4; d++) caixa(0.2, 0.08, 0.02, porta, -0.35 + d * 0.24, y + 0.06, 1.23)
        led(0.5, y + 0.06, 1.24, cores.led, 0.025)
        led(0.5, y - 0.07, 1.24, 0x4aa3ff, 0.025)
      }
      led(-0.55, 2.3, 1.22, corStatus, 0.04, false)
      altura = 2.4
      profundidade = 1.2
      break
    }

    case 'impressora': {
      const plastico = material(cores.corpoClaro)
      caixa(2.0, 0.85, 1.5, plastico, 0, 0.45, 0.75, 0.06)
      caixa(1.6, 0.05, 0.5, detalhe, 0, 0.15, 1.65)
      caixa(1.4, 0.4, 0.05, plastico, 0, 1.05, 0.15, 0.02)
      const papel = new THREE.Mesh(
        new THREE.PlaneGeometry(1.1, 0.7),
        material(cores.papel, { side: THREE.DoubleSide }),
      )
      papel.position.set(0, 1.15, 0.3)
      papel.rotation.x = -0.35
      grupo.add(papel)
      caixa(0.45, 0.2, 0.02, material(cores.vidro, { emissive: 0x0a2a55 }), 0.6, 0.7, 1.51)
      led(0.95, 0.7, 1.52, corStatus, 0.03, false)
      altura = 1.4
      profundidade = 1.5
      break
    }

    case 'projetor': {
      caixa(1.8, 0.55, 1.4, material(cores.corpoClaro), 0, 0.35, 0.7, 0.08)
      for (const x of [-0.7, 0.7]) caixa(0.1, 0.08, 0.1, detalhe, x, 0.04, 1.1)
      const lente = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.15, 32), detalhe)
      lente.rotation.x = Math.PI / 2
      lente.position.set(-0.45, 0.35, 1.45)
      grupo.add(lente)
      const vidro = new THREE.Mesh(
        new THREE.CircleGeometry(0.17, 32),
        new THREE.MeshBasicMaterial({ color: 0x9fd0ff, transparent: true }),
      )
      vidro.position.set(-0.45, 0.35, 1.53)
      grupo.add(vidro)
      const feixe = new THREE.Mesh(
        new THREE.ConeGeometry(0.6, 1.4, 32, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xbfe0ff,
          transparent: true,
          opacity: 0.18,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      )
      feixe.userData.opacidadeBase = 0.18
      feixe.rotation.x = -Math.PI / 2
      feixe.position.set(-0.45, 0.35, 2.23)
      grupo.add(feixe)
      for (let i = 0; i < 5; i++) caixa(0.04, 0.3, 0.02, porta, 0.4 + i * 0.1, 0.35, 1.41)
      led(0.6, 0.6, 1.2, corStatus, 0.03, false)
      altura = 0.65
      profundidade = 1.4
      break
    }

    case 'nobreak': {
      caixa(0.85, 1.4, 1.6, corpo, 0, 0.7, 0.8, 0.05)
      caixa(0.5, 0.22, 0.02, material(cores.vidro, { emissive: 0x0a2a55 }), 0, 1.1, 1.605)
      caixa(0.12, 0.12, 0.03, detalhe, -0.12, 0.8, 1.605)
      caixa(0.12, 0.12, 0.03, detalhe, 0.12, 0.8, 1.605)
      for (let i = 0; i < 5; i++) caixa(0.55, 0.025, 0.02, porta, 0, 0.2 + i * 0.08, 1.605)
      led(0.28, 0.8, 1.62, corStatus, 0.035, false)
      altura = 1.4
      profundidade = 1.6
      break
    }

    default: {
      caixa(1.3, 1.0, 1.0, corpo, 0, 0.5, 0.5, 0.08)
      caixa(0.9, 0.5, 0.02, detalhe, 0, 0.55, 1.005)
      led(0.45, 0.2, 1.02, corStatus, 0.04, false)
      altura = 1.0
      profundidade = 1.0
    }
  }

  grupo.traverse(objeto => {
    if (objeto instanceof THREE.Mesh) objeto.userData.opacidadeBase ??= 1
  })

  return {
    grupo,
    altura,
    profundidade,
    usaTela,
    animar(tempo) {
      for (const { mesh, fase, velocidade } of leds) {
        mesh.visible = Math.sin(tempo * velocidade + fase) > -0.6
      }
    },
  }
}
