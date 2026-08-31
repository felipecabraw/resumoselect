export type PasswordValidation = {
  code: 'invalid_password' | 'password_mismatch'
  message: string
}

export function validatePasswordChange(password: string, confirmation: string): PasswordValidation | null {
  if (password.length < 8) {
    return {
      code: 'invalid_password',
      message: 'A senha precisa ter pelo menos 8 caracteres.',
    }
  }
  if (password !== confirmation) {
    return {
      code: 'password_mismatch',
      message: 'As senhas não coincidem.',
    }
  }
  return null
}
