# Tabela Automática — Voltz Cup

Classificação do campeonato, alimentada pelo resource `tab` do servidor FiveM.

## Subir no Vercel

1. Importe esta pasta (`site-tabela`) como projeto no Vercel. Não precisa de
   build: Framework Preset **Other**, sem Build Command e sem Output Directory.
2. Em **Settings > Environment Variables**, crie:

   | Variável    | Valor                          |
   | ----------- | ------------------------------ |
   | `FIVEM_API` | `http://IP_DO_SERVIDOR:30120/tab` |

   `30120` é a porta do `endpoint_add_tcp` do server.cfg e `/tab` é o nome do
   resource que responde as rotas HTTP.
3. Faça o deploy (ou um redeploy, se criou a variável depois).

Sem `FIVEM_API` o site funciona em **modo demonstração** (dados de exemplo e um
aviso no topo). Se a variável existir mas o servidor não responder, aparece o
aviso "Sem resposta do servidor".

Para o Vercel conseguir falar com o jogo, a porta 30120 (TCP) precisa estar
aberta para a internet no firewall/roteador do servidor.

## Por que existe a função /api/tabela

O site é servido por https e o endpoint do FiveM é http. O navegador bloqueia
esse tipo de chamada (mixed content), então quem fala com o servidor do jogo é
a função serverless, não o navegador. De quebra, o IP do servidor não aparece
no código que vai pro cliente.

## Rotas consumidas (só leitura)

- `GET /site` — tudo de uma vez (ranking, jogadores, quedas)
- reserva, para versões antigas do `tab`: `/leaderboard`, `/leaderboard-atual`,
  `/mvp`, `/mvp-geral`

As rotas que alteram a tabela (`/cancelar-tabela`, `/editar-tabela`,
`/ajustar-pontos`) exigem o `bot_admin_token` do server.cfg; o site não usa.

## Estrutura

```
index.html             página
assets/style.css       estilo
assets/app.js          busca e desenho
assets/logo-voltz.png  logo do topo
assets/favicon.png     ícone da aba
api/tabela.js          ponte com o servidor do jogo
```
