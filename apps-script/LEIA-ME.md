# Portal da Mídia: como ligar ao Google

Faça uma vez só, no computador, com a **conta Google da igreja (Cura)**, e não com uma conta pessoal. Assim o portal fica sendo da igreja, mesmo se alguém da equipe sair. As contas pessoais servem só para entrar no portal (Parte 4).

Essa conta precisa ter permissão de **editar** a planilha da agenda. Se não tiver, peça para a Ariane compartilhar com ela como "Editor".

Dica: faça tudo numa **janela anônima** do navegador, entrando só na conta da Cura. Assim o Google não mistura com a sua conta pessoal.

## Parte 1: o botão "Fazer login com o Google"

1. Entre em https://console.cloud.google.com e crie um projeto chamado **Portal da Cura**.
2. No menu, vá em **APIs e serviços → Tela de permissão OAuth** (pode aparecer como "Google Auth Platform") e clique em **Começar**:
   - Nome do app: **Portal da Mídia**
   - E-mail de suporte: o seu
   - Público: **Externo**
   - Contato: o seu e-mail
3. Em **Público**, clique em **Publicar aplicativo**. Sem isso, só e-mails de teste conseguem entrar.
4. Em **Clientes**, clique em **Criar cliente**:
   - Tipo: **Aplicativo da Web**
   - Nome: **Portal da Mídia**
   - Origens JavaScript autorizadas: `https://curanossaterra.github.io`
5. Clique em **Criar** e copie o **ID do cliente**. Ele termina em `.apps.googleusercontent.com`.

## Parte 2: a ponte com as planilhas (Apps Script)

1. Entre em https://script.google.com e clique em **Novo projeto**. Dê o nome **Portal da Mídia**.
2. Apague o que estiver escrito e cole todo o conteúdo do arquivo `apps-script/portal-midia.gs`.
   Em **Configurações do projeto** (⚙️), marque **Mostrar arquivo de manifesto "appsscript.json" no editor**. Abra esse arquivo, apague tudo e cole o conteúdo de `apps-script/appsscript.json`, que traz as permissões (inclusive a de criar arquivos no Drive para os banners).
3. Na linha `const CLIENT_ID = "COLE_AQUI.apps.googleusercontent.com";`, troque pelo ID do cliente da Parte 1. Clique no disquete para salvar.
4. No menu de cima, escolha a função **instalar** e clique em **Executar**.
   - O Google vai pedir permissão. Clique em **Avançado → Acessar Portal da Mídia** e depois em **Permitir**.
   - O aviso "app não verificado" aparece porque o código é seu e não passou pela loja do Google. É seguro.
   - Isso cria no seu Drive a planilha particular **Portal da Mídia (dados)**, com as abas **Equipe** e **Escala**.
5. Clique em **Implantar → Nova implantação**:
   - Na engrenagem, escolha **App da Web**.
   - Executar como: **Eu**
   - Quem pode acessar: **Qualquer pessoa**. Quem controla o acesso é o login do Google: só entra quem está na aba Equipe.
6. Clique em **Implantar** e copie o **URL do app da Web**. Ele termina em `/exec`.

## Parte 3: colocar no site

Preencha duas linhas:

```js
// no comum.js
const API_MIDIA = "URL do app da Web (/exec)";
// no midia.html
const CLIENT_ID = "ID do cliente (.apps.googleusercontent.com)";
```

Depois, publique com `git add -A; git commit -m "Portal da Mídia"; git push`.

## Parte 4: a equipe

1. Abra https://curanossaterra.github.io/midia.html e entre com a **conta da Cura**. Ela é sempre coordenação.
2. Na seção **Equipe**, toque em **Editar** no **Jhow** e coloque o seu e-mail **pessoal**. Ele já está marcado como Coordenação.
3. Faça o mesmo com as outras pessoas, cada uma com o e-mail do Google dela. Só depois disso a pessoa consegue entrar.
4. Toque em **Sair** e entre de novo com a sua conta pessoal. A partir daí, use sempre ela; a conta da Cura fica de reserva.

## Depois

