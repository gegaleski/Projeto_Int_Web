<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import jsQR from 'jsqr'
import { Camera, CameraOff, RotateCcw } from 'lucide-vue-next'
import api from '../services/api'
import {
  estimarPoseQr,
  focalAproximada,
  type CantosQr,
} from '../utils/poseQrCode'
import {
  criarModelo,
  nomeTipo,
  tipoEquipamento,
  type ModeloEquipamento,
} from '../utils/modelosEquipamentos'

interface Equipamento {
  id: number
  codigo_patrimonial: string
  nome: string
  numero_serie: string
  localizacao: string
  responsavel: string
  status: string
  descricao: string
}

interface OrdemServico {
  id: number
  equipamento: number | { id?: number }
  status: string
}

const LADO_MAXIMO_LEITURA = 640
const INTERVALO_LEITURA_MS = 60
const TEMPO_VISIVEL_MS = 400
const TEMPO_FADE_MS = 500
const SUAVIZACAO = 0.55
const LEITURAS_PARA_CONGELAR = 4
const ESPERA_APOS_VOLTAR_MS = 1500

const nomeStatus: Record<string, string> = {
  DISPONIVEL: 'Disponível',
  EM_USO: 'Em uso',
  EM_MANUTENCAO: 'Em manutenção',
  INATIVO: 'Inativo',
}

const corStatus: Record<string, string> = {
  DISPONIVEL: '#16a36a',
  EM_USO: '#3977dc',
  EM_MANUTENCAO: '#e69a32',
  INATIVO: '#8994a6',
}

const COR_NAO_RECONHECIDO = '#d64545'

const equipamentos = ref<Equipamento[]>([])
const ordens = ref<OrdemServico[]>([])
const carregandoDados = ref(true)
const erroDados = ref('')

const cameraAtiva = ref(false)
const iniciandoCamera = ref(false)
const erroCamera = ref('')
const qrDetectado = ref(false)
const modoInspecao = ref(false)
const textoLido = ref('')
const equipamentoAtual = ref<Equipamento | null>(null)

const video = ref<HTMLVideoElement | null>(null)
const canvasCena = ref<HTMLCanvasElement | null>(null)

const ordensAbertasAtual = computed(() =>
  equipamentoAtual.value ? ordensAbertas(equipamentoAtual.value.id) : 0,
)

const tipoAtual = computed(() =>
  equipamentoAtual.value
    ? tipoEquipamento(equipamentoAtual.value.nome, equipamentoAtual.value.descricao)
    : null,
)

function normalizarLista<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[]

  if (
    data &&
    typeof data === 'object' &&
    'results' in data &&
    Array.isArray((data as { results: unknown }).results)
  ) {
    return (data as { results: T[] }).results
  }

  return []
}

async function carregarDados() {
  carregandoDados.value = true
  erroDados.value = ''

  const [respostaEquipamentos, respostaOrdens] = await Promise.allSettled([
    api.get('/equipamentos/'),
    api.get('/ordens-servico/'),
  ])

  if (respostaEquipamentos.status === 'fulfilled') {
    equipamentos.value = normalizarLista<Equipamento>(
      respostaEquipamentos.value.data,
    )
  } else {
    erroDados.value =
      'Não foi possível carregar os equipamentos. Verifique a conexão com a API.'
  }

  if (respostaOrdens.status === 'fulfilled') {
    ordens.value = normalizarLista<OrdemServico>(respostaOrdens.value.data)
  }

  carregandoDados.value = false
}

function ordensAbertas(equipamentoId: number) {
  return ordens.value.filter(ordem => {
    const id =
      typeof ordem.equipamento === 'object'
        ? ordem.equipamento?.id
        : ordem.equipamento

    return (
      id === equipamentoId &&
      (ordem.status === 'ABERTA' || ordem.status === 'EM_ANDAMENTO')
    )
  }).length
}

