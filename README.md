<div align="center">
  <img src="public/app-icon.png" alt="Logo do ResumoSelect" width="96" height="96" />

  <h1>ResumoSelect</h1>

  <h2>▶ <a href="https://resumoselect.vercel.app/#aula">Assistir à aula · Como usar o ResumoSelect (6 min)</a></h2>
  <a href="public/como-usar.mp4">Vídeo no GitHub (MP4 · 22 MB)</a>

  <p>
    <strong>Capture textos e imagens de qualquer janela, organize seus estudos por matéria e exporte resumos prontos em Word (DOCX) e PDF.</strong>
  </p>

  <p>
    <em>Software desktop 100% gratuito e de código aberto para <strong>Windows 10 e Windows 11 (64 bits)</strong> · Desenvolvido por <strong>@servidor_ia_br</strong></em>
  </p>

  <p>
    <a href="LICENSE"><img src="https://img.shields.io/badge/Licen%C3%A7a-MIT-0f766e?style=for-the-badge" alt="Licença MIT" /></a>
    <a href="https://github.com/felipecabraw/resumoselect/releases/latest"><img src="https://img.shields.io/badge/Plataforma-Windows%2010%20%7C%2011%20(x64)-2563eb?style=for-the-badge&logo=windows" alt="Windows 10 e 11 x64" /></a>
    <a href="https://github.com/felipecabraw/resumoselect/releases/latest"><img src="https://img.shields.io/badge/Vers%C3%A3o-v0.6.3-7c3aed?style=for-the-badge" alt="Versão 0.6.3" /></a>
    <a href="https://resumoselect.vercel.app"><img src="https://img.shields.io/badge/Site%20Oficial-resumoselect.vercel.app-059669?style=for-the-badge" alt="Site Oficial" /></a>
    <a href="https://www.instagram.com/felipecabraw/"><img src="https://img.shields.io/badge/Instagram-%40felipecabraw-E4405F?style=for-the-badge&logo=instagram&logoColor=white" alt="Instagram do criador @felipecabraw" /></a>
  </p>

  <p>
    <a href="#-como-baixar-e-instalar-windows">Baixar para Windows</a> ·
    <a href="#-telas-do-aplicativo">Ver Telas</a> ·
    <a href="#-principais-recursos">Recursos</a> ·
    <a href="#-atalhos-globais">Atalhos</a> ·
    <a href="#-apoie-o-projeto-via-pix">Apoiar via Pix</a>
  </p>
</div>

---

## Para que serve o ResumoSelect?

Quem estuda para **concursos públicos, OAB, graduação ou pós-graduação** perde muito tempo alternando entre PDFs, legislação, videoaulas e editores de texto para copiar trechos, corrigir quebras de linha e colar prints.

O **ResumoSelect** resolve isso rodando em segundo plano no Windows: enquanto você lê seu material normalmente, basta acionar um atalho global para capturar trechos de texto (já limpos e sem quebras quebradas de PDF), recortar quadros/gráficos da tela e estruturar tudo automaticamente em tópicos organizados por matéria — prontos para revisar e exportar em **Word (DOCX)** ou **PDF pesquisável**.

- **100% gratuito e open source (Licença MIT):** sem planos pagos, sem mensalidades, sem anúncios e sem recursos bloqueados.
- **Offline-first por padrão:** todos os resumos, imagens, histórico de versões e lixeira ficam salvos localmente em SQLite no seu computador — **não é obrigatório criar conta**.
- **Sincronização opcional na nuvem:** se quiser abrir os mesmos resumos e pastas em vários computadores, basta entrar gratuitamente com sua conta (e-mail ou Google).

---

## Telas do aplicativo

### Interface principal (Tema Claro)
![Interface principal do ResumoSelect em tema claro](docs/screenshots/resumoselect-light.png)

### Interface principal (Tema Escuro)
![Interface principal do ResumoSelect em tema escuro](docs/screenshots/resumoselect-dark.png)

### Apoio voluntário via Pix e Login opcional para nuvem
<table>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/resumoselect-pix-modal.png" alt="Janela de apoio voluntário via Pix no ResumoSelect" />
      <p align="center"><em>Apoio voluntário via Pix com QR Code oficial</em></p>
    </td>
    <td width="50%">
      <img src="docs/screenshots/resumoselect-cloud-login.png" alt="Janela de login opcional para sincronização na nuvem" />
      <p align="center"><em>Login 100% opcional para sincronizar entre computadores</em></p>
    </td>
  </tr>
</table>

---

## Requisitos e compatibilidade

> **Atenção:** O ResumoSelect é um aplicativo desktop nativo **específico para Windows**.

| Item | Requisito |
| --- | --- |
| **Sistema operacional** | Windows 10 ou Windows 11 (64 bits / x64) |
| **Runtime WebView** | Microsoft Edge WebView2 (já presente no Windows 10/11 ou instalado automaticamente) |
| **Conta / Internet** | **Opcional** — funciona 100% offline sem login; internet usada apenas se ativar sincronização na nuvem ou Google Drive |
| **Licença** | [MIT License](LICENSE) — uso gratuito, pessoal, acadêmico e comercial |

---

## Como baixar e instalar (Windows)

