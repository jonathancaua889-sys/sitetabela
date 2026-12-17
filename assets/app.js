/* =====================================================================
   TABELA AUTOMÁTICA — front-end
   Busca tudo de /api/tabela (a função serverless fala com o servidor do
   jogo) e redesenha a tela. Nada aqui conhece o IP do servidor.
   ===================================================================== */

(function () {
  'use strict';

  var INTERVALO_MS = 15000;

  // Cores oficiais dos times (voltz-core/shared/teams_config.lua).
  var TIMES = {
    1:  { nome: 'Vermelho',      cor: '#fe3b00' },
    2:  { nome: 'Verde',         cor: '#00ff00' },
    3:  { nome: 'Azul',          cor: '#0000ff' },
    4:  { nome: 'Amarelo',       cor: '#ffff00' },
    5:  { nome: 'Roxo',          cor: '#7d00ff' },
    6:  { nome: 'Laranja',       cor: '#e67e22' },
    7:  { nome: 'Rosa',          cor: '#e33d94' },
    8:  { nome: 'Marrom',        cor: '#825e5c' },
    9:  { nome: 'Cinza',         cor: '#9a9a9a' },
    10: { nome: 'Preto',         cor: '#3d3d3d' },
    11: { nome: 'Branco',        cor: '#fefefe' },
    12: { nome: 'Verde Escuro',  cor: '#416c41' },
    13: { nome: 'Azul Escuro',   cor: '#4561ab' },
    14: { nome: 'Vinho',         cor: '#782323' },
    15: { nome: 'Amarelo Claro', cor: '#d5c398' },
    16: { nome: 'Ciano',         cor: '#6ac4bf' },
    17: { nome: 'Azul Claro',    cor: '#87cefa' },
    18: { nome: 'Verde Claro',   cor: '#90ee90' },
    19: { nome: 'Marrom Claro',  cor: '#cd853f' },
    20: { nome: 'Roxo Claro',    cor: '#da70d6' },
    21: { nome: 'Roxo Escuro',   cor: '#9400d3' },
    22: { nome: 'Laranja Claro', cor: '#ffa500' },
    23: { nome: 'Laranja Escuro',cor: '#cc5500' },
    24: { nome: 'Rosa Claro',    cor: '#ffb6c1' },
    25: { nome: 'Rosa Escuro',   cor: '#c71585' },
    26: { nome: 'Bronze',        cor: '#a0522d' },
    27: { nome: 'Marrom Escuro', cor: '#632700' },
    28: { nome: 'Cinza Claro',   cor: '#a8a2a2' },
    29: { nome: 'Cinza Escuro',  cor: '#4b4b4f' },
    30: { nome: 'Prata',         cor: '#c0c0c0' }
  };

  var MEDALHAS = ['1º LUGAR', '2º LUGAR', '3º LUGAR'];

  var DICAS = {
    geral: 'Soma de todas as quedas salvas + a queda em andamento. Clique no time para ver os jogadores.',
    atual: 'Só a queda que está rolando agora. O bônus de colocação entra quando a staff salvar a queda.'
  };

  var $ = function (id) { return document.getElementById(id); };

  var estado = {
    fonte: 'geral',   // 'geral' | 'atual'
    dados: null,
    assinatura: '',
    timer: null,
    inicioCiclo: 0,
    busca: '',
    abertos: {},        // [teamId] = true: linha do ranking aberta
    quedasAbertas: {}   // [id da queda] = true
  };

  // -----------------------------------------------------------------
  // Utilidades
  // -----------------------------------------------------------------

  function corDoTime(teamId) {
    var t = TIMES[teamId];
    return (t && t.cor) || '#666';
  }

  function corNome(teamId, reserva) {
    var t = TIMES[teamId];
    return (t && t.nome) || reserva || ('Time ' + teamId);
  }

  // Nome que aparece: a tag do time (cargo no Discord) ou, sem tag, a cor.
  function nomeDoTime(linha) {
    return (linha && (linha.tag || linha.team)) || '—';
  }

  function texto(el, valor) {
    if (el) el.textContent = valor;
  }

  function numero(v) {
    var n = Number(v);
    return isFinite(n) ? n : 0;
  }

  function comSinal(n) {
    n = numero(n);
    return n > 0 ? '+' + n : n < 0 ? '−' + Math.abs(n) : '0';
  }

  function plural(n, um, varios) {
    return n + ' ' + (n === 1 ? um : varios);
  }

  function escapar(txt) {
    return String(txt == null ? '' : txt)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function lista(v) {
    return Array.isArray(v) ? v : [];
  }

  // { [teamId]: [jogadores...] } — a API já manda da maior kill pra menor
  function agruparJogadores(jogadores) {
    var mapa = {};
    lista(jogadores).forEach(function (j) {
      (mapa[j.teamId] = mapa[j.teamId] || []).push(j);
    });
    return mapa;
  }

  /* Se o servidor mandar menos de 30 (time sem registro ainda), completa
     com os que faltam zerados, no fim da lista. */
  function completarTimes(linhas) {
    var tem = {};
    linhas.forEach(function (l) { tem[l.teamId] = true; });
    var faltando = Object.keys(TIMES).filter(function (id) { return !tem[id]; })
      .map(function (id) {
        return { teamId: Number(id), team: TIMES[id].nome, kills: 0, bonus: 0, ajuste: 0, points: 0 };
      });
    return linhas.concat(faltando);
  }

  // Bloco do nome do time: barrinha da cor + tag (e a cor embaixo, se tiver tag)
  function blocoTime(linha) {
    var sub = linha.tag ? '<span class="time-cor">' + escapar(corNome(linha.teamId, linha.team)) + '</span>' : '';
    return '' +
      '<span class="time" style="--cor-time:' + corDoTime(linha.teamId) + '">' +
        '<span class="time-ponto" aria-hidden="true"></span>' +
        '<span class="time-textos">' +
          '<span class="time-nome">' + escapar(nomeDoTime(linha)) + '</span>' + sub +
        '</span>' +
      '</span>';
  }

  // -----------------------------------------------------------------
  // Resumo do topo
  // -----------------------------------------------------------------

  function desenharResumo(d) {
    var geral = lista(d.geral);
    var kills = geral.reduce(function (s, l) { return s + numero(l.kills); }, 0);
    var pontuando = geral.filter(function (l) { return numero(l.points) !== 0; }).length;

    texto($('resumo-quedas'), lista(d.quedas).length);
    texto($('resumo-kills'), kills);
    texto($('resumo-times'), pontuando);

    var temStatus = typeof d.emQueda === 'boolean';
    $('resumo-status').classList.toggle('oculto', !temStatus);
    if (temStatus) {
      var st = $('resumo-status-texto');
      st.className = 'status' + (d.emQueda ? ' status--ao-vivo' : '');
      texto(st, d.emQueda ? 'Queda rolando' : 'Entre quedas');
    }

    var bonus = d.bonus || {};
    texto($('bonus-1'), '+' + numero(bonus.primeiro || 15));
    texto($('bonus-2'), '+' + numero(bonus.segundo || 7));
  }

  // -----------------------------------------------------------------
  // Pódio
  // -----------------------------------------------------------------

  function desenharPodio(linhas) {
    var tres = linhas.slice(0, 3).filter(function (l) { return numero(l.points) > 0; });
    $('secao-podio').classList.toggle('oculto', !tres.length);

    $('podio').innerHTML = tres.map(function (linha, i) {
      var partes = [plural(numero(linha.kills), 'kill', 'kills')];
      if (numero(linha.bonus)) partes.push(comSinal(linha.bonus) + ' colocação');
      if (numero(linha.ajuste)) partes.push(comSinal(linha.ajuste) + ' ajuste');

      return '' +
        '<article class="degrau degrau--' + (i + 1) + '" style="--cor-time:' + corDoTime(linha.teamId) + '">' +
          '<div class="degrau-topo">' +
            '<span class="degrau-medalha">' + MEDALHAS[i] + '</span>' +
            '<span class="degrau-ponto"></span>' +
          '</div>' +
          '<div class="degrau-meio">' +
            '<span class="degrau-nome">' + escapar(nomeDoTime(linha)) + '</span>' +
            (linha.tag ? '<span class="degrau-cor">' + escapar(corNome(linha.teamId, linha.team)) + '</span>' : '') +
          '</div>' +
          '<div class="degrau-rodape">' +
            '<span class="degrau-pontos">' + numero(linha.points) + '</span>' +
            '<span class="degrau-legenda">pontos</span>' +
          '</div>' +
          '<p class="degrau-conta">' + escapar(partes.join(' · ')) + '</p>' +
        '</article>';
    }).join('');
  }

  // -----------------------------------------------------------------
  // Ranking (linhas que abrem com os jogadores)
  // -----------------------------------------------------------------

  // Pontos do time em cada queda salva: [{ id, points, colocacao }]
  function quedasDoTime(teamId) {
    return lista(estado.dados.quedas).map(function (q) {
      var t = lista(q.times).filter(function (x) { return Number(x.teamId) === Number(teamId); })[0];
      if (!t) return null;
      return {
        id: q.id,
        points: numero(t.points),
        colocacao: Number(q.primeiro) === Number(teamId) ? 1 : Number(q.segundo) === Number(teamId) ? 2 : 0
      };
    }).filter(Boolean);
  }

  function htmlDetalhe(linha, jogadores) {
    var geral = estado.fonte === 'geral';
    var conta;

    if (geral) {
      // ajuste zerado é o normal: só aparece na conta quando existe
      var ajuste = numero(linha.ajuste);
      conta = '<b>' + numero(linha.kills) + '</b> kills ' +
        '<i>+</i> <b>' + numero(linha.bonus) + '</b> colocação ' +
        (ajuste ? '<i>' + (ajuste < 0 ? '−' : '+') + '</i> <b>' + Math.abs(ajuste) + '</b> ajuste da staff ' : '') +
        '<i>=</i> <b class="conta-total">' + numero(linha.points) + '</b> pontos';
    } else {
      conta = '<b class="conta-total">' + numero(linha.kills) + '</b> kills nesta queda (ainda sem bônus de colocação)';
    }

    var maior = jogadores.length ? numero(jogadores[0].kills) : 0;
    var jogadoresHtml = jogadores.length
      ? '<ul class="jogadores">' + jogadores.map(function (j) {
          var pct = maior ? Math.max(4, Math.round(numero(j.kills) / maior * 100)) : 0;
          return '' +
            '<li class="jogador">' +
              '<span class="jogador-nome">' + escapar(j.name) + '</span>' +
              '<span class="jogador-barra" aria-hidden="true"><span style="width:' + pct + '%"></span></span>' +
              '<span class="jogador-pts"><b>' + numero(j.kills) + '</b> ' + (numero(j.kills) === 1 ? 'pt' : 'pts') + '</span>' +
            '</li>';
        }).join('') + '</ul>'
      : '<p class="detalhe-vazio">' + (geral
          ? 'Ninguém desse time fez kill ainda.'
          : 'Ninguém desse time fez kill nesta queda ainda.') + '</p>';

    var quedasHtml = '';
    if (geral) {
      var porQueda = quedasDoTime(linha.teamId);
      if (porQueda.length) {
        quedasHtml = '' +
          '<div class="detalhe-bloco">' +
            '<h4>Por queda</h4>' +
            '<ul class="chips">' + porQueda.map(function (q) {
              var lugar = q.colocacao ? ' <em>' + q.colocacao + 'º</em>' : '';
              return '<li class="chip"><span>#' + escapar(q.id) + '</span> ' + q.points + ' pts' + lugar + '</li>';
            }).join('') + '</ul>' +
          '</div>';
      }
    }

    return '' +
      '<div class="detalhe">' +
        '<p class="conta">' + conta + '</p>' +
        '<div class="detalhe-grade">' +
          '<div class="detalhe-bloco">' +
            '<h4>Jogadores <span>1 kill = 1 ponto</span></h4>' +
            jogadoresHtml +
          '</div>' +
          quedasHtml +
        '</div>' +
      '</div>';
  }

  function combinaBusca(linha, jogadores) {
    var q = estado.busca;
    if (!q) return true;
    var alvo = [nomeDoTime(linha), linha.team, corNome(linha.teamId)]
      .concat(jogadores.map(function (j) { return j.name; }))
      .join(' ')
      .toLowerCase();
    return alvo.indexOf(q) !== -1;
  }

  function desenharTabela(linhas) {
    var corpo = $('corpo-tabela');
    var geral = estado.fonte === 'geral';
    var porTime = agruparJogadores(geral ? estado.dados.jogadores : estado.dados.jogadoresAtual);
    var html = '';
    var visiveis = 0;

    linhas.forEach(function (linha, i) {
      var jogadores = porTime[linha.teamId] || [];
      if (!combinaBusca(linha, jogadores)) return;
      visiveis++;

      var pos = i + 1;
      var classePos = pos <= 3 ? ' pos--' + pos : '';
      var aberto = !!estado.abertos[linha.teamId];
      var ajuste = numero(linha.ajuste);
      var pontos = geral ? numero(linha.points) : numero(linha.kills);

      html += '' +
        '<tr class="linha' + (aberto ? ' linha--aberta' : '') + '" data-team="' + linha.teamId + '">' +
          '<td><span class="pos' + classePos + '">' + pos + '</span></td>' +
          '<td>' +
            '<button type="button" class="linha-botao" aria-expanded="' + aberto + '" aria-controls="det-' + linha.teamId + '">' +
              blocoTime(linha) +
              '<span class="linha-qtd">' + (jogadores.length ? plural(jogadores.length, 'jogador', 'jogadores') : '') + '</span>' +
            '</button>' +
          '</td>' +
          '<td class="num">' + numero(linha.kills) + '</td>' +
          '<td class="num col-opcional col-bonus' + (numero(linha.bonus) ? '' : ' fraco') + '">' + comSinal(linha.bonus) + '</td>' +
          '<td class="num col-opcional col-bonus' + (ajuste ? (ajuste < 0 ? ' negativo' : '') : ' fraco') + '">' + comSinal(ajuste) + '</td>' +
          '<td class="num col-pontos">' + pontos + '</td>' +
          '<td class="col-abrir"><span class="seta" aria-hidden="true"></span></td>' +
        '</tr>' +
        '<tr class="linha-detalhe' + (aberto ? '' : ' oculto') + '" id="det-' + linha.teamId + '">' +
          '<td colspan="7">' + (aberto ? htmlDetalhe(linha, jogadores) : '') + '</td>' +
        '</tr>';
    });

    corpo.innerHTML = html;
    $('vazio').classList.toggle('oculto', visiveis > 0);
    $('tabela').classList.toggle('tabela--atual', !geral);
  }

  function alternarLinha(teamId) {
    estado.abertos[teamId] = !estado.abertos[teamId];
    if (!estado.abertos[teamId]) delete estado.abertos[teamId];
    desenharTabela(listaDaFonte());
  }

  // -----------------------------------------------------------------
  // MVPs
  // -----------------------------------------------------------------

  function desenharMvp(prefixo, mvp) {
    mvp = mvp || {};
    var temMvp = numero(mvp.kills) > 0;
    texto($(prefixo + '-nome'), temMvp ? mvp.name : 'Ninguém ainda');
    texto($(prefixo + '-time'), temMvp ? nomeDoTime(mvp) + (mvp.tag ? ' · ' + mvp.team : '') : '—');
    texto($(prefixo + '-kills'), numero(mvp.kills));
  }

  // -----------------------------------------------------------------
  // Quedas salvas
  // -----------------------------------------------------------------

  function horaDaQueda(q) {
    if (!q.salvoEm) return '';
    var data = new Date(q.salvoEm * 1000);
    return data.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' às ' +
      data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }

  function desenharQuedas() {
    var quedas = lista(estado.dados.quedas).slice().reverse();
    var bonus = estado.dados.bonus || {};

    texto($('quedas-contagem'), quedas.length ? plural(quedas.length, 'queda salva', 'quedas salvas') : '');
    $('quedas-vazio').classList.toggle('oculto', quedas.length > 0);

    $('lista-quedas').innerHTML = quedas.map(function (q) {
      var times = lista(q.times);
      var acharTime = function (id) {
        return times.filter(function (t) { return Number(t.teamId) === Number(id); })[0] || { teamId: id, team: corNome(id) };
      };
      var lugar = function (id, n, b) {
        if (id == null) return '';
        var t = acharTime(id);
        return '<span class="queda-lugar" style="--cor-time:' + corDoTime(t.teamId) + '">' +
          '<em>' + n + 'º</em> ' + escapar(nomeDoTime(t)) + ' <small>+' + numero(b) + '</small></span>';
      };

      var pontuaram = times.filter(function (t) { return numero(t.points) !== 0 || numero(t.kills) > 0; });
      var hora = horaDaQueda(q);
      var mvp = q.mvp && numero(q.mvp.kills) > 0
        ? '<span class="queda-mvp">MVP <b>' + escapar(q.mvp.name) + '</b> ' + numero(q.mvp.kills) + ' kills</span>'
        : '';

      return '' +
        '<details class="queda" data-queda="' + escapar(q.id) + '"' + (estado.quedasAbertas[q.id] ? ' open' : '') + '>' +
          '<summary>' +
            '<span class="queda-id">#' + escapar(q.id) + '</span>' +
            '<span class="queda-lugares">' +
              lugar(q.primeiro, 1, bonus.primeiro || 15) +
              lugar(q.segundo, 2, bonus.segundo || 7) +
            '</span>' +
            '<span class="queda-meta">' +
              '<span>' + plural(numero(q.kills), 'kill', 'kills') + '</span>' +
              mvp +
              (hora ? '<span class="queda-hora">' + hora + '</span>' : '') +
            '</span>' +
          '</summary>' +
          '<div class="queda-corpo">' +
            (pontuaram.length
              ? '<table class="mini">' +
                  '<thead><tr><th>#</th><th>Time</th><th class="num">Kills</th><th class="num">Colocação</th><th class="num col-opcional">Ajuste</th><th class="num">Pontos</th></tr></thead>' +
                  '<tbody>' + pontuaram.map(function (t, i) {
                    return '<tr>' +
                      '<td class="fraco">' + (i + 1) + '</td>' +
                      '<td>' + blocoTime(t) + '</td>' +
                      '<td class="num">' + numero(t.kills) + '</td>' +
                      '<td class="num' + (numero(t.bonus) ? '' : ' fraco') + '">' + comSinal(t.bonus) + '</td>' +
                      '<td class="num col-opcional' + (numero(t.ajuste) ? '' : ' fraco') + '">' + comSinal(t.ajuste) + '</td>' +
                      '<td class="num col-pontos">' + numero(t.points) + '</td>' +
                    '</tr>';
                  }).join('') + '</tbody>' +
                '</table>'
              : '<p class="detalhe-vazio">Nenhum time pontuou nesta queda.</p>') +
          '</div>' +
        '</details>';
    }).join('');
  }

  // -----------------------------------------------------------------
  // Tudo
  // -----------------------------------------------------------------

  function listaDaFonte() {
    var d = estado.dados;
    // Sempre os 30 times, inclusive os zerados.
    return completarTimes(lista(estado.fonte === 'atual' ? d.atual : d.geral));
  }

  function desenharTudo() {
    var d = estado.dados;
    if (!d) return;

    var geral = completarTimes(lista(d.geral));
    var linhas = listaDaFonte();

    desenharResumo(d);
    desenharPodio(geral);
    desenharTabela(linhas);
    desenharQuedas();
    desenharMvp('mvp-atual', d.mvpAtual);
    desenharMvp('mvp-geral', d.mvpGeral);

    texto($('contagem'), linhas.length + ' times');
    texto($('painel-dica'), DICAS[estado.fonte]);
  }

  // -----------------------------------------------------------------
  // Estado da conexão
  // -----------------------------------------------------------------

  function marcarSelo(tipo, rotulo) {
    var selo = $('selo');
    selo.className = 'selo selo--' + tipo;
    texto($('selo-texto'), rotulo);
  }

  function marcarAtualizado() {
    var agora = new Date();
    texto($('atualizado'), 'atualizado às ' + agora.toLocaleTimeString('pt-BR', {
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    }));
  }

  // -----------------------------------------------------------------
  // Busca
  // -----------------------------------------------------------------

  function buscar() {
    return fetch('/api/tabela', { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (d) {
        /* Só redesenha quando algo mudou de verdade: sem isso a tela
           "pisca" a cada 15s mesmo com o placar parado. */
        var assinatura = JSON.stringify(d);
        var mudou = assinatura !== estado.assinatura;

        estado.dados = d;
        estado.assinatura = assinatura;

        $('aviso-demo').classList.toggle('oculto', !d.demo);
        $('aviso-erro').classList.add('oculto');

        marcarSelo(d.demo ? 'demo' : 'ok', d.demo ? 'demonstração' : 'ao vivo');
        marcarAtualizado();

        if (mudou) desenharTudo();
      })
      .catch(function (erro) {
        marcarSelo('erro', 'sem conexão');
        $('aviso-erro').classList.remove('oculto');
        texto($('aviso-erro-texto'),
          'O servidor do jogo não respondeu (' + erro.message + '). ' +
          'Os números na tela podem estar velhos.');
      });
  }

  // -----------------------------------------------------------------
  // Ciclo de atualização
  // -----------------------------------------------------------------

  function animarBarra() {
    var barra = $('barra-refresh-preenche');
    var decorrido = Date.now() - estado.inicioCiclo;
    var pct = Math.min(100, (decorrido / INTERVALO_MS) * 100);
    barra.style.width = pct + '%';
    requestAnimationFrame(animarBarra);
  }

  function ciclo() {
    estado.inicioCiclo = Date.now();
    buscar();
  }

  function iniciar() {
    document.querySelectorAll('.aba').forEach(function (aba) {
      aba.addEventListener('click', function () {
        document.querySelectorAll('.aba').forEach(function (o) {
          o.classList.remove('aba--ativa');
          o.setAttribute('aria-selected', 'false');
        });
        aba.classList.add('aba--ativa');
        aba.setAttribute('aria-selected', 'true');
        estado.fonte = aba.dataset.fonte;
        desenharTudo();
      });
    });

    $('corpo-tabela').addEventListener('click', function (e) {
      var linha = e.target.closest('tr.linha');
      if (linha) alternarLinha(Number(linha.dataset.team));
    });

    $('busca').addEventListener('input', function (e) {
      estado.busca = e.target.value.trim().toLowerCase();
      if (estado.dados) desenharTabela(listaDaFonte());
    });

    // lembra quais quedas estão abertas pra não fechar no próximo refresh
    $('lista-quedas').addEventListener('toggle', function (e) {
      var id = e.target.dataset && e.target.dataset.queda;
      if (!id) return;
      if (e.target.open) estado.quedasAbertas[id] = true;
      else delete estado.quedasAbertas[id];
    }, true);

    ciclo();
    estado.timer = setInterval(ciclo, INTERVALO_MS);
    requestAnimationFrame(animarBarra);

    // Aba escondida não precisa ficar consultando; ao voltar, atualiza na hora.
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        clearInterval(estado.timer);
      } else {
        ciclo();
        estado.timer = setInterval(ciclo, INTERVALO_MS);
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciar);
  } else {
    iniciar();
  }
})();
