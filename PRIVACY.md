# Política de Privacidade — ResumoSelect

**Última atualização:** 18 de dezembro de 2026  
**Mantenedor:** `@servidor_ia_br`

## 1. Uso local sem conta
O ResumoSelect funciona integralmente no seu computador sem necessidade de cadastro. Textos, imagens capturadas, pastas, lixeira, histórico e preferências ficam gravados localmente em banco SQLite. O OCR em português é executado localmente no dispositivo.

## 2. Sincronização opcional na nuvem
Se você escolher criar ou conectar uma conta para sincronizar seus resumos entre computadores, o aplicativo envia suas pastas, resumos e imagens (em bucket privado) para a sua conta no Supabase, protegidos por Row Level Security (`auth.uid() = user_id`). Você pode sair da conta a qualquer momento mantendo seus dados locais.

## 3. Sem coleta financeira
O ResumoSelect é 100% gratuito sob Licença MIT e não coleta dados de cartão de crédito, CPF ou cobranças recorrentes. Contribuições via Pix ocorrem diretamente no aplicativo do seu banco.

## 4. Backups locais
Backups automáticos são gravados em `Documentos\ResumoSelect Backups` para facilitar a recuperação em caso de falha do equipamento.

## 5. Telemetria anônima de produto (opt-out)
Para acompanhar a adoção de atualizações, estabilidade e uso agregado de recursos (como exportação ou cliques em "Apoiar via Pix"), o aplicativo envia métricas estritamente anônimas associadas a um identificador aleatório local (`install_id` UUID). **Nenhum texto de resumo, título, imagem, e-mail ou endereço IP é coletado.** Você pode desativar o envio a qualquer momento em **Preferências → Privacidade e métricas anônimas**.
