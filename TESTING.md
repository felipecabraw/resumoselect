# Roteiro de teste da versão candidata

Esta versão ainda não deve ser publicada. Instale-a em uma conta Windows de teste e registre qualquer comportamento inesperado com a ação executada, o resultado obtido e, se possível, uma captura de tela.

## Instalação e inicialização

- Antes do teste, confirme que existe uma cópia recente em `Documentos\ResumoSelect Backups` ou crie um backup manual dos documentos importantes.
- Execute o setup NSIS e confirme que a instalação funciona sem privilégios administrativos.
- Abra o ResumoSelect e confirme que a janela inicia maximizada.
- Reinicie o computador ou encerre e abra o aplicativo para verificar que os documentos continuam disponíveis.

## Fluxo principal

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

## Exportação e doação

- Finalize um resumo, escolha DOCX ou PDF e confirme que o arquivo é salvo sem uma tela de pré-visualização incompatível com o WebView2.
- Exporte DOCX e PDF; abra ambos em aplicativos externos e confira ordem, acentos, paginação e imagens.
- Confirme que o convite opcional de doação aparece após uma exportação concluída, sem bloquear recursos.
- Valide a chave Pix, o nome, a cidade, o QR Code e o Pix copia-e-cola.

## Interface e acessibilidade

- Teste menus Arquivo, Editar, Ferramentas, Exibir e Ajuda somente com o teclado.
- Teste zoom 80%, 100% e 125%, temas claro/escuro/sistema e painel lateral recolhido.
- Reduza a altura da janela, abra Preferências e confirme que todo o conteúdo pode ser rolado e que os botões de ação permanecem acessíveis.
- Use `Tab`, `Shift + Tab`, `Enter`, `Escape` e leitor de tela, se disponível.
- Confirme que mensagens de salvamento, erro, OCR e atualização são compreensíveis.

## Atualização

O teste completo do atualizador só será possível com uma release de homologação em rascunho ou repositório de testes. Antes da publicação pública, valide: atualização encontrada, recusa pelo usuário, download, assinatura, instalação passiva, reinício e falha de rede.
