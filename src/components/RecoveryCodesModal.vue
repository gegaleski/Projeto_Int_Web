<script setup lang="ts">
import { ref, watch } from 'vue'
import { isAxiosError } from 'axios'
import { X } from 'lucide-vue-next'
import RecoveryCodes from './RecoveryCodes.vue'
import { regenerateRecoveryCodes } from '../services/auth'

const emit = defineEmits<{
  close: []
}>()

const code = ref('')
const codes = ref<string[]>([])
const loading = ref(false)
const errorMessage = ref('')

watch(code, (value) => {
  code.value = value.replace(/\D/g, '').slice(0, 6)
})

async function generate() {
  if (loading.value) return

  if (!/^\d{6}$/.test(code.value)) {
    errorMessage.value = 'Informe um código válido de seis dígitos.'
    return
  }

  errorMessage.value = ''
  loading.value = true

  try {
    codes.value = await regenerateRecoveryCodes(code.value)
  } catch (error: unknown) {
    if (!isAxiosError(error) || !error.response) {
      errorMessage.value =
        'Não foi possível confirmar a geração. Seus códigos anteriores ' +
        'podem ter sido cancelados: aguarde o próximo código do ' +
        'autenticador e gere novamente.'
    } else if (error.response.status === 429) {
      errorMessage.value = 'Muitas tentativas. Tente novamente mais tarde.'
    } else if (error.response.status === 401) {
      errorMessage.value = 'Sua sessão expirou. Saia e entre novamente.'
    } else {
      errorMessage.value =
        error.response.data?.detail ||
        'Não foi possível gerar os códigos. Tente novamente.'
    }
  } finally {
    code.value = ''
    loading.value = false
  }
}
</script>

<template>
  <div
    class="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-[#0D1D33]/60 p-4"
  >
    <section
      class="my-auto w-full max-w-md rounded-xl bg-white p-6 shadow-2xl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="recovery-codes-title"
    >
      <header class="mb-4 flex items-start justify-between gap-3">
        <h2 id="recovery-codes-title" class="text-lg font-bold text-[#172B4D]">
          Códigos de recuperação
        </h2>

        <button
          v-if="!codes.length"
          type="button"
          class="grid h-8 w-8 place-items-center rounded-lg text-[#718096] hover:bg-slate-100"
          aria-label="Fechar"
          :disabled="loading"
          @click="emit('close')"
        >
          <X :size="19" />
        </button>
      </header>

      <RecoveryCodes
        v-if="codes.length"
        :codes="codes"
        continue-label="Concluir"
        @done="emit('close')"
      />

      <form v-else class="flex flex-col gap-4" @submit.prevent="generate">
        <p class="text-sm leading-relaxed text-[#64748b]">
          Ao gerar novos códigos, <strong>os anteriores deixam de funcionar</strong>.
          Se você acabou de entrar, aguarde o próximo código do aplicativo
          autenticador.
        </p>

        <label class="flex flex-col gap-2 text-sm font-semibold text-[#334155]">
          Código do autenticador
          <input
            v-model="code"
            type="text"
            inputmode="numeric"
            autocomplete="one-time-code"
            placeholder="000000"
            maxlength="6"
            required
            :disabled="loading"
            class="rounded-lg border border-[#d5deea] px-3 py-3 text-center font-semibold tracking-[0.35em] outline-none focus:border-[#2457a7]"
          />
        </label>

        <p
          v-if="errorMessage"
          class="rounded-lg bg-red-50 p-3 text-xs text-red-700"
          role="alert"
        >
          {{ errorMessage }}
        </p>

        <button
          type="submit"
          class="rounded-lg bg-[#2457a7] px-4 py-3 text-sm font-semibold text-white hover:bg-[#1d4788] disabled:opacity-50"
          :disabled="loading"
        >
          {{ loading ? 'Gerando...' : 'Gerar novos códigos' }}
        </button>
      </form>
    </section>
  </div>
</template>