- **Para criar uma função nova** (ex.: "Iluminação"): na planilha **Portal da Mídia (dados)**, aba **Escala**, insira uma coluna antes de "Descanso" com o nome da função.
- **Se mudar o código do Apps Script**: vá em **Implantar → Gerenciar implantações → lápis → Versão: Nova versão → Implantar**. O endereço continua o mesmo.

## Fotos dos cultos

A equipe envia as fotos pela aba **Fotos** do Portal da Mídia. Elas aparecem para a igreja em
https://curanossaterra.github.io/fotos.html (e num botão na página inicial) por **48 horas a partir do início do culto**.
Depois disso o álbum some do site e **as fotos são apagadas de vez** do Drive (sem passar pela lixeira), para o espaço nunca acabar.
Quem quiser guardar alguma foto (ex.: para o Instagram) precisa baixar antes.

- Enquanto estão no ar, ficam na pasta **Fotos dos cultos (Portal da Cura)** do Drive da conta da Cura, com uma subpasta por culto.
- **Essa pasta precisa estar como "Qualquer pessoa com o link" (Leitor)**: as fotos herdam o acesso e é assim que aparecem no site. O `instalar` tenta fazer isso sozinho; se o registro disser que o Google não deixou, faça à mão (botão direito na pasta → Compartilhar → Acesso geral). Se as fotos aparecerem com "?" no site, confira isso primeiro.
- Os álbuns ficam anotados na aba **Fotos** da planilha **Portal da Mídia (dados)**: "No portal até" diz até quando cada um fica no site, e "Apagado em" quando as fotos foram apagadas.
- O líder pode dar **Mais 48h** a um álbum que ainda está no ar, ou **Apagar agora**.
- Para mudar as 48 horas: troque `HORAS_NO_PORTAL` no `portal-midia.gs`.
- O apagamento roda sozinho de hora em hora. Então pode levar até 1 hora depois do prazo para as fotos sumirem do Drive (do site elas somem na hora).

### Para ligar (com a conta da Cura)

1. No script.google.com, cole de novo todo o `portal-midia.gs` e todo o `appsscript.json`. Ele liga o serviço **Drive API** (para apagar sem passar pela lixeira) e a permissão de rodar sozinho de hora em hora.
   - Confira na barra da esquerda, em **Serviços**, se aparece **Drive**. Se não aparecer, clique no **+** ao lado de Serviços, escolha **Drive API**, versão **v3**, e clique em **Adicionar**.
2. Escolha a função **instalar** e clique em **Executar**. Aceite as permissões. No registro deve aparecer "Apagar de vez (serviço Drive): OK".
3. **Implantar → Gerenciar implantações → lápis → Versão: Nova versão → Implantar**.

## Administração do Portal da Cura (agenda sem planilha)

A página https://curanossaterra.github.io/admin.html é onde a Ariane cuida da agenda do site sem abrir a planilha:
lançar, editar e excluir eventos (data, horário, ministério, ao vivo, link de inscrição) e esconder do site um evento adiado.
Ela também vê se a Mídia já mandou o banner de cada evento.

- **A planilha continua sendo onde tudo fica.** A página só lê e escreve nela, pelo mesmo Apps Script. A agenda do site,
  a faixa "ao vivo" e os banners da Mídia continuam funcionando do mesmo jeito. A coluna Banner continua sendo só da Mídia.
- **Quem entra:** o líder da Mídia cadastra no Portal da Mídia, na aba **Equipe → Administração do Portal da Cura**
  (nome + e-mail do Google). O líder da Mídia e a conta da igreja entram sem precisar estar na lista.
  A lista fica na aba **Portal da Cura** da planilha **Portal da Mídia (dados)**, com o último acesso de cada pessoa.
- Excluir um evento limpa a linha (a caixinha fica, como nas outras linhas vazias). Evento novo vai para a primeira linha vazia.

### Para ligar (com a conta da Cura)

1. No script.google.com, cole de novo todo o `portal-midia.gs`.
2. **Implantar → Gerenciar implantações → lápis → Versão: Nova versão → Implantar**. (Não precisa rodar o `instalar`.)
3. No Portal da Mídia, aba **Equipe**, cadastre a Ariane em **Administração do Portal da Cura** e mande o link `admin.html` para ela.
