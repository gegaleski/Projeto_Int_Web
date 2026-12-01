<script setup lang="ts">
import { ref, watch } from 'vue'
import QRCode from 'qrcode'
import {
  Eye,
  EyeOff,
  Mail,
  LockKeyhole,
  Check,
  Diamond,
  ShieldCheck,
  Monitor,
  Boxes,
  Activity,
  UserPlus,
  ArrowLeft,
  KeyRound,
  Smartphone,
} from 'lucide-vue-next'

import {
  login,
  confirmMFASetup,
  verifyMFA,
  verifyMFARecoveryCode,
} from '../services/auth'
import RecoveryCodes from '../components/RecoveryCodes.vue'

const emit = defineEmits<{
  authenticated: []
  'go-to-register': []
}>()

type LoginStep = 'credentials' | 'mfa' | 'recovery-codes'

const email = ref('')
const password = ref('')
const rememberAccess = ref(true)
const showPassword = ref(false)

const errorMessage = ref('')
const infoMessage = ref('')
const loading = ref(false)

const step = ref<LoginStep>('credentials')
const challenge = ref('')
const setupRequired = ref(false)
const otpauthUri = ref('')
const qrCodeDataUrl = ref('')

const mfaCode = ref('')
const recoveryCode = ref('')
const useRecoveryCode = ref(false)
const newRecoveryCodes = ref<string[]>([])

watch(mfaCode, (value) => {
  mfaCode.value = value.replace(/\D/g, '').slice(0, 6)
})

async function handleLogin() {
  errorMessage.value = ''
  infoMessage.value = ''

  if (!email.value.trim() || !password.value) {
    errorMessage.value = 'Preencha seu e-mail e sua senha para continuar.'
    return
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value)) {
    errorMessage.value = 'Informe um endereço de e-mail válido.'
    return
  }

  loading.value = true

  try {
    const response = await login(
      email.value,
      password.value,
      rememberAccess.value,
    )

    challenge.value = response.challenge
    setupRequired.value = response.setup_required
    otpauthUri.value = response.otpauth_uri || ''

    if (setupRequired.value) {
      if (!otpauthUri.value) {
        throw new Error('O servidor não retornou o endereço de configuração MFA.')
      }

      qrCodeDataUrl.value = await QRCode.toDataURL(
        otpauthUri.value,
        {
          width: 220,
          margin: 2,
          errorCorrectionLevel: 'M',
        },
      )

      infoMessage.value = 'Configure seu aplicativo autenticador para continuar.'
    } else {
      infoMessage.value = 'Informe o código de seis dígitos do seu autenticador.'
    }

    step.value = 'mfa'
    password.value = ''
  } catch (error: unknown) {
    console.error('Erro ao autenticar:', error)

    errorMessage.value = obterMensagemErro(
      error,
      'E-mail ou senha incorretos. Verifique suas credenciais.',
    )
  } finally {
    loading.value = false
  }
}

async function handleMFA() {
  errorMessage.value = ''
  infoMessage.value = ''

  if (useRecoveryCode.value) {
    if (!recoveryCode.value.trim()) {
      errorMessage.value = 'Informe seu código de recuperação.'
      return
    }
  } else if (!/^\d{6}$/.test(mfaCode.value)) {
    errorMessage.value = 'Informe um código válido de seis dígitos.'
    return
  }

  loading.value = true

  try {
    if (useRecoveryCode.value) {
      await verifyMFARecoveryCode(
        challenge.value,
        recoveryCode.value,
      )
    } else if (setupRequired.value) {
      newRecoveryCodes.value = await confirmMFASetup(
        challenge.value,
        mfaCode.value,
      )

      otpauthUri.value = ''
      qrCodeDataUrl.value = ''
      mfaCode.value = ''
      step.value = 'recovery-codes'
      return
    } else {
      await verifyMFA(
        challenge.value,
        mfaCode.value,
      )
    }

    mfaCode.value = ''
    recoveryCode.value = ''

    emit('authenticated')
  } catch (error: unknown) {
    console.error('Erro ao verificar MFA:', error)

    errorMessage.value = obterMensagemErro(
      error,
      'Não foi possível validar o código. Verifique e tente novamente.',
    )
  } finally {
    loading.value = false
  }
}

function obterMensagemErro(
  error: unknown,
  mensagemPadrao: string,
): string {
  const axiosError = error as {
    response?: {
      data?: {
        detail?: string
        non_field_errors?: string[]
        code?: string[]
        challenge?: string[]
      }
    }
    message?: string
  }

  const data = axiosError.response?.data

  if (data?.detail) {
    return data.detail
  }

  if (data?.non_field_errors?.[0]) {
    return data.non_field_errors[0]
  }

  if (data?.code?.[0]) {
    return data.code[0]
  }

  if (data?.challenge?.[0]) {
    return data.challenge[0]
  }

  if (axiosError.message === 'Network Error') {
    return 'Não foi possível conectar ao servidor. Verifique se o Django está em execução.'
  }

  return mensagemPadrao
}

