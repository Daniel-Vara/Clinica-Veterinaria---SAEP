# petLove — clínica veterinária

Sistema simples de cadastro de tutores e pets e controle de consultas. A interface é HTML, CSS e JavaScript; uma API em Node.js (JavaScript) conecta a aplicação ao MySQL.

## O que precisa estar instalado

- Node.js 18 ou superior.
- MySQL Server 8 ou superior em execução.
- MySQL Workbench (recomendado).
- Uma conta administradora do MySQL para preparar o banco. A aplicação usa uma conta separada para acessar os dados.

## Preparar o banco

1. Abra o MySQL Workbench e conecte-se ao servidor com uma conta administradora. Se o banco já contém dados importantes, faça um backup antes de prosseguir.
2. No arquivo `database.sql`, substitua `DEFINA_UMA_SENHA_FORTE` por uma senha sua. Abra o arquivo no MySQL Workbench e execute **o arquivo inteiro** pelo botão de raio (**Execute SQL Script**). Esse único script cria o banco e as quatro tabelas, completa as colunas e relações que faltam em tabelas antigas, inclui os dados de demonstração, cria a conta `petlove_app` e concede acesso ao banco. Ele não sobrescreve tutores, pets, senhas ou agendamentos existentes; atualiza os perfis das contas de demonstração quando elas já existem.
   
   Se `petlove_app` já existir, o script mantém a senha atual dessa conta. Nesse caso, use essa senha no `.env`, em vez da senha que você colocou no SQL.
3. No terminal do VS Code, na pasta do projeto, crie `.env` a partir do modelo somente se ainda não existir:

   ```powershell
   Copy-Item .env.example .env
   ```

   Edite `.env`: use `DB_USER=petlove_app`, a senha definida no SQL (ou a senha atual da conta) em `DB_PASSWORD`, `DB_NAME=petlove_clinic`, `DB_HOST=localhost` e `DB_PORT=3306`. Se `.env` já existir, não o sobrescreva.
4. Se ainda não houver CPFs armazenados pelo sistema, gere valores para `SESSION_SECRET` e `CPF_ENCRYPTION_KEY` executando o comando abaixo **duas vezes** e usando um valor diferente em cada variável:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

   A chave `CPF_ENCRYPTION_KEY` deve ter 64 caracteres hexadecimais. Se o sistema já armazenou CPFs, mantenha a chave original: trocá-la impede a descriptografia desses registros. Nunca compartilhe o `.env` nem use a senha de exemplo com dados reais.

O `database.sql` inclui dados de demonstração e também adiciona ao banco antigo os campos necessários para os perfis e a verificação de CPF. Execute-o conectado como administrador do MySQL; a conta `petlove_app` não tem permissão para alterar o esquema. O campo `cpf_hash` guarda somente uma verificação HMAC do CPF. CPFs antigos e CPFs dos registros de demonstração não recebem esse hash automaticamente; edite o tutor e informe novamente o CPF para habilitar a verificação de duplicidade.

A busca da chave RSA do MySQL é habilitada apenas para `localhost`, `127.0.0.1` ou `::1`. Para um banco remoto, configure TLS em vez dessa opção.

## Instalar e iniciar

No terminal do VS Code, na pasta do projeto, instale as dependências (na primeira execução) e inicie o servidor:

```powershell
npm install
npm start
```

Mantenha o terminal aberto e acesse `http://localhost:3000`. Não abra `index.html` diretamente: a página precisa do servidor JavaScript para consultar o MySQL.

Se a inicialização falhar, confira a mensagem no terminal:

- `Access denied`: confira `DB_USER`, `DB_PASSWORD` e se a conta MySQL tem acesso a `petlove_clinic`.
- `Atualize o banco executando a migração`: execute o arquivo `database.sql` inteiro no Workbench, conectado como administrador.
- `EADDRINUSE` ou porta 3000 ocupada: outro processo já está usando a porta. Se for uma instância antiga deste sistema, encerre-a no terminal onde ela está rodando. Caso contrário, altere `PORT=3000` para `PORT=3001` no `.env` e acesse `http://localhost:3001`.
- Erro de conexão ao MySQL: confirme que o serviço MySQL está iniciado e que host, porta e nome do banco no `.env` estão corretos.

