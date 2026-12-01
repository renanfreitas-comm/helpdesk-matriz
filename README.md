# Help Desk Matriz

Plataforma web para gerenciamento das atividades do time de Help Desk. Permite abrir e acompanhar chamados, atribuir responsáveis, registrar relatórios diários de atividades, manter a configuração das máquinas do parque de TI, controlar o estoque de peças/periféricos, acompanhar indicadores em um dashboard e supervisionar a produtividade do time — com papéis de Técnico e Supervisor/Admin.

## Como o projeto funciona

- O **site** (HTML, CSS, JS) é hospedado gratuitamente pelo **GitHub Pages**.
- Os **dados**, o **login** e os **laudos** das visitas ficam no **Supabase** (plano gratuito). O Supabase é um banco de dados PostgreSQL com login e armazenamento de arquivos prontos.
- Os **e-mails automáticos** saem por um **Google Apps Script** gratuito.
- Não é preciso manter nenhum servidor. O navegador conversa direto com o Supabase, e quem protege os dados são as **regras de acesso do banco** (RLS), não o site.

Estrutura de arquivos:

```
helpdesk-matriz/
├── index.html / dashboard.html / chamados.html / tarefas.html / relatorios.html
├── visitas.html / maquinas.html / estoque.html
├── usuarios.html / supervisao.html     # somente admin
├── redefinir-senha.html                # "Esqueci minha senha" e "Trocar senha"
├── css/style.css
├── assets/                             # logos
├── js/
│   ├── supabase-config.js   # URL e chave pública do Supabase (você vai editar)
│   ├── db.js                # acesso ao banco, compartilhado pelas telas
│   ├── auth.js              # login, proteção de páginas, funções de admin
│   ├── sessao.js            # uma máquina por vez (sinal de vida, inatividade)
│   ├── sla.js               # prazos por prioridade (edite aqui para mudar)
│   ├── acoes-chamado.js     # botões rápidos Assumir / Iniciar / Resolver
│   ├── tarefas-util.js      # regra de repetição das tarefas (igual à do banco)
│   ├── apps-script-config.js
│   └── (uma .js por tela)
├── supabase/
│   ├── schema.sql                        # tabelas, regras de acesso, gatilhos, Storage
│   └── functions/admin-usuarios/index.ts # criar/excluir usuários e trocar senhas (servidor)
├── apps-script/Codigo.gs                 # e-mails, relatório das 18h e backup diário (script.google.com)
└── migracao/                             # cópia única dos dados do Firebase
```

### O que cada módulo faz

- **Chamados**: abertura e acompanhamento dos chamados de suporte. Ao criar um chamado, o técnico preenche número do chamado, área atendida e atividade realizada; prioridade, responsável e status continuam disponíveis para organização e para os indicadores do dashboard.
- **Relatórios**: cada técnico monta o relatório diário de atividades como uma pequena tabela (igual ao modelo em papel/planilha usado pela equipe): para cada linha, informa categoria, atividade, quantidade/área e status (Concluído, Em andamento ou Pendente), podendo adicionar quantas linhas quiser com o botão "+ Adicionar atividade". Um campo de resumo no final é opcional. Cada um vê o próprio histórico.
- **Máquinas**: cadastro do parque de máquinas (nome/patrimônio, setor, usuário responsável, status) com especificações técnicas (SO, processador, RAM, armazenamento, IP) e um histórico de manutenções por máquina — toda vez que alguém mexe numa máquina, registra ali.
- **Estoque**: controle dos equipamentos que passam pela TI (chegada, configuração e saída), no mesmo formato da planilha usada pela equipe — cada item registra equipamento, S/N, ativo, data de chegada, delegação, prioridade, data de saída, técnico responsável, loja/setor e situação (Recebido, Em configuração, Aguardando peça, Concluído ou Entregue). Não há controle de quantidade/estoque mínimo nesta versão — é um registro individual por equipamento.
- **Usuários** (somente admin): não existe cadastro público — só um admin cria novas contas por aqui (nome, e-mail, senha temporária e papel), além de promover/rebaixar técnicos e admins.
- **Supervisão** (somente admin): visão consolidada dos relatórios diários de todo o time (com a mesma tabela de atividades), filtrável por técnico e por período, com um resumo de produtividade (chamados resolvidos + relatórios enviados) por pessoa.

### Uma máquina por vez (controle de sessão)

- Cada conta só fica conectada em **um computador por vez**. Enquanto a conta estiver ativa num PC, um login em outro PC é **recusado**, com a mensagem de onde ela está aberta (ex.: "Chrome no Windows, conectada desde 08:12").
- Abas do mesmo navegador contam como a mesma máquina. Um navegador diferente no mesmo PC conta como outra máquina.
- **Como a vaga é liberada:**
  - clicando em **Sair** naquele computador;
  - um **admin** clicando em **Desconectar** na tela Usuários (coluna **Sessão**, que mostra quem está online e em qual máquina);
  - **sozinha, 2 minutos** depois que o navegador de lá for fechado ou o PC desligado (o site manda um "sinal de vida" a cada 30 s);
  - por **inatividade**: depois de 60 minutos sem mexer no site, a sessão é encerrada. Para mudar, altere `MINUTOS_INATIVIDADE` em `js/sessao.js`, ou ponha `0` para desligar.
