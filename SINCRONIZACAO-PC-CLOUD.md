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

A etapa 3 está em ramo próprio. Testes locais em [chat_delta.rs](src/chat_delta.rs), [sync.rs](hub/src/sync.rs) e na suíte de interface com `--chat-sync`. Divergências incompatíveis na mesma mensagem ficam pendentes. A comparação visual está prevista na etapa 7.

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
- [ ] Verificar recuperação após falha entre a confirmação no Hub e a entrada na fila local na etapa 6.

Testes do [Hub](hub/src/coordination.rs) com SQLite e do [Studio](src/coordination.rs) com HTTP local. Consulte os [limites e cenários de teste](cloud/README.md#coordenação-das-automações).

## 6. Transferência e retomada

- [ ] Salvar plano, orçamento, revisões dos arquivos e resultados confirmados.
- [ ] Conferir ferramentas e modelos disponíveis no destino antes de retomar.
- [ ] Impedir repetição de efeitos externos se a confirmação anterior estiver ausente.

## 7. Central de sincronização

- [ ] Mostrar progresso, pendências, erros, dispositivo ativo e histórico de versões.
- [ ] Comparar conflitos, escolher versões e restaurar checkpoints com prévia.
- [ ] Validar o fluxo completo no PC e no navegador do celular.
