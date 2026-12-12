# Llama Studio na nuvem

O studio no celular e em qualquer navegador, com a sua conta:

- **PC ligado**: tudo roda no seu PC (modelo local, ferramentas, arquivos, Ghidra...). O PC abre uma conexão de saída para o servidor; não precisa abrir porta no roteador.
- **PC desligado**: a conta continua na nuvem, com as conversas sincronizadas e uma pasta própria, só com as APIs (cada usuário usa as próprias chaves).
- **App**: abra o endereço no celular e escolha "Adicionar à tela inicial" (Android e iPhone).

```
celular/navegador ──HTTPS──► nginx (ou Caddy) ──► studio-hub ──┬─► túnel ──► studio do seu PC
                                                    └─► contêiner do usuário (studio sem llama.cpp)
                                                          └─ internet só pelo proxy do hub
```

## O que cada usuário recebe na nuvem

- Um contêiner só dele: pasta em `HUB_DATA/users/<id>`, sistema só de leitura, sem privilégios, com limite de RAM, CPU, processos e disco.
- O contêiner liga no primeiro acesso e desliga depois de `HUB_IDLE_MIN` minutos parado.
- Sem rede direta. A saída passa pelo proxy do hub: só HTTPS (portas 443 e 80) para endereços públicos, nunca a rede local, o Docker, o próprio servidor ou o endereço de metadados da nuvem. Com `HUB_ALLOW`, só os domínios que você listar.

## Instalar (servidor ARM64 ou x86_64, com Docker)

1. Aponte o DNS do domínio para o servidor e libere as portas 80 e 443.
2. Copie a pasta `cloud/` para o servidor e crie o `.env`:
   ```sh
   cp .env.example .env    # edite DOMAIN e o resto
   sudo mkdir -p /srv/studio-hub
   ```
3. Suba:
   ```sh
   docker compose pull
   docker compose up -d                   # com o seu nginx (veja abaixo)
   # ou: docker compose --profile caddy up -d   (sem nginx: o Caddy cuida do HTTPS sozinho)
   ```
   As imagens prontas (`ghcr.io/locdown2311/studio-hub` e `llama-studio-cloud`) têm ARM64 e x86_64. O hub baixa a do studio sozinho no primeiro uso e confere se há versão nova a cada 6 h. Cada studio troca de versão quando desliga; as pastas continuam.
4. Abra `https://SEU_DOMINIO`, crie a sua conta e, se quiser fechar o cadastro depois, ponha `HUB_SIGNUP=closed` no `.env` e rode `docker compose up -d`.

### Com o nginx que você já tem

O hub fica em `127.0.0.1:8700`, acessível só pela própria máquina. Use o modelo `cloud/nginx.conf`:

```sh
sudo cp nginx.conf /etc/nginx/sites-available/studio      # troque o domínio e os certificados
sudo ln -s /etc/nginx/sites-available/studio /etc/nginx/sites-enabled/
sudo certbot --nginx -d studio.seudominio.com             # se ainda não tem certificado
sudo nginx -t && sudo systemctl reload nginx
```

O modelo já tem o que o studio precisa:

- WebSocket para o túnel do PC;
- `proxy_buffering off`, para o chat aparecer enquanto é gerado;
- timeouts longos;
- limite de 200 MB nos envios;
- `X-Forwarded-For` só com o IP real.

### Com o Nginx Proxy Manager

1. Descubra a rede do contêiner do NPM e ponha o nome dela no `.env`, como `NPM_NETWORK=npm_default`:
   ```sh
   docker inspect $(docker ps -qf ancestor=jc21/nginx-proxy-manager) -f '{{range $k,$v := .NetworkSettings.Networks}}{{$k}} {{end}}'
   ```
2. Suba com o arquivo extra, que põe o hub na rede do NPM com o nome `studio-hub`:
   ```sh
   docker compose -f docker-compose.yml -f docker-compose.npm.yml up -d
   ```
3. No NPM, em **Proxy Hosts → Add Proxy Host**:
   - **Details**:
     - Domain: `studio.seudominio.com`;
     - Scheme: `http`;
     - Forward Hostname: `studio-hub`;
     - Port: `8700`;
     - marque **Websockets Support**. Ele é obrigatório, porque o túnel do PC usa WebSocket.
   - **SSL**: escolha "Request a new SSL Certificate" e marque **Force SSL** e **HTTP/2**.
   - **Advanced**, em Custom Nginx Configuration:
     ```nginx
     proxy_buffering off;
     proxy_request_buffering off;
     proxy_read_timeout 3600s;
     proxy_send_timeout 3600s;
     client_max_body_size 200m;
     ```
     O `proxy_buffering off` faz o chat aparecer enquanto é gerado. Os timeouts deixam as tarefas longas terminarem.

