# Continuidade entre PC e Cloud

Cada etapa só fica concluída quando passa nos testes indicados. A validação com dois ambientes reais fica registrada separadamente.

## 1. Motor Git interno

- [x] Criar um histórico privado por espaço de trabalho, fora da pasta editável.
- [x] Criar checkpoints apenas quando os arquivos mudarem, sem alterar o Git do usuário.
- [x] Filtrar nomes comuns de arquivos de credenciais, pastas geradas, arquivos ignorados, links e arquivos grandes.

## 2. Espaços de trabalho

- [x] Permitir ativação por caderno ou projeto no PC vinculado.
- [x] Mapear a mesma identidade para uma pasta própria no contêiner da conta.
- [x] Transferir diferenças em ambos os sentidos, manual e periodicamente.
- [x] Preservar versões divergentes e recusar gravações sobre alterações concorrentes.
- [ ] Testar PC → Cloud → PC, edição simultânea, interrupção e reconexão em implantação real.

Testes locais em [workspace_git.rs](src/workspace_git.rs), [workspace_sync.rs](src/workspace_sync.rs) e [workspace-sync.cjs](tests/interface/workspace-sync.cjs). A troca HTTP usa um servidor de teste local. O navegador usa um Hub simulado.

Para validar a implantação, siga o [guia](cloud/README.md#sincronizar-pastas) com um projeto descartável. Envie um arquivo do PC, edite-o no Cloud com o PC desligado, reconecte e compare. Altere o mesmo arquivo nos dois lados antes de sincronizar e confirme a preservação das duas versões. Verifique também que outra conta não vê a pasta e que interromper a sincronização impede novas transferências.

## 3. Conversas incrementais

- [x] Atribuir IDs estáveis a mensagens e revisões, com migração dos históricos antigos.
- [x] Replicar alterações e exclusões por cursor, sem perder mensagens simultâneas.
- [x] Testar repetição de lotes, edições offline e ramificações.

- [ ] Validar migração e reconexão em uma conta real, inclusive com dois dispositivos offline.

A etapa 3 está em ramo próprio. Testes locais em [chat_delta.rs](src/chat_delta.rs), [sync.rs](hub/src/sync.rs) e na suíte de interface com `--chat-sync`. Divergências incompatíveis na mesma mensagem ficam pendentes. A central da etapa 7 compara versões por mensagem.

## 4. Dados portáteis

- [x] Separar configurações da conta das específicas do dispositivo.
- [x] Versionar skills, memórias, personalidades e perfis de robôs sem credenciais.
- [x] Exigir aprovação para ativar código ou permissões em outro dispositivo.

- [ ] Validar a troca de versões em dois dispositivos reais.

Testes locais em [sync_policy.rs](src/sync_policy.rs) e [portable.cjs](tests/interface/portable.cjs). A publicação é explícita. Só as instruções das habilidades são portáteis. Revise textos livres e veja os [limites da transferência](cloud/README.md#dados-portáteis).

## 5. Coordenação

- [x] Reservar a execução por tarefa no Hub, com expiração e identificador de tentativa.
- [x] Deduplicar disparos com a mesma identidade e conferir a pausa geral no Studio e no Hub.
- [ ] Validar PC e Cloud reais com uma agenda de mesmo ID, queda de rede, reinicialização e pausa.
- [x] Simular queda antes da entrega à fila. Disparos sem recibo ficam sujeitos a revisão manual.

Testes do [Hub](hub/src/coordination.rs) com SQLite e do [Studio](src/coordination.rs) com HTTP local. Consulte os [limites e cenários de teste](cloud/README.md#coordenação-das-automações).

## 6. Transferência e retomada

- [x] Salvar plano, orçamento, revisões dos arquivos e resultados confirmados.
- [x] Conferir ferramentas e modelos disponíveis no destino antes de retomar.
- [x] Bloquear a retomada de um turno com chamadas sem confirmação e pedir aprovação para novas ferramentas.
- [ ] Validar a transferência nos dois sentidos com uma conta real, incluindo falha de conexão e arquivos modificados.

A etapa cobre conversas individuais paradas, sem fila. O orçamento preservado é o de passos. A ação é manual e exige o mesmo modelo no destino. Consulte o [guia de transferência](cloud/README.md#transferir-uma-tarefa).

## 7. Central de sincronização

- [x] Mostrar progresso, pendências, erros, dispositivo ativo e histórico de versões.
- [x] Comparar conflitos, escolher versões e restaurar checkpoints com prévia.
- [ ] Validar o fluxo completo no PC e no navegador do celular.

O teste [sync-center.cjs](tests/interface/sync-center.cjs) cobre a interface no Chromium, incluindo largura de 360 px. A [central](cloud/README.md#central-de-sincronização) compara arquivos e mensagens e restaura arquivos individuais de checkpoints do PC. Exclusão de conversa inteira e reordenação incompatível permanecem pendentes. A validação com uma conta real e dois dispositivos continua aberta.
