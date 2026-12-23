# Plano — Testes de pré-postagem

Status: **implementado**. A criação automatizada só vale de verdade quando o QA tiver banco próprio (seção 6).

## 1. O problema

Hoje uma mudança na precificação da Mais Envios só aparece num teste manual ou quando um cliente reclama. Existem muitos tipos de cliente e configurações, e várias particularidades estão espalhadas pelo código.

O desenvolvimento é feito por IA. Se os testes ficassem no mesmo repositório do código, a mesma tarefa poderia mudar o preço e o teste juntos, e o teste passaria. Por isso os testes ficam aqui, num projeto separado, que só chama a API da Mais Envios por HTTP, como um cliente faria.

## 2. O que se descobriu no maisenvios (26/11/2026)

- **QA e produção usam o mesmo banco.** O serviço `prepost` aponta para a API de produção dos Correios nos três ambientes.
- **Criar uma pré-postagem em QA é criar de verdade:** o objeto é registrado nos Correios com o contrato do cliente e o limite de crédito é debitado.
- **Excluir não desfaz:** `DELETE /prepost/:id` só inativa no portal. Não cancela nos Correios e não estorna o limite.
- **Não há modo de teste, nem CI,** nem teste ponta a ponta de `POST /prepost`.
- **Cotar não deixa rastro** e usa a mesma conta de preço da criação (`CalculatePriceServices`), com diferenças conhecidas. A cotação manda `remainder: true` e a criação `false`.
- **O QA nem sempre recebe o código antes da produção.** Correções urgentes e o rastreio SRO vão direto. Por isso a comparação QA × Produção mostra *onde* os ambientes diferem, mas não diz qual está certo. Quem diz é a referência.

## 3. Como funciona

```
Mais Envios (QA e produção)  ◀── só HTTP ──  adm-maisenvios
                                              ├─ cenários e perfis   (código: prepost-tests/)
                                              ├─ referências         (código: expected-prices.ts)
                                              └─ execuções           (banco: histórico)
```

1. **Cenários.** Cada perfil de cliente de teste varia o que muda o preço para ele: serviço, trecho, peso, embalagem, valor declarado e adicionais. As combinações são geradas por pares: cada par de valores aparece ao menos uma vez. São 117 cotações e 11 criações. Há também cenários de **acesso**, em que cada tipo de usuário cota para o próprio cliente e para um cliente que não é dele.
2. **Execução.** Para cada ambiente escolhido, o sistema:
   - acha cada cliente de teste pelo nome;
   - fotografa a configuração dele;
   - cota cada cenário. QA e produção são cotados lado a lado, com segundos de diferença.
3. **Comparação.** Cada resultado é comparado com a referência do cenário:
   - **Igual** ou **Diferente** da referência;
   - **Sem referência**;
   - **Não testado**: rede, login ou erro interno da Mais Envios. Não vira referência.
4. **Cadastro mudou.** A configuração de cada cliente é comparada com a da execução anterior. Assim uma diferença de preço causada por alguém mexer no cadastro não passa por erro de código.
5. **Simular cliente.** Cota os cenários do perfil base como um cliente real escolhido pelo nome ou CNPJ. Só consulta: não cria nada e não vira referência.
6. **Criação no QA.** Para poucos cenários por perfil, o sistema:
   - entra com o usuário do próprio cliente de teste;
   - cria a pré-postagem;
   - lê o que foi gravado;
   - compara com a cotação e com a referência;
   - inativa a pré-postagem no portal.

   A criação é bloqueada em produção e para clientes reais. Exige a permissão própria `prepost_tests.create`.
7. **Roteiro manual.** Lista o que criar à mão no portal e com qual conta. A pessoa informa a etiqueta, e o sistema lê o preço gravado e compara.

## 4. Quando o preço muda de propósito

1. A mudança é feita no maisenvios, numa tarefa de lá.
2. Aqui, roda-se uma execução e olha-se a diferença em **Testes › Execuções**.
3. Conferido que a diferença é exatamente a mudança feita, gera-se o conteúdo novo em **Gerar referências**.
4. Numa **tarefa própria deste projeto**, o conteúdo é colado em `backend/src/prepost-tests/expected-prices.ts`.

É retrabalho de propósito: o valor esperado nunca muda na mesma tarefa que muda o preço.

## 5. Decisões

- **Referências no código, histórico no banco.** As referências são revisadas como código, em commit próprio. As execuções são só histórico e não passam pela auditoria campo a campo. O início de cada execução e cada conferência manual ficam registrados como evento na auditoria.
- **Uma senha para todas as contas de teste**, só no `.env` (`MAISENVIOS_TEST_PASSWORD`), nunca em arquivo do Git. Facilita recriar as contas no banco isolado.
- **Usuário interno provisório:** até `qapreco.interno` existir, `MAISENVIOS_INTERNAL_LOGIN` põe outro usuário interno no lugar dele. As telas avisam enquanto isso estiver em uso.
- **Permissões:**
  - `prepost_tests.read`: ver.
  - `prepost_tests.run`: rodar cotações e simular cliente.
  - `prepost_tests.create`: criar pré-postagens de verdade no QA.

  Por enquanto só o Admin global tem as três. Os outros papéis ficam como estão, até o dono do projeto dizer quem mais pode.
- **Uma execução por vez**, com uma pausa entre as chamadas (`PREPOST_TESTS_DELAY_MS`, padrão 300 ms), para não sobrecarregar a Mais Envios.
- **Execução agendada desligada por padrão.** Ligue com `PREPOST_TESTS_INTERVAL_HOURS`. Ela só cota, nos dois ambientes.

## 6. Pendências

- **Banco próprio para o QA.** Quando existir, recriar as contas com os mesmos nomes (`docs/contas-de-teste.md`) e trocar `MAISENVIOS_QA_URL` se o endereço mudar.
- **Simulador dos Correios no QA isolado.** Sem ele, cada criação ainda registra um objeto real nos Correios.
- **Perfil de transportadora** (Jadlog, EuEntrego): falta saber os códigos dos serviços. Só ele testa spread e o atendente de PDV.
- **Primeira execução de verdade.** Os CEPs e as medidas dos cenários foram conferidos no ViaCEP, mas ainda não contra a Mais Envios. Se algum cenário vier recusado por dado inválido, ajuste em `catalog.ts` antes de gerar as primeiras referências.

## 7. Suspeitas encontradas lendo o código do maisenvios

Ninguém executou para confirmar. Os perfis e cenários foram escolhidos para mostrar cada uma delas:

- A cotação soma "posta restante" e a criação não: o preço mostrado pode ser maior que o gravado. Veja a criação no QA, coluna "cotado".
- O spread não é aplicado quando a tabela usa o valor dos Correios.
- Numa branch de trabalho do `prepost`, o % de malha do serviço é aplicado mesmo em cliente sem malha. É o perfil "Sem malha, com % no serviço".
- Há três fórmulas diferentes de seguro: criação, recálculo depois da postagem e a branch principal, que tem 25,63 fixo no código.
- A busca de clientes (`GET /customers?name=`) monta o SQL com o texto digitado. O adm filtra o termo antes de mandar.
