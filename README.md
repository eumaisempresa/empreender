# EU+ Empreender

Trilha educacional aberta e prática para pessoas que estão tirando uma ideia do papel ou estruturando um pequeno negócio. O portal reúne 10 cursos, 7 módulos por curso, testes formativos, Books preenchíveis e provas finais aplicadas. O frontend usa as rotas de cadastro, login e sincronização opcional de andamento disponíveis na ponte MultiFront; os testes locais não verificam o serviço real.

## Abrir o portal

A página precisa ser servida por HTTP para carregar o manifesto e os arquivos dos módulos. Com Python 3 instalado, na pasta do projeto execute:

```bash
python3 -m http.server 8000
```

Abra `http://localhost:8000`. O ponto de entrada é `index.html`; `data/cursos.json` contém os dados gerais dos cursos e aponta para os módulos em `data/cursos/curso-XX/modulo-YY.json`.

### Corrigir o conteúdo de um módulo

Edite somente o JSON do módulo desejado, por exemplo `data/cursos/curso-01/modulo-01.json`. Os módulos ficam em arquivos independentes, organizados por curso e numerados de 01 a 07. Cada arquivo reúne título, resultado esperado, microaula, atividade, campo do Book e teste. Mantenha o número do módulo e a estrutura dos campos; os testes de integridade verificam os dez cursos, os sete módulos e as quatro alternativas de cada teste.

## Como funciona para o aluno

1. Escolha um curso e avance pelos sete módulos. Cada teste formativo tem quatro alternativas; a resposta correta conclui o teste daquele módulo.
2. Use o Book do curso ou o campo no próprio módulo para registrar o trabalho. As respostas são editáveis durante a sessão, mas serão perdidas ao recarregar ou fechar a página.
3. Conclua a mini-prova aplicada: registre uma entrega concreta e revise os três critérios do curso.
4. Acompanhe testes, Books e a prova final como atividades de estudo. Para certificado, a regra Empreender é cadastro + consentimento explícito de emissão + prova final do curso aprovada com pelo menos 70%; Books, testes de módulo, atividades adicionais e consentimento para salvar progresso não são requisitos.
5. Em **Minha jornada**, reúna os dez Books e acrescente uma síntese dos próximos 90 dias. Use **Imprimir / salvar em PDF** no Book ou no volume.

A navegação abre diretamente, sem cadastro obrigatório, pagamento ou bloqueio de estudo. O visitante pode criar cadastro/login por código de e-mail e escolher separadamente se deseja salvar progresso; a caixa de salvamento começa desmarcada. Sem esse opt-in, o estado fica apenas na sessão e não é enviado. A faixa superior permite baixar uma cópia JSON ou apagar o estado da sessão; essa cópia não é importada automaticamente. Books e volume podem ser impressos ou salvos em PDF.

O bridge MultiFront está habilitado para cadastro, login, consentimentos de andamento e leitura/escrita de estado com revisão otimista. O consentimento de novidades permanece separado. O fluxo de certificados está habilitado no frontend, mas cada consulta, consentimento, elegibilidade e emissão depende de confirmação do serviço real. A exibição pública continua como opt-in separado e desmarcado.

## Conteúdo da trilha

1. Fundamentos do Empreender
2. Cliente, Mercado e Oportunidade
3. Proposta de Valor e Modelo de Negócio
4. Validação e Primeiras Vendas
5. Marketing Prático e Presença Digital
6. Vendas e Relacionamento com Clientes
7. Operação Enxuta e Gestão do Trabalho
8. Finanças para Empreendedores
9. Formalização, Riscos e Governança
10. Tecnologia, IA e Crescimento Sustentável

Cada Book acompanha os módulos do curso e pode ser impresso ou salvo em PDF pelo navegador. O volume final reúne os registros dos dez Books em uma jornada única. A interface é responsiva e usa texto nativo e componentes acessíveis; não há dependência de imagens ou de serviços externos para carregar os cursos. A política AILs fonte única está em https://ails.eumaisempresa.com.br/privacidade/.

## Estimativas de dedicação

As estimativas se baseiam no conteúdo dos 70 módulos, não em medições de alunos nem em durações editoriais originais. São hipóteses de tempo ativo para leitura, atividades, registro no Book, testes e mini-prova. O tempo real varia com o projeto, experiência, contatos e leituras adicionais; não inclui espera, deslocamento, repetição de testes ou execução prolongada de campanhas e ações planejadas.

