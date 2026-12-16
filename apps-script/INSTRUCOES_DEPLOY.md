# Ativação / Atualização do Google Drive (Apps Script)

Pasta no Drive: https://drive.google.com/drive/folders/1iMUNrQC4rG39KImpBoBsF8KlPQ6_2T1s

> **Importante:** A pasta continua privada. Quando o álbum está ativo, cada foto recebe leitura pública somente via link direto para que os convidados possam ver e baixar pelo site sem acessar seu Drive.

## Como atualizar a implantação existente (mantém a mesma URL `/exec` e o mesmo QR Code)

1. Abra seu projeto em **https://script.google.com** logado em `luis035paiva@gmail.com`.
2. Substitua todo o código pelo conteúdo atualizado de [`Code.gs`](./Code.gs) e salve (`Ctrl + S`).
3. No canto superior direito, clique em **Implantar** → **Gerenciar implantações**.
4. Clique no ícone de **lápis (Editar)** na implantação ativa.
5. Em **Versão**, selecione **Nova versão** e clique em **Implantar**.

Pronto! A URL `/exec` continua exatamente a mesma — não precisa mexer em `config.js` nem reimprimir o QR Code.

## Primeira instalação (se for criar do zero)

1. Acesse **https://script.google.com** → **Novo projeto**.
2. Cole todo o código de [`Code.gs`](./Code.gs).
3. Clique em **Implantar** → **Nova implantação** → engrenagem → **App da Web**:
   - **Executar como:** `Eu (luis035paiva@gmail.com)`
   - **Quem pode acessar:** `Qualquer pessoa`
4. Autorize o acesso ao Google Drive, copie a URL `/exec` e cole em [`../config.js`](../config.js) no campo `endpointUrl`.