function identificarEquipamento(texto: string) {
  const conteudo = texto.trim()
  const porId = (id: unknown) =>
    equipamentos.value.find(item => String(item.id) === String(id))
  const porCodigo = (codigo: unknown) => {
    const alvo = String(codigo).trim().toLowerCase()
    return equipamentos.value.find(
      item =>
        item.codigo_patrimonial?.toLowerCase() === alvo ||
        item.numero_serie?.toLowerCase() === alvo,
    )
  }

  try {
    const json = JSON.parse(conteudo)
    if (json && typeof json === 'object') {
      const encontrado =
        (json.codigo_patrimonial && porCodigo(json.codigo_patrimonial)) ||
        (json.id !== undefined && porId(json.id))
      if (encontrado) return encontrado
    }
  } catch {}

  const idNaUrl = conteudo.match(/equipamentos?\/(\d+)/i)?.[1]
  if (idNaUrl && porId(idNaUrl)) return porId(idNaUrl)

  const encontradoPorCodigo = porCodigo(conteudo)
  if (encontradoPorCodigo) return encontradoPorCodigo

  if (/^\d+$/.test(conteudo) && porId(conteudo)) return porId(conteudo)

  return (
    equipamentos.value.find(
      item =>
        item.codigo_patrimonial &&
        conteudo.toLowerCase().includes(item.codigo_patrimonial.toLowerCase()),
    ) || null
  )
}

let renderer: THREE.WebGLRenderer | null = null
let cena: THREE.Scene | null = null
let cameraCena: THREE.PerspectiveCamera | null = null
let ancora: THREE.Group | null = null
let cartao: THREE.Mesh | null = null
let texturaCartao: THREE.CanvasTexture | null = null
let canvasCartao: HTMLCanvasElement | null = null
let moldura: THREE.Mesh | null = null
let preenchimento: THREE.Mesh | null = null
let modelo: ModeloEquipamento | null = null
let controles: OrbitControls | null = null

let stream: MediaStream | null = null
let quadroAnimacao = 0
let ultimaLeitura = 0
let ultimaDeteccao = 0
let leiturasSeguidas = 0
let congelarAPartirDe = 0
let cantosSuavizados: CantosQr | null = null
let focal = 1
const canvasLeitura = document.createElement('canvas')
const contextoLeitura = canvasLeitura.getContext('2d', {
  willReadFrequently: true,
})

const LARGURA_CARTAO = 2.2
const ALTURA_CARTAO = LARGURA_CARTAO * (640 / 1024)
const Y_MODELO = 0.75
let yCartao = Y_MODELO + ALTURA_CARTAO / 2

function materiais(objeto: THREE.Mesh) {
  return objeto.material as THREE.MeshBasicMaterial
}

function aplicarOpacidade(objeto: THREE.Object3D, opacidade: number) {
  objeto.traverse(filho => {
    if (filho instanceof THREE.Mesh) {
      materiais(filho).opacity = (filho.userData.opacidadeBase ?? 1) * opacidade
    }
  })
}

function liberarObjeto(objeto: THREE.Object3D) {
  objeto.traverse(filho => {
    if (filho instanceof THREE.Mesh) {
      filho.geometry.dispose()
      materiais(filho).dispose()
    }
  })
}