- A regra vale **no banco**, e não só na tela: uma sessão que não é a registrada não lê nem grava nada, mesmo chamando a API direto.

### Tela inicial e menu lateral

- **Menu lateral** em todas as páginas, com ícones e contadores: quantos chamados em aberto estão com você e quantas tarefas suas faltam hoje. No celular, o menu abre pelo botão ☰. Técnicos não veem Supervisão e Usuários.
- **Tela inicial (Início):**
  - **busca geral** em chamados, máquinas (nome, nº de série, patrimônio), estoque, visitas e pessoas. Funciona com **Ctrl+K** de qualquer página, e Enter abre o item direto;
  - **ações rápidas:** Abrir chamado, Minhas tarefas, Relatório do dia, Registrar visita e Entrada no estoque;
  - **cartões dos módulos** agrupados (Atendimento, Inventário, Registros e gestão), cada um com informações ao vivo;
  - **Meu dia:** suas tarefas de hoje e seus chamados em aberto, para marcar ali mesmo. Ao lado, os chamados **esperando alguém assumir**;
  - **indicadores do time** no fim da página.
- **Links diretos:** `estoque.html#novo`, `visitas.html#novo`, `maquinas.html#m=<id>`, `estoque.html#i=<id>`, `visitas.html#v=<id>` e `tarefas.html#minhas`.

### Tarefas do dia

- O **admin** cadastra as tarefas de rotina de cada pessoa em **Tarefas → + Nova tarefa**: título, "como fazer" e para quem (dá para marcar vários técnicos de uma vez). Cada tarefa se repete **todo dia**, só em **dias úteis**, em **dias da semana escolhidos** (ex.: seg e sex) ou numa **data única**.
- **Todos veem as tarefas de todos**, separadas por pessoa e com o progresso do dia ("3/5"). Só os admins criam, editam, pausam e excluem tarefas (em **Gerenciar tarefas**).
- **Cada técnico marca as suas** como feitas, no dia de hoje. Fica registrado quem marcou e a que horas. Dias anteriores ficam só para consulta (o admin ainda pode corrigir).
- **Chamados como tarefas:** os chamados em aberto de cada pessoa aparecem no mesmo quadro. Marcar um deles é **resolver o chamado**, e o site pergunta o que foi feito.
- No **Dashboard**, o painel **Minhas tarefas de hoje** permite marcar sem sair da tela inicial.
- **Relatório do fim do dia:** de segunda a sexta, às 18h, cada técnico com pendências recebe um e-mail só com as dele (tarefas não concluídas + chamados em aberto), e os admins recebem o resumo de todo o time. Para ligar, veja "Relatório de pendências das 18h" mais abaixo.

### Feito para o dia a dia do técnico

- **Dashboard = minha fila:** ao entrar, o técnico vê os chamados dele (o que vence primeiro fica em cima) e os chamados que estão **esperando alguém assumir**, com botões **Assumir**, **Iniciar** e **Resolver**, sem abrir formulário.
- **Prazos (SLA) por prioridade:** alta 4 h, média 24 h, baixa 72 h, contados da abertura. Cada chamado mostra "Vence em 3 h" ou "Atrasado 2 h", e os atrasados ficam marcados em vermelho. Para mudar os prazos, edite `js/sla.js`.
- **Chamados com atalhos:** abas "Em aberto / Meus / Sem responsável / Atrasados / Todos" (o técnico já entra em "Meus"), busca por número, área ou texto, e sugestão automática de áreas já usadas.
- **Abrir chamado rápido:** o chamado novo já vem "para mim, em andamento", com prioridade escolhida em um toque.
- **Linha do tempo do chamado:** em **Detalhes**, fica registrado sozinho quem abriu, quem assumiu e cada mudança de status. O técnico pode **anotar** o que fez (peça trocada, contato com o usuário...). Ao clicar em **Resolver**, o site pergunta "o que foi feito?" e guarda a resposta ali.
- **Relatório do dia em 1 clique:** no relatório, o botão **Preencher com o que fiz no dia** puxa os chamados, as manutenções de máquinas e as visitas do técnico naquela data. É só conferir e salvar.
- **Funciona no celular:** o menu vira uma faixa que rola para o lado e a lista de chamados vira cartões com botões grandes.
- **Links diretos:** `chamados.html#novo` abre um chamado novo, `chamados.html#c=<id>` abre um chamado específico, e `relatorios.html#novo` abre o relatório de hoje (ou edita o de hoje, se já existir).
- **Para o supervisor:** o Dashboard mostra atrasados, resolvidos hoje, tempo médio de resolução e % no prazo (últimos 30 dias), e a Supervisão mostra o % no prazo por técnico.

### O que o banco garante sozinho