Acesse a página de [**Releases do GitHub**](https://github.com/felipecabraw/resumoselect/releases/latest) e escolha uma das opções:

1. **Instalador recomendado (`ResumoSelect_0.6.1_x64-setup.exe`):** instala o aplicativo para o usuário atual com atalho no Menu Iniciar e suporte a atualizações automáticas.
2. **Executável direto (`resumoselect.exe`):** versão portátil pronta para executar diretamente sem instalador.

Página oficial do projeto: **[https://resumoselect.vercel.app](https://resumoselect.vercel.app)**

---

## Principais recursos

- **Captura global de texto (`Alt + A` ou clique da rodinha do mouse):** captura o trecho selecionado em qualquer janela aberta e normaliza automaticamente quebras de linha e hifenização de PDFs.
- **Captura de área da tela (`Alt + S`) e edição de imagens:** recorte tabelas, fluxogramas e slides; redimensione, gire, corte e adicione legendas dentro do resumo.
- **OCR local em português:** converta imagens capturadas em texto editável diretamente no seu computador (sem enviar conteúdo para terceiros).
- **Organização por matérias e tópicos (`Alt + Q`):** crie pastas por disciplina, selecione em lote, mova, renomeie, use busca instantânea sem acentos e conte com histórico de revisões e lixeira recuperável.
- **Exportação e continuidade:**
  - **Word (DOCX)** e **PDF pesquisável** formatados para revisão e impressão.
  - **Arquivo portátil `.resumoselect`**, importação de **DOCX**, e backups completos em **`.json`** e **`.sqlite`** com revisão de conflitos e cópia preventiva automática.
- **Sincronização opcional na nuvem:** conta gratuita (e-mail ou Google) com isolamento de dados por usuário, funcionamento offline com fila pendente e proteção contra perda de edições simultâneas.
- **Tema Claro e Tema Escuro** responsivos para monitores compactos, notebooks e telas ultrawide.

---

## Atalhos globais

Todos os atalhos podem ser personalizados em **Preferências e atalhos** e pausados a qualquer momento pela barra superior:

| Ação | Atalho padrão | Descrição |
| --- | --- | --- |
| **Capturar texto** | `Alt + A` ou `Clique da rodinha` | Envia o texto selecionado para o resumo ativo |
| **Capturar imagem** | `Alt + S` | Abre a seleção de região da tela |
| **Novo tópico** | `Alt + Q` | Cria um novo tópico de organização no resumo |
| **Desfazer captura** | `Alt + Z` | Remove o último bloco capturado |

---

## Arquitetura e desenvolvimento (Open Source)

O ResumoSelect é construído com:

- **Desktop & Backend Nativo:** [Tauri v2](https://v2.tauri.app/) + **Rust** + **SQLite** (`rusqlite`) + captura nativa Win32/GDI + crates modulares em `rust/` (`text-normalization-rs`, `authrecovery-rs`, `webportal-rs`).
- **Interface:** **React 19** + **TypeScript** + **Vite** + **Tesseract.js** (OCR local em português).
- **Nuvem opcional:** **Supabase** (Auth, PostgreSQL com Row-Level Security estrito no schema `cloud_sync` e Storage privado `document-assets`).

### Rodar e compilar localmente (Windows)

**Pré-requisitos:** Node.js 22+, Rust toolchain (`rustup` com target `x86_64-pc-windows-msvc`) e Build Tools do Visual Studio (C++).

```powershell
# 1. Clonar o repositório
git clone https://github.com/felipecabraw/resumoselect.git
cd resumoselect

# 2. Instalar dependências
npm ci

# 3. Rodar validação completa (lint, 221 testes Vitest, build, rustfmt, 94 testes Rust e clippy)
npm run validate

# 4. Executar em modo de desenvolvimento desktop
npm run tauri dev

# 5. Gerar executável e instalador NSIS para Windows
npm run tauri:build:preview
```

Quer contribuir? Veja o guia em [CONTRIBUTING.md](CONTRIBUTING.md) e nossa política de segurança em [SECURITY.md](SECURITY.md).

---

## Apoie o projeto via Pix

O ResumoSelect é **100% gratuito e sem limitações** — feito para economizar horas na rotina de estudos de quem se prepara para provas, concursos e faculdade. Se o aplicativo ajudou nos seus estudos, qualquer contribuição voluntária via Pix ajuda a manter as atualizações, correções e a sincronização na nuvem ativas.

<div align="center">
  <img src="public/pix-qrcode.png" alt="QR Code Pix para apoiar o ResumoSelect" width="180" height="180" />
  <br />
  <p><strong>Chave Pix (aleatória):</strong> <code>27b63cef-f146-4ce0-aacf-0590e7f4a13d</code></p>
  <p><em>Contribuição 100% voluntária · Qualquer valor faz diferença</em></p>
</div>

---

## Documentação e Licença

- **Licença:** [MIT License](LICENSE) — Copyright (c) 2026 `@servidor_ia_br`
- **Privacidade:** [PRIVACY.md](PRIVACY.md)
- **Termos de Uso:** [TERMS.md](TERMS.md)
- **Histórico de versões:** [CHANGELOG.md](CHANGELOG.md)
- **Segurança:** [SECURITY.md](SECURITY.md)
- **Suporte e contato:** [felipecabraw@gmail.com](mailto:felipecabraw@gmail.com) · [Abrir ticket no GitHub](https://github.com/felipecabraw/resumoselect/issues/new/choose) · Instagram [@felipecabraw](https://www.instagram.com/felipecabraw/) · X [@felipecabraw](https://x.com/felipecabraw) · Instagram [@servidor_ia_br](https://www.instagram.com/servidor_ia_br/)

<div align="center">
  <p>Desenvolvido e mantido por <a href="https://www.instagram.com/servidor_ia_br/"><strong>@servidor_ia_br</strong></a> · Criador: <a href="https://www.instagram.com/felipecabraw/"><strong>@felipecabraw</strong></a> (<a href="https://x.com/felipecabraw">X</a>) · Suporte: <a href="mailto:felipecabraw@gmail.com">felipecabraw@gmail.com</a></p>
</div>