### Compilar no próprio servidor (em vez de baixar)

Rode na raiz do repositório:

```sh
docker build -f cloud/Dockerfile.studio -t llama-studio-cloud:local .
docker build -f cloud/Dockerfile.hub -t studio-hub:local .
```

Depois, no `.env`, ponha `HUB_IMAGE=llama-studio-cloud:local` e `HUB_HUB_IMAGE=studio-hub:local`.

## Ligar o PC

No studio do PC, vá em **Configurações → Nuvem** e preencha o endereço, o e-mail e a senha da conta. O PC recebe um token próprio e a senha não fica guardada.

- **Receber o chat de outros aparelhos** liga e desliga o acesso remoto. Ligado, quem entra na conta usa o PC por inteiro.
- As conversas e os projetos sincronizam a cada 30 s enquanto o PC está conectado.

No celular, uma etiqueta no topo mostra onde o studio está rodando (**PC** ou **Nuvem**). Se o PC conecta ou cai, aparece um aviso para trocar.

## Sincronizar conversas

Com o PC e o Hub atualizados, cada mensagem tem uma identidade estável e uma revisão. O primeiro ciclo estabelece a base comum e pode transferir o histórico completo. Nos ciclos seguintes de uma conversa alterada, o Studio envia o índice de revisões, os metadados e o conteúdo das mensagens novas ou modificadas. As mensagens removidas deixam de constar no índice.

Mensagens adicionadas em dispositivos diferentes podem coexistir. Uma edição incompatível da mesma mensagem ou uma edição concorrente com exclusão deixam a conversa pendente em **Configurações → Nuvem**. O Studio tenta novamente nos próximos ciclos. Use **Comparar** para escolher uma versão de cada mensagem em conflito. Durante uma resposta em andamento, a sincronização pode aguardar o fim da geração.

## Sincronizar pastas

Atualize o Studio do PC, o Hub e a imagem do Studio na nuvem. O PC precisa do executável Git disponível para o Studio. O recurso usa históricos privados, sem conta no GitHub.

1. No PC vinculado, abra uma conversa com caderno, pasta própria ou projeto. A cópia de um ramo fica de fora.
2. Abra **Configurações → Nuvem → Pastas sincronizadas**, confira o caminho e escolha **Sincronizar esta pasta**. A confirmação permite gravar nos dois sentidos.
3. Aguarde o resultado e abra a conversa na nuvem. Se a página já estava aberta, recarregue para atualizar o mapa de pastas. Cada pasta fica em `/data/workspace/studio-sync/<id>` no contêiner da conta.
4. Use **Sincronizar agora** antes de trocar de dispositivo. Com o túnel conectado, a verificação também ocorre a cada ciclo de sincronização. Sem mudanças no PC, as consultas periódicas deixam o contêiner em repouso. Ao reconectar, o Studio verifica os dois lados.

O Studio compara cada arquivo com a última versão comum. Se os dois lados divergirem ou um arquivo for removido em apenas um deles, o Studio preserva os estados e indica o conflito. Para resolver, use **Comparar** na central ou deixe o conteúdo igual nos dois lados. Os demais arquivos podem continuar sincronizando. **Parar sincronização** mantém as cópias e o histórico. Desvincular o PC remove as autorizações de pasta.

Cada instalação guarda checkpoints Git em `workspace-history` na pasta de dados. Só os arquivos diferentes passam pelo Hub autenticado. O repositório original, seus ramos e a área de preparação continuam independentes. O histórico interno ocupa espaço em disco e pode reter versões anteriores.

- Até 16 pastas por vínculo. Por pasta, até 1.200 arquivos elegíveis e 16 MiB no total. Arquivos acima de 2 MiB ficam de fora.
- O filtro permite extensões comuns de código, texto e imagens. Ignora arquivos ocultos, links simbólicos, saídas de compilação comuns e nomes conhecidos de credenciais. Consulte [a lista de extensões e filtros](../src/workspace_git.rs).
- O Studio respeita o `.gitignore` de cada pasta, sem sincronizar o próprio arquivo. O filtro não identifica segredos dentro de arquivos permitidos. Antes de ativar, retire dados privados que não possam ir para o servidor.

## Tarefas longas pelo celular

