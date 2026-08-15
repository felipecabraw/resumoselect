# Preparação do instalador Windows

## Build para teste do criador

O build de preview usa `src-tauri/tauri.preview.conf.json`, não cria artefatos
do updater e não publica nada. Execute na raiz do projeto:

```powershell
npm run tauri:build:preview
```

O instalador NSIS deve aparecer em:

```text
src-tauri/target/release/bundle/nsis/
```

Instale em um computador limpo ou em uma conta Windows separada e execute o
roteiro de `docs/self-pilot-checklist.md`.

## Antes de uma release pública

- [ ] versão do aplicativo atualizada de forma coordenada;
- [ ] instalador assinado com o certificado oficial;
- [ ] nome do editor verificado no Windows;
- [ ] instalação, desinstalação e atualização verificadas;
- [ ] backup de recuperação confirmado antes de atualizar;
- [ ] endpoint público do updater respondendo corretamente;
- [ ] release publicada somente depois da aprovação manual do instalador.

Não publique a release de teste no canal público nem configure o updater para
um artefato não assinado.
