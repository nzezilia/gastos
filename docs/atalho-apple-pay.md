# Atalho do iPhone: anotar compras do Apple Pay

## 1. Preparar o banco (uma vez)
1. Abra o Supabase → **SQL Editor** → **New query**.
2. Cole todo o conteúdo de `banco/atalho_apple_pay.sql` e toque em **Run**.

## 2. Pegar a chave
No app: **Mais → Ferramentas → Registro automático (Apple Pay) → Gerar chave do atalho**.
Toque em **Testar**: deve aparecer "Teste OK: R$ 1.234,56 em Teste…".

## 3. Montar a automação no iPhone
App **Atalhos → Automação → + → Transação** (Carteira).
- Escolha os cartões. Marque **Executar Imediatamente** (sem pedir confirmação).

Ações, nesta ordem:

1. **Obter Conteúdo do URL**
   - URL: o "Endereço (URL)" mostrado em Ferramentas
     (`https://…supabase.co/rest/v1/rpc/registrar_apple_pay`)
   - Método: **POST**
   - Cabeçalhos:
     - `apikey` = o valor de "Cabeçalho apikey"
     - `Content-Type` = `application/json`
     - **Não** coloque `Authorization`. Se o atalho antigo tem esse cabeçalho, apague: ele expira e é a causa principal das falhas.
   - Corpo da Solicitação: **JSON**, com os campos (todos do tipo Texto):
     - `token` → cole a chave do atalho
     - `valor` → variável **Valor** (Entrada do Atalho)
     - `estabelecimento` → variável **Comerciante**
     - `cartao` → variável **Cartão ou Passe**
2. **Obter Valor do Dicionário**: chave `mensagem`, do Conteúdo do URL.
3. **Mostrar Notificação**: o Valor do Dicionário.

Assim cada compra mostra "Anotado: R$ 12,34 em Padaria · Alimentação". Se aparecer outra coisa (ou nada), a mensagem diz o motivo.

## Campos opcionais
- `meio`: força o nome do cartão como ele está no app (ex.: "Cartão Inter").
- `categoria`: força a categoria.

Sem eles, o app usa a categoria que você escolheu da última vez para a mesma loja e reconhece o cartão pelo nome da Carteira.

## Limite conhecido
Sem internet no momento da compra, o iPhone não consegue enviar e o atalho para. Isso não tem como ser resolvido do lado do app; a notificação ausente é o sinal para lançar à mão.