Aberto pelo celular, o studio manda a tarefa para rodar no **executor**: uma página do próprio studio aberta num navegador sem janela. No PC ele usa o Edge ou o Chrome; na nuvem, o Chromium da imagem. O mesmo agente roda lá. Você pode fechar o app ou apagar a tela.

- **Acompanhar**: a conversa sincroniza sozinha, então dá para abrir de novo e ver o andamento.
- **Permissões**: se o agente pedir uma, chega uma notificação e você responde pela própria conversa.
- **Fim**: quando termina, ou se parar, chega uma notificação. Tocar nela abre a conversa.
- **Ativar as notificações**: no menu da etiqueta PC/Nuvem, em "Notificações neste aparelho". No iPhone, adicione o studio à tela inicial antes; é exigência da Apple.
- **Desligar o segundo plano**: em Configurações → Modelo, "Rodar as tarefas em segundo plano". O padrão é ligado no celular.

## Administrar

O painel fica em `https://SEU_DOMINIO/hub/admin`. Abrem por ele a primeira conta criada, as contas marcadas como admin e os e-mails listados em `HUB_ADMINS`. Lá dá para:

- ver as contas, o disco de cada uma, os studios ligados e os PCs online;
- bloquear e desbloquear contas;
- trocar a senha de alguém e zerar as duas etapas;
- mudar a cota de disco;
- desligar o studio da nuvem de alguém;
- apagar uma conta.

Os mesmos controles também existem na linha de comando, que roda dentro do contêiner do hub:

```sh
docker compose exec hub studio-hub users              # lista as contas
docker compose exec hub studio-hub disable a@b.com    # bloqueia (e derruba as sessões)
docker compose exec hub studio-hub enable a@b.com
docker compose exec hub studio-hub passwd a@b.com 'senha-nova'   # quem esqueceu a senha
docker compose exec hub studio-hub reset2fa a@b.com              # quem perdeu o celular e os códigos
docker compose exec hub studio-hub admin a@b.com
docker ps --filter label=studio-hub=1                 # studios ligados agora
```

## Segurança

- **Duas etapas**: no menu da etiqueta **PC/Nuvem**, abra "Conta e segurança" e ative. Funciona com qualquer app autenticador (Google Authenticator, Authy, 1Password, Aegis) e gera 10 códigos de recuperação. Com as duas etapas ligadas, o vínculo do PC também pede o código.

- Senhas com argon2. Sessão em cookie `HttpOnly`/`Secure`. Tokens de PC e sessões são guardados só como hash.
- Proteção contra força bruta: 10 tentativas erradas por IP ou por conta seguram o login por 15 minutos.
- Pedidos que mudam algo exigem o cabeçalho `x-hub`, que um site de fora não consegue enviar.
- O hub controla o Docker (usa o socket), então trate o servidor como de confiança. O PC confia no hub: quem entra na sua conta usa o seu PC, por isso use uma senha forte e desligue o acesso remoto quando não precisar.
- Cadastro aberto atrai abuso. Os limites ajudam (contêiner isolado, proxy só para endereços públicos, máximo de cadastros por IP por dia, máximo de studios ligados), mas acompanhe o uso pelo `docker stats`.

## Limitações conhecidas

- O Ghidra vem na imagem (`ghidra-decompile`, com uma habilidade pronta para os agentes) e precisa de memória: use `HUB_MEM=2g`.
- Na nuvem não há modelo local, navegador do studio nem controle do computador. Executar binários x86 num servidor ARM precisa de emulação, então a análise estática funciona e a dinâmica fica para o PC.
- As pastas do PC só ficam disponíveis no Cloud após ativar a sincronização da pasta e concluir a primeira transferência.
- Metadados da conversa ainda seguem a gravação mais recente. Com um Hub antigo, vale a cópia mais recente da conversa inteira.

## Dados portáteis

Atualize o Studio e o Hub juntos. Em **Configurações → Dados portáteis**, escolha a aparência, uma memória, uma personalidade, um perfil de robô ou as instruções de uma habilidade. Confira o conteúdo e clique em **Publicar versão**. A cópia entra na próxima sincronização. Em outro dispositivo, abra **Versões da conta**, revise e clique em **Aprovar e importar**. Excluir uma versão não apaga cópias já importadas.