function voltarParaLogin() {
  step.value = 'credentials'

  challenge.value = ''
  setupRequired.value = false
  otpauthUri.value = ''
  qrCodeDataUrl.value = ''

  mfaCode.value = ''
  recoveryCode.value = ''
  useRecoveryCode.value = false

  errorMessage.value = ''
  infoMessage.value = ''
}

function recoverPassword() {
  errorMessage.value = ''
  infoMessage.value = 'A recuperação de senha será disponibilizada em uma próxima etapa.'
}
</script>

<template>
  <main class="login-page">
    <section class="brand-panel">
      <header class="brand-header">
        <img
          src="../assets/images/labcontrol_logo.png"
          alt="Logo LabControl"
          class="brand-logo"
        />

        <div class="brand-name">
          <strong>LabControl</strong>
          <span>GESTÃO DE LABORATÓRIOS E ATIVOS</span>
        </div>
      </header>

      <div class="brand-content">
        <div class="brand-badge">
          <Check :size="14" />
          <span>Patrimônio de TI rastreável</span>
        </div>

        <h1>Gestão de ativos do Laboratório de Informática.</h1>

        <p class="brand-description">
          Controle computadores, switches, monitores e periféricos —
          patrimônio, chamados e movimentações internas em um único painel.
        </p>

        <div class="brand-stats">
          <div class="stat-item">
            <Monitor :size="19" />
            <strong>Gestão</strong>
            <span>de equipamentos</span>
          </div>

          <div class="stat-item">
            <Boxes :size="19" />
            <strong>Controle</strong>
            <span>de patrimônio</span>
          </div>

          <div class="stat-item">
            <Activity :size="19" />
            <strong>Histórico</strong>
            <span>de movimentações</span>
          </div>
        </div>
      </div>

      <div class="brand-decoration decoration-one"></div>
      <div class="brand-decoration decoration-two"></div>

      <footer class="brand-footer">
        <span>© 2026 LabControl</span>
        <span>Gestão inteligente de ativos</span>
      </footer>
    </section>

    <section class="form-panel">
      <div class="login-card">
        <div class="login-heading">
          <span class="welcome-label">
            {{ step === 'credentials' ? 'ACESSO AO SISTEMA' : 'AUTENTICAÇÃO EM DUAS ETAPAS' }}
          </span>

          <h2>
            {{
              step === 'credentials'
                ? 'Bem-vindo(a)!'
                : step === 'recovery-codes'
                  ? 'Guarde seus códigos'
                  : setupRequired
                    ? 'Configure sua segurança'
                    : 'Verificação de segurança'
            }}
          </h2>

          <p v-if="step === 'credentials'">
            Acesse o painel do Laboratório de Informática.
          </p>

          <p v-else-if="step === 'recovery-codes'">
            A autenticação em duas etapas foi ativada.
          </p>

          <p v-else-if="setupRequired">
            Configure seu aplicativo autenticador para proteger sua conta.
          </p>

          <p v-else>
            Confirme sua identidade para acessar o LabControl.
          </p>
        </div>

        <form
          v-if="step === 'credentials'"
          class="login-form"
          @submit.prevent="handleLogin"
        >
          <div class="field-group">
            <label for="email">
              E-mail corporativo <span>*</span>
            </label>

            <div class="input-wrapper">
              <Mail :size="19" class="input-icon" />

              <input
                id="email"
                v-model="email"
                type="email"
                placeholder="seu.email@instituicao.edu.br"
                autocomplete="username"
                required
                :disabled="loading"
              />
            </div>
          </div>

          <div class="field-group">
            <label for="password">
              Senha <span>*</span>
            </label>

            <div class="input-wrapper">
              <LockKeyhole :size="19" class="input-icon" />

              <input
                id="password"
                v-model="password"
                :type="showPassword ? 'text' : 'password'"
                placeholder="Digite sua senha"
                autocomplete="current-password"
                required
                :disabled="loading"
              />

              <button
                type="button"
                class="password-toggle"
                :aria-label="showPassword ? 'Ocultar senha' : 'Mostrar senha'"
                @click="showPassword = !showPassword"
              >
                <EyeOff v-if="showPassword" :size="19" />
                <Eye v-else :size="19" />
              </button>
            </div>
          </div>

          <div class="form-options">
            <label class="remember-option">
              <input
                v-model="rememberAccess"
                type="checkbox"
                :disabled="loading"
              />

              <span>Lembrar meu acesso</span>
            </label>

            <button
              type="button"
              class="forgot-button"
              @click="recoverPassword"
            >
              Esqueci minha senha
            </button>
          </div>

          <div v-if="errorMessage" class="feedback error-feedback">
            {{ errorMessage }}
          </div>

          <div v-if="infoMessage" class="feedback info-feedback">
            {{ infoMessage }}
          </div>

          <button
            type="submit"
            class="login-button"
            :disabled="loading"
          >
            <Diamond :size="17" />
            <span>
              {{ loading ? 'Autenticando...' : 'Continuar' }}
            </span>
          </button>
        </form>

        <RecoveryCodes
          v-else-if="step === 'recovery-codes'"
          :codes="newRecoveryCodes"
          continue-label="Entrar no sistema"
          @done="emit('authenticated')"
        />

        <form
          v-else
          class="login-form"
          @submit.prevent="handleMFA"
        >
          <template v-if="setupRequired && !useRecoveryCode">
            <div class="flex flex-col items-center gap-4 rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-5">
              <div class="flex items-center gap-2 text-sm font-semibold text-[#334155]">
                <Smartphone :size="18" />
                Escaneie o QR Code
              </div>

              <div class="rounded-xl bg-white p-3 shadow-sm">
                <img
                  v-if="qrCodeDataUrl"
                  :src="qrCodeDataUrl"
                  alt="QR Code para configurar autenticação MFA"
                  class="h-[220px] w-[220px]"
                />
              </div>

              <p class="text-center text-xs leading-relaxed text-[#64748b]">
                Abra o Google Authenticator ou Microsoft Authenticator,
                escolha adicionar uma conta e escaneie o código acima.
              </p>
            </div>
          </template>

          <template v-if="!useRecoveryCode">
            <div class="field-group">
              <label for="mfa-code">
                Código de autenticação <span>*</span>
              </label>

              <div class="input-wrapper">
                <ShieldCheck :size="19" class="input-icon" />

                <input
                  id="mfa-code"
                  v-model="mfaCode"
                  type="text"
                  inputmode="numeric"
                  autocomplete="one-time-code"
                  placeholder="000000"
                  maxlength="6"
                  required
                  :disabled="loading"
                  class="text-center tracking-[0.35em] font-semibold"
                />
              </div>

              <p class="mt-1 text-xs text-[#8290a5]">
                Digite o código de seis dígitos exibido no aplicativo autenticador.
              </p>
            </div>
          </template>

          <template v-else>
            <div class="field-group">
              <label for="recovery-code">
                Código de recuperação <span>*</span>
              </label>

              <div class="input-wrapper">
                <KeyRound :size="19" class="input-icon" />

                <input
                  id="recovery-code"
                  v-model="recoveryCode"
                  type="text"
                  autocomplete="off"
                  placeholder="Digite seu código de recuperação"
                  required
                  :disabled="loading"
                />
              </div>

              <p class="mt-1 text-xs text-[#8290a5]">
                Cada código de recuperação pode ser utilizado apenas uma vez.
              </p>
            </div>
          </template>

          <div v-if="errorMessage" class="feedback error-feedback">
            {{ errorMessage }}
          </div>

          <div v-if="infoMessage" class="feedback info-feedback">
            {{ infoMessage }}
          </div>

          <button
            type="submit"
            class="login-button"
            :disabled="loading"
          >
            <ShieldCheck :size="17" />

            <span>
              {{
                loading
                  ? 'Verificando...'
                  : setupRequired && !useRecoveryCode
                    ? 'Ativar autenticação'
                    : 'Confirmar e entrar'
              }}
            </span>
          </button>

          <button
            v-if="!setupRequired"
            type="button"
            class="w-full text-center text-sm font-medium text-[#2457a7] hover:underline"
            :disabled="loading"
            @click="useRecoveryCode = !useRecoveryCode; errorMessage = ''; infoMessage = ''"
          >
            {{
              useRecoveryCode
                ? 'Usar código autenticador'
                : 'Usar código de recuperação'
            }}
          </button>

          <button
            type="button"
            class="inline-flex w-full items-center justify-center gap-2 py-2 text-sm text-[#64748b] hover:text-[#2457a7]"
            :disabled="loading"
            @click="voltarParaLogin"
          >
            <ArrowLeft :size="16" />
            Voltar ao login
          </button>
        </form>

        <div
          v-if="step === 'credentials'"
          class="my-5 flex items-center justify-center gap-2 text-xs text-[#8290a5]"
        >
          <span>Não tem uma conta?</span>

          <button
            type="button"
            class="inline-flex items-center gap-1 font-semibold text-[#2457a7] hover:underline"
            @click="emit('go-to-register')"
          >
            <UserPlus :size="14" />
            Cadastre-se
          </button>
        </div>

        <div class="security-notice">
          <ShieldCheck :size="17" />
          <span>Ambiente de acesso seguro</span>
        </div>
      </div>

      <span class="mobile-footer">© 2026 LabControl</span>
    </section>
  </main>
</template>
