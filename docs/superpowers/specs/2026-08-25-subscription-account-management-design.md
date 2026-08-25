# Gerenciamento da assinatura mensal

## Objetivo

Fazer o aplicativo refletir o estado real da assinatura do Mercado Pago, impedir assinaturas mensais duplicadas, informar com clareza o plano e as próximas datas de cobrança e permitir que o próprio cliente cancele a renovação com confirmação em duas etapas.

## Problema confirmado

A cobrança mensal aprovada ativou corretamente o acesso no servidor, mas uma tentativa posterior ainda pendente substituiu o identificador local acompanhado pelo aplicativo. Por isso, a área da conta continuou mostrando “Assinatura autorizada” mesmo com um pagamento aprovado e um acesso ativo.

O aplicativo também consulta o status pendente em intervalo fixo de dez segundos. Esse comportamento gera um ciclo visual e chamadas desnecessárias, sem melhorar a confirmação quando o pagamento já foi conciliado.

## Contrato de experiência

### Estados apresentados ao cliente

- `aguardando_cartao`: os campos seguros estão disponíveis para autorizar a assinatura.
- `autorizando`: o Mercado Pago está validando o cartão; o formulário não pode ser reenviado.
- `aguardando_primeira_cobranca`: existe uma assinatura autorizada, mas ainda não há cobrança aprovada.
- `ativa`: existe cobrança aprovada. A tela mostra “Assinatura confirmada”, plano mensal, valor, data da última confirmação, próxima cobrança e acesso garantido até a data já paga.
- `cancelamento_agendado`: a renovação foi pausada; não haverá nova cobrança enquanto pausada e o acesso continua até o fim do período pago. Quando a pausa for reversível, o cliente pode reativar o mensal.
- `pagamento_em_regularizacao`: uma renovação falhou ou está sendo reprocessada; a tela informa o período de tolerância quando aplicável.
- `encerrada`: o período pago terminou e a assinatura não será renovada.

Uma assinatura ativa sempre prevalece visualmente sobre tentativas mais novas que estejam apenas criadas ou pendentes.

### Datas

A próxima cobrança será obtida do objeto canônico da assinatura no Mercado Pago (`next_payment_date`). O término do acesso continuará vindo do direito de acesso do ResumeSelect. As duas datas serão mostradas separadamente para não sugerir que uma consulta local substitui o calendário do provedor.

### Cancelamento

O botão “Cancelar renovação” pausa somente as cobranças futuras. Não há reembolso automático e o cliente mantém o acesso até o fim do período já pago. A pausa é reversível; cancelamento definitivo do assinante no Mercado Pago é irreversível e não será usado neste fluxo.

A interface exige duas confirmações:

1. botão “Cancelar renovação” abre uma explicação com a data final do acesso;
2. o cliente marca que entendeu e confirma novamente em “Confirmar cancelamento”.

Somente então o backend pausa a assinatura específica no Mercado Pago. O resultado é consultado novamente antes de ser persistido e exibido. A pausa é idempotente: repetir a chamada para uma assinatura já pausada devolve o mesmo estado, sem erro e sem alterar o período pago. O cliente pode reativar o mensal ou iniciar o checkout anual enquanto o acesso pago estiver vigente.

## Arquitetura

### Fonte de verdade

O backend será a única camada autorizada a consultar, pausar e reativar assinaturas. O cliente nunca receberá o Access Token do Mercado Pago.

O resumo de conta retornado ao aplicativo conterá apenas dados não sensíveis:

- modalidade e código do plano;
- estado comercial normalizado;
- valor e moeda;
- data da última cobrança aprovada;
- próxima data de cobrança;
- acesso válido até;
- data de cancelamento, quando houver;
- possibilidade de cancelar.

### Banco de dados

Uma migration adicionará os campos mínimos de ciclo de vida da assinatura à estrutura comercial existente, preservando o histórico de pedidos e eventos. A escrita desses campos ficará restrita ao backend. Antes de aplicar a migration, será conferido o projeto vinculado e executado o `db push --dry-run --linked`, conforme as regras do repositório.

O backend selecionará a assinatura corrente pela seguinte precedência:

1. assinatura com pagamento aprovado e ainda dentro do período pago;
2. assinatura autorizada aguardando primeira cobrança;
3. tentativa pendente mais recente.

Uma conta com assinatura ativa não poderá criar outra assinatura mensal. Tentativas pendentes antigas deixam de controlar a interface e podem ser encerradas de forma segura pelo backend quando não forem a assinatura corrente.

### Funções de backend

- `subscription-status`: autentica o usuário, resolve a assinatura corrente, consulta o Mercado Pago quando necessário e devolve o resumo normalizado.
- `cancel-subscription`: autentica o usuário, confirma que a assinatura pertence à conta, pausa as renovações no Mercado Pago, relê o estado do provedor e registra o resultado.
- `resume-subscription`: reativa somente uma assinatura pausada antes do fim do período pago.
- `create-checkout`: recusa uma nova assinatura mensal quando já existir uma assinatura ativa ou cancelada com período pago ainda vigente.
- webhook e conciliação: atualizam os mesmos campos de ciclo de vida, mantendo a operação idempotente.

### Aplicativo

O identificador local da tentativa pendente será descartado assim que o servidor informar uma assinatura ativa. A tela não fará consultas permanentes a cada dez segundos. Ela verificará:

- imediatamente após a autorização;
- quando o aplicativo recuperar foco;
- quando chegar uma atualização de acesso;
- por ação explícita em “Verificar pagamento”.

Enquanto a primeira cobrança estiver pendente, uma única verificação automática posterior poderá ocorrer com atraso controlado; depois disso a interface permanecerá estável e permitirá consulta manual.

A área “Gerenciar assinatura” exibirá um resumo arejado do plano, ações de pausa/reativação e escolha do plano anual; a pausa exige duas confirmações.

## Tratamento de erros

- Falha temporária ao consultar o Mercado Pago não apaga o último estado confirmado.
- Falha ao cancelar mantém a assinatura como ativa e orienta o cliente a tentar novamente.
- Divergência entre banco e provedor é registrada para auditoria e exibida de modo conservador, preservando o acesso já pago.
- Uma tentativa pendente nunca reduz nem oculta um direito de acesso ativo.

## Testes e validação

O desenvolvimento seguirá testes antes da implementação:

- seleção da assinatura corrente e precedência do estado ativo;
- limpeza do identificador local pendente após aprovação;
- ausência do ciclo de dez segundos;
- mensagens de cada estado e formatação das datas;
- bloqueio de assinatura mensal duplicada;
- confirmação em duas etapas;
- pausa e reativação idempotentes, com preservação do acesso pago;
- rejeição de cancelamento de assinatura pertencente a outra conta;
- funções, lint, build e testes focados do aplicativo;
- validação remota da migration, catálogo e consultores do Supabase;
- prova de ponta a ponta em conta de teste: aprovação, exibição da próxima cobrança e cancelamento sem perda antecipada do acesso.

## Fora de escopo

- reembolso automático da cobrança já aprovada;
- troca de cartão dentro do ResumeSelect;
- alteração do preço do plano;
- ativação de cobrança real ou troca de credenciais.
