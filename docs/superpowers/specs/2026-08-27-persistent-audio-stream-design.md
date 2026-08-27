# Fluxo de áudio persistente para confirmações de captura

## Objetivo

Garantir que as confirmações sonoras dos atalhos sejam reproduzidas sem atraso perceptível quando a saída atual for Bluetooth, alto-falante do notebook, monitor, USB ou outro dispositivo compartilhado pelo Windows. Os perfis sonoros existentes não serão alterados e o som continuará sendo solicitado somente depois de uma captura bem-sucedida.

## Problema confirmado

O mecanismo atual abre um WAV curto com `PlaySoundW` somente depois da captura. Esse modelo funciona quando outro aplicativo, como o Windows Media Player, já mantém o fluxo A2DP ativo. Quando a música é pausada, o fone pode liberar o fluxo, entrar em economia de energia ou exigir nova preparação do caminho Bluetooth. O pré-roll silencioso de 320 ms protege contra a retomada comum do dispositivo local, mas não cobre de forma confiável a reativação e a latência variável do Bluetooth.

O Windows também permite somente uma reprodução `PlaySound` por processo. A fila adicionada evita interrupção entre alertas do próprio ResumeSelect, mas não mantém o endpoint aberto entre capturas.

## Contrato de comportamento

- Os atalhos continuam ativos por padrão, conforme a preferência atual do aplicativo.
- Enquanto os atalhos estiverem ativos, o ResumeSelect mantém um fluxo de saída compartilhado aberto no dispositivo padrão do Windows.
- Sem alertas pendentes, o fluxo entrega somente silêncio digital; não produz ruído audível.
- Depois de uma captura bem-sucedida, o perfil correspondente é colocado na fila e começa no próximo buffer disponível, sem pré-roll por alerta.
- Texto, imagem, tópico e desfazer mantêm as frequências, ganhos, ordem e durações audíveis atuais.
- Captura vazia, falha de cópia, cancelamento de imagem, acesso bloqueado ou falha de validação não enfileiram som.
- Ao pausar os atalhos, o fluxo persistente é encerrado e o dispositivo pode voltar à economia de energia.
- Ao reativar os atalhos, o fluxo é reaberto antes de a interface confirmar que eles estão ativos.
- A troca, desconexão ou reconexão da saída padrão provoca reconstrução automática do fluxo.

## Arquitetura

### Backend de áudio

Será criado o módulo `src-tauri/src/audio_runtime.rs`. Ele usará CPAL com o backend padrão WASAPI do Windows, em modo compartilhado; ASIO e modo exclusivo não serão habilitados. O modo compartilhado permite que o alerta conviva com Media Player, navegador e outros aplicativos que usam normalmente o mixer do Windows.

`AudioRuntime` será propriedade do `AppState` e oferecerá três operações:

- `start`: abre a saída padrão, cria o stream e inicia o fornecimento contínuo de buffers;
- `enqueue`: adiciona um tipo de confirmação à fila;
- `stop`: encerra o stream e limpa sons pendentes.

O callback de saída escreve zeros quando a fila está vazia. Quando existe uma confirmação, ele consome amostras do alerta e completa o restante do buffer com silêncio. A fila é sequencial: dois atalhos bem-sucedidos próximos não sobrepõem nem cancelam os sons.

### Perfis sonoros

Os parâmetros atuais serão centralizados em uma única função pura por tipo de som. Tanto o novo mixer persistente quanto o fallback WAV usarão essa mesma fonte. Isso evita que o caminho Bluetooth e o caminho de contingência adquiram timbres diferentes.

As amostras serão sintetizadas na taxa nativa da saída escolhida pelo Windows e replicadas para a quantidade de canais informada pelo dispositivo. O formato recebido do backend (`f32`, `i16`, `u16` ou outro formato suportado) será convertido no limite de saída. Frequência, ganho e duração permanecem semanticamente iguais mesmo quando o dispositivo trabalha em 48 kHz em vez de 44,1 kHz.

### Ciclo de vida dos atalhos

`set_shortcuts_enabled(true, ...)` continuará validando licença e registrando os atalhos. Antes de devolver sucesso ao frontend, solicitará a abertura do fluxo persistente e aguardará a confirmação inicial dentro de um limite curto. Se não houver saída disponível, a ativação falhará com mensagem clara em vez de afirmar que os atalhos estão plenamente ativos sem feedback sonoro.