## Acessos de demonstração

| Perfil | Usuário | E-mail | Senha |
|---|---|---|---|
| Administrador | Ana Silva | ana@vet.com | 123456 |
| Usuário normal | Bruno Souza | bruno@vet.com | 123456 |
| Pet (Luna) | Carla Lima | carla@vet.com | 123456 |

As senhas acima são as iniciais para os registros de demonstração. Em contas existentes, use as senhas atuais.

## Funcionalidades

- Login com senha armazenada como PBKDF2-HMAC-SHA-256, falha informada e sessão HTTP-only com expiração por inatividade.
- Perfis com permissões distintas: administrador gerencia todos os recursos; usuário normal consulta tutores, cadastra pets e agenda; perfil pet consulta somente o histórico do animal associado.
- Tela principal e menu adaptados ao perfil conectado, com opção de sair.
- Busca e visualização de tutores pelo administrador e usuário normal; cadastro, edição e exclusão somente pelo administrador.
- Exclusão de tutores sem pets vinculados; o sistema bloqueia a operação se houver dependências.
- CPF cifrado no servidor com AES-256-GCM antes de ser enviado ao banco; a interface exibe somente os últimos dígitos mascarados.
- Evita CPF, e-mail e telefone repetidos entre tutores; telefone é normalizado para comparação e CPF tem um HMAC único no banco.
- Cadastro e edição de pets, sempre associados a um tutor existente; exclusão bloqueada enquanto houver agendamentos.
- Agendamentos ordenados por data, exibindo dados do tutor e do pet; cadastro, atualização de data e exclusão/cancelamento.
- Não permite dois agendamentos ativos no mesmo dia e horário; ao tentar usar um horário ocupado, mostra um aviso e cancelar/excluir libera o horário.
- Consultas SQL parametrizadas e validação de dados no servidor.

## Requisitos resumidos

- Autenticar usuários, separar permissões por perfil e expirar a sessão após 15 minutos sem requisições.
- Exibir o usuário conectado, os acessos autorizados e a opção de sair.
- Buscar e editar tutores, guardando o CPF cifrado.
- Excluir tutores e pets sem apagar silenciosamente registros vinculados.
- Não repetir CPF, e-mail ou telefone entre tutores.
- Cadastrar pets associados a tutores.
- Cadastrar agendamentos sem conflito de horário, listá-los por data, alterar a data e cancelar/excluir.
- O DER contém `usuario`, `tutor`, `pet` e `agendamento`. Um tutor pode ter vários pets; um pet pode ter vários agendamentos. Um login de perfil pet é associado a um único pet.
- Requisitos de execução: Node.js 18+, MySQL Server 8+ e navegador moderno. A interface e a API usam HTML, CSS e JavaScript; o banco usa SQL.

## Arquivos úteis

- `server.js`: API Node.js e conexão MySQL.
- `database.sql`: estrutura e dados fictícios.
- `app.js`, `index.html`, `style.css`: interface.
- `diagrama_der.svg` e `diagrama_casos_de_uso.svg`: diagramas.

As verificações de CPF, e-mail, telefone e horário são feitas pela API e serializadas no MySQL para evitar duplicidades em gravações simultâneas. Registros duplicados que já existiam no banco foram preservados; revise-os manualmente para corrigir o histórico.

O armazenamento de sessão padrão do Express é em memória e serve para executar esta atividade localmente. Para uso público/produção, configure HTTPS e um armazenamento de sessão persistente. O script tem CPFs fictícios pré-cifrados apenas para demonstração; não cadastre dados reais sem revisar gestão de chaves, acesso e demais controles da LGPD.
