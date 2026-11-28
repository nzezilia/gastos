# Atalho do iPhone: anotar compras do Apple Pay

## 1. Preparar o banco (uma vez)
1. Abra o Supabase → **SQL Editor** → **New query**.
2. Cole todo o conteúdo de `banco/atalho_apple_pay.sql` e toque em **Run**.

## 2. Pegar a chave
No app: **Mais → Apple Pay automático → Gerar chave do atalho**. (Se aparecer "Falta preparar o banco", o passo 1 ainda não foi feito.)
Toque em **Testar**: deve aparecer "Teste OK: R$ 1.234,56 em Teste…".

## 3. Montar a automação no iPhone (iPhone em inglês)
App **Shortcuts → Automation → + (New Automation) → Transaction**.
- Em **Card**, escolha os cartões. Deixe Categories/Merchants como estão.
- Marque **Run Immediately** (não "Run After Confirmation") → **Next** → **New Blank Automation**.

Toque em **Add Action** e monte, nesta ordem:

1. **Get Contents of URL**
   - Na caixa azul **URL**, cole o "Endereço (URL)" mostrado em Ferramentas
     (`https://…supabase.co/rest/v1/rpc/registrar_apple_pay`).
   - Toque na setinha **›** para abrir as opções:
     - **Method**: **POST**
     - **Headers** → **Add new header** duas vezes:
       - Key `apikey` · Text: o valor de "Cabeçalho apikey"
       - Key `Content-Type` · Text: `application/json`
       - **Não** deixe um header `Authorization`. Se o atalho antigo tem um, apague-o (deslize para a esquerda → Delete): ele expira e é a causa principal das falhas.
     - **Request Body**: **JSON** → **Add new field → Text**, quatro vezes:
       - `token` → cole a chave do atalho
       - `valor` → toque no campo, escolha a variável **Shortcut Input**, toque nela de novo e escolha **Amount**
       - `estabelecimento` → **Shortcut Input** → **Merchant**
       - `cartao` → **Shortcut Input** → **Card or Pass**
2. **Get Dictionary Value**: deixe "Get **Value** for **Key** in **Contents of URL**" e escreva `mensagem` em Key.
3. **Show Notification**: no texto, escolha a variável **Dictionary Value**.

Toque em **Done**. A cada compra deve aparecer "Anotado: R$ 12,34 em Padaria · Alimentação". Se aparecer outra coisa, a mensagem diz o motivo.

## Campos opcionais
- `meio`: força o nome do cartão como ele está no app (ex.: "Cartão Inter").
- `categoria`: força a categoria.

Sem eles, o app usa a categoria que você escolheu da última vez para a mesma loja e reconhece o cartão pelo nome da Carteira.

## Limite conhecido
Sem internet no momento da compra, o iPhone não consegue enviar e o atalho para. Isso não tem como ser resolvido do lado do app; a notificação ausente é o sinal para lançar à mão.