`set_shortcuts_enabled(false, ...)` removerá os atalhos e encerrará o stream. A preferência atual já ativa os atalhos automaticamente na inicialização; portanto, o fluxo de áudio também será iniciado por padrão, sem uma nova opção para o usuário.

### Reprodução após captura

O frontend mantém a ordem atual:

1. captura texto ou imagem;
2. valida conteúdo e acesso;
3. adiciona o bloco ao documento;
4. solicita a confirmação sonora.

`play_capture_sound` deixará de abrir o dispositivo a cada chamada. Ele validará a janela e enviará o tipo de som ao `AudioRuntime`. O WebAudio continuará apenas para o modo navegador e não controlará o fluxo do aplicativo Tauri.

### Recuperação da saída

O callback de erro do stream sinalizará um supervisor nativo quando o dispositivo for removido, invalidado ou alterado. O supervisor descartará o stream antigo e tentará abrir novamente a saída padrão com espera progressiva curta, limitada a dois segundos entre tentativas.

Durante uma reconstrução, uma confirmação recém-solicitada poderá permanecer pendente por um intervalo breve e controlado. Depois desse intervalo, será descartada para evitar que um alerta antigo toque muito tempo após a captura. O estado da reconstrução será incluído no diagnóstico local, sem conteúdo do documento.

### Fallback

O WAV/`PlaySoundW` existente será mantido como contingência para falha de inicialização do backend persistente. Ele continuará usando o pré-roll silencioso já implementado. Esse caminho não será usado durante operação normal e não altera os perfis sonoros.

## Tratamento de erros

- Sem dispositivo de saída na ativação: os atalhos não são marcados como ativos e a interface recebe uma mensagem acionável.
- Dispositivo removido durante o uso: o stream entra em reconstrução e acompanha a nova saída padrão.
- Stream invalidado: o supervisor reabre o backend sem reiniciar o aplicativo.
- Fila indisponível: a chamada tenta o fallback nativo uma vez e registra a falha no diagnóstico.
- Dispositivo mutado, volume em zero ou tomado por aplicativo em modo exclusivo: o aplicativo não altera configurações do usuário nem força volume. Esses estados físicos ou de política do Windows não permitem garantia absoluta de audição.

## Energia e privacidade

Manter um fluxo silencioso aberto impede que o endpoint de áudio e o A2DP entrem em repouso. Isso aumenta o consumo do notebook e do fone Bluetooth. O comportamento é deliberado e limitado ao período em que os atalhos estão ativos, que por padrão corresponde ao uso normal do ResumeSelect.

Nenhum áudio é capturado, gravado, transmitido ou enviado para a nuvem. O módulo abre somente uma saída de reprodução e gera localmente silêncio e os alertas já existentes.

## Testes e validação

O desenvolvimento seguirá TDD:

- mixer produz silêncio contínuo sem alertas;
- cada tipo preserva seu perfil atual;
- fila reproduz alertas em ordem, sem sobreposição;
- síntese preserva frequência e duração em 44,1 kHz e 48 kHz;
- conversão cobre os formatos aceitos pelo dispositivo;
- iniciar e pausar atalhos inicia e encerra o runtime de áudio;
- falha inicial impede falso estado de “atalhos ativos”;
- erro de dispositivo aciona reconstrução com backoff limitado;
- captura inválida não solicita som;
- fallback permanece disponível quando o runtime não pode ser usado;
- testes frontend e Rust, lint, formatação, Clippy e build Tauri;
- novo setup NSIS de preview em português do Brasil;
- teste manual com alto-falante interno, Bluetooth ocioso, Bluetooth com música pausada, música tocando, troca da saída padrão e reconexão do fone.

## Fora de escopo

- alterar frequências, volume, ordem ou duração audível dos sons;
- controlar o volume geral ou desmutar dispositivos;
- impedir que outro aplicativo use modo exclusivo por configuração do Windows;
- manter o endpoint ativo quando os atalhos estiverem pausados;
- capturar microfone ou trocar o Bluetooth de A2DP para HFP.

## Referências

- Microsoft, Bluetooth Classic Audio: <https://learn.microsoft.com/en-us/windows-hardware/drivers/bluetooth/bluetooth-classic-audio>
- Microsoft, About Power Management: <https://learn.microsoft.com/en-us/windows/win32/power/about-power-management>
- CPAL, backend WASAPI e streams de saída: <https://github.com/RustAudio/cpal>
