# Help texts of the CLI settings

Shown under the label of each field (`helperText` of the settings item). Keys live under `harness.ai.cli.help`.

| Field | Portuguese | English |
| --- | --- | --- |
| On | Mostra os modelos desta CLI no chat. Desligada, nenhum processo dela fica aberto. | Shows the models of this CLI in the chat. While off, none of its processes is running. |
| Command | Programa que o harness abre. Deixe vazio para usar o que está instalado no computador. | Program the harness starts. Leave it empty to use the one installed on this computer. |
| Isolated | Ligado, a CLI usa só o que o harness entrega. Desligado, ela usa a configuração do Claude Code, com permissões, hooks e MCPs. Em "Aceitar edições" e "Aprovação automática", o que já está liberado lá roda sem pedir aprovação. Em "Usar permissões do agente", tudo que não é só leitura continua pedindo. | On, the CLI uses only what the harness gives it. Off, it uses the configuration of Claude Code, with its permissions, hooks and MCP servers. With "Accept edits" and "Auto-approve", what is already allowed there runs without asking. With "Use agent permissions", everything that does more than read is still asked. |
| Conversation | Automático mantém um processo aberto por conversa, que responde mais rápido, e troca sozinho para um processo por mensagem se ele falhar. | Automatic keeps one process open for each conversation, which answers faster, and changes by itself to one process for each message if that fails. |
| MCP servers | Ferramentas extras que a CLI pode usar. Só valem quando ela está isolada; sem isolar, valem as do Claude Code. | Extra tools the CLI can use. They count only while it is isolated; otherwise the ones of Claude Code are used. |
| Environment | Variáveis entregues só a esta CLI. Marque como secreta para guardar cifrada; o valor não aparece de novo. | Variables given only to this CLI. Mark one as secret to store it encrypted; its value is not shown again. |
| Time limit | Tempo máximo de uma resposta. Passando dele, o harness encerra o processo. | Longest time of one answer. After it, the harness ends the process. |
| Profile | Conta usada nas conversas novas. As que já começaram continuam na conta delas. | Account used by new conversations. The ones already started stay on theirs. |
| New profile | Cria um lugar separado para outra conta. Depois, rode no terminal o comando mostrado para entrar nela. | Makes a separate place for another account. Then run the command shown in the terminal to sign in to it. |
| Login token | Alternativa ao login: o token do comando `claude setup-token`. Fica cifrado e não aparece de novo. Pode não mostrar a cota. | Instead of signing in: the token of the command `claude setup-token`. It is stored encrypted and not shown again. It may not show the quota. |
| Models | Busca na CLI os modelos da sua conta. Os ligados aparecem no chat; o primeiro da lista é o padrão. | Asks the CLI for the models of your account. The ones turned on show in the chat; the first of the list is the default. |
| Quota | Quanto do seu plano já foi usado e quando zera. Quem responde é a própria CLI, sem gastar mensagem. | How much of your plan was used and when it resets. The CLI itself answers, with no message spent. |
