# Planejamento de Vagas – CLJ

Ferramenta simples para organizar e distribuir as vagas dos cursos do CLJ (Curso de Liderança Juvenil) entre as paróquias.

Funciona direto no navegador, sem instalação, sem internet e sem cadastro.

## Como abrir

1. Mantenha todos os arquivos juntos na mesma pasta (`index.html`, `style.css`, `script.js` e as pastas `js/` e `lib/`).
2. Dê dois cliques em **`index.html`**. Ele abre no navegador (Chrome, Edge ou Firefox).

Pronto. Não precisa de internet: as bibliotecas de PDF e Excel estão na pasta `lib/`.

> Para levar o sistema para outro computador, copie a **pasta inteira** e, em seguida, restaure o seu backup (veja abaixo).

## Primeiros passos

1. **Paróquias**: cadastre as paróquias. As 17 paróquias da diocese já vêm cadastradas.
2. **Cursos**: crie o curso com a meta de cursistas (meninos e meninas) e, se quiser, o(a) coordenador(a). Um "Cenário principal" é criado automaticamente.
3. **Montagem**:
   - Clique em **Paróquias do curso** e marque as que vão participar. O curso começa sem nenhuma.
   - Preencha cada aba: **Cursistas**, **Tios novos**, **Monitores da interna**, **Tios da externa**, **Monitores da externa** e **Organização** (por função).
   - O topo mostra na hora os totais da **Interna**, da **Externa** e do **Total do CLJ**, como na planilha de montagem.
4. **Equipe** (opcional): no card do curso, o botão com o ícone de pessoas abre a lista de cargos e nomes. Preencha só o que já estiver definido.
5. **Cenários**: crie ou duplique cenários (por exemplo, 150, 180 e 200 cursistas) e compare-os.
6. **Relatórios**: exporte em PDF ou Excel para reuniões.

Quer ver o sistema funcionando antes? Em **Configurações → Carregar demonstração** são criados dados fictícios, marcados como *Demonstração*. Depois, use **Remover demonstração** para apagá-los.

## Formas de distribuir as vagas

| Forma | Como funciona |
|---|---|
| **Manual** | Você digita as quantidades na tabela. O sistema nunca altera esses números por conta própria. |
| **Igualitária** | Divide as vagas igualmente entre as paróquias participantes. |
| **Proporcional** | Você informa um peso para cada paróquia (por exemplo, o número de jovens) e as vagas são divididas na mesma proporção. |

Na distribuição automática:

- Sempre aparece uma **prévia** antes de aplicar.
- Se o cenário já tiver vagas, o sistema **pede confirmação** antes de substituí-las.
- As sobras das divisões são entregues, uma a uma, às paróquias com maior fração (método do maior resto). Em caso de empate, vale a ordem alfabética, equilibrando meninos e meninas. **A soma final é sempre igual à meta.**

A distribuição automática vale para os cursistas. Para tios e monitores, use **Preencher todas…**, que coloca o mesmo número em todas as paróquias (por exemplo, 1 homem e 1 mulher). Depois é só ajustar cada paróquia na tabela.

Para tirar uma paróquia de um curso, use **Paróquias do curso** ou o botão ⦸ na tabela. Ela continua cadastrada, mas os números dela naquele curso são zerados (o sistema pede confirmação antes).

## Onde os dados ficam salvos

Cada alteração é salva automaticamente no navegador. Fechar o navegador ou desligar o computador **não** apaga os dados. Eles só se perdem se alguém limpar os dados de navegação, ou se o sistema for aberto em outro navegador ou numa janela anônima.

### Arquivo de dados (recomendado, Chrome ou Edge)

Para ter os dados também num arquivo na sua pasta:

1. Vá em **Configurações → Criar arquivo de dados…** e salve, por exemplo, `dados-clj.json` na pasta do sistema.
2. Pronto: **toda alteração passa a ser gravada nesse arquivo automaticamente.** A barra lateral mostra "Salvo no navegador e em dados-clj.json".

Observações:

- Ao reabrir o sistema, o navegador pode pedir uma confirmação para voltar a gravar no arquivo (é uma regra de segurança do navegador). Nesse caso, aparece no topo um aviso com o botão **Reconectar**: basta um clique. Enquanto isso, nada se perde, porque as alterações ficam no navegador e vão para o arquivo ao reconectar.
- Em **outro navegador ou computador**, abra o sistema e use **Configurações → Usar arquivo existente…** para carregar os dados do arquivo.
- Se o navegador e o arquivo tiverem alterações diferentes, o sistema **pergunta qual versão manter**. Ele nunca substitui uma pela outra sem saber qual é a mais nova.
- Dica: deixe o arquivo numa pasta sincronizada (Google Drive, OneDrive) para ter uma cópia fora do computador.

## Backup manual

O backup manual continua disponível, para guardar cópias de segurança datadas ou quando você usa um navegador sem suporte ao arquivo de dados, como o Firefox.

**Para fazer backup:**

1. Vá em **Configurações → Exportar backup (JSON)**.
2. Guarde o arquivo `backup-clj-vagas-....json` em local seguro (pendrive, Google Drive, e-mail).

Faça isso sempre que terminar uma rodada de alterações. O Dashboard avisa quando o último backup tiver mais de 7 dias.

**Para restaurar** (em outro computador, por exemplo):

1. Abra o `index.html`.
2. Vá em **Configurações → Restaurar backup…** e escolha o arquivo `.json`.
3. O sistema confere o arquivo e mostra o que ele contém. Só depois da sua confirmação os dados atuais são substituídos.

## Estrutura dos arquivos

```
index.html        Página principal
style.css         Aparência
script.js         Telas e navegação
js/calc.js        Cálculos (distribuição, totais, comparação de cenários)
js/storage.js     Salvamento no navegador, validação e backup
js/filesync.js    Gravação automática no arquivo de dados (.json)
js/seed.js        Cadastro inicial das paróquias da diocese
js/ui.js          Componentes visuais (janelas, avisos, ícones)
js/export.js      Exportação de PDF e Excel
lib/              Bibliotecas jsPDF, jsPDF-AutoTable e SheetJS (uso offline)
```

## Acesso pela internet (GitHub Pages)

O sistema também fica publicado no GitHub Pages para ser aberto de outro computador.

- Pela internet, o sistema pede **usuário e senha**. Os dados publicados ficam em `dados.enc.json`, **criptografados** (AES-GCM, chave derivada do usuário + senha): quem baixar o repositório não consegue ler os nomes nem os números sem a senha.
- Aberto direto do computador (`index.html`), não há login — tudo funciona como antes.
- Alterações feitas no site ficam salvas **no navegador daquele computador**; elas não voltam sozinhas para o GitHub. Para levar de volta, use **Configurações → Exportar backup** e importe no computador principal.

### Atualizar os dados do site

Dê dois cliques em `publicar-dados.cmd` (ou rode `node tools/publicar.js`). O script criptografa o arquivo `../dados-clj.json`, faz commit e envia ao GitHub; o site atualiza em 1–2 minutos.
O usuário e a senha ficam em `tools/.credenciais.json`, que **não** é enviado ao GitHub. Para trocar a senha, edite esse arquivo e publique de novo.
