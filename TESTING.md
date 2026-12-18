# Roteiro de teste da versão candidata

Esta versão ainda não deve ser publicada. Instale-a em uma conta Windows de teste e registre qualquer comportamento inesperado com a ação executada, o resultado obtido e, se possível, uma captura de tela.

## Instalação e inicialização

- Antes do teste, confirme que existe uma cópia recente em `Documentos\ResumoSelect Backups` ou crie um backup manual dos documentos importantes.
- Execute o setup NSIS e confirme que a instalação funciona sem privilégios administrativos.
- Abra o ResumoSelect e confirme que a janela inicia maximizada.
- Reinicie o computador ou encerre e abra o aplicativo para verificar que os documentos continuam disponíveis.

## Fluxo principal

- Na Biblioteca, crie e renomeie matérias; selecione dois documentos, mova-os juntos e confira após reiniciar.
- Busque um título e conteúdo com e sem acentos; alterne ordenação por nome e última alteração.
- Envie uma seleção à lixeira, restaure-a em lote e confira o conteúdo. Excluir uma pasta deve mover seus documentos para Sem pasta.
- Faça uma captura enquanto move/importa/restaura documentos: ela deve permanecer. Se o alvo foi enviado à lixeira, confira a cópia identificada como captura recuperada.
- Exporte um `.resumoselect`, abra-o em outra instalação e compare tópicos, itens, imagens, legenda, rotação, tamanho e matéria. A importação cria uma cópia com novo identificador.
- Importe DOCX com parágrafos, títulos, lista e imagens PNG/JPEG/WebP. Confira os avisos de simplificação, a prévia e o documento salvo após reiniciar.
- Confira conflitos de backup nas três opções: manter atuais, substituir e criar cópias. A restauração deve gerar um snapshot `antes-restauracao-*.sqlite` na pasta de backups.
- Simule falha de gravação em um ambiente descartável: se recuperação também falhar, a janela deve oferecer nova tentativa, cópia em outro destino ou fechamento explícito sem salvar.
- Execute `npm run test:library-ui` para o fluxo sintético em navegador; ele não autentica uma conta real. Para Drive real, siga a lista de homologação em `docs/google-drive-setup.md`.

- Crie documentos em branco e usando cada modelo disponível.
- Crie um tópico e capture, nesta ordem: texto, imagem e outro texto.
- Confirme que a imagem permanece entre os dois textos, dentro do tópico, após fechar e reabrir o aplicativo.
- Capture conteúdo antes do primeiro tópico e confirme que ele permanece na raiz do documento.
- Edite textos longos, redimensione as áreas e observe o autosave.
- Reordene blocos e itens com botões, arrastar e soltar e `Alt + ↑/↓`.
- Exclua um item, desfaça a exclusão e teste a lixeira de documentos.

## Imagens e OCR

- Altere tamanho, legenda e rotação de uma imagem.
- Recorte uma imagem e confira o resultado depois de reabrir o documento.
- Extraia texto de uma imagem em português, inclusive sem internet.
- Verifique se legenda, rotação e recorte aparecem corretamente no DOCX e no PDF.

## Pesquisa, recuperação e segurança local

- Pesquise por título e conteúdo na lista de documentos.
- Use localizar, próxima e ocorrência anterior dentro do editor.
- Abra o histórico, compare e restaure uma versão anterior.
- Crie um backup manual, importe-o e valide documentos com imagens.
- Ative backup automático e confirme a data do último backup.
- Exporte o diagnóstico e confirme que ele não contém textos dos documentos nem caminhos pessoais.

## Exportação

- Finalize um resumo, escolha DOCX ou PDF e confirme que o arquivo é salvo sem uma tela de pré-visualização incompatível com o WebView2.
- Exporte DOCX e PDF; abra ambos em aplicativos externos e confira ordem, acentos, paginação e imagens.

## Interface e acessibilidade

- Teste menus Arquivo, Editar, Ferramentas, Exibir e Ajuda somente com o teclado.
- Teste zoom 80%, 100% e 125%, temas claro/escuro/sistema e painel lateral recolhido.
- Reduza a altura da janela, abra Preferências e confirme que todo o conteúdo pode ser rolado e que os botões de ação permanecem acessíveis.
- Use `Tab`, `Shift + Tab`, `Enter`, `Escape` e leitor de tela, se disponível.
- Confirme que mensagens de salvamento, erro, OCR e atualização são compreensíveis.

## Atualização

O teste completo do atualizador só será possível com uma release de homologação em rascunho ou repositório de testes. Antes da publicação pública, valide: atualização encontrada, salvamento das alterações pendentes, snapshot de recuperação, download, assinatura, instalação passiva, reinício automático, fallback manual e falha de rede.