function criarCena() {
  if (!canvasCena.value) return

  renderer = new THREE.WebGLRenderer({
    canvas: canvasCena.value,
    alpha: true,
    antialias: true,
  })
  renderer.setPixelRatio(1)
  renderer.setClearColor(0x000000, 0)

  cena = new THREE.Scene()
  cameraCena = new THREE.PerspectiveCamera(60, 1, 0.01, 1000)

  cena.add(new THREE.HemisphereLight(0xffffff, 0x445066, 1.6))
  const luz = new THREE.DirectionalLight(0xffffff, 2.2)
  luz.position.set(2, 4, 3)
  cena.add(luz)

  ancora = new THREE.Group()
  ancora.matrixAutoUpdate = false
  ancora.visible = false
  cena.add(ancora)

  const externo = 0.62
  const interno = 0.54
  const formato = new THREE.Shape()
  formato.moveTo(-externo, -externo)
  formato.lineTo(externo, -externo)
  formato.lineTo(externo, externo)
  formato.lineTo(-externo, externo)
  formato.lineTo(-externo, -externo)
  const furo = new THREE.Path()
  furo.moveTo(-interno, -interno)
  furo.lineTo(-interno, interno)
  furo.lineTo(interno, interno)
  furo.lineTo(interno, -interno)
  furo.lineTo(-interno, -interno)
  formato.holes.push(furo)

  moldura = new THREE.Mesh(
    new THREE.ShapeGeometry(formato),
    new THREE.MeshBasicMaterial({ transparent: true, depthTest: false }),
  )
  moldura.position.z = 0.01
  ancora.add(moldura)

  preenchimento = new THREE.Mesh(
    new THREE.PlaneGeometry(interno * 2, interno * 2),
    new THREE.MeshBasicMaterial({ transparent: true, depthTest: false }),
  )
  preenchimento.userData.opacidadeBase = 0.18
  ancora.add(preenchimento)

  canvasCartao = document.createElement('canvas')
  canvasCartao.width = 1024
  canvasCartao.height = 640
  texturaCartao = new THREE.CanvasTexture(canvasCartao)
  texturaCartao.colorSpace = THREE.SRGBColorSpace
  texturaCartao.anisotropy = renderer.capabilities.getMaxAnisotropy()

  cartao = new THREE.Mesh(
    new THREE.PlaneGeometry(LARGURA_CARTAO, ALTURA_CARTAO),
    new THREE.MeshBasicMaterial({
      map: texturaCartao,
      transparent: true,
      depthTest: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  )
  cartao.renderOrder = 2
  ancora.add(cartao)
}

function montarModelo() {
  if (!ancora || !cartao || !texturaCartao) return

  if (modelo) {
    ancora.remove(modelo.grupo)
    liberarObjeto(modelo.grupo)
    modelo = null
  }

  const equipamento = equipamentoAtual.value

  if (!equipamento) {
    cartao.visible = true
    yCartao = Y_MODELO + ALTURA_CARTAO / 2
    cartao.position.set(0, yCartao, 0.15)
    return
  }

  modelo = criarModelo(tipoAtual.value ?? 'generico', {
    corStatus: new THREE.Color(corStatus[equipamento.status] || corStatus.INATIVO),
    texturaTela: texturaCartao,
  })
  modelo.grupo.position.set(0, Y_MODELO, 0.05)
  ancora.add(modelo.grupo)

  cartao.visible = !modelo.usaTela
  yCartao = Y_MODELO + modelo.altura + 0.3 + ALTURA_CARTAO / 2
  cartao.position.set(0, yCartao, 0.05 + modelo.profundidade / 2)
}

function ajustarCena() {
  const elemento = video.value
  if (!renderer || !cameraCena || !elemento?.videoWidth) return

  const largura = elemento.videoWidth
  const altura = elemento.videoHeight
  focal = focalAproximada(largura, altura)

  renderer.setSize(largura, altura, false)
  cameraCena.aspect = largura / altura
  cameraCena.fov = THREE.MathUtils.radToDeg(2 * Math.atan(altura / (2 * focal)))
  cameraCena.updateProjectionMatrix()
}

function retanguloArredondado(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  largura: number,
  altura: number,
  raio: number | number[],
) {
  ctx.beginPath()
  ctx.roundRect(x, y, largura, altura, raio)
}

function textoLimitado(
  ctx: CanvasRenderingContext2D,
  texto: string,
  larguraMaxima: number,
) {
  if (ctx.measureText(texto).width <= larguraMaxima) return texto

  let cortado = texto
  while (cortado.length > 1 && ctx.measureText(`${cortado}…`).width > larguraMaxima) {
    cortado = cortado.slice(0, -1)
  }

  return `${cortado}…`
}

function desenharCartao() {
  if (!canvasCartao || !texturaCartao) return

  const ctx = canvasCartao.getContext('2d')
  if (!ctx) return

  const equipamento = equipamentoAtual.value
  const cor = equipamento
    ? corStatus[equipamento.status] || corStatus.INATIVO
    : COR_NAO_RECONHECIDO
  const fonte = 'Inter, "Segoe UI", Arial, sans-serif'
  const { width: largura, height: altura } = canvasCartao

  ctx.clearRect(0, 0, largura, altura)

  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)'
  retanguloArredondado(ctx, 8, 8, largura - 16, altura - 16, 40)
  ctx.fill()
  ctx.lineWidth = 6
  ctx.strokeStyle = cor
  ctx.stroke()

  ctx.fillStyle = cor
  retanguloArredondado(ctx, 8, 8, 28, altura - 16, [40, 0, 0, 40])
  ctx.fill()

  ctx.textBaseline = 'alphabetic'

  if (!equipamento) {
    ctx.fillStyle = COR_NAO_RECONHECIDO
    ctx.font = `700 58px ${fonte}`
    ctx.fillText('QR Code não reconhecido', 80, 140)
    ctx.fillStyle = '#52637b'
    ctx.font = `400 38px ${fonte}`
    ctx.fillText('Nenhum equipamento cadastrado', 80, 220)
    ctx.fillText('corresponde a este código.', 80, 270)
    ctx.fillStyle = '#8793a6'
    ctx.font = `400 32px ${fonte}`
    ctx.fillText(textoLimitado(ctx, `Conteúdo: ${textoLido.value}`, 860), 80, 380)
    texturaCartao.needsUpdate = true
    return
  }

  ctx.fillStyle = '#8793a6'
  ctx.font = `600 34px ${fonte}`
  ctx.fillText(equipamento.codigo_patrimonial || `#${equipamento.id}`, 80, 100)

  ctx.fillStyle = '#172b4d'
  ctx.font = `700 64px ${fonte}`
  ctx.fillText(textoLimitado(ctx, equipamento.nome || 'Equipamento', 860), 80, 178)

  const status = nomeStatus[equipamento.status] || equipamento.status || '—'
  ctx.font = `700 34px ${fonte}`
  const larguraSelo = ctx.measureText(status).width + 56
  ctx.fillStyle = `${cor}22`
  retanguloArredondado(ctx, 80, 210, larguraSelo, 62, 31)
  ctx.fill()
  ctx.fillStyle = cor
  ctx.fillText(status, 108, 253)

  const linhas: [string, string][] = [
    ['Localização', equipamento.localizacao || '—'],
    ['Responsável', equipamento.responsavel || '—'],
    ['Ordens abertas', String(ordensAbertas(equipamento.id))],
  ]

  linhas.forEach(([rotulo, valor], indice) => {
    const y = 350 + indice * 82
    ctx.fillStyle = '#8793a6'
    ctx.font = `400 34px ${fonte}`
    ctx.fillText(rotulo, 80, y)
    ctx.fillStyle = '#172b4d'
    ctx.font = `600 38px ${fonte}`
    ctx.fillText(textoLimitado(ctx, valor, 600), 350, y)
  })

  texturaCartao.needsUpdate = true
}

function aplicarCorStatus() {
  const equipamento = equipamentoAtual.value
  const cor = new THREE.Color(
    equipamento
      ? corStatus[equipamento.status] || corStatus.INATIVO
      : COR_NAO_RECONHECIDO,
  )

  if (moldura) materiais(moldura).color = cor
  if (preenchimento) materiais(preenchimento).color = cor
}

function lerQrCode() {
  const elemento = video.value
  if (!elemento?.videoWidth || !contextoLeitura) return

  const escala = Math.min(
    1,
    LADO_MAXIMO_LEITURA / Math.max(elemento.videoWidth, elemento.videoHeight),
  )
  const largura = Math.round(elemento.videoWidth * escala)
  const altura = Math.round(elemento.videoHeight * escala)

  canvasLeitura.width = largura
  canvasLeitura.height = altura
  contextoLeitura.drawImage(elemento, 0, 0, largura, altura)

  const imagem = contextoLeitura.getImageData(0, 0, largura, altura)
  const resultado = jsQR(imagem.data, largura, altura, {
    inversionAttempts: 'dontInvert',
  })

  if (!resultado) {
    leiturasSeguidas = 0
    return
  }

  const { topLeftCorner, topRightCorner, bottomRightCorner, bottomLeftCorner } =
    resultado.location
  const cantos = [
    topLeftCorner,
    topRightCorner,
    bottomRightCorner,
    bottomLeftCorner,
  ].map(ponto => ({ x: ponto.x / escala, y: ponto.y / escala })) as CantosQr

  cantosSuavizados = cantosSuavizados
    ? (cantosSuavizados.map((anterior, i) => ({
        x: anterior.x + (cantos[i].x - anterior.x) * SUAVIZACAO,
        y: anterior.y + (cantos[i].y - anterior.y) * SUAVIZACAO,
      })) as CantosQr)
    : cantos

  ultimaDeteccao = performance.now()

  if (resultado.data !== textoLido.value) {
    textoLido.value = resultado.data
    equipamentoAtual.value = identificarEquipamento(resultado.data)
    leiturasSeguidas = 0
    desenharCartao()
    aplicarCorStatus()
    montarModelo()
  }

  leiturasSeguidas++
}

function centroDoModelo() {
  if (!ancora || !modelo) return new THREE.Vector3()

  ancora.updateMatrixWorld(true)
  return new THREE.Box3()
    .setFromObject(modelo.grupo)
    .getCenter(new THREE.Vector3())
}

function entrarModoInspecao() {
  if (!cameraCena || !canvasCena.value || !ancora || !modelo) return

  video.value?.pause()
  modoInspecao.value = true
  qrDetectado.value = true
  ancora.visible = true
  aplicarOpacidade(ancora, 1)
  if (moldura) moldura.visible = false
  if (preenchimento) preenchimento.visible = false
  modelo.grupo.rotation.y = 0
  if (cartao) cartao.position.y = yCartao

  const centro = centroDoModelo()
  const distancia = centro.length()

  controles = new OrbitControls(cameraCena, canvasCena.value)
  controles.target.copy(centro)
  controles.enableDamping = true
  controles.dampingFactor = 0.08
  controles.minDistance = distancia * 0.25
  controles.maxDistance = distancia * 3
  controles.update()
  controles.saveState()
}

function centralizarModelo() {
  controles?.reset()
}

function sairModoInspecao() {
  controles?.dispose()
  controles = null

  if (cameraCena) {
    cameraCena.position.set(0, 0, 0)
    cameraCena.quaternion.identity()
    cameraCena.updateMatrixWorld()
  }

  if (moldura) moldura.visible = true
  if (preenchimento) preenchimento.visible = true

  modoInspecao.value = false
  leiturasSeguidas = 0
  cantosSuavizados = null
  ultimaDeteccao = 0
  congelarAPartirDe = performance.now() + ESPERA_APOS_VOLTAR_MS
}

async function voltarParaCamera() {
  sairModoInspecao()
  await video.value?.play()
}

function animar(agora: number) {
  quadroAnimacao = requestAnimationFrame(animar)

  if (!renderer || !cena || !cameraCena || !ancora || !video.value) return

  if (modoInspecao.value) {
    controles?.update()
    modelo?.animar(agora)
    renderer.render(cena, cameraCena)
    return
  }

  if (
    equipamentoAtual.value &&
    leiturasSeguidas >= LEITURAS_PARA_CONGELAR &&
    agora >= congelarAPartirDe
  ) {
    entrarModoInspecao()
    return
  }

  if (agora - ultimaLeitura >= INTERVALO_LEITURA_MS) {
    ultimaLeitura = agora
    lerQrCode()
  }

  const tempoSemQr = agora - ultimaDeteccao
  const opacidade =
    tempoSemQr <= TEMPO_VISIVEL_MS
      ? 1
      : Math.max(0, 1 - (tempoSemQr - TEMPO_VISIVEL_MS) / TEMPO_FADE_MS)

  qrDetectado.value = opacidade > 0

  if (opacidade > 0 && cantosSuavizados) {
    const pose = estimarPoseQr(
      cantosSuavizados,
      video.value.videoWidth,
      video.value.videoHeight,
      focal,
    )

    if (pose) {
      ancora.matrix.copy(pose)
      ancora.matrixWorldNeedsUpdate = true
    }
  } else {
    cantosSuavizados = null
  }

  ancora.visible = opacidade > 0

  aplicarOpacidade(ancora, opacidade)
  moldura?.scale.setScalar(1 + Math.sin(agora / 260) * 0.04)
  if (cartao) cartao.position.y = yCartao + Math.sin(agora / 600) * 0.04
  if (modelo) {
    modelo.grupo.rotation.y = Math.sin(agora / 1600) * 0.35
    modelo.animar(agora)
  }

  renderer.render(cena, cameraCena)
}

async function iniciarCamera() {
  erroCamera.value = ''

  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    erroCamera.value =
      'A câmera só funciona em conexão segura (HTTPS). Acesse o sistema pelo endereço https.'
    return
  }

  iniciandoCamera.value = true

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
    })

    if (!video.value) return

    video.value.srcObject = stream
    await video.value.play()

    if (!renderer) criarCena()
    ajustarCena()

    cameraAtiva.value = true
    quadroAnimacao = requestAnimationFrame(animar)
  } catch (error: any) {
    pararCamera()
    erroCamera.value =
      error?.name === 'NotAllowedError'
        ? 'Permissão da câmera negada. Libere o acesso nas configurações do navegador.'
        : error?.name === 'NotFoundError'
          ? 'Nenhuma câmera foi encontrada neste dispositivo.'
          : 'Não foi possível acessar a câmera.'
  } finally {
    iniciandoCamera.value = false
  }
}