- Só quem está logado **e tem perfil em `usuarios`** vê ou grava qualquer coisa. Excluir alguém em Usuários corta o acesso na hora.
- Ninguém se promove a admin. E sempre sobra pelo menos um admin: o banco recusa rebaixar ou excluir o último.
- O técnico abre chamados sem responsável ou para si mesmo (nunca para outra pessoa). Ele só muda o **status** dos chamados que são dele, e pode **assumir** um chamado sem responsável. Para mudar o status de um chamado livre, precisa assumi-lo primeiro.
- A linha do tempo dos chamados não pode ser editada nem apagada por técnicos, e os eventos automáticos não podem ser falsificados.
- Cada técnico só vê e edita os **próprios** relatórios. Admins veem todos.
- Visitas só podem ser editadas por quem registrou ou por um admin, e o mesmo vale para enviar ou trocar o laudo.
- "Quem criou", "quando criou/atualizou" e "quando o chamado foi resolvido" são preenchidos pelo banco e não podem ser falsificados.
- Excluir chamados, máquinas, itens de estoque e visitas: só admins. Excluir uma máquina apaga o histórico dela junto.

---

## Passo 1 — Criar o projeto no Supabase

1. Acesse [supabase.com](https://supabase.com), clique em **Start your project** e entre (pode ser com a conta do GitHub).
2. Clique em **New project**. Dê um nome (ex.: `helpdesk-matriz`) e crie uma **senha do banco** forte (guarde-a, mas o site não usa essa senha). Em **Region**, escolha **South America (São Paulo)**.
3. Aguarde 1 a 2 minutos até o projeto ficar pronto.

## Passo 2 — Criar o banco (tabelas e regras)

1. No menu lateral, abra **SQL Editor** → **New query**.
2. Abra o arquivo **`supabase/schema.sql`** deste projeto, copie **todo** o conteúdo, cole no editor e clique em **Run**.
3. Deve aparecer "Success. No rows returned". Pode rodar de novo no futuro sem perder dados (útil quando o arquivo for atualizado).

Isso cria as tabelas, as regras de acesso, o espaço de arquivos privado `laudos` (Storage) e liga o Realtime, que faz as telas se atualizarem sozinhas.

## Passo 3 — Configurar o login

1. Vá em **Authentication → Sign In / Providers** (ou **Providers**). Em **Email**, deixe ativado.
2. **Desligue "Allow new users to sign up"** (permitir cadastro). Só o admin cria contas, pela tela Usuários.
3. Ainda em Email, **desligue "Confirm email"**. As contas criadas pelo admin já nascem confirmadas.
4. Vá em **Authentication → URL Configuration**:
   - **Site URL**: o endereço do site, por exemplo `https://SEU-USUARIO.github.io/helpdesk-matriz/`
   - **Redirect URLs** → **Add URL**: `https://SEU-USUARIO.github.io/helpdesk-matriz/redefinir-senha.html`. Se for testar no seu computador, adicione também `http://localhost:8000/redefinir-senha.html`.

> **E-mails de "Esqueci minha senha":** o envio de e-mails embutido do Supabase é limitado a poucos por hora no plano gratuito. Para o dia a dia, use o botão **Nova senha** na tela Usuários: o admin define uma senha temporária e a pessoa troca depois em **Trocar senha**, no topo do site. Se quiser que o e-mail funcione sem limite, configure um SMTP próprio em **Authentication → Emails → SMTP Settings**.

## Passo 4 — Publicar a função de administração de usuários

Criar e excluir contas e trocar senhas exige uma chave secreta, que **não pode** ficar no site. Por isso essas ações rodam numa função do próprio Supabase:

1. No menu lateral, abra **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Nome da função: **`admin-usuarios`** (exatamente assim).
3. Apague o código de exemplo, cole **todo** o conteúdo de `supabase/functions/admin-usuarios/index.ts` e clique em **Deploy function**.
4. Deixe a opção **Verify JWT** (ou "Enforce JWT verification") **ligada**.

Não precisa configurar chaves: o Supabase já entrega a chave secreta para a função automaticamente.

## Passo 5 — Ligar o site ao Supabase

1. Vá em **Project Settings → API** (em projetos novos, **Project Settings → Data API** e **API Keys**).
2. Copie a **Project URL** e a chave **anon / public** (às vezes chamada de *publishable key*).
3. Abra **`js/supabase-config.js`** e cole os dois valores no lugar de `COLE_AQUI_...`.

> ⚠️ Nunca coloque no site a chave **service_role** (ou *secret key*). Ela ignora todas as regras de acesso. Ela só é usada no script de migração, no seu computador.

## Passo 6 — Migrar os dados do Firebase (uma vez só)

O script em `migracao/` copia usuários, chamados, relatórios, máquinas (com histórico), estoque e visitas. Ele roda no seu computador e precisa do [Node.js](https://nodejs.org) (versão LTS).

1. **Chave do Firebase:** Console do Firebase → ⚙️ **Configurações do projeto** → **Contas de serviço** → **Gerar nova chave privada**. Salve o arquivo baixado como `migracao/chave-firebase.json`.
2. **Configuração:** dentro de `migracao/`, copie `config.exemplo.json` para `config.json` e preencha:
   - `supabaseUrl`: a Project URL.
   - `supabaseServiceRoleKey`: a chave **service_role / secret** (em Project Settings → API Keys).
3. Abra o terminal **dentro da pasta `migracao`** e rode:
   ```bash
   npm install
   node migrar.mjs
   ```
   Isso é só uma **simulação**: mostra quantos registros de cada tipo serão copiados, sem gravar nada.
4. Se os números estiverem certos, rode a cópia de verdade:
   ```bash
   node migrar.mjs --gravar
   ```
5. **Senhas:** o Firebase não exporta senhas. Cada usuário recebe uma senha temporária, listada em `migracao/senhas-temporarias.csv`. Repasse cada uma por um canal seguro (mensagem direta). A pessoa troca depois em **Trocar senha**.
6. **Apague** `senhas-temporarias.csv`, `chave-firebase.json` e `config.json` quando terminar. Eles já estão no `.gitignore`, mas não devem ficar no computador.

Observações:
- Pode rodar a migração mais de uma vez: nada é duplicado, e contas que já existem no Supabase mantêm a senha.
- Os laudos antigos continuam abrindo pelos links do Google Drive. Os laudos novos vão para o Supabase Storage.
- Se você **não** for migrar (banco do zero), crie o primeiro admin assim: **Authentication → Users → Add user → Create new user** (marque *Auto Confirm User*). Depois, no **SQL Editor**, rode (trocando nome e e-mail):
  ```sql
  insert into public.usuarios (id, nome, email, papel)
  select id, 'Seu Nome', email, 'admin' from auth.users where email = 'seu.email@commcenter.com.br';
  ```

## Passo 7 — E-mails automáticos (Google Apps Script)

1. Acesse [script.google.com](https://script.google.com) e abra o projeto existente (ou crie um).
2. Substitua o conteúdo de `Código.gs` por **todo** o conteúdo de `apps-script/Codigo.gs`.
3. No topo do arquivo, preencha `SUPABASE_URL` e `SUPABASE_ANON_KEY` (os mesmos do Passo 5) e confira se `TOKEN_SECRETO` é igual ao `APPS_SCRIPT_TOKEN` de `js/apps-script-config.js`.
4. Escolha a função **`autorizar`** e clique em **Executar**. Aceite as permissões.
5. **Implantar → Gerenciar implantações → ✏️ Editar → Versão: Nova versão → Implantar.** A URL continua a mesma. Se for a primeira vez, use **Nova implantação → App da Web** (Executar como: Eu; Acesso: Qualquer pessoa) e cole a URL em `js/apps-script-config.js`.

O script confere no Supabase se quem pediu o e-mail é alguém logado do time, e só envia para endereços cadastrados em Usuários (até 30 envios por hora por pessoa).

## Passo 8 — Publicar no GitHub Pages

Com os arquivos atualizados na pasta do repositório:

```bash
git add .
git commit -m "Migração para o Supabase"
git push
```

Se o GitHub Pages ainda não estiver ativo: no repositório, **Settings → Pages → Deploy from a branch → `main` / `(root)` → Save**. Em 1 a 2 minutos o site atualiza.

## Passo 9 — Conferir

1. Entre com sua conta de admin (senha do `senhas-temporarias.csv`) e troque a senha em **Trocar senha**.
2. Confira se Chamados, Relatórios, Máquinas, Estoque e Visitas mostram os dados migrados.
3. Faça um teste com uma conta de técnico: ele não deve ver o menu Usuários/Supervisão, nem relatórios de outras pessoas.
4. Crie uma visita de teste, marque como Realizada com um PDF e confira se o laudo abre.

Depois que tudo estiver funcionando por alguns dias, o projeto no Firebase pode ser desativado.

---

## Atualizações

### Outubro/2026 — melhorias para os técnicos (fazer uma vez)

1. **Banco:** no Supabase, abra o **SQL Editor**, cole **todo** o `supabase/schema.sql` atualizado e clique em **Run**. Isso cria a linha do tempo dos chamados e as regras de "assumir" e não apaga nenhum dado.
2. **Site:** copie os arquivos novos para a pasta do repositório e publique:
   ```bash
   git add .
   git commit -m "Melhorias para os técnicos"
   git push
   ```
3. **Apps Script:** substitua o código pelo novo `apps-script/Codigo.gs`, que já vem com a URL e a chave pública do Supabase preenchidas, e publique uma **nova versão** (Implantar → Gerenciar implantações → Editar → Nova versão). Em seguida, ligue o backup diário (veja abaixo).
4. **Firebase:** depois de alguns dias com tudo funcionando, revogue a chave usada na migração e desative o projeto antigo (veja abaixo).

### Backup diário (recomendado)

O plano gratuito do Supabase não oferece backup para baixar, e pausa o projeto depois de 7 dias sem acesso. O Apps Script resolve as duas coisas:

1. No editor do Apps Script, vá em ⚙️ **Configurações do projeto → Propriedades do script → Adicionar propriedade**. Em *Propriedade*, coloque `SUPABASE_SERVICE_KEY`. Em *Valor*, cole a chave **service_role / secret** do Supabase. Ela fica guardada só na sua conta Google: não vai para o site nem para o GitHub.
2. Escolha a função **`instalarBackupDiario`** e clique em **Executar**. Aceite a permissão do Google Drive.

A partir daí, todo dia por volta das 3h fica salvo um arquivo `backup-helpdesk-AAAA-MM-DD.json` na pasta **Help Desk Matriz - Backups** do seu Drive, com os últimos 30 dias guardados.

### Revogar a chave do Firebase usada na migração

Apagar o arquivo `chave-firebase.json` do computador **não** desativa a chave: ela continua válida até ser excluída. No [Google Cloud Console](https://console.cloud.google.com/iam-admin/serviceaccounts?project=helpdesk-matriz-58813):
1. Clique na conta `firebase-adminsdk-...` e abra a aba **Chaves**.
2. Exclua a chave criada no dia da migração.

Quando não precisar mais do Firebase, você pode excluir o projeto inteiro em **Configurações do projeto → Geral → Excluir projeto**.

---

### Outubro/2026 — módulo de Tarefas (fazer uma vez)

1. **Banco:** rode de novo o `supabase/schema.sql` inteiro no **SQL Editor**. Ele cria as tabelas de tarefas e a função do relatório, sem apagar dados.
2. **Site:** copie os arquivos novos para a pasta do repositório e rode `git add .`, `git commit -m "Módulo de tarefas"` e `git push`.
3. **Apps Script:** cole o `apps-script/Codigo.gs` novo, publique uma **nova versão** e ligue o relatório (abaixo).

### Outubro/2026 — tela inicial e menu lateral

Só arquivos do site, sem mudança no banco: copie os arquivos para a pasta do repositório e faça `git add .`, `git commit -m "Nova tela inicial e menu lateral"` e `git push`.

### Outubro/2026 — controle de sessão (uma máquina por vez)

Faça **nesta ordem**:
1. **Primeiro o site:** copie os arquivos, `git add .`, `git commit -m "Controle de sessão"`, `git push`, e espere 2 minutos.
2. **Depois o banco:** rode o `supabase/schema.sql` inteiro no **SQL Editor**.

Se o banco for atualizado antes do site, quem estiver com a versão antiga aberta perde o acesso aos dados até recarregar a página. Depois do passo 2, cada pessoa precisa recarregar o site (Ctrl+F5) uma vez.

### Outubro/2026 — login separado por aba (fazer uma vez)

Cada aba do navegador tem o próprio login: duas pessoas podem usar abas diferentes da mesma máquina sem uma "espelhar" a outra, e o **Sair** de uma aba não fecha as outras. F5 mantém o login; **fechar a aba encerra o login dela**. "Duplicar aba" abre na tela de login.

Faça **nesta ordem**:
1. **Primeiro o site:** `git add .`, `git commit -m "Login separado por aba"`, `git push`, e espere 2 minutos.
2. **Depois o banco:** rode o `supabase/schema.sql` inteiro no **SQL Editor**.
3. Todos precisam entrar de novo uma vez (Ctrl+F5 e login).

### Outubro/2026 — Painel de TV (conta só de tarefas)

Novo papel **Painel de TV**: a conta só enxerga `painel.html`, um dashboard de tarefas para deixar aberto numa TV ou monitor (progresso de cada técnico, chamados em aberto com SLA, concluídas recentemente). É só leitura, atualiza sozinho, vira o dia à meia-noite e não desloga por inatividade. Os admins também podem abrir o painel pelo menu (**Painel de TV**).

Faça **nesta ordem**:
1. **Site:** `git add .`, `git commit -m "Painel de TV"`, `git push`, e espere 2 minutos.
2. **Banco:** rode o `supabase/schema.sql` inteiro no **SQL Editor**.
3. **Edge Function** (só para poder criar novas contas de painel pelo site): em **Edge Functions → admin-usuarios → Code**, cole de novo o conteúdo de `supabase/functions/admin-usuarios/index.ts` e clique em **Deploy**.
4. Em **Usuários**, troque o papel da conta desejada para **Painel de TV**. Se ela ainda tiver tarefas ou chamados em aberto, passe-os para outra pessoa antes.
5. Na TV: entre com essa conta, clique em **Tela cheia** (aparece ao mexer o mouse) e deixe aberto.

### Outubro/2026 — Quadro, Indicadores, Soluções, Agenda e Notificações (fazer uma vez)

- **Chamados → Quadro:** botão Lista ⇄ Quadro. Arraste o card entre Sem responsável, Aberto, Em andamento e Resolvido hoje. As regras de sempre valem: o técnico assume os livres e só mexe nos dele; só o admin tira o responsável.
- **Resolver chamado:** agora abre uma janela "Como você resolveu?" (vai para a linha do tempo), com a opção de salvar na Base de soluções.
- **Soluções (menu):** biblioteca do que o time já resolveu, com busca e categorias. Dentro do chamado aparece "Solução que já funcionou em casos parecidos"; o botão "Resolveu ✓" conta o uso.
- **Agenda (menu):** semana por pessoa com férias, atestado, folga, plantão e treinamento, mais visitas e tarefas do dia. Quem está de férias, atestado ou folga aparece marcado na escolha de responsável, some do Painel de TV e não recebe o relatório das 18h.
- **Indicadores (antiga Supervisão):** SLA, tempo médio, abertos × resolvidos, carga por técnico, áreas e uma leitura automática, sempre comparando com o período anterior. "Exportar PDF" abre a impressão (escolha "Salvar como PDF"). Os relatórios do time continuam na aba "Relatórios do time".
- **Notificações (sino ao lado do logo):** chamado passado para você, menção com @nome nos comentários, comentário no seu chamado, chamado que você abriu foi resolvido, tarefa nova, chamado novo sem responsável e alertas de prazo. Avisos novos aparecem no canto da tela; no sino dá para ligar também os avisos do navegador.

Faça **nesta ordem**:
1. **Site:** `git add .`, `git commit -m "Quadro, indicadores, soluções, agenda e notificações"`, `git push`, e espere 2 minutos.
2. **Banco:** rode o `supabase/schema.sql` inteiro no **SQL Editor** (cria as tabelas solucoes, agenda_eventos e notificacoes e liga o tempo real nelas).
3. Todos dão **Ctrl+F5** uma vez.

### Outubro/2026 — Portal do colaborador (chamado sem login)

Qualquer pessoa da empresa abre chamado **sem login** pelo link `portal.html?k=<código>` (ou pelo QR code). O chamado entra em **Sem responsável**, com o selo "📨 Portal" e o nome/setor/contato de quem abriu, e os técnicos são avisados no sino. Quem abriu recebe um número e um link para acompanhar (Recebido → Em atendimento → Resolvido); as anotações internas da TI **não** aparecem para ele.

Proteções: o código do link (quem acha o site por acaso não consegue abrir chamado), limite de chamados por hora, campo anti-robô e bloqueio de envio repetido. Ninguém de fora lê ou grava a tabela de chamados: o portal só usa duas funções do banco que validam tudo.

Faça **nesta ordem**:
1. **Site:** `git add .`, `git commit -m "Portal do colaborador"`, `git push`, e espere 2 minutos.
2. **Banco:** rode o `supabase/schema.sql` inteiro no **SQL Editor**.
3. Em **Usuários → Portal do colaborador**: copie o link, baixe o QR code ou imprima o cartaz. Se o link vazar para fora da empresa, clique em **Gerar link novo** (o antigo para de funcionar na hora).

### Outubro/2026 — Chamado automático de manutenção e Links úteis

- **Máquina chegou para manutenção:** ao cadastrar ou alterar uma máquina com **Delegação = Manutenção** ou **Situação = Em manutenção**, o sistema abre sozinho um chamado **sem responsável** (número M<AAMM>-0001) e avisa os técnicos no sino. O campo "Chamado" da máquina recebe esse número (se estiver vazio; se já tiver um número externo, ele é mantido e citado no chamado). Enquanto esse chamado estiver aberto, não abre outro para a mesma máquina. Máquinas que já estavam em manutenção antes desta atualização não ganham chamado.
- **Links úteis (menu):** os sistemas do time agrupados (Administrativo, Protheus, Infraestrutura e segurança, Qualitor), com busca. Os do Protheus têm o aviso "Rede interna / VPN". O admin adiciona, edita e exclui links pela própria tela.

Faça **nesta ordem**: `git add .`, `git commit -m "Chamado automático de manutenção e links úteis"`, `git push`; depois rode o `supabase/schema.sql` inteiro no SQL Editor.

### Outubro/2026 — Integração com o Qualitor (fazer uma vez)

O site passa a ser o "frontend" do Qualitor:

- **Chamado aberto no site** (inclusive pelo portal e pelo chamado automático de manutenção) é aberto no Qualitor na hora (`addTicketByData`). O número do Qualitor aparece no chamado como um selo "Q 123456 ↗" que abre o chamado lá.
- **Anotações** feitas no site viram acompanhamento no Qualitor (`addTicketHistory`). **Resolver** no site encerra no Qualitor (`closeTicket`), usando a nota da solução.
- **Assumir, iniciar, mudar prioridade e reabrir** no site também valem no Qualitor (`transferTicketResponsible`, `startTicket`, `changeTicketSeverity`, `reopenTicket`). Para o responsável ir certo, cadastre o código de cada técnico em **Integrações → Técnicos no Qualitor**.
- O Qualitor da Comm (atendente "COM_TI") fica em `portal.vantix.com.br`; o webservice usado é `https://portal.vantix.com.br/ws/services/Ticket/WSTicket.php` (versão 8.20, 83 métodos).
- **A cada 5 minutos**, o site traz os chamados novos da **fila da equipe** no Qualitor (`getTicketsData`) e atualiza a situação e o responsável dos chamados já ligados (`getTicketData`).
- Se o Qualitor estiver fora do ar, o envio fica na fila e é tentado de novo (até 5 vezes). Falhas aparecem no chamado ("Não foi para o Qualitor") e na tela **Integrações**, onde o admin pode **Reenviar**.

A senha do Qualitor **nunca** fica no site nem no banco: fica só nos *Secrets* da Edge Function.

**Escopo:** mesmo que o usuário do Qualitor enxergue chamados de outras áreas, a função só deixa passar chamados da equipe configurada em **Integrações → Escopo** (o time Matriz da TI). O resto é descartado dentro da função e nunca chega ao banco nem à tela, inclusive no "Explorar campos". Sem equipe configurada, nenhum chamado é lido. Se um chamado ligado for transferido para outra equipe no Qualitor, o site para de copiar os detalhes dele. Essa trava é do site: a credencial em si continua com o acesso que tiver no Qualitor, por isso o ideal é um usuário de integração restrito à equipe.

Passos:

1. No Supabase, em **Database → Extensions**, ligue `pg_net` e `pg_cron`. Depois rode o `supabase/schema.sql` inteiro no SQL Editor.
2. **Edge Functions → Deploy a new function → Via Editor**: nome `qualitor`, cole o conteúdo de `supabase/functions/qualitor/index.ts` e publique. Nas configurações da função, **desligue "Verify JWT"** (a função faz a própria checagem: segredo interno ou token de admin).
3. Em **Edge Functions → Secrets**, crie `QUALITOR_LOGIN`, `QUALITOR_SENHA` e `QUALITOR_EMPRESA` (usuário de integração que a Vantix liberar com acesso aos WebServices).
4. No site, menu **Integrações** (só admin): clique em **Usar o padrão** no endereço da função, preencha os códigos (cliente, contato, tipo, categoria e equipe Matriz) e o **Escopo** (equipe permitida, por exemplo o código da equipe e "Time Matriz"; opcionalmente "Backoffice" como local do solicitante) e salve. Clique em **Testar conexão**.
5. Use **Explorar campos** (só leitura) com o número de um chamado real para ver os nomes dos campos do seu Qualitor. Se forem diferentes, ajuste em **Avançado: modelos XML e mapas**.
6. Ligue a **Integração ligada**. Chamados antigos não são enviados; só os abertos a partir daí.

**Travas de segurança (aplicadas na configuração, pelo banco e pela função):**

- **Senha só vai para o Qualitor:** o webservice precisa ser `https://` e o servidor precisa estar no Secret `QUALITOR_HOSTS` (padrão `portal.vantix.com.br` e `qualitor.vantix.com.br`). Mudar o endereço na tela para outro servidor não envia a senha.
- **Modo validação (padrão):** a integração começa só lendo. Para abrir, anotar e encerrar no Qualitor, um admin confirma que os Secrets usam um **usuário de integração dedicado**; nome e hora ficam registrados. "Voltar para só leitura" desfaz.
- **Escopo obrigatório:** não liga sem equipe definida; a resposta do Qualitor precisa ser do chamado pedido (modelo adulterado não fura o escopo).
- **Segredo interno** fica numa tabela que ninguém lê pelo site, nem admin. Botão "Gerar novo segredo interno" para trocar.
- **Edge Function** só pode ser a do seu projeto (`https://<projeto>.supabase.co/functions/v1/qualitor`).
- **Portal:** chamado aberto sem login só vai ao Qualitor depois que um técnico assumir (triagem; dá para desligar).
- **Histórico:** toda alteração da integração fica registrada, e mudanças sensíveis avisam os outros admins no sino.

Observação: os nomes dos campos dos modelos XML vieram da documentação pública do WebService do Qualitor (WSTicket). Cada instalação pode ter campos obrigatórios ou códigos próprios, por isso eles ficam editáveis na tela.

### Outubro/2026 — Visitas atribuídas a técnicos

O admin escolhe o **Técnico atribuído** na visita. O técnico recebe aviso no sino, vê a visita destacada ("Minhas visitas" no filtro) e pode editá-la, marcar como realizada e anexar o laudo. Só o admin atribui ou troca o técnico (regra no banco). Rode o `supabase/schema.sql` inteiro depois do `git push`.

### Dezembro/2026 — Checklists de máquinas e estoque de peças (SSD/RAM)

**Máquinas.** Ao escolher **Manutenção** ou **Configuração** na Delegação, abre um pop-up de checklist (também dá para abrir pelo botão **Abrir checklist**). A tabela mostra o progresso ("Checklist 2/3").
- **Manutenção:** diagnóstico técnico, laudo e resolução do problema. Se a resolução for **Formatação**, entram mais 4 itens: formatar, configurar, conferir N-able e domínio, verificar integridade do firmware.
- **Configuração:** formatação, configuração, conferir N-able e domínio, e o **tipo da máquina**. **Loja**: só configurar. **Backoffice**: precisa anexar o **termo de responsabilidade** (PDF ou JPEG, até 10 MB, bucket privado `termos`).
- A Situação só vai para **Entregue** com o checklist completo. A tela avisa o que falta e o banco confere de novo (gatilho `maquinas_checklist`).

**Estoque → aba "Peças (SSD e RAM)".** Entrada soma no saldo; retirada exige o **centro de custo** da área (só números, ex.: 9915) e registra como responsável quem está logado. O saldo só muda por movimentação, nunca fica negativo, e as movimentações não são editadas nem apagadas.

Faça nesta ordem: `git push` e depois rode o `supabase/schema.sql` inteiro no SQL Editor (ou só o `supabase/alteracao-2026-12-checklists-pecas.sql`). Máquinas que já estão como Entregue não são afetadas.

### Dezembro/2026 — Service tag / código de barras

- **Máquinas** e **equipamentos do Estoque** ganharam o campo **Service Tag / Código de barras**, que é o primeiro do cadastro e já vem com o cursor nele, pronto para bipar. O Enter do leitor passa para o próximo campo, sem salvar. Nas máquinas a service tag é única: se já existir, a tela avisa e oferece abrir o cadastro existente. A busca e o CSV incluem a service tag.
- **Peças (SSD e RAM)** passam a ser controladas **por unidade**. Na entrada, você escolhe a peça e bipa o código de cada unidade, e a quantidade é o número de códigos. Na retirada, o técnico bipa os códigos que está levando e informa o centro de custo. Cada movimentação mostra quais códigos entraram ou saíram, e uma peça retirada que voltar pode dar entrada de novo pelo mesmo código.
- Entradas e retiradas agora são feitas só pelas funções `entrada_pecas` e `retirar_pecas` do banco, que gravam tudo junto.

Faça nesta ordem: `git push` e depois rode no SQL Editor o `supabase/alteracao-2026-12b-service-tag-codigos.sql`. Se ainda não rodou a alteração anterior, rode antes a `alteracao-2026-12-checklists-pecas.sql`. Ou rode o `schema.sql` inteiro.

### Relatório de pendências das 18h

Ele usa a mesma propriedade `SUPABASE_SERVICE_KEY` do backup diário. Se o backup ainda não foi ligado, siga o passo 1 de "Backup diário" antes.

1. No Apps Script, em ⚙️ **Configurações do projeto**, confira se o **fuso horário** é *(GMT-03:00) Horário de Brasília*.
2. Execute **`testarRelatorioPendencias`**. Ele manda o relatório de hoje **só para você**, com "[TESTE]" no assunto, para conferir como fica.
3. Execute **`instalarRelatorioPendencias`**. A partir daí o relatório sai sozinho todo dia útil por volta das 18h (o Google dispara dentro da janela das 18h às 19h).

Para mudar o horário ou enviar também no fim de semana, altere `HORA_RELATORIO_PENDENCIAS` e `RELATORIO_SO_DIAS_UTEIS` no topo do arquivo, publique e rode `instalarRelatorioPendencias` de novo. Técnicos sem pendências não recebem e-mail; os admins sempre recebem o resumo.

---

## Cadastrando o restante do time

Tudo é feito pela tela **Usuários**, sem voltar ao painel do Supabase:

- **+ Novo usuário**: nome, e-mail, senha temporária e papel (Técnico ou Supervisor/Admin).
- **Nova senha**: define uma senha temporária para quem esqueceu a sua.
- **Tornar admin / Rebaixar a técnico** e **Excluir**. Excluir remove o login e o perfil; os registros que a pessoa criou continuam guardados.

## Testar no seu computador antes de publicar (opcional)

Como o projeto usa módulos JavaScript, abrir o `index.html` com duplo clique não funciona. Rode um servidor local na pasta do projeto:

```bash
python -m http.server 8000
```

Depois acesse `http://localhost:8000`. Lembre-se de adicionar `http://localhost:8000/redefinir-senha.html` nas Redirect URLs (Passo 3).

---

## Limitações e observações

- **Plano gratuito do Supabase:** 500 MB de banco e 1 GB de arquivos (laudos), o que é bastante para um help desk interno. **Atenção:** projetos gratuitos sem nenhum acesso por 7 dias seguidos são *pausados*. Basta reativar no painel (**Restore project**), mas o site fica fora do ar até isso. Com uso diário do time isso não acontece.
- **Cadastro fechado:** só um admin cria contas. Com "Allow new users to sign up" desligado (Passo 3), ninguém se cadastra sozinho.
- **Exclusão de registros:** só admins podem excluir. Não há lixeira; a exclusão é definitiva.
- **"Chamados resolvidos" na Supervisão:** usa a data em que o chamado foi marcado como Resolvido, gravada pelo próprio banco. Se o chamado for reaberto, essa data é limpa.
- **Laudos:** ficam num espaço privado. O link gerado ao clicar vale por 5 minutos, e o link enviado por e-mail aos admins vale por 7 dias. Depois disso, é só abrir pela tela de Visitas.
- **Personalização:** cores, textos e nome da empresa ficam em `css/style.css` e nos arquivos `.html`.

## Identidade visual

O site já usa a marca da Comm:

- **Cores**: amarelo `#F8B408` (cor de destaque — botões, abas ativas, item de menu ativo) e preto `#000000` (textos fortes e a logo). Estão definidas no topo do arquivo `css/style.css`, nas variáveis `--cor-primaria` e `--cor-marca-preta` — para trocar o tom, basta editar esses valores ali, o resto do site se ajusta sozinho.
- **Logo principal**: `assets/logo-comm.png` (versão escura, para fundos claros), usada no cabeçalho de todas as páginas internas. A tela de login usa a versão branca, `assets/logo-comm-branco.png`, dentro da barra preta no topo.
- **Logo secundária (selo do setor)**: aparece como uma etiqueta "TECNOLOGIA DA INFORMAÇÃO" ao lado da logo principal no cabeçalho de cada página interna, e como o texto "Ferramentas TI • Help Desk Matriz" na barra preta da tela de login.

Se um dia trocar de logo, basta substituir os arquivos `assets/logo-comm.png`, `assets/logo-comm-branco.png` e `assets/logo-ti.png` por versões novas (mantendo os mesmos nomes de arquivo) que o site inteiro atualiza automaticamente. Se a nova logo já vier em uma versão branca própria, use-a no lugar de gerar uma automaticamente.

## Precisa de mais alguma funcionalidade?

Este é o ponto de partida. Coisas comuns para evoluir depois: comentários/histórico dentro de cada chamado, anexos de arquivos e notas fiscais, notificações por e-mail (ex: estoque baixo), exportar relatórios em Excel, categorias de chamados (rede, hardware, software, acessos), SLA/prazo por prioridade, QR code de patrimônio para identificar máquinas rapidamente. É só pedir.
