# Ativação do Google Drive (1 minuto)

A página e o QR Code já apontam para o link definitivo no GitHub Pages. Falta apenas publicar o conector do Google Apps Script na sua conta (`luis035paiva@gmail.com`) para liberar o envio direto para a pasta **Fotos dos Convidados**:

Pasta no Drive: https://drive.google.com/drive/folders/1iMUNrQC4rG39KImpBoBsF8KlPQ6_2T1s

## Passo a passo

1. Acesse **https://script.google.com** logado em `luis035paiva@gmail.com` e clique em **Novo projeto**.
2. Apague o conteúdo inicial e cole todo o código de [`Code.gs`](./Code.gs) (o ID da pasta já está preenchido).
3. Clique em **Implantar** → **Nova implantação**.
4. Em **Selecionar tipo**, clique na engrenagem e escolha **App da Web**:
   - **Executar como:** `Eu (luis035paiva@gmail.com)`
   - **Quem pode acessar:** `Qualquer pessoa`
5. Clique em **Implantar**, autorize o acesso ao Google Drive quando solicitado e copie a URL gerada (termina em `/exec`).
6. Cole essa URL em [`../config.js`](../config.js) no campo `endpointUrl` (ou envie a URL aqui no chat para eu atualizar e testar um upload real para você).
