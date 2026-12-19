# EU+ Empreender

Trilha educacional estática, aberta e prática para pessoas que estão tirando uma ideia do papel ou estruturando um pequeno negócio. O portal reúne 10 cursos, 7 módulos por curso, testes formativos, Books preenchíveis, mini-provas aplicadas e um certificado local por curso.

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
2. Use o Book do curso ou o campo no próprio módulo para registrar o trabalho. As respostas são editáveis e salvas automaticamente no navegador.
3. Conclua a mini-prova aplicada: registre uma entrega concreta e revise os três critérios do curso.
4. Depois de aprovar os sete testes, preencher as sete atividades do Book associadas aos módulos e concluir a mini-prova, consulte os requisitos do certificado. A emissão permanece bloqueada até haver serviço de validação ativo e validado.
5. Em **Minha jornada**, reúna os dez Books e acrescente uma síntese dos próximos 90 dias. Use **Imprimir / salvar em PDF** no Book, certificado ou volume.

A navegação abre diretamente, sem cadastro, e-mail, senha, código, passe de 60 dias ou pagamento. O cadastro é opcional, mas nesta cópia não há backend habilitado e validado: não afirmamos salvar progresso ou trabalhos em conta. É possível baixar uma cópia JSON do progresso e apagar os dados locais pela faixa superior. O progresso permanece somente no armazenamento local deste navegador e endereço; trocar de dispositivo, perfil ou endereço, limpar dados do navegador ou usar navegação privada pode deixá-lo indisponível. Atualizações são opt-in separado.

Os requisitos do certificado podem ser acompanhados, mas a emissão, impressão e exportação ficam bloqueadas enquanto não houver serviço de validação ativo e validado. Não geramos código ou registro permanente falso. Quando houver integração real, o registro permitido deverá conter somente nome completo impresso, curso, data, código de verificação e status; a consulta pública deverá mascarar o nome. Dados não permanentes devem ter retenção de 180 dias após a última atividade, sem alegar expurgo ativo nesta cópia.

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

## Testes de integridade

Com Python 3 e Node.js instalados:

```bash
python3 -m unittest discover -s tests -v
node --test tests/test_progress.js
node --check app.js
```

Os testes conferem quantidade e estrutura dos cursos, correspondência dos 70 arquivos de módulo, sete módulos por curso, testes de quatro alternativas, campos de Book, mini-provas, a regra funcional de liberação do certificado e ausência de chamadas a backend.

## Publicação

O workflow em `.github/workflows/pages.yml` publica o site no GitHub Pages quando há atualização na branch `main`, após rodar as verificações de integridade. Também pode ser iniciado manualmente em **Actions**. O site não recebe cadastros nem transmite as respostas dos Books nesta cópia; o bridge de backend permanece desabilitado.

O repositório `eumaisempresa/empreender` é a fonte deste portal. O projeto separado `eumaisempresa/executivo` foi consultado apenas como referência de organização e princípios de experiência; seus arquivos não são alterados por este projeto.
