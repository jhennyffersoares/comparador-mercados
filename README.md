# Comparador de preços de mercado

Busca livre de produtos em **Superkoch, Atacadão, Fort Atacadista e Giassi** e mostra um quadro comparando os preços. O mais barato fica em verde e o mais caro em vermelho.

Como funciona: você digita um produto, o servidor consulta a busca de cada site na hora e junta os resultados. Produtos com o mesmo código de barras (EAN) aparecem na mesma linha.

## Rodar no seu computador (teste)

1. Instale o Node.js 18 ou mais novo: https://nodejs.org
2. Abra o terminal na pasta do projeto e rode:
   ```
   npm install
   npm start
   ```
3. Abra http://localhost:3000 no navegador.

## Colocar online (GitHub + Render, grátis)

### 1. Subir o código para o GitHub
1. Entre em https://github.com e clique em **New repository**.
2. Nome: `comparador-mercados`. Deixe **Public** (ou Private, o Render aceita os dois) e clique em **Create repository**.
3. Na página do repositório novo, clique em **uploading an existing file**.
4. Arraste para lá **o conteúdo** da pasta do projeto: `server.js`, `package.json`, `.gitignore`, `README.md` e a pasta `public` (com o `index.html` dentro). Atenção: o `server.js` e a pasta `public` precisam ficar na raiz do repositório.
5. Clique em **Commit changes**.

### 2. Publicar no Render
1. Entre em https://render.com e crie a conta com o botão **GitHub**.
2. Clique em **New +** e depois **Web Service**.
3. Escolha **Build and deploy from a Git repository** e selecione o repositório `comparador-mercados` (autorize o acesso se pedir).
4. Preencha:
   - **Name:** `comparador-mercados`
   - **Region:** a mais próxima do Brasil disponível (por exemplo, Ohio, se não houver São Paulo)
   - **Branch:** `main`
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** Free
5. Clique em **Create Web Service** e espere uns 2 a 3 minutos.
6. No topo da página aparece o endereço, algo como `https://comparador-mercados.onrender.com`. Esse é o seu site.

### Observações
- No plano grátis do Render o site "dorme" após uns 15 minutos sem uso. O primeiro acesso depois disso demora cerca de 50 segundos.
- Cada vez que você alterar um arquivo no GitHub, o Render atualiza o site sozinho.

## Se algum mercado aparecer como "falhou"

- **HTTP 403 ou 429:** o site bloqueou o servidor. É comum em servidores de nuvem. Rodando no seu computador costuma funcionar.
- **HTTP 404:** o site não usa o formato de busca esperado. Abra uma busca no site, veja no navegador (F12, aba Rede) qual endereço ele chama e ajuste a função `buscarLoja` no `server.js`.
- **Preço diferente do site:** alguns mercados mostram preço por loja ou por CEP. O servidor pega o preço padrão que o site devolve.
