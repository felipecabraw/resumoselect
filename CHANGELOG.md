# Changelog

Todas as alterações relevantes do ResumoSelect serão registradas neste arquivo, seguindo o formato do [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e versionamento semântico.

## [0.6.4] - 2026-12-26

### Adicionado

- Ícone de **Avisos** posicionado ao lado direito do botão de modo noturno na barra superior do aplicativo desktop, exibindo automaticamente as correções e melhorias de cada atualização além dos comunicados publicados manualmente pelo criador (com indicador visual de avisos não lidos).
- Acesso direto à **Área do aluno** na landing page (`#/entrar` e `#/criar-conta`) para cadastro gratuito, login e acompanhamento de avisos das atualizações.
- **Painel do Admin** exclusivo na conta do criador (`#/admin` e `/admin`), integrando o painel de **Métricas** em tempo real, o gerenciador completo de publicação manual de **Avisos** (`telemetry.announcements` no Supabase com RLS e RPCs administrativas) e estrutura modular pronta para novos recursos administrativos.

### Corrigido

- Corrige definitivamente a condição de corrida em que capturas feitas durante uma sincronização em andamento podiam ser apagadas ao término do envio: implementada proteção em três camadas com sequência monotônica condicional (`change_seq`) no SQLite/outbox, bloqueio de auto-eco e proteção de pendências locais no `cloudSync.ts`, e mesclagem segura em memória (`cloudSyncMerge.ts`) com `updatedAt` monotônico no `App.tsx`.

## [0.6.3] - 2026-12-20

### Adicionado

- Telemetria anônima (*privacy-first*, sem textos, imagens, e-mails ou IP) no aplicativo desktop e na landing page, com controle de desativação (*opt-out*) em **Preferências → Privacidade e métricas anônimas** e documentação em `PRIVACY.md`.
- Painel administrativo de métricas em `/metricas` (`#/metricas`), protegido por login Supabase de administrador, com contagem em tempo real de aplicativos abertos online, downloads reais do GitHub Releases, DAU/WAU/MAU, retenção D1/D7, cliques em **Apoiar via Pix**, funil de conversão e adoção de recursos.
- Schema `telemetry` no Supabase com RLS forçado, RPCs validadas e testes pgTAP automatizados.

## [0.6.2] - 2026-12-20

### Adicionado

- Seção editorial de **Contato e suporte** na landing page com canais oficiais do criador e do projeto (`@felipecabraw` no Instagram e X, `@servidor_ia_br` no Instagram e `felipecabraw@gmail.com` para e-mail e suporte do ResumoSelect).
- Acesso direto a suporte e abertura de tickets de bugs no aplicativo desktop ("Encontrou bugs? Entre em contato com o suporte e abra um ticket.") no painel lateral direito, no menu **Ajuda** e na janela **Sobre**.

## [0.6.1] - 2026-12-20

### Adicionado

- Nova identidade visual vibrante em tema claro e escuro com botões coloridos por função, destaque de apoio voluntário via Pix, acesso visível para login opcional na nuvem e janelas de contexto redesenhadas.
- Suporte direto à restauração de backups `.json` legados, arquivos portáteis `.resumoselect` e bancos `.sqlite` pelo menu **Restaurar backup**, pelo botão **Abrir…** e pelo painel de sincronização na nuvem.
- Testes automatizados pgTAP para RLS, permissões e concorrência otimista do schema `cloud_sync`.

### Corrigido

- Corrige erro `permission denied for table assets` ao sincronizar resumos com imagens na nuvem.
- Corrige quebra de layout horizontal em resumos com títulos longos e garante visibilidade total do rodapé da barra lateral em todos os tamanhos de monitor.
- Corrige compatibilidade de `audio_runtime.rs` com compilações Rust mais recentes e atualiza a pipeline assinada de atualização automática (auto-update).

## [0.6.0] - 2026-12-09

### Adicionado

- Aplicação agora 100% gratuita e de código aberto sob **Licença MIT**, mantida por `@servidor_ia_br`, sem planos pagos nem vinculação a pagamentos.
- Apoio voluntário via **Pix** com QR Code oficial e botões de cópia rápida integrados no aplicativo e na landing page.
- Redesign da interface desktop (paleta Grafite & Esmeralda, responsividade multi-monitor) e nova landing page editorial sem clichês visuais.
- Sincronização em nuvem vinculada à conta via Supabase (pastas, resumos, lixeira sincronizada, histórico de revisões e imagens em Storage privado), com fila offline, isolamento local por conta, cópias automáticas de conflito e migração explícita de resumos locais.
- Biblioteca por matéria com pastas, busca sem acentos, ordenação, seleção múltipla, movimentação e lixeira em lote.
- Abertura de DOCX e formato portátil `.resumoselect`, com prévia e importação como cópia editável.
- Integração opcional de importação/exportação com Google Drive e Google Docs no Windows; requer cliente OAuth desktop e homologação conforme `docs/google-drive-setup.md`.
- Backups versão 2 preservam pastas; restauração apresenta conflitos e cria snapshot SQLite antes de alterar dados.

### Corrigido

- Fechamento permanece bloqueado se a gravação e a recuperação falharem.
- Documentos corrompidos são isolados, preservando os dados originais e a abertura dos documentos íntegros.
- Capturas recebidas durante operações da biblioteca são reaplicadas; alvos enviados à lixeira geram uma cópia de recuperação.
- Imagens JPEG/WebP de DOCX são convertidas para PNG, com os limites de dimensões do armazenamento nativo.
- Testes de acesso usam data controlada; dependências atualizadas para corrigir os alertas de vulnerabilidade identificados.

## [0.5.2] - 2026-09-21

### Corrigido

- Atualiza `rustls` para uma versão corrigida, removendo o bloqueio de auditoria de segurança da release.
- Mantém as correções de áudio dos atalhos, backup automático e latência incluídas na versão anterior.

## [0.5.1] - 2026-09-21

### Corrigido

- Sons dos atalhos passam a usar a reprodução nativa do Windows com fallback para o runtime persistente, cobrindo endpoints de áudio que estavam silenciosos.
- O backup automático interpreta timestamps antigos corretamente e não reinicia em loop quando encontra valores inválidos.
- Atalhos de captura respondem mais rápido, com validação de licença no início da captura e polling de clipboard mais curto.
- O teste nativo do som confirma que a reprodução começa imediatamente quando o endpoint já está pronto.

## [0.5.0] - 2026-09-13

### Alterado

- Área de edição ampliada e centralizada pela caixa de conteúdo, mantendo os controles de movimentação na margem externa.
- Seletores de cor do texto e marca-texto compactados em grades visuais sem rótulos que ocupem a barra.
- Identidade visual do acesso com Google atualizada para usar as cores reconhecíveis da marca.
- Hero da landing page substituído por um carrossel responsivo com telas reais do aplicativo, controles por teclado e pausa automática ao foco ou hover.
- Hierarquia visual da vitrine de produto alinhada à paleta do ResumoSelect, sem o rótulo de janela que destoava da primeira dobra.

### Adicionado

- Confirmação de senha no cadastro manual, no aplicativo e no portal web, com bloqueio quando os campos não coincidem.
- Confirmação de cadastro por código de seis dígitos também no portal web, com reenvio controlado e recuperação de senha por callback HTTPS.
- Estado de pagamento anual pendente na área da conta, com consulta explícita do status confirmado pelo servidor.
- Reuso e persistência do `orderId` entre o aplicativo e o portal, permitindo reconciliar o checkout depois do retorno do navegador.
- Prévia da landing agora inclui a confirmação sonora de abertura de novo tópico, usando o mesmo perfil do aplicativo desktop.

### Corrigido

- Menus de cores agora usam superfície opaca e camada própria, sem sobreposição das ferramentas de mesclagem.
- Runtime de áudio mantém a confirmação enfileirada durante a troca da saída padrão, incluindo a alternância entre Bluetooth e alto-falantes do computador, sem alterar os sons existentes.
- O atualizador não instala mais uma versão automaticamente ao iniciar: apresenta a atualização e aguarda a confirmação do usuário.
- Falhas inesperadas ao salvar documentos interrompem a preparação da atualização; o backup alternativo só é usado para a indisponibilidade conhecida da licença.
- Erros desconhecidos do provedor de autenticação e cobrança não são exibidos no portal ou no checkout.
- Atualizações normais de acesso passaram a consultar a entitlement protegida; a provisão de trial, dispositivo e licença fica reservada ao onboarding ou reparo.

## [0.5.0-beta.9] - 2026-08-23

### Corrigido

- Autoriza os hosts oficiais usados pelos campos seguros do Mercado Pago no ambiente de teste do WebView2.
- Impede que uma consulta de pagamento antiga feche o formulário mensal recém-aberto.

## [0.5.0-beta.8] - 2026-08-23

### Alterado

- A assinatura mensal agora usa autorização recorrente com cartão tokenizado pelo SDK oficial do Mercado Pago.
- A tela comercial apresenta estados claros de preparação, autorização, processamento, aprovação e recusa.
- O indicador de processamento aparece somente no plano selecionado; o Checkout Pro anual foi preservado.

### Segurança

- Acesso pago continua sendo concedido somente após pagamento aprovado, com idempotência e reconciliação no servidor.

## [0.5.0-beta.7] - 2026-08-15

### Adicionado

- Formatação de texto por seleção, com itálico, cor do texto e marca-texto em cores selecionáveis.
- Atalho alternativo de captura: selecione um texto e pressione a rodinha do mouse; `Alt + A` continua sendo o atalho principal.
- Persistência do conteúdo rico e preservação da formatação inline ao mesclar blocos.
- Onboarding comercial com nome completo, confirmação por código de seis dígitos e teste gratuito de sete dias sem cartão.

### Alterado

- Barras de edição e organização de blocos receberam hierarquia visual mais clara, incluindo o comando “Mesclar acima”.
- Landing page comercial foi ampliada para apresentar o aplicativo, recursos, planos e teste gratuito de forma mais direta.

### Corrigido

- Menu do marca-texto deixou de ser cortado pela área rolável do editor.
- Barra compacta de tópicos não empilha nem corta o texto do botão de mesclagem.
- Após o fim do teste, leitura, exportação e backup continuam disponíveis; criação, captura e edição exigem assinatura.

## [0.5.0-beta.4] - 2026-08-12

### Alterado

- O menu lateral passa a manter a navegação limpa, sem barras de rolagem visíveis.
- O controle de atualização fica junto à identificação do desenvolvedor, e os avisos aparecem em uma área própria, separada do status do documento.
- Os diálogos Sobre, Ajuda e Termos e privacidade foram reorganizados para uma apresentação mais clara e consistente com a fase beta final.

### Removido

- Área de apoio voluntário, convite após exportação e pagamento por Pix. A experiência comercial passa a usar somente o período gratuito de sete dias e os planos Pro.

### Corrigido

- A confirmação de novos cadastros passa a usar um código de seis dígitos dentro do aplicativo, sem redirecionamento para `localhost`.
- Códigos expirados e limites de reenvio exibem mensagens claras em português.
- O atualizador não interrompe mais o trabalho ao detectar uma versão: salva as
  alterações pendentes, cria um snapshot de recuperação, baixa e instala
  automaticamente o artefato assinado e reinicia o aplicativo para concluir.
- Dependências transitivas `postcss`, `nanoid` e `brace-expansion` foram
  atualizadas para corrigir vulnerabilidades conhecidas.

### Adicionado

- Regra atômica de licença vitalícia para os primeiros 50 cadastros elegíveis,
  com acesso gratuito de lançamento enquanto a cobrança estiver desativada.
- Fundação desativada do Checkout Pro: preferência hospedada, webhook assinado,
  consulta canônica do pagamento, idempotência, auditoria e emissão
  transacional de acesso por 30 dias após aprovação verificada.
- Estados acessíveis do atualizador: verificando, disponível, baixando, pronto
  para reiniciar e falha.

### Segurança

- Configuração exclusiva de release desabilita DevTools sem retirar a
  depuração dos builds de desenvolvimento.
- Checkout e webhook mantêm credenciais somente no servidor e nunca coletam
  dados de cartão no aplicativo.

## [0.5.0-beta.3] - 2026-08-06

### Alterado

- O login do aplicativo passa a destacar somente o teste gratuito de sete dias; os preços não aparecem enquanto a conta ainda tem acesso.
- Ao vencer o acesso, a aplicação bloqueia os recursos de edição e captura e abre o modal obrigatório de assinatura.
- O modal vencido exibe os planos de R$ 19,90 por 30 dias e R$ 159,90 por 12 meses, com opção de até 12 parcelas no cartão.
- Os botões de assinatura abrem os links comerciais da landing page; o checkout Mercado Pago continua como fallback quando os links do site não estão configurados.

## [0.5.0-beta.2] - 2026-08-05

### Alterado

- Primeira versão beta comercial com planos mensal e anual, Checkout Pro do Mercado Pago em ambiente de produção e distribuição assinada para Windows.
- Atualizações futuras passam a ser verificadas pelo aplicativo instalado por meio do feed público de releases.

## [0.5.0-beta.1] - 2026-07-26

### Adicionado

- Base segura do ResumoSelect Pro com conta, teste gratuito, licença assinada, limite de dispositivos e tolerância offline.
- O comando **Mesclar seleção** permite selecionar dois ou mais blocos de texto consecutivos e reuni-los na ordem do documento.
- O atalho Alt + Z possui confirmação sonora própria, inspirada no descarte de um item.

### Alterado

- Tópicos criados com Alt + Q aparecem e são exportados sempre em negrito.
- Parágrafos de texto e bullet points usam distribuição manual de palavras para garantir alinhamento justificado consistente no PDF.

### Corrigido

- A camada visual da seleção de captura não altera mais as cores dos pixels escolhidos; a janela de seleção é removida do compositor antes da leitura da tela.
- A mesclagem preserva a aparência do primeiro bloco formatado.

## [0.4.0] - 2026-07-23

### Adicionado

- Atualizações agora exigem salvamento pendente concluído e criam um backup de segurança antes da instalação quando existem documentos.
- Backups automáticos vêm ativados por padrão e são mantidos em `Documentos\ResumoSelect Backups`, fora dos dados internos do aplicativo.

### Corrigido

- O modal de Preferências passa a respeitar a altura disponível, permite rolagem e mantém as ações acessíveis em janelas menores.
- A versão vulnerável transitiva do DOMPurify foi atualizada e a auditoria npm voltou a registrar zero vulnerabilidades.

## [0.3.0-beta.7] - 2026-07-22

### Adicionado

- Textos capturados passam por normalização de fluxo para remover quebras artificiais introduzidas por PDFs, OCR e páginas web.
- Parágrafos reais, listas explícitas e palavras hifenizadas na mudança de linha são tratados separadamente.

### Corrigido

- Instalações e desinstalações futuras passam a preservar sempre o banco local de documentos; a remoção do executável não pode mais apagar o histórico do usuário.
- Textos comuns, tópicos e itens são exibidos justificados dentro do editor.
- Exportações DOCX e PDF justificam os parágrafos e deixam o mecanismo de layout decidir as quebras de linha conforme a largura disponível.
- Quebras simples presentes em documentos antigos também são normalizadas durante o carregamento e a exportação.

## [0.3.0-beta.6] - 2026-07-21

### Corrigido

- O seletor de cor nativo do WebView2, que cobria a janela com uma tela branca e podia travar o aplicativo, foi substituído por uma paleta interna e acessível.
- A alteração de cor agora preserva negrito e itálico já aplicados ao bloco.
- A aparência da formatação passa a ser refletida diretamente no texto editável.
- A paleta pode ser fechada com Escape ou clique fora e inclui a opção de restaurar a cor automática.

## [0.3.0-beta.5] - 2026-07-21

### Corrigido

- Fechamento protegido volta a funcionar após o autosave com a permissão Tauri `core:window:allow-destroy`.
- Exportação DOCX não usa mais `fetch` para decodificar imagens incorporadas e funciona mesmo quando URLs `data:` são bloqueadas pelo WebView2.
- Empacotamento DOCX usa diretamente `Packer.toArrayBuffer` e nomes de arquivo inválidos são sanitizados.
- A pré-visualização PDF incompatível com o WebView2 foi removida; Word e PDF são salvos diretamente.
- PDFs agora apresentam cabeçalho editorial, tópicos destacados, numeração consistente, bullet points com recuo correto, imagens, legendas e rodapé paginado.
- Fontes estáticas Noto Sans foram incorporadas para preservar acentuação e legibilidade em diferentes leitores PDF.

## [0.3.0-beta.4] - 2026-07-21

### Corrigido

- A janela não cria mais uma área branca ao rolar: somente os painéis internos possuem rolagem.
- A tecla Delete volta a editar normalmente o texto e não remove mais blocos ou itens.
- Blocos e itens agora só podem ser excluídos pelos respectivos botões de lixeira, destacados em vermelho.
- Gravações no SQLite são executadas sequencialmente para evitar concorrência entre autosave, troca de documento, exportação e fechamento.
- Falhas de gravação passam a exibir a causa devolvida pelo aplicativo.

## [0.3.0-beta.3] - 2026-07-21

### Corrigido

- Documentos criados em versões anteriores voltam a aparecer no histórico.
- Itens de texto legados dentro de tópicos são migrados de forma compatível durante o carregamento.
- A mesma compatibilidade foi aplicada à lixeira e ao histórico de versões.

## [0.3.0-beta.2] - 2026-07-21

### Corrigido

- Contraste dos campos, botões de preferências, seletores e estados desabilitados no tema escuro.
- Troca de aparência aplicada imediatamente ao clicar em Claro, Escuro ou Sistema.
- Tema Sistema acompanha mudanças de aparência do Windows em tempo real.
- Preferência de tema deixa de ser sobrescrita durante a inicialização e permanece após reiniciar.
- Cancelar o diálogo restaura o tema anterior sem salvar a pré-visualização.

## [0.3.0-beta.1] - 2026-07-21

### Adicionado

- Pipeline de CI para frontend e Rust, incluindo auditoria de dependências.
- Pipeline de release Windows com setup NSIS, assinatura do updater e `latest.json`.
- Relato de progresso e tamanho do download disponível para a interface do atualizador.
- Conteúdo ordenado de textos e imagens dentro de cada tópico, com migração de documentos anteriores.
- Busca global e localização dentro do documento.
- Modelos de resumo, histórico local, backup automático e lixeira persistente de documentos.
- Redimensionamento, rotação, legenda, recorte não destrutivo até a confirmação e OCR offline para imagens.
- Pré-visualização do PDF, exportação DOCX/PDF revisada e lembrete opcional de doação via Pix.
- Temas claro, escuro e do sistema, navegação por teclado e suporte a movimento reduzido.

### Alterado

- Editor reorganizado com áreas maiores, autosave serializado e fechamento protegido até concluir a gravação.
- Janela inicia maximizada e menus Arquivo, Editar, Ferramentas, Exibir e Ajuda foram adicionados.
- Bundle principal passou a carregar exportadores e OCR sob demanda.

### Segurança

- Arquivos locais, builds, bancos SQLite e material de assinatura excluídos do Git.
- Banco local usa transações atômicas, histórico limitado e validação de tamanho/estrutura em backups e imagens.
- Política CSP restritiva e diagnósticos sem conteúdo de documentos ou caminhos pessoais.

## [0.2.0-beta.2] - 2026-07-19

### Adicionado

- Apoio voluntário via Pix e QR Code.
- Atualizador Tauri e setup NSIS para Windows x64.

### Alterado

- Aplicação gratuita, open source e sem login ou bloqueio por assinatura.
