import api from './api'

interface TokenResponse {
  access: string
  refresh: string
}

export interface MFAChallengeResponse {
  mfa_required: true
  setup_required: boolean
  challenge: string
  otpauth_uri?: string
}

interface RegisterData {
  nome: string
  email: string
  senha: string
}

export interface CurrentUser {
  nome: string
  email: string
  role: string
  status_aprovacao: string
}

function salvarTokens(response: TokenResponse): void {
  sessionStorage.setItem('labcontrol_access', response.access)
  sessionStorage.setItem('labcontrol_refresh', response.refresh)

  localStorage.removeItem('labcontrol_access')
  localStorage.removeItem('labcontrol_refresh')
}

function limparTokens(): void {
  sessionStorage.removeItem('labcontrol_access')
  sessionStorage.removeItem('labcontrol_refresh')

  localStorage.removeItem('labcontrol_access')
  localStorage.removeItem('labcontrol_refresh')
}

/**
 * Primeira etapa da autenticação Web.
 *
 * Valida e-mail e senha, mas não armazena JWT.
 * O backend retorna um desafio MFA para configuração
 * inicial ou verificação do código TOTP.
 */
export async function login(
  email: string,
  password: string,
  _rememberAccess = true,
): Promise<MFAChallengeResponse> {
  limparTokens()

  const response = await api.post<MFAChallengeResponse>(
    '/web/mfa/login/',
    {
      email: email.trim(),
      password,
    },
  )

  if (
    !response.data.mfa_required ||
    !response.data.challenge
  ) {
    throw new Error(
      'O servidor não retornou os dados necessários para autenticação MFA.',
    )
  }

  return response.data
}

/**
 * Confirma a configuração inicial do TOTP.
 *
 * O JWT somente é armazenado depois que o backend
 * confirma o primeiro código autenticador.
 */
export async function confirmMFASetup(
  challenge: string,
  code: string,
): Promise<string[]> {
  const response = await api.post<
    TokenResponse & { recovery_codes: string[] }
  >(
    '/web/mfa/setup/confirm/',
    {
      challenge,
      code: code.trim(),
    },
  )

  salvarTokens(response.data)

  return response.data.recovery_codes
}

export async function regenerateRecoveryCodes(
  code: string,
): Promise<string[]> {
  const response = await api.post<{ recovery_codes: string[] }>(
    '/web/mfa/recovery-codes/',
    { code: code.trim() },
  )

  return response.data.recovery_codes
}

/**
 * Confirma o código TOTP durante um login normal.
 */
export async function verifyMFA(
  challenge: string,
  code: string,
): Promise<void> {
  const response = await api.post<TokenResponse>(
    '/web/mfa/verify/',
    {
      challenge,
      code: code.trim(),
    },
  )

  salvarTokens(response.data)
}

/**
 * Autenticação utilizando um código de recuperação.
 *
 * Cada código de recuperação pode ser utilizado
 * somente uma vez.
 */
export async function verifyMFARecoveryCode(
  challenge: string,
  recoveryCode: string,
): Promise<void> {
  const response = await api.post<TokenResponse>(
    '/web/mfa/verify/',
    {
      challenge,
      recovery_code: recoveryCode.trim(),
    },
  )

  salvarTokens(response.data)
}

export async function registerUser(data: RegisterData): Promise<void> {
  await api.post('/cadastro/', {
    nome: data.nome.trim(),
    email: data.email.trim(),
    senha: data.senha,
  })
}

export function getCurrentUser(): CurrentUser | null {
  const token = sessionStorage.getItem('labcontrol_access')

  if (!token) {
    return null
  }

  try {
    const payload = token.split('.')[1]

    if (!payload) {
      return null
    }

    const base64 = payload
      .replace(/-/g, '+')
      .replace(/_/g, '/')

    const paddedBase64 = base64.padEnd(
      Math.ceil(base64.length / 4) * 4,
      '=',
    )

    const decoded = decodeURIComponent(
      atob(paddedBase64)
        .split('')
        .map((char) =>
          `%${char.charCodeAt(0).toString(16).padStart(2, '0')}`,
        )
        .join(''),
    )

    const data = JSON.parse(decoded)

    return {
      nome: data.nome || '',
      email: data.email || '',
      role: data.role || '',
      status_aprovacao: data.status_aprovacao || '',
    }
  } catch (error) {
    console.error('Erro ao identificar usuário:', error)
    return null
  }
}

export function logout(): void {
  limparTokens()
}

export function isAuthenticated(): boolean {
  return !!sessionStorage.getItem('labcontrol_access')
}
