// =====================================================================
//  /api/tabela — ponte entre o site e o servidor do jogo
//
//  Por que existe, em vez do navegador chamar o servidor direto:
//
//   1. O site no Vercel é https e o endpoint do FiveM é http. Navegador
//      bloqueia (mixed content). Aqui a chamada sai do servidor, não do
//      navegador, então não tem esse problema.
//   2. O IP do servidor de jogo não aparece no código do site.
//
//  Configuração: defina a variável de ambiente FIVEM_API no Vercel com a
//  raiz do resource tab, por exemplo:
//      http://SEU_IP:30120/tab
//
//  Sem essa variável o site entra em modo demonstração com dados de
//  exemplo, pra dar pra ver o layout antes de ligar no servidor.
// =====================================================================

const TIMEOUT_MS = 6000;

// /site devolve tudo de uma vez (ranking, jogadores, quedas). As rotas
// antigas ficam de reserva pro resource tab que ainda não tem a /site.
const ROTA_SITE = '/site';
const ROTAS_ANTIGAS = {
  geral: '/leaderboard',
  atual: '/leaderboard-atual',
  mvpAtual: '/mvp',
  mvpGeral: '/mvp-geral',
};

function baseUrl() {
  const bruto = (process.env.FIVEM_API || '').trim();
  if (!bruto) return null;
  return bruto.replace(/\/+$/, '');
}

async function buscar(base, rota) {
  const controlador = new AbortController();
  const relogio = setTimeout(() => controlador.abort(), TIMEOUT_MS);

  try {
    const resposta = await fetch(base + rota, {
      signal: controlador.signal,
      headers: { Accept: 'application/json' },
    });

    if (!resposta.ok) {
      const erro = new Error(`${rota} respondeu ${resposta.status}`);
      erro.status = resposta.status;
      throw erro;
    }

    return await resposta.json();
  } finally {
    clearTimeout(relogio);
  }
}

async function buscarTudo(base) {
  try {
    return await buscar(base, ROTA_SITE);
  } catch (erro) {
    if (erro.status !== 404) throw erro;

    const [geral, atual, mvpAtual, mvpGeral] = await Promise.all([
      buscar(base, ROTAS_ANTIGAS.geral),
      buscar(base, ROTAS_ANTIGAS.atual),
      buscar(base, ROTAS_ANTIGAS.mvpAtual),
      buscar(base, ROTAS_ANTIGAS.mvpGeral),
    ]);
    return { geral, atual, mvpAtual, mvpGeral };
  }
}

// O json do Lua manda tabela vazia como {} às vezes: aqui tudo vira lista.
const lista = (v) => (Array.isArray(v) ? v : []);

function normalizar(d) {
  return {
    demo: false,
    geral: lista(d.geral),
    atual: lista(d.atual),
    mvpAtual: d.mvpAtual || null,
    mvpGeral: d.mvpGeral || null,
    jogadores: lista(d.jogadores),
    jogadoresAtual: lista(d.jogadoresAtual),
    quedas: lista(d.quedas).map((q) => ({ ...q, times: lista(q.times) })),
    emQueda: typeof d.emQueda === 'boolean' ? d.emQueda : null,
    bonus: d.bonus || { primeiro: 15, segundo: 7 },
  };
}

// Dados de exemplo do modo demonstração. Servem só pra mostrar o layout
// funcionando; assim que FIVEM_API existir, nada disso é usado.
function demonstracao() {
  const times = [
    [1, 'Vermelho', 'LOUD', 41, 15, 0], [3, 'Azul', 'FURIA', 38, 7, 0], [2, 'Verde', 'PAIN', 33, 0, 2],
    [5, 'Roxo', 'MIBR', 29, 0, 0], [4, 'Amarelo', null, 26, 0, 0], [7, 'Rosa', 'FLUXO', 21, 0, -3],
    [6, 'Laranja', 'INTZ', 18, 0, 0], [16, 'Ciano', null, 14, 0, 0], [10, 'Preto', 'KEYD', 9, 0, 0],
    [9, 'Cinza', null, 4, 0, 0],
  ];

  const monta = (escala, comBonus) =>
    times
      .map(([teamId, team, tag, kills, bonus, ajuste]) => {
        const k = Math.round(kills * escala);
        const b = comBonus ? bonus : 0;
        const a = comBonus ? ajuste : 0;
        return { teamId, team, tag: tag || undefined, kills: k, bonus: b, ajuste: a, points: k + b + a };
      })
      .sort((a, b) => b.points - a.points || a.teamId - b.teamId)
      .map((linha, i) => ({ ...linha, rank: i + 1 }));

  const nomes = ['Thzin', 'Kauan', 'Biel', 'Russo', 'Leozin', 'Vitin'];
  const jogadoresDe = (escala) =>
    times.flatMap(([teamId, , , kills]) => {
      let resto = Math.round(kills * escala);
      return nomes.slice(0, 4).map((nome, i) => {
        const k = i === 3 ? resto : Math.floor(resto / (2 + i));
        resto -= k;
        return { teamId, name: `${nome}${teamId}`, kills: k };
      });
    }).filter((j) => j.kills > 0).sort((a, b) => b.kills - a.kills);

  const queda = (id, primeiro, segundo, escala) => ({
    id,
    primeiro,
    segundo,
    salvoEm: Math.floor(Date.now() / 1000) - (4 - id) * 1800,
    kills: 0,
    times: monta(escala, false).map((t) => {
      const bonus = t.teamId === primeiro ? 15 : t.teamId === segundo ? 7 : 0;
      return { ...t, bonus, points: t.kills + bonus };
    }).sort((a, b) => b.points - a.points),
    mvp: { name: 'Thzin1', team: 'Vermelho', tag: 'LOUD', kills: Math.round(12 * escala * 3) },
  });

  const quedas = [queda(1, 1, 3, 0.35), queda(2, 3, 1, 0.3), queda(3, 2, 5, 0.25)];
  quedas.forEach((q) => { q.kills = q.times.reduce((s, t) => s + t.kills, 0); });

  return {
    demo: true,
    geral: monta(1, true),
    atual: monta(0.25, false),
    mvpAtual: { name: 'Thzin1', team: 'Vermelho', tag: 'LOUD', kills: 12 },
    mvpGeral: { name: 'Thzin1', team: 'Vermelho', tag: 'LOUD', kills: 87 },
    jogadores: jogadoresDe(1),
    jogadoresAtual: jogadoresDe(0.25),
    quedas,
    emQueda: true,
    bonus: { primeiro: 15, segundo: 7 },
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  const base = baseUrl();

  if (!base) {
    res.status(200).json(demonstracao());
    return;
  }

  try {
    res.status(200).json(normalizar(await buscarTudo(base)));
  } catch (erro) {
    // 502: o site está de pé, quem não respondeu foi o servidor do jogo.
    // A mensagem volta pro front pra aparecer o aviso em vez de tela vazia.
    res.status(502).json({
      demo: false,
      erro: 'servidor do jogo não respondeu',
      detalhe: String(erro && erro.message ? erro.message : erro),
      geral: [],
      atual: [],
      mvpAtual: null,
      mvpGeral: null,
      jogadores: [],
      jogadoresAtual: [],
      quedas: [],
      emQueda: null,
    });
  }
}