- Cada publicação é independente. A aparência aplica os campos exibidos. Memórias de projeto exigem o mesmo projeto no destino. Robôs são criados pausados, sem ferramentas, conectores ou agenda. Habilidades recebem pasta nova e não incluem scripts, ferramentas ou gatilhos.
- A sincronização automática deixa de copiar configurações gerais, permissões da conversa, agendas e perfis ativos. Dados já enviados por versões antigas permanecem onde estão. O envio manual de APIs continua separado.
- O filtro bloqueia padrões comuns de credenciais. Revise textos livres antes de publicar, pois podem conter segredos não reconhecidos. Se desvincular o PC antes da sincronização, versões locais pendentes não passam para o próximo vínculo.

## Coordenação das automações

Instale o Hub com suporte a reservas antes de atualizar os executores. Um Studio sem vínculo continua executando localmente. Um PC vinculado com a conexão desativada ou sem resposta do Hub mantém horários e retornos pendentes. Os disparos manuais podem exigir nova tentativa. Monitoramentos locais mantêm o aviso pendente em memória enquanto o processo estiver aberto.

O Hub reserva uma tarefa por conta durante 120 segundos. Enquanto a conversa está na fila ou em execução, o Studio tenta renovar a reserva a cada 30 segundos. A reserva usa um identificador de tentativa e hashes da tarefa e do disparo. O Hub registra o início por 90 dias para evitar repetição. A pausa geral impede novos inícios quando chega ao Hub. Uma pausa feita em um PC sem conexão só chega ao outro ambiente depois de sincronizar.

A coordenação depende de IDs comuns nos dois lados. Uma cópia importada ganha outro ID e continua independente. O controle também não interrompe uma execução já iniciada se a conexão cair. Após expirar a reserva, outro disparo pode começar. Uma falha entre a confirmação do início e a entrada na fila pode deixar o evento registrado sem execução. Confira o histórico antes de repetir manualmente.

Para testar em ambiente descartável, use uma agenda com o mesmo ID e horário nos dois lados. Confira uma única entrada na fila, pause no Cloud e aguarde o próximo horário. Desconecte o PC, retome no Cloud e reconecte o PC após a execução. Confira se o mesmo horário não gera nova entrada e se o horário seguinte continua disponível.

## Transferir uma tarefa

1. Use uma conversa individual sem execução ou mensagens na fila. Sincronize a pasta da conversa se houver uma. Garanta que o mesmo modelo esteja configurado nos dois ambientes.
2. No menu da conversa, escolha **Transferir para o Cloud** ou **Transferir para o PC**. Confira o modelo, os passos restantes, o plano pendente e as quantidades de resultados e arquivos. Confirme e aguarde a sincronização.
3. No destino, abra a conversa e escolha **Retomar neste dispositivo** na barra acima do campo de mensagem. A retomada compara histórico, plano e conteúdo dos arquivos portáteis e consulta o catálogo de ferramentas. A confirmação inicia um novo turno com aprovação de ferramentas. A origem pode cancelar antes da aceitação.

A retomada conserva o limite restante de passos, respeitando também o limite do destino. Os resultados confirmados permanecem nas mensagens. Uma chamada sem resultado confirmado no turno bloqueia a retomada. Verifique o sistema externo antes de tentar novamente. Não há repetição automática de uma transferência já aceita, mesmo após uma queda antes do primeiro passo. A revisão dos arquivos cobre apenas os itens incluídos na sincronização. A transferência de agentes, robôs e metas em execução fica fora deste fluxo.

## Central de sincronização

Em **Configurações → Nuvem** no Studio do PC, consulte a etapa da sincronização, o último ciclo, as pendências por conversa e pasta e os dispositivos com reservas ativas na última consulta ao Hub. No navegador do celular, conecte-se ao PC pelo Hub para acessar a mesma tela. As versões do histórico Git ficam no PC que sincronizou a pasta.

- **Comparar** mostra as cópias do PC e do Cloud. Escolha uma versão por arquivo ou por mensagem e confirme. Edições independentes de outras mensagens continuam no fluxo incremental. Uma resposta em andamento aguarda outro ciclo. Exclusões de conversas inteiras e ordens incompatíveis não são resolvidas automaticamente.
- **Histórico Git** lista os 50 checkpoints mais recentes. Selecione uma revisão e um arquivo diferente, compare e escolha **Restaurar no PC**. O Studio preserva o estado atual no histórico privado antes de gravar. O novo conteúdo entra na próxima sincronização. A restauração é por arquivo e não remove os demais arquivos da pasta.
- A prévia de texto mostra até 12 mil caracteres. Arquivos binários são identificados por tamanho e hash. Se uma versão estiver ausente, só é possível recuperar a existente. Se o conteúdo mudar depois da prévia, abra uma nova comparação.
