# Política de Segurança

## Princípios de segurança do ResumoSelect

- **Armazenamento local em SQLite:** seus resumos, pastas, imagens e lixeira ficam no seu próprio computador por padrão.
- **OCR 100% local:** o reconhecimento de texto em imagens roda localmente via Tesseract, sem envio para servidores externos.
- **Sincronização opcional isolada por conta:** quando o usuário opta por fazer login, os dados na nuvem são protegidos por *Row-Level Security (RLS)* estrito por `auth.uid()` no PostgreSQL e bucket privado no Storage.
- **Nenhuma credencial sensível no código-fonte:** chaves privadas e segredos de servidor não fazem parte deste repositório.

## Como reportar uma vulnerabilidade

Se você encontrar uma falha de segurança (por exemplo, validação de arquivos importados, XSS/sanitização HTML, permissões de banco ou armazenamento local):

1. **Não publique detalhes exploráveis** em issues públicas.
2. Utilize a aba **Security → Advisories → Report a vulnerability** no GitHub para reporte privado responsável.
3. Inclua a versão afetada (ex.: `v0.6.0`), os passos para reprodução e o impacto estimado.
