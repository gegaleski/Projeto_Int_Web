<script setup lang="ts">
import { ref } from 'vue'
import { Copy, Download } from 'lucide-vue-next'

const props = defineProps<{
  codes: string[]
  continueLabel: string
}>()

const emit = defineEmits<{
  done: []
}>()

const saved = ref(false)
const message = ref('')

async function copyCodes() {
  try {
    await navigator.clipboard.writeText(props.codes.join('\n'))
    message.value = 'Códigos copiados. Guarde-os em um local seguro.'
  } catch {
    message.value = 'Não foi possível copiar. Baixe ou anote os códigos.'
  }
}

function downloadCodes() {
  const text = [
    'LabControl - códigos de recuperação do MFA',
    'Cada código pode ser usado uma única vez.',
    '',
    ...props.codes,
    '',
  ].join('\r\n')

  const url = URL.createObjectURL(
    new Blob([text], { type: 'text/plain;charset=utf-8' }),
  )
  const link = document.createElement('a')

  link.href = url
  link.download = 'labcontrol-codigos-de-recuperacao.txt'
  link.click()

  setTimeout(() => URL.revokeObjectURL(url), 1000)
  message.value = 'Download iniciado. Confira se o arquivo foi salvo.'
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <p class="rounded-lg bg-amber-50 p-3 text-xs leading-relaxed text-amber-800">
      <strong>Guarde estes códigos agora: eles não serão exibidos novamente.</strong>
      Use um deles para entrar se perder o acesso ao aplicativo autenticador.
      Cada código funciona uma única vez.
    </p>

    <ul
      class="grid grid-cols-2 gap-2 rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-4 text-center font-mono text-sm font-semibold text-[#172b4d]"
      aria-label="Códigos de recuperação"
    >
      <li v-for="code in codes" :key="code">{{ code }}</li>
    </ul>

    <div class="grid grid-cols-2 gap-2">
      <button
        type="button"
        class="inline-flex items-center justify-center gap-2 rounded-lg border border-[#d5deea] px-3 py-2.5 text-xs font-semibold text-[#2457a7] hover:bg-[#f2f6fc]"
        @click="copyCodes"
      >
        <Copy :size="16" />
        Copiar
      </button>

      <button
        type="button"
        class="inline-flex items-center justify-center gap-2 rounded-lg border border-[#d5deea] px-3 py-2.5 text-xs font-semibold text-[#2457a7] hover:bg-[#f2f6fc]"
        @click="downloadCodes"
      >
        <Download :size="16" />
        Baixar
      </button>
    </div>

    <p v-if="message" class="text-xs text-[#64748b]" role="status">
      {{ message }}
    </p>

    <label class="flex cursor-pointer items-center gap-2 text-sm text-[#334155]">
      <input v-model="saved" type="checkbox" />
      <span>Guardei meus códigos em um local seguro</span>
    </label>

    <button
      type="button"
      class="rounded-lg bg-[#2457a7] px-4 py-3 text-sm font-semibold text-white hover:bg-[#1d4788] disabled:cursor-not-allowed disabled:opacity-50"
      :disabled="!saved"
      @click="emit('done')"
    >
      {{ continueLabel }}
    </button>
  </div>
</template>
