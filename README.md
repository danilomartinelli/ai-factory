# AI Factory

Escritório virtual em Three.js. O painel local abre no modo **Ao vivo** e recebe eventos de Codex, Claude Code e Cursor Agent por hooks oficiais dos aplicativos. Os agentes continuam sendo usados normalmente. Você pode selecionar Simulação no menu para criar tarefas fictícias.

## Instalar no Orca Desktop

O [plugin 1.4.1](plugin-orca/README.md) usa os agentes do Orca Desktop 1.4.260+. Em versões com instalação via Git, use a [URL da branch plugin](https://github.com/danilomartinelli/ai-factory/tree/plugin) ou execute no terminal do computador onde o Orca está instalado.

```sh
orca plugin install danilomartinelli/ai-factory@plugin
```

Confira as permissões e execute o comando com `--approve` que o Orca apresentar. Para atualizar, use `orca plugin update danilomartinelli.ai-factory`.

Se estiver migrando da pasta de desenvolvimento, remova os hooks antigos em **Integrações**, desative a cópia local e encerre o servidor independente antes de instalar. O Orca registra a instalação do GitHub com outro identificador. Selecione a equipe novamente.

Para desenvolvimento ou instalação por ZIP, habilite a subpasta **plugin-orca** em **Settings → Plugins → Development folders…**.

Para testar sem salvar uma equipe, abra **Harness → Fluxo**, digite um pedido, confira a máquina e o provedor e clique em **Executar no Orca**. A rodada avulsa usa instruções de leitura e consome a cota do provedor.

Para delegar automaticamente em um VPS, abra o projeto remoto no Orca e marque **Detectar e delegar pedidos dos chats remotos** em **Integrações**. Ative ou salve a equipe com pstack. Aguarde **Detecção ativa** e envie um novo pedido pelo chat do projeto em foco. Essa opção permite consultar mensagens recentes pelo CLI e enviar novos pedidos aos agentes selecionados, mesmo com o painel fechado. No servidor pareado, o plugin abre as sessões pelo CLI do Orca. Evite segredos no texto dos pedidos, que pode aparecer na lista de processos durante a abertura. Confira o [escopo e os limites da detecção](plugin-orca/README.md#chats-remotos).

Em **Integrações → Agentes do Orca**, confira o projeto em foco, a máquina em **Execução** e escolha de um a três provedores. Com apenas um, o pstack abre sessões separadas para cada função. Mantenha **Harness pstack** marcado e clique em **Ativar neste projeto**. Teste em **Harness → Fluxo**. Para detectar pedidos automaticamente em projetos locais, instale ou atualize os hooks pelo botão **Instalar hooks** com Node.js 22.12+ disponível. Reabra os aplicativos e revise as permissões. No Codex CLI, confira **/hooks**. O serviço inicia com o Orca. As sessões usam suas contas do Orca, sem chaves adicionais.

## Harness integrado

O AI Factory escolhe o playbook com base no pedido, passa o trabalho entre sessões do Orca e cobra evidências na revisão. Abra **Harness → Fluxo** para conferir as etapas e os papéis. Em **Skills** há 60 skills do pstack, incluindo 24 princípios, e seis complementares. Em **Playbooks** há 22 fluxos. A seleção de uma entrada prepara o pedido para você completar. A prévia no navegador não acessa os agentes locais. A execução do harness requer o plugin no Orca.

Cada pedido elegível na pasta habilitada pode compartilhar o texto e os resultados entre os agentes selecionados e abrir de duas a sete sessões pagas, mesmo com o painel fechado. A edição é opcional e depende das permissões dos agentes. Os detalhes do fluxo, os limites da adaptação e a atualização de equipes existentes estão no [guia do plugin](plugin-orca/README.md). As seções seguintes descrevem o uso independente, sem esse harness.

## Ativação única sem o Orca

1. Instale Node.js 22.12 ou mais recente com npm e use versões dos agentes que suportem hooks. Extraia o ZIP em uma pasta permanente e privada. O ZIP já contém a aplicação compilada.
2. No terminal, entre na pasta que contém o arquivo package.json. Execute o comando abaixo para registrar os hooks no perfil do usuário e iniciar o servidor local.

```sh
npm run ativar
```

3. Reabra os aplicativos. Revise e aprove os comandos que chamam factory-event.mjs quando solicitado. No Codex CLI, use **/hooks** para aprovar os hooks do AI Factory. O instalador não altera controles de confiança.
4. Abra http://127.0.0.1:3000 em um navegador com WebGL 2. Envie uma tarefa no aplicativo de sua escolha e confira **Integrações** para ver o último sinal de cada provedor. O robô correspondente deve começar a trabalhar quando o prompt for enviado e descansar ao fim da tarefa.
5. Mantenha o servidor aberto durante o uso. Para parar, use Ctrl+C no terminal. Nas próximas vezes, rode apenas `npm start` na mesma pasta. Se a porta estiver em uso, defina a variável de ambiente PORT antes de iniciar.

Para cadastrar apenas alguns provedores, use por exemplo `npm run hooks -- install codex cursor` e depois `npm start`. Para remover os hooks do AI Factory, use `npm run desativar` antes de apagar a pasta. Reabra os aplicativos após essas mudanças. Se mover a pasta ou atualizar o caminho do Node, rode a ativação novamente e revise os comandos atualizados.

## Delegação automática

Depois de ativar os hooks, envie um pedido como de costume no Codex, Claude Code ou Cursor Agent. O servidor inicia a rodada mesmo com a aba fechada. No painel **Ao vivo**, a câmera acompanha a reunião no andar Estratégia e depois volta a Engenharia. Acesse **Conversas** para ler as trocas e **Tarefas → Delegadas** para consultar responsáveis, resultados e falhas. **Parar delegação** cancela a rodada de apoio sem cancelar a solicitação original. O botão de reunião continua disponível para reuniões avulsas.

### Escolha do modo

- **Regras locais** é o padrão sem configuração adicional. O hook classifica o pedido por palavras-chave como interface, API ou testes. Só a categoria e identificadores pseudonimizados saem do hook. OpenBot e Grok Bot representam dois passos predefinidos de planejamento e validação. Essas sugestões aparecem no escritório e não fazem chamadas a modelos nem alteram a conversa de origem.
- **Modelos** usa o conteúdo do pedido. Copie team.example.json para team.local.json na pasta extraída, preencha dois ou mais provedores compatíveis com Chat Completions e mantenha `"automatic": true`. Se você já tem team.local.json, adicione essa propriedade ao objeto existente. Reabra o Orca ou, no modo independente, reinicie com `npm start`. Confira se o painel mostra **Delegação · Modelos**. É possível usar o mesmo servidor de modelos local em dois papéis.
- **Desativada** usa `"automatic": false` em team.local.json. Reinicie o servidor para aplicar. O monitoramento básico e as reuniões manuais permanecem disponíveis. Se a configuração de modelos estiver incompleta, o modo automático usa regras locais.

### O que é compartilhado

Com `"automatic": true` e dois ou mais modelos, **o texto dos próximos pedidos nos aplicativos com hooks instalados será enviado automaticamente a todos os modelos da rodada**. Isso pode gerar cobranças. Não inclua segredos. Os aplicativos podem expandir conteúdo colado ou emitir eventos de envio programáticos. Não há leitura separada de anexos, arquivos, histórico, ferramentas nem respostas dos aplicativos. Para limitar as origens, remova os hooks indesejados, por exemplo com `npm run hooks -- remove cursor`, e use `npm start` nas próximas vezes. Os comandos iniciados com / são ignorados pela delegação. Pedidos acima de 12.000 caracteres usam somente regras locais.

O coordenador divide o trabalho, os demais participantes produzem suas análises em sequência e o coordenador sintetiza o resultado. Cada modelo vê o pedido e as contribuições anteriores da mesma rodada. A resposta pode citar partes do pedido. O histórico e as subtarefas ficam na memória do servidor até o reinício, visíveis localmente. Os modelos de apoio trabalham em texto, sem controle de aplicativos, edição de arquivos ou execução de comandos. Configurar um papel chamado Claude ou Codex não concede acesso à conta de mesmo nome.

No Codex e no Claude Code, o hook espera até 1,5 segundo pela síntese e a fornece como contexto auxiliar se estiver pronta. Ajuste `waitMs` entre 0 e 20000 para mudar essa espera. Se a síntese demorar, ela pode ser entregue no próximo PreToolUse da mesma sessão e turno. No Cursor, a entrega ocorre no próximo postToolUse após o resultado ficar pronto. A síntese é entregue no máximo uma vez, como sugestão. Se o turno terminar sem oportunidade de entrega, consulte o escritório. A política de cada aplicativo pode limitar hooks e tempos de espera.

Eventos repetidos do mesmo turno são descartados por até 15 minutos. Sem ID de turno, o hook usa uma janela de 2,5 segundos para pedidos idênticos na mesma conversa. Uma rodada é executada por vez, com até 12 em fila. Interrupções, erros ou substituição de um turno ativo cancelam o apoio correspondente. O encerramento normal permite que uma análise já iniciada termine no painel. Uma chamada já enviada pode gerar custos mesmo após cancelamento.


## Andares, conversas e reuniões

No menu do canto superior esquerdo, escolha o andar **Engenharia** ou **Estratégia**. A câmera pode seguir um agente. Ao receber uma tarefa, o robô vai até a mesa. Ao terminar, ele sai da cadeira. O menu **Conversas** registra as falas. Clique em um balão para ler o texto completo. O botão **Atividade** mostra os eventos das tarefas.

Em **Simulação**, use **Nova tarefa** e escolha Codex, Claude ou Cursor para testar a delegação sem usar provedores. Para uma rodada manual, clique em **Reunir equipe**, informe um objetivo e inicie a reunião. Os seis personagens se reúnem no segundo andar. O diálogo segue um roteiro local. Após o acordo, a simulação distribui seis subtarefas e os robôs voltam ao trabalho. Você pode interromper a conversa antes da distribuição. Use os controles de pausa e velocidade no canto inferior esquerdo.

### Conversas com modelos reais

O modo **Ao vivo** mantém o monitoramento dos aplicativos independente das reuniões. Os hooks não leem o histórico, não dão controle das sessões e não fornecem acesso à conta do provedor. Para conversas entre modelos, configure pelo menos dois agentes de texto usando endpoints compatíveis com a API Chat Completions. Os nomes nos robôs identificam papéis configuráveis.

1. Na pasta do projeto, copie team.example.json para team.local.json e substitua os exemplos pelos dados do seu provedor. Para usar modelos apenas em reuniões manuais, altere automatic para false antes de iniciar. O campo url recebe a URL completa incluindo /chat/completions, model recebe o identificador do modelo e key recebe a chave se exigida. O exemplo usa um modelo local para OpenBot e a API da xAI para Grok Bot. Esses serviços precisam estar disponíveis separadamente.
2. As chaves de configuração possíveis são openbot, codex, cursor, claude, gemini e grok. Cada uma pode apontar para um endpoint diferente ou compartilhar um modelo local. Use HTTPS para destinos externos e mantenha o arquivo privado. O servidor não envia as chaves ao navegador, aos demais participantes ou ao ZIP.
3. Reinicie com npm start. No painel local, clique em **Reunir equipe**. Confira os participantes e informe um objetivo que possa compartilhar. Esta ação inicia uma reunião manual. Não inclua dados sensíveis. A reunião consome uma chamada por participante e uma extra do coordenador. Podem ocorrer cobranças.
4. Cada modelo recebe o objetivo e as falas anteriores desta rodada. O coordenador faz a síntese. A reunião não executa comandos nem modifica arquivos. As falas ficam na memória da aplicação e aparecem nas telas conectadas ao painel. **Encerrar reunião** interrompe as próximas chamadas. Um pedido já enviado pode ser processado mesmo após o cancelamento.


## Compatibilidade e dados

| Integração | Arquivo atualizado | Eventos observados |
| --- | --- | --- |
| [Codex local](https://developers.openai.com/codex/hooks/) | ~/.codex/hooks.json ou CODEX_HOME/hooks.json | UserPromptSubmit, PreToolUse, Stop, Interrupt, SessionEnd |
| [Claude Code](https://code.claude.com/docs/en/hooks) | ~/.claude/settings.json ou CLAUDE_CONFIG_DIR/settings.json | UserPromptSubmit, PreToolUse, Stop, StopFailure, Interrupt, SessionEnd |
| [Cursor Agent](https://cursor.com/docs/agent/hooks) | ~/.cursor/hooks.json | beforeSubmitPrompt, postToolUse, stop, sessionEnd |

- O instalador mescla JSON e guarda uma cópia .ai-factory-*.bak ao lado de cada arquivo existente antes de alterá-lo. As cópias podem conter configurações sensíveis. Mantenha-as privadas. A remoção retira as entradas do AI Factory e conserva as outras configurações. O instalador recusa links simbólicos, JSON inválido e arquivos com comentários.
- O processo que executa o agente precisa conseguir rodar o Node e acessar a pasta instalada e a mesma interface local. No WSL, instale e rode o painel no ambiente do agente. Aplicativos em outra máquina, navegadores, conversas no site do Claude, sugestões de autocomplete e tarefas remotas sem hooks locais não são detectados. Políticas da organização e versões antigas podem limitar os eventos. Validação automatizada em Linux.
- O hook recebe o JSON padrão do aplicativo por entrada padrão. O hook descarta respostas, comandos, caminhos e argumentos. No modo Modelos também envia o texto do pedido. Na comunicação com 127.0.0.1 o hook usa AES-GCM e pseudonimiza os identificadores com HMAC. A chave muda a cada reinício. Não há leitura dos históricos de conversa, monitoramento do teclado ou varredura de processos.
- O servidor publica as mudanças ao navegador por Server-Sent Events. Várias sessões do mesmo agente compartilham a estação. O histórico é volátil e limitado a 80 tarefas e 80 eventos. Uma barra animada indica atividade sem estimar um percentual. Sem evento de encerramento, a sessão passa a **Sem sinal** após 15 minutos de silêncio. Se o início não chegar, o próximo evento de ferramenta pode reativar a estação. O monitor não recupera tarefas antigas.
- O painel é para uso pessoal. A leitura do estado é acessível a outros processos locais. Não exponha a porta à rede nem compartilhe o arquivo .factory-session. A prévia hospedada serve para simular o escritório e baixar o projeto.

## Conector manual opcional

O Gemini continua disponível pelo conector manual. Com o painel iniciado, autentique a CLI desejada. Em outro terminal, entre no diretório do projeto de trabalho e execute um dos exemplos, ajustando o caminho. As execuções podem consumir créditos e alterar arquivos conforme as permissões da CLI.

```sh
node /caminho/ai-factory/agent.mjs codex "Resuma este projeto" "Analisar projeto"
node /caminho/ai-factory/agent.mjs claude "Liste os testes" "Mapear testes"
node /caminho/ai-factory/agent.mjs cursor "Revise o README" "Revisar documentação"
node /caminho/ai-factory/agent.mjs gemini "Descreva a arquitetura" "Mapear arquitetura"
```

O último argumento é um título opcional exibido no painel. Sem título, o conector usa um identificador aleatório. Não coloque segredos no título ou em argumentos do terminal. O conector não envia prompts, respostas ou credenciais ao painel. O provedor processa a tarefa normalmente e a saída JSON permanece no terminal. As opções de cada CLI podem variar entre versões.

| Provedor | Executável | Modo de saída |
| --- | --- | --- |
| OpenAI Codex CLI | codex | exec --json |
| Claude Code | claude | -p --output-format stream-json --verbose |
| Cursor Agent | agent | -p --output-format stream-json |
| Gemini CLI | gemini | --output-format stream-json -p |

Em versões do Cursor com binário cursor-agent, use CURSOR_BIN=cursor-agent antes de node. Se a CLI pedir login ou aprovação, use o próprio terminal para configurar a conta antes de repetir. A integração usa os modos não interativos e não altera as permissões das ferramentas.

## API local para outros fluxos

O servidor gera .factory-session na pasta do projeto, com port e secret. Mantenha esse arquivo local e privado. Faça requisições POST para /api/events a partir de um processo local, com o cabeçalho Authorization no formato Bearer seguido de um espaço e do valor de secret. Use um identificador único por execução e uma das quatro estações. Os corpos JSON abaixo exemplificam uma sequência.

```json
{"id":"job-123","event":"start","provider":"codex","title":"Verificar documentação"}
{"id":"job-123","event":"tool"}
{"id":"job-123","event":"heartbeat"}
{"id":"job-123","event":"done"}
```

Os provedores válidos são codex, claude, cursor e gemini. Eventos intermediários aceitos incluem working, message e tool. Envie heartbeat a cada 10 segundos. O monitor considera perdida uma execução sem eventos por mais de 45 segundos. Encerre com done ou error. Sucesso retorna HTTP 204. Uma estação ocupada retorna 409. GET /api/state expõe os dados do painel local. Não há endpoint de execução de comandos.

## Desenvolvimento

Para editar o projeto, instale as dependências com npm ci. Use npm test para testar o instalador, eventos e simulação. npm run dev abre o Vite para edição da cena e da simulação. Para usar o conector e testar o download, rode npm run build e npm start. Os arquivos da cena e do painel ficam em src. As marcas dos provedores são exibidas para identificação, a partir de @lobehub/icons-static-svg. Ícones Lucide e fontes Inter e Space Grotesk via Fontsource.


## Publicação do plugin

A cada push na `main`, o [workflow de publicação](.github/workflows/publish-plugin.yml) compila o projeto e roda os testes. Se tudo passar e o conteúdo mudar, ele publica a pasta `plugin-orca` na raiz da branch `plugin`. Edite a `main` para que as mudanças entrem na próxima publicação. Também é possível rodar o workflow pela aba Actions.

Se o GitHub Actions estiver indisponível, um mantenedor com acesso de escrita pode executar `npm run publish:plugin` em um clone com Git, Bash e Node.js 24. O comando baixa a `main` do remoto `origin` em uma pasta temporária, compila e testa antes de publicar. Faça o push das mudanças na `main` primeiro. Arquivos locais sem commit ficam fora da publicação.
