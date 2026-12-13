# AI Factory 1.4.1 para Orca Desktop 1.4.260+

## Como usar seus agentes do Orca

1. Encerre o servidor independente se ele estiver aberto. Se usava uma cópia de desenvolvimento, remova os hooks antigos em **Integrações** e desative a cópia antes de migrar.
2. Instale pela URL `https://github.com/danilomartinelli/ai-factory/tree/plugin` ou execute `orca plugin install danilomartinelli/ai-factory@plugin`. Confira as permissões e siga a instrução de aprovação do Orca. Para atualizar, use `orca plugin update danilomartinelli.ai-factory`. Se preferir o ZIP do projeto completo, carregue a pasta **plugin-orca** em **Settings → Plugins → Development folders…**.
3. Abra o projeto e o ícone de robô. Para uma rodada avulsa, vá a **Harness → Fluxo**, digite o pedido e confira o projeto, a máquina e o provedor. Clique em **Executar no Orca** para acompanhar as etapas. Sem equipe pstack salva, as sessões usam um único provedor e instruções de leitura. Esse teste consome cota e preserva a configuração. Para delegar automaticamente, configure a equipe nos passos seguintes.
4. Em **Integrações → Agentes do Orca**, confira o projeto. O painel prioriza o projeto em foco. Se o Orca não informar o foco, escolha o projeto na lista. Pastas internas de bots ficam ocultas. Selecione de um a três provedores. Com apenas um, deixe **Usar coordenação** nas outras funções. O escritório mostra Coordenação, poteto-agent, comment-sicko e Verificação. Cada etapa usa uma sessão separada do provedor escolhido. Mantenha **Harness pstack** marcado e clique em **Ativar neste projeto**. A escolha fica salva no Orca. Se a lista estiver incompleta, abra os agentes no projeto e atualize a lista. Use agentes que aceitam um pedido inicial no Orca.
5. Para detectar novos pedidos em um VPS, consulte [Chats remotos](#chats-remotos). Para receber pedidos locais automaticamente, clique em **Instalar hooks**. Se houver uma falha, confira o provedor e o arquivo indicados. Os demais provedores são configurados separadamente. Os hooks requerem Node.js 22.12+ no computador. Reabra Codex, Claude Code e Cursor e aprove os hooks solicitados. No Codex CLI, revise os comandos em **/hooks**. O instalador atualiza arquivos no perfil local, com cópia de segurança das configurações existentes. Perfis com pastas personalizadas podem exigir ajuste adicional.
6. Peça algo no Codex, Claude Code ou Cursor Agent na pasta escolhida. Para testar, peça uma revisão de um módulo pequeno. Acompanhe **Conversas** e **Tarefas → Delegadas**. A reunião começa sozinha mesmo com o painel fechado. Em **Reunir equipe**, também é possível enviar um objetivo manual para o projeto ativo.

Não é preciso criar chaves de API ou preencher team.local.json. A equipe usa as credenciais, permissões e cotas dos agentes iniciados pelo Orca. Cada pedido elegível pode gerar de duas a sete sessões novas no mesmo projeto, que podem ter custo. Conversas já abertas não recebem comandos do plugin. O histórico anterior delas não é compartilhado.

## Chats remotos

A opção **Detectar e delegar pedidos dos chats remotos** vem desligada. Em **Integrações**, confirme o projeto remoto em foco, selecione o provedor, marque essa opção e **Harness pstack** e clique em **Ativar neste projeto** ou **Salvar equipe**. Aguarde **Detecção ativa** antes do próximo pedido. O número ao lado indica quantos chats o Orca identificou nesse projeto. Confira **Tarefas → Delegadas**. Desmarque a opção e salve para interromper a detecção.

- Requer o CLI do Orca com acesso ao mesmo servidor, suporte a `agent list` e `agent read` e um projeto com máquina e pasta confirmadas. Os hooks do Mac são independentes. O plugin continua consultando o projeto em foco enquanto estiver ativo no Orca, mesmo com o painel fechado.
- A cada cinco segundos, o plugin verifica a máquina, o projeto e os chats nativos, sem incluir terminais. Para cada chat novo ou alterado, consulta até 32 entradas recentes pelo CLI. Os dados passam pelo computador do plugin. O detector guarda em memória um hash do último pedido, a hora e o estado de cada chat. Só o novo pedido de usuário é repassado aos agentes da equipe. Eles recebem as permissões configuradas para o projeto, inclusive a opção de edição. As respostas ficam no painel. O plugin não escreve no chat original.
- A primeira consulta, a reconexão e a volta ao projeto estabelecem o ponto de partida. O plugin ignora pedidos anteriores, textos repetidos consecutivos, comandos de barra desconhecidos e mensagens de controle da AI Factory. Em um chat que acabou de aparecer, o primeiro pedido pode iniciar uma rodada se ainda estiver em execução.
- A detecção considera o último pedido visível por chat em cada consulta. Pedidos muito rápidos podem se sobrepor. Se a equipe estiver ocupada, ou se o pedido estiver abreviado ou tiver mais de 2.100 caracteres, o painel avisa. Para reenviar, use **Harness → Fluxo**.

### Abertura de sessões no servidor pareado

O plugin verifica o ambiente, a identidade e a pasta do projeto antes de cada etapa. O comando `orca agent launch` usa o mesmo ambiente do projeto. Para Codex, solicita um chat novo. Para os demais provedores, segue a preferência de superfície do Orca. O plugin consulta a resposta pelo identificador retornado na abertura, usando `orca agent read` para chats ou `orca terminal read` para terminais. As sessões da equipe ficam separadas da conversa original.

O CLI recebe o texto da etapa por `--prompt`. Durante a abertura, o pedido e os repasses podem ficar visíveis a quem tem acesso à lista de processos do computador do plugin. Evite segredos. Se o Orca perder a confirmação de abertura, confira as abas do projeto antes de repetir o pedido. O plugin não repete o lançamento automaticamente nem transfere a rodada para o Mac.

## Como funciona o harness

A versão 1.3 ativa o harness por padrão, inclusive em equipes salvas na 1.2. Confira as preferências de edição antes do primeiro pedido. Para voltar ao fluxo simples de três sessões, escolha dois provedores diferentes, desmarque **Harness pstack** e clique em **Salvar equipe**. O plugin inicia o serviço com o Orca e cria uma sessão por etapa. Em projetos locais e SSH, usa a API agent.launch. Em servidores pareados, usa o CLI. Os perfis não alteram a lista de agentes instalados nem a configuração global de outros projetos.

1. O roteador local escolhe um dos 22 playbooks pelo texto do pedido. O coordenador define objetivo, critério de aceite e atribuição. É possível consultar o plano em **Harness → Fluxo** e pesquisar o catálogo em **Skills** e **Playbooks**. Selecionar uma entrada só prepara o pedido. Se o aplicativo de origem interceptar um comando, envie-o pelo botão **Executar no Orca**.
2. O executor recebe o perfil **poteto-agent**, o pedido original e a atribuição. Cada sessão recebe o caminho de worker.md e instruções para ler o contrato local, poteto-mode, o playbook e as skills aplicáveis. As regras pedem uma reprodução para bugs e uma medição inicial para problemas de desempenho. Se o agente não puder ler a pasta do plugin, deve indicar bloqueio. O plugin não instala as skills em outras ferramentas.
3. Por padrão, a equipe trabalha em leitura. **Permitir edições pedidas pelo usuário** habilita alterações do executor em fluxos de implementação, com escopo limitado pelo pedido. Após a escrita, o perfil **comment-sicko** inspeciona o diff e relata problemas sem alterar arquivos. O verificador avalia o resultado em uma nova sessão. A coordenação assume a revisão se você não selecionar o terceiro agente.
4. A aprovação exige um resultado e um campo de evidência. Uma reprovação com edição habilitada permite uma única tentativa de correção seguida de auditoria e nova verificação. Um bloqueio interrompe a rodada. O plugin verifica o formato da resposta. A exatidão da evidência depende dos agentes e da revisão.
5. Consulte **Tarefas → Delegadas** para ver o playbook, cada etapa, seu responsável e o resultado. A síntese pode voltar à sessão original via hook no mesmo turno, na próxima chamada de ferramenta compatível. No Cursor isso depende de postToolUse. Se o turno terminar antes, consulte o painel.

### Pedidos para experimentar

- `Investigue por que o checkout recusa um cupom válido` inicia a análise em leitura.
- `/bug-fix Corrija o erro no cálculo do cupom e repita o teste` pede uma implementação se a edição estiver habilitada.
- `/interrogate Revise o fluxo de login e tente reproduzir falhas` pede dois pareceres independentes em paralelo e um julgamento. **arena** compara propostas textuais e **swarm** distribui áreas de análise. Esses três painéis usam somente leitura e compartilham o projeto. Não criam worktrees independentes.
- `/no-comments Revise os comentários no diff atual` chama o auditor e a coordenação.
- Também são aceitos nomes de skills como `/pstack:architect` e `$tdd`. A escolha automática é heurística. Para fixar um playbook, use seu nome com barra.

### Regras de execução

Leitura é uma instrução aos agentes. As permissões efetivas continuam sendo as do Orca e dos provedores. Quando o Git está disponível e há um commit, o plugin compara HEAD, status e diff antes e depois das etapas de leitura. Uma mudança detectada interrompe a rodada para conferência, sem atribuir autoria nem reverter arquivos. A checagem pode ficar indisponível, por exemplo em diffs grandes. Ela não cobre o conteúdo de arquivos ignorados ou ainda sem rastreamento. Evite edições simultâneas pelo aplicativo original e pela equipe.

O fluxo não automatiza commits, publicação de PRs, merge, deploy, remoção de dados ou mensagens externas. Os playbooks correspondentes geram análises e propostas. A integração implementa a coordenação no próprio plugin e não depende do instalador comunitário, de worker-start ou de serviços exclusivos do Cursor. Os dois perfis, 60 skills originais do pstack com 24 princípios, 22 playbooks e seis skills complementares vêm das [fontes originais MIT](pstack/NOTICE.md). Consulte as [regras locais](pstack/docs/harness/ai-factory.md) e as revisões e hashes em [sources.json](pstack/sources.json). O build confere a integridade dos originais.

As abas abertas pelo plugin permanecem disponíveis para inspeção. Resolva autorizações ou logins pendentes nelas. **Parar delegação** interrompe os próximos repasses. Para interromper uma tarefa já enviada, use a aba do agente.

## Escopo, acesso e limites

O worker roda com as permissões da conta local. O plugin usa workspace:read e agent:read para identificar o projeto e os agentes visíveis. Consulta os IDs instalados pelo comando oficial `orca agent installed` quando disponível. Se o comando não estiver no PATH, consulta também a pasta `~/.orca/cli/bin`. Sem o CLI, a listagem usa os agentes abertos e as escolhas salvas. A execução em servidores pareados requer o CLI. O acesso storage:own guarda a seleção por projeto. agent:launch abre novas sessões de terminal dos agentes escolhidos. O evento agent.status.changed indica o fim de uma sessão e terminal:read permite ler a saída. O código consulta somente os IDs de terminal que recebeu dessas aberturas e extrai respostas delimitadas por identificadores únicos. A leitura opcional de chats nativos remotos usa o CLI conforme descrito acima. Os hooks Stop de Codex e Claude também podem entregar a resposta identificada. O plugin não envia teclas aos terminais nem copia tokens de autenticação.

Em **Integrações**, confira **Execução** e **Instalação dos hooks**. O primeiro campo indica a máquina do projeto em foco. O segundo mostra onde o plugin altera as configurações. A branch `main` pode existir em várias máquinas. A equipe é associada ao identificador do projeto no Orca, ao host e à pasta. Quando a lista de projetos não inclui o projeto em foco, o plugin consulta o identificador pelo CLI. Se o host continuar desconhecido, o painel avisa e permite iniciar pelo identificador do Orca sem associar hooks locais.

Em configurações com links simbólicos, o instalador preserva os links e faz uma cópia de segurança ao lado do arquivo de destino antes de atualizá-lo. Configurações compartilhadas com outros perfis também refletem essa mudança. Links quebrados, ciclos e arquivos especiais são preservados.

Para iniciar manualmente em SSH ou em outro servidor do Orca, use **Harness → Fluxo** ou **Reunir equipe**. A execução depende do suporte do host à abertura de sessões e à leitura das respostas. O plugin consulta os provedores do projeto e recebe o resultado pelo Orca. Os hooks e a inspeção automática de Git da máquina local não alcançam o projeto remoto. Se o projeto remoto incluir `plugin-orca/pstack/`, os agentes recebem instruções para consultar essa cópia. Caso contrário, recebem o resumo de cada etapa e devem informar a limitação.

A pasta informada pelo hook precisa pertencer ao projeto local escolhido. O pedido é encaminhado mesmo quando enviado de fora da interface do Orca nessa pasta. Se houver outro projeto do Orca dentro dela, o mais específico prevalece. O hook local não captura pedidos de SSH, de WSL remoto, de navegadores ou de aplicativos sem hooks. O limite desta versão é de 2.100 caracteres por pedido para acomodar as instruções e os repasses no limite de 4.096 caracteres do Orca. Caminhos longos ou muitas referências podem reduzir esse limite. Repasses longos podem ser abreviados. Cada resposta tem até quatro minutos. Falhas ou saídas sem identificação ficam registradas nas tarefas. Nunca são substituídas por respostas simuladas.

O serviço escuta em 127.0.0.1 e grava a sessão privada em **ai-factory/.factory-session**. Ele inicia junto com o Orca, escolhe outra porta se a 3000 estiver em uso e termina com o plugin. Se um serviço independente da mesma versão estiver aberto na mesma pasta, o plugin o preserva. Para usar a equipe nativa, encerre esse serviço e aguarde alguns segundos para o plugin assumir.

Com equipes nativas salvas, o envio automático usa apenas os projetos habilitados. **Desativar equipe** remove a seleção do projeto. Ao remover a última equipe, volta a valer o modo anterior (regras locais por padrão ou a configuração prévia de team.local.json, se houver). Esse arquivo é opcional e pode conter chaves privadas. As mensagens e os resultados ficam em memória até a reinicialização do serviço. Os agentes e o Orca podem manter seus próprios históricos.

## Remoção e desenvolvimento

Em **Integrações**, desative a equipe e clique em **Remover hooks** antes de desinstalar o plugin no Orca. Reabra os aplicativos. A remoção dos hooks também afeta a edição independente do painel.

Para recompilar, use o [projeto completo na main](https://github.com/danilomartinelli/ai-factory/tree/main) e execute `npm ci` e `npm run build` na raiz. Edite as fontes originais, pois pack-orca.mjs gera runtime e panel.html. Consulte a [API oficial de plugins](https://github.com/stablyai/orca/blob/main/docs/reference/plugin-host-api.md).