Para cada curso: leitura das microaulas e enunciados, alternativas e explicações dos testes a 180 palavras por minuto com fator 1,25 de compreensão; atividades estimadas individualmente pela complexidade e interações solicitadas; 12 minutos por registro do Book nos módulos 1 a 6 e 15 no módulo 7; 5 minutos por teste para resposta e conferência, além da leitura já contada; e 45 minutos para o desafio do curso 1, 75 minutos nos cursos 8 e 9 e 60 minutos nos demais. O Book representa a etapa de registro; não deve ser contado novamente como execução da atividade. Conversas do curso 2, módulo 3, consideram duas de até 20 minutos mais preparação; no curso 6, módulo 3, uma de até 20 minutos mais preparação. Outras conversas são hipóteses breves de 5–10 minutos por pessoa. Prazos em dias são janelas de calendário, não horas contínuas de estudo.

| Curso | Atividades dos módulos 1–7 (minutos) | Leitura (min) | Book (min) | Testes (min) | Mini-prova (min) | Estimativa exibida |
|---|---|---:|---:|---:|---:|---:|
| 1 | 14, 14, 15, 16, 15, 16, 23 | 7,93 | 87 | 35 | 45 | 4h50min |
| 2 | 22, 22, 50, 20, 24, 20, 17 | 7,35 | 87 | 35 | 60 | 6h05min |
| 3 | 40, 32, 34, 34, 43, 28, 23 | 8,81 | 87 | 35 | 60 | 7h05min |
| 4 | 18, 18, 25, 25, 30, 18, 15 | 7,13 | 87 | 35 | 60 | 5h40min |
| 5 | 25, 20, 23, 18, 16, 25, 25 | 7,49 | 87 | 35 | 60 | 5h40min |
| 6 | 18, 20, 25, 24, 22, 22, 22 | 7,26 | 87 | 35 | 60 | 5h40min |
| 7 | 18, 16, 18, 17, 17, 14, 19 | 7,47 | 87 | 35 | 60 | 5h10min |
| 8 | 22, 24, 18, 24, 24, 28, 26 | 7,09 | 87 | 35 | 75 | 6h10min |
| 9 | 20, 20, 22, 20, 22, 18, 18 | 7,24 | 87 | 35 | 75 | 5h45min |
| 10 | 28, 18, 22, 18, 20, 24, 28 | 6,00 | 87 | 35 | 60 | 5h45min |

A soma antes de arredondar é 3.467,77 minutos (aproximadamente 57h48min). Após arredondar cada curso aos 5 minutos mais próximos, a soma exibida é 57h50min, dentro da faixa de 50–60h da trilha. O tempo de leitura das fontes externas não foi acrescentado, por não estar definido de modo uniforme no material.

## Testes de integridade

Com Python 3 e Node.js instalados:

```bash
python3 -m unittest discover -s tests -v
node --test tests/test_progress.js tests/test_v18_frontend_contract.js
node --check app.js
```

Para executar também toda a suíte Node com testes DOM, instale `jsdom` fora do repositório e use:

```bash
npm install --prefix /tmp/euplus-v18-testdeps --no-save --no-package-lock jsdom@26.1.0
NODE_PATH=/tmp/euplus-v18-testdeps/node_modules node --test tests/*.js
```

Os testes conferem quantidade e estrutura dos cursos, correspondência dos 70 arquivos de módulo, sete módulos por curso, testes de quatro alternativas, campos de Book, mini-provas, contratos locais do cliente MultiFront e isolamento de consentimentos. Os testes usam mocks e não fazem RPC, POST ou gravação no Apps Script/planilha; não substituem a validação online do backend V22.

## Publicação

O workflow em `.github/workflows/pages.yml` publica o site no GitHub Pages quando há atualização na branch `main`, após rodar as verificações de integridade. Também pode ser iniciado manualmente em **Actions**. A configuração aponta para o endpoint Apps Script conhecido; nenhuma alteração de backend ou planilha faz parte deste repositório. O gate frontend de certificados está habilitado e a emissão continua fail-closed: exige conta ativa, consentimento explícito separado confirmado, nome impresso com dois nomes, elegibilidade remota e prova oficial submetida e aprovada com pelo menos 70%. A exibição pública continua opt-in separado e desmarcado. Os testes locais usam mocks e não comprovam a disponibilidade ou os contratos do serviço real.

O repositório `eumaisempresa/empreender` é a fonte deste portal. O projeto separado `eumaisempresa/executivo` foi consultado apenas como referência de organização e princípios de experiência; seus arquivos não são alterados por este projeto.
