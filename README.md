# Campeonato Lategame — Artigo RJ

Tabela automática do campeonato, alimentada pelo resource `campeonato` do servidor FiveM
(times criados pela staff, pontos por kill, colocação por rodada, times vivos/eliminados).

## Subir no Vercel

1. Importe esta pasta (`site-tabela`) como projeto no Vercel. Não precisa de
   build: Framework Preset **Other**, sem Build Command e sem Output Directory.
2. Em **Settings > Environment Variables**, crie:

   | Variável    | Valor                                    |
   | ----------- | ---------------------------------------- |
   | `FIVEM_API` | `http://IP_DO_SERVIDOR:30120/campeonato` |

   `30120` é a porta do `endpoint_add_tcp` do server.cfg e `/campeonato` é o nome
   do resource que responde a rota HTTP.
3. Faça o deploy (ou um redeploy, se criou a variável depois).

Sem `FIVEM_API` o site funciona em **modo demonstração** (dados de exemplo e um
aviso no topo). Se a variável existir mas o servidor não responder, aparece o
aviso "Sem resposta do servidor".

Para o Vercel conseguir falar com o jogo, a porta 30120 (TCP) precisa estar
aberta para a internet no firewall/roteador do servidor.

Teste rápido no navegador: `http://IP_DO_SERVIDOR:30120/campeonato/site` tem que
mostrar um JSON.

## Por que existe a função /api/tabela

O site é servido por https e o endpoint do FiveM é http. O navegador bloqueia
esse tipo de chamada (mixed content), então quem fala com o servidor do jogo é
a função serverless, não o navegador. De quebra, o IP do servidor não aparece
no código que vai pro cliente.

## Rota consumida (só leitura)

- `GET /site` — tudo de uma vez: tabela geral, rodada atual (vivos/eliminados),
  kills por jogador, rodadas terminadas, MVPs e pontos por colocação.

Times, rodadas e pontos são controlados só no jogo, pelo `/campeonato` (staff).

## Estrutura

```
index.html              página
assets/style.css        estilo (Sora + azul do spawn)
assets/app.js           busca e desenho
assets/logo-artigo.png  logo do topo e ícone da aba
api/tabela.js           ponte com o servidor do jogo
```
