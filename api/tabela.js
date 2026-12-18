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
//  raiz do resource campeonato, por exemplo:
//      http://SEU_IP:30120/campeonato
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
    chaveamento: d.chaveamento && Array.isArray(d.chaveamento.rounds)
      ? { ...d.chaveamento, rounds: d.chaveamento.rounds.map((f) => ({ ...f, matches: lista(f.matches) })) }
      : null,
    rodada: Number(d.rodada) || 0,
    timesVivos: Number(d.timesVivos) || 0,
    timesNaRodada: Number(d.timesNaRodada) || 0,
    bonus: { ...(d.bonus || {}), lista: lista(d.bonus && d.bonus.lista) },
  };
}

// Dados de exemplo do modo demonstração. Servem só pra mostrar o layout
// funcionando; assim que FIVEM_API existir, nada disso é usado.
function demonstracao() {
  const PLACE = [12, 9, 8, 7, 6, 5, 4, 3, 2, 1];
  // [id, nome, cor, membros]
  const times = [
    [1, 'Família Norte', '#2156c9', ['Yuri Carvalho', 'Ana Beatriz', 'Lucas Pereira', 'Bruno Lima']],
    [2, 'Tropa do 7', '#e0a43a', ['Rafael Souza', 'Caio Mendes', 'Davi Rocha', 'Leo Alves']],
    [3, 'Os Crias', '#1bda64', ['Gabriel Silva', 'João Vitor', 'Enzo Ramos', 'Kauã Lopes']],
    [4, 'Sem Freio', '#3fb6c9', ['Thiago Costa', 'Vitor Hugo', 'Renan Melo']],
    [5, 'Bonde Azul', '#c94a8a', ['Igor Nunes', 'Pedro Henrique', 'Mateus Dias']],
    [6, 'Linha de Frente', '#ff6b4a', ['Murilo Prado', 'Samuel Reis', 'Diego Faria']],
  ];
  const byId = Object.fromEntries(times.map((t) => [t[0], t]));

  // kills por jogador em cada rodada salva: [rodada][teamId] = [k1, k2, ...]
  const rodadas = [
    { order: [1, 2, 5, 3, 6, 4], kills: { 1: [4, 3, 1, 0], 2: [3, 2, 2, 0], 3: [1, 1, 0, 0], 4: [1, 0, 0], 5: [2, 1, 1], 6: [1, 1, 0] } },
    { order: [2, 1, 3, 4, 5, 6], kills: { 1: [3, 2, 1, 1], 2: [4, 2, 1, 1], 3: [2, 1, 1, 0], 4: [1, 1, 0], 5: [1, 0, 0], 6: [0, 1, 0] } },
    { order: [1, 3, 2, 6, 4, 5], kills: { 1: [5, 2, 2, 0], 2: [2, 1, 1, 1], 3: [3, 2, 0, 1], 4: [0, 1, 0], 5: [1, 0, 0], 6: [2, 0, 1] } },
  ];
  const atualKills = { 1: [2, 1, 0, 1], 2: [1, 1, 1, 0], 3: [1, 0, 0, 0], 4: [1, 0, 0], 5: [0, 1, 0], 6: [0, 0, 0] };
  const status = { 1: ['vivo', 3], 2: ['vivo', 2], 3: ['vivo', 1], 4: ['eliminado', 0, 4], 5: ['eliminado', 0, 5], 6: ['eliminado', 0, 6] };

  const soma = (a) => a.reduce((s, n) => s + n, 0);
  const agora = Math.floor(Date.now() / 1000);
  const total = {};
  const pk = {};

  const quedas = rodadas.map((r, i) => {
    const linhas = r.order.map((id, idx) => {
      const k = soma(r.kills[id]);
      const bonus = PLACE[idx] || 0;
      total[id] = total[id] || { kills: 0, bonus: 0, wins: 0, played: 0 };
      total[id].kills += k; total[id].bonus += bonus; total[id].played += 1; if (idx === 0) total[id].wins += 1;
      r.kills[id].forEach((n, m) => { const key = `${id}:${m}`; pk[key] = (pk[key] || 0) + n; });
      return { teamId: id, team: byId[id][1], color: byId[id][2], kills: k, bonus, ajuste: 0, points: k + bonus, place: idx + 1 };
    });
    let mvp = null;
    Object.entries(r.kills).forEach(([id, arr]) => arr.forEach((n, m) => {
      if (!mvp || n > mvp.kills) mvp = { name: byId[id][3][m], team: byId[id][1], color: byId[id][2], kills: n };
    }));
    return { id: i + 1, salvoEm: agora - (rodadas.length - i) * 1500, primeiro: r.order[0], segundo: r.order[1], kills: soma(linhas.map((l) => l.kills)), times: linhas, mvp };
  });

  // kills da rodada em andamento também contam no geral
  Object.entries(atualKills).forEach(([id, arr]) => arr.forEach((n, m) => {
    total[id].kills += n; const key = `${id}:${m}`; pk[key] = (pk[key] || 0) + n;
  }));

  const geral = times.map(([id, team, color]) => {
    const t = total[id];
    const [st, alive, out] = status[id];
    return { teamId: id, team, color, kills: t.kills, bonus: t.bonus, ajuste: 0, points: t.kills + t.bonus, wins: t.wins, played: t.played, status: st, alive, size: byId[id][3].length, out };
  }).sort((a, b) => b.points - a.points || b.wins - a.wins).map((l, i) => ({ ...l, rank: i + 1 }));

  const atual = times.map(([id, team, color]) => {
    const k = soma(atualKills[id]);
    const [st, alive, out] = status[id];
    return { teamId: id, team, color, kills: k, bonus: 0, ajuste: 0, points: k, status: st, alive, size: byId[id][3].length, out };
  }).sort((a, b) => (b.status === 'vivo') - (a.status === 'vivo') || b.points - a.points).map((l, i) => ({ ...l, rank: i + 1 }));

  const jogadores = times.flatMap(([id, , , membros]) => membros.map((name, m) => ({ teamId: id, name, kills: pk[`${id}:${m}`] || 0 })))
    .sort((a, b) => b.kills - a.kills);
  const jogadoresAtual = times.flatMap(([id, , , membros]) => membros.map((name, m) => ({ teamId: id, name, kills: atualKills[id][m] || 0 })))
    .sort((a, b) => b.kills - a.kills);
  const mvpDe = (lista) => { const j = lista[0]; return j && j.kills ? { name: j.name, team: byId[j.teamId][1], color: byId[j.teamId][2], kills: j.kills } : null; };

  // Chaveamento de exemplo: 6 times (2 passam direto), quartas -> semi -> final.
  const lado = (id) => (id ? { id, name: byId[id][1], color: byId[id][2] } : null);
  const jogo = (r, k, a, b, winner, extra = {}) => ({ r, k, a: lado(a), b: lado(b), winner: winner ?? null, wo: false, live: false, bye: r === 1 && (!a || !b), ...extra });
  const chaveamento = {
    rounds: [
      { name: 'Quartas de final', matches: [jogo(1, 1, 1, null, 1, { wo: true }), jogo(1, 2, 5, 4, 4), jogo(1, 3, 2, null, 2, { wo: true }), jogo(1, 4, 3, 6, 3)] },
      { name: 'Semifinal', matches: [jogo(2, 1, 1, 4, 1), jogo(2, 2, 2, 3, null, { live: true })] },
      { name: 'Final', matches: [jogo(3, 1, 1, null, null)] },
    ],
    champion: null,
  };

  return {
    demo: true,
    chaveamento,
    geral, atual, jogadores, jogadoresAtual,
    mvpAtual: mvpDe(jogadoresAtual),
    mvpGeral: mvpDe(jogadores),
    quedas,
    emQueda: true,
    rodada: 4,
    timesVivos: 3,
    timesNaRodada: 6,
    bonus: { primeiro: PLACE[0], segundo: PLACE[1], lista: PLACE, kill: 1 },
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
