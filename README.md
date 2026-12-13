# Island

App para Windows que mostra uma "ilha" no topo da tela, com abas no estilo do Bugio. Feito a partir do código do [Coucou](https://github.com/Louis-CFM/coucou) (MIT, © Louis Raillé). Este README descreve apenas o que foi feito aqui.

## O que foi feito

- **Visual no estilo Bugio**: ilha escura com dois olhos verdes brilhantes, cartões de vidro escuro e barra de abas embaixo, com a aba ativa em azul.
- **Abas**: cada aba tem ícone e mostra o nome quando está ativa. O painel grande da direita foi removido.
- **Claude Code opcional**: dá para tirar o Claude Code e usar só o Claude Desktop.
- **Painel (Meu PC)**: CPU, RAM e os 4 programas que mais usam memória, atualizados só enquanto a aba está aberta.
- **Saúde**: lembretes de bem-estar.
- **Spotify com letras sincronizadas**.
- **Discord**: notificações pela conexão local (RPC). Exige Client ID e Client Secret no app do Discord Developer Portal, com `http://localhost` em OAuth2 → Redirects.
- **Tarefas**: lista de tarefas guardada no PC (adicionar, concluir, apagar, limpar feitas).
- **Agenda**: lê o Google Agenda pelo "endereço secreto no formato iCal" (somente leitura), mostra os próximos compromissos e avisa 10 minutos antes. O endereço fica no gerenciador de credenciais do Windows.
- **Silenciar por aba**: botão direito numa aba silencia só ela (sem som e sem abrir sozinha). Pedidos de permissão e perguntas de agentes continuam aparecendo, sem som.
- **WhatsApp**: corrigido o erro `DEVICE_ALREADY_EXISTS` (compatibilidade com a resposta do GOWA 10).
- **Nome e logo**: o app agora se chama Island, com a nova imagem como ícone.
- **Instalador** para Windows, em `installer/`.

## Instalar

Execute `installer/Island_0.8.3_x64-setup.exe`. Instala só para o usuário atual, sem pedir administrador.

## Compilar

Requisitos: Node.js, Rust (MSVC) e Visual Studio Build Tools.

```powershell
cd windows
npm install
npm run tauri build -- --bundles nsis
```

O instalador sai em `windows/target/release/bundle/nsis/`.

## Licença

O código é MIT (`LICENSE`). O nome "Coucou", o personagem Mochi, os sons e a arte original continuam de Louis Raillé (`LICENSE-ASSETS.md`).