function pararCamera() {
  if (modoInspecao.value) sairModoInspecao()
  cancelAnimationFrame(quadroAnimacao)
  stream?.getTracks().forEach(track => track.stop())
  stream = null

  if (video.value) video.value.srcObject = null
  if (ancora) ancora.visible = false
  renderer?.clear()

  cameraAtiva.value = false
  qrDetectado.value = false
  cantosSuavizados = null
}

function liberarCena() {
  if (cena) liberarObjeto(cena)
  modelo = null
  texturaCartao?.dispose()
  renderer?.dispose()
  renderer = null
}

onMounted(carregarDados)

onBeforeUnmount(() => {
  pararCamera()
  liberarCena()
})
</script>

<template>
  <section>
    <header class="mb-6">
      <h1 class="text-[27px] font-bold tracking-tight text-[#172b4d] max-[600px]:text-[23px]">
        Realidade aumentada
      </h1>
      <p class="mt-1 text-xs text-[#8793a6]">
        Leia o QR Code da etiqueta para ver o equipamento.
      </p>
    </header>

    <p
      v-if="erroDados"
      class="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800"
    >
      {{ erroDados }}
    </p>

    <div class="grid grid-cols-[minmax(0,1fr)_300px] gap-5 max-[1100px]:grid-cols-1">
      <div class="relative h-[70vh] min-h-[360px] overflow-hidden rounded-xl bg-[#1b2433]">
        <video
          ref="video"
          class="absolute inset-0 h-full w-full object-cover"
          autoplay
          muted
          playsinline
          @resize="ajustarCena"
        />

        <div v-if="modoInspecao" class="absolute inset-0 bg-black/40" />

        <canvas
          ref="canvasCena"
          class="absolute inset-0 h-full w-full touch-none object-cover"
          :class="modoInspecao ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none'"
        />

        <div
          v-if="!cameraAtiva"
          class="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center"
        >
          <button
            type="button"
            class="flex items-center gap-2 rounded-lg bg-[#2457a7] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1d4a91] disabled:opacity-60"
            :disabled="iniciandoCamera || carregandoDados"
            @click="iniciarCamera"
          >
            <Camera :size="16" />
            {{ carregandoDados ? 'Carregando...' : iniciandoCamera ? 'Abrindo...' : 'Abrir câmera' }}
          </button>

          <p v-if="erroCamera" class="max-w-[300px] text-xs text-red-300">
            {{ erroCamera }}
          </p>
        </div>

        <template v-else-if="modoInspecao">
          <p class="pointer-events-none absolute left-4 top-4 text-[11px] text-white/80">
            Arraste para girar o modelo
          </p>

          <div class="absolute bottom-4 right-4 flex gap-2">
            <button
              type="button"
              class="flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-[#52637b] hover:bg-[#f3f5fa]"
              title="Voltar à posição inicial"
              @click="centralizarModelo"
            >
              <RotateCcw :size="15" />
            </button>

            <button
              type="button"
              class="rounded-lg bg-white px-3 py-2 text-xs font-semibold text-[#2457a7] hover:bg-[#f3f5fa]"
              @click="voltarParaCamera"
            >
              Ler outro
            </button>
          </div>
        </template>

        <template v-else>
          <p class="absolute left-4 top-4 text-[11px] text-white/80">
            {{ qrDetectado ? 'QR Code encontrado' : 'Procurando QR Code...' }}
          </p>

          <button
            type="button"
            class="absolute bottom-4 right-4 flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-xs font-semibold text-[#52637b] hover:bg-[#f3f5fa]"
            @click="pararCamera"
          >
            <CameraOff :size="15" />
            Fechar câmera
          </button>
        </template>
      </div>

      <aside class="h-fit rounded-xl border border-[#e8edf4] bg-white p-5 shadow-sm">
        <p v-if="!textoLido" class="text-xs text-[#8793a6]">
          Nenhum equipamento lido.
        </p>

        <p v-else-if="!equipamentoAtual" class="break-all text-xs text-red-600">
          Equipamento não encontrado ({{ textoLido }}).
        </p>

        <template v-else>
          <span class="text-[11px] text-[#8793a6]">
            {{ equipamentoAtual.codigo_patrimonial }}
          </span>
          <h2 class="text-[15px] font-bold text-[#172b4d]">
            {{ equipamentoAtual.nome }}
          </h2>

          <dl class="mt-4 space-y-3 text-xs">
            <div>
              <dt class="text-[10px] font-semibold uppercase tracking-wide text-[#929daf]">Tipo</dt>
              <dd class="mt-1 text-[#34445d]">{{ nomeTipo[tipoAtual ?? 'generico'] }}</dd>
            </div>
            <div>
              <dt class="text-[10px] font-semibold uppercase tracking-wide text-[#929daf]">Status</dt>
              <dd class="mt-1" :style="{ color: corStatus[equipamentoAtual.status] || corStatus.INATIVO }">
                {{ nomeStatus[equipamentoAtual.status] || equipamentoAtual.status }}
              </dd>
            </div>
            <div>
              <dt class="text-[10px] font-semibold uppercase tracking-wide text-[#929daf]">Localização</dt>
              <dd class="mt-1 text-[#34445d]">{{ equipamentoAtual.localizacao || 'Não informada' }}</dd>
            </div>
            <div>
              <dt class="text-[10px] font-semibold uppercase tracking-wide text-[#929daf]">Responsável</dt>
              <dd class="mt-1 text-[#34445d]">{{ equipamentoAtual.responsavel || 'Não informado' }}</dd>
            </div>
            <div>
              <dt class="text-[10px] font-semibold uppercase tracking-wide text-[#929daf]">Número de série</dt>
              <dd class="mt-1 text-[#34445d]">{{ equipamentoAtual.numero_serie || 'Não informado' }}</dd>
            </div>
            <div>
              <dt class="text-[10px] font-semibold uppercase tracking-wide text-[#929daf]">Ordens abertas</dt>
              <dd class="mt-1 text-[#34445d]">{{ ordensAbertasAtual }}</dd>
            </div>
            <div v-if="equipamentoAtual.descricao">
              <dt class="text-[10px] font-semibold uppercase tracking-wide text-[#929daf]">Descrição</dt>
              <dd class="mt-1 whitespace-pre-wrap leading-5 text-[#34445d]">{{ equipamentoAtual.descricao }}</dd>
            </div>
          </dl>
        </template>
      </aside>
    </div>
  </section>
</template>
