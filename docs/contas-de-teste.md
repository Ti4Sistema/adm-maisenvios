# Contas de teste no portal da Mais Envios

Contas e clientes que os **Testes de pré-postagem** usam. Hoje ficam no banco de produção, porque o QA (`teste.portalmaisenvios.com.br`) usa o mesmo banco. Quando o QA tiver banco próprio, crie tudo de novo **com os mesmos nomes e logins**: o sistema encontra cada cliente pelo nome fantasia e entra com cada conta pelo login.

A lista vem do código (`backend/src/prepost-tests/accounts.ts` e `profiles.ts`). Se mudar lá, mude aqui também.

## Padrão de nomes

| O quê | Padrão | Exemplo |
|---|---|---|
| Nome fantasia do cliente | `QA PRECO <PERFIL>` | `QA PRECO MALHA` |
| Login do usuário | `qapreco.<perfil>` (minúsculo, sem espaço) | `qapreco.malha` |
| Nome do usuário | igual ao nome fantasia | `QA PRECO MALHA` |
| Tabela de pacote | `QA PRECO TABELA` e `QA PRECO TABELA A VISTA` | |

## Senha

Todas as contas usam **a mesma senha**, que fica só no `.env` da API do adm-maisenvios, em `MAISENVIOS_TEST_PASSWORD`. Ela não é registrada neste arquivo nem em nenhum outro que vá para o Git: o repositório fica no GitHub e a conta interna enxerga todos os clientes da Mais Envios.

Ao recriar as contas no banco isolado de QA, use a mesma senha e o mesmo `.env` continua valendo.

Enquanto `qapreco.interno` não existir, as cotações e a simulação de cliente podem entrar com outro usuário interno: defina `MAISENVIOS_INTERNAL_LOGIN` (e `MAISENVIOS_INTERNAL_PASSWORD`, se a senha dele for outra). É provisório: as consultas ficam registradas no portal como desse usuário. Depois de criar a conta, apague as duas variáveis.

## Contas

| Login | Nome | Tipo de usuário no portal | Cliente | Para quê |
|---|---|---|---|---|
| `qapreco.interno` | QA PRECO INTERNO | Interno (Mais Envios) | — | Faz as cotações em nome de qualquer cliente, inclusive na simulação de cliente real |
| `qapreco.base` | QA PRECO BASE | Cliente (Admin Cliente) | QA PRECO BASE | Admin do cliente base |
| `qapreco.seguro` | QA PRECO SEGURO | Cliente (Admin Cliente) | QA PRECO SEGURO | Admin do cliente com seguro máximo |
| `qapreco.malha` | QA PRECO MALHA | Cliente (Admin Cliente) | QA PRECO MALHA | Admin do cliente com malha |
| `qapreco.malhaservico` | QA PRECO MALHA SERVICO | Cliente (Admin Cliente) | QA PRECO MALHA SERVICO | Admin do cliente sem malha, com % de malha no serviço |
| `qapreco.avista` | QA PRECO A VISTA | Cliente (Admin Cliente) | QA PRECO A VISTA | Admin do cliente com tabela à vista |
| `qapreco.filial` | QA PRECO FILIAL | Filial | QA PRECO FILIAL | Usuário da filial |
| `qapreco.licenciado` | QA PRECO LICENCIADO | Cliente (Admin Cliente) | QA PRECO LICENCIADO | Admin do cliente que pertence à licença |
| `qapreco.licenca` | QA PRECO LICENCA | Licença | QA PRECO LICENCA | Usuário da licença |
| `qapreco.cartaoservico` | QA PRECO CARTAO SERVICO | Cliente (Admin Cliente) | QA PRECO CARTAO SERVICO | Admin do cliente com cartão do tipo Serviço |

O e-mail de cada usuário pode ser uma caixa da equipe de TI. **Desligue o WhatsApp** em todos os clientes. Os destinatários das pré-postagens de teste vão sem telefone e sem e-mail.

## Clientes

O CNPJ é escolha de vocês: o portal pode recusar um CNPJ repetido. O endereço principal de todos é Avenida Paulista, 1000, CEP 01310-100, São Paulo/SP, a mesma origem dos cenários.

Configuração comum a todos, salvo quando o perfil diz outra coisa:

- Tabela de pacote **QA PRECO TABELA**: cópia da tabela padrão, usada só pelos clientes de teste, para ninguém da operação mexer nela sem querer.
- Serviços 03298, 03220, 04227, 03158 e 03140, sem spread e sem % de malha.
- Seguro 1%, sem malha, WhatsApp desligado, sem webhooks.
- Cartão de postagem do contrato padrão (9912701275 / 0079505155) como principal.
- **Limite de crédito alto**: cada pré-postagem criada debita o limite e nada estorna.

| Cliente | Tipo | O que muda em relação ao comum |
|---|---|---|
| QA PRECO BASE | Cliente | Nada |
| QA PRECO SEGURO | Cliente | Seguro no máximo que o parâmetro do portal permite |
| QA PRECO MALHA | Cliente | Malha ligada em todas as unidades, desconto de malha 10%; % de malha no serviço: 03298 5%, 03220 40% |
| QA PRECO MALHA SERVICO | Cliente | Malha **desligada**, mas com % de malha no serviço: 03298 5%, 03220 10% (o desconto não deveria valer) |
| QA PRECO A VISTA | Cliente | Tabela **QA PRECO TABELA A VISTA**, com "usa valor Correios" ligado |
| QA PRECO FILIAL | Filial, matriz QA PRECO BASE | Seguro 1,5% |
| QA PRECO LICENCA | Licença | Nada (licença não pode ter pré-postagem: a criação deve ser recusada) |
| QA PRECO LICENCIADO | Cliente, criado pela licença QA PRECO LICENCA | Nada |
| QA PRECO CARTAO SERVICO | Cliente | Cartão principal do tipo **Serviço**, valor 10% |

## Ordem para criar

1. A tabela **QA PRECO TABELA** (cópia da padrão) e a **QA PRECO TABELA A VISTA** (com "usa valor Correios").
2. O usuário interno `qapreco.interno`.
3. A licença QA PRECO LICENCA e o usuário `qapreco.licenca`. Entrando com ele, o cliente QA PRECO LICENCIADO.
4. Os demais clientes, cada um com o seu usuário. A filial depois da QA PRECO BASE.
5. Em **Testes › Execuções**, uma cotação só no QA: o aviso "Clientes que não puderam ser testados" mostra o que faltou ou ficou com nome diferente.

## Fora por enquanto

- **Spread:** a tela de serviços do cliente só mostra o spread para serviços de transportadora (tipo 2). Para testar spread, falta um perfil com Jadlog ou EuEntrego e os códigos desses serviços.
- **Atendente de PDV:** só muda a origem da cotação de transportadora. Entra junto com o perfil de transportadora.
