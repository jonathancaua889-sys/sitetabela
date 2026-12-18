/* =====================================================================
   TABELA AUTOMÁTICA — front-end
   Busca tudo de /api/tabela (a função serverless fala com o servidor do
   jogo) e redesenha a tela. Nada aqui conhece o IP do servidor.
   ===================================================================== */

(function () {
  'use strict';

  var INTERVALO_MS = 15000;

  // Os times são os criados pela staff no /campeonato: nome e cor vêm do servidor.
  var MEDALHAS = ['1º LUGAR', '2º LUGAR', '3º LUGAR'];

  var DICAS = {
    geral: 'Soma de todas as rodadas + as kills da rodada em andamento. Clique no time para ver os jogadores.',
    atual: 'Só a rodada que está rolando agora: quem está vivo e quem já foi eliminado. Os pontos de colocação entram quando a rodada acaba.'
  };

  // Status do time (mesmos nomes do resource campeonato)
  function htmlStatus(l) {
    var st = l && l.status;
    if (!st) return '<span class="estado-time estado-time--aguardando">—</span>';
    var rotulo = {
      vivo: 'Vivo ' + numero(l.alive) + '/' + numero(l.size),
      eliminado: l.out ? 'Eliminado ' + l.out + 'º' : 'Eliminado',
      campeao: 'Campeão da rodada',
      colocado: 'Rodada: ' + (l.last || '') + 'º',
      aguardando: 'Aguardando',
      fora: 'Fora da rodada'
    }[st] || st;
    return '<span class="estado-time estado-time--' + escapar(st) + '">' + escapar(rotulo) + '</span>';
  }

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

  // Só aceita cor hex vinda do servidor (vai direto pro style).
  function corDoTime(linha) {
    var cor = linha && linha.color;
    return /^#[0-9a-f]{3,8}$/i.test(String(cor || '')) ? cor : '#2156c9';
  }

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

  // Bloco do nome do time: quadradinho da cor + nome (e V/J embaixo, quando tem)
  function blocoTime(linha) {
    var sub = numero(linha.played) ? '<span class="time-cor">' + plural(numero(linha.wins), 'vitória', 'vitórias') + ' em ' + plural(numero(linha.played), 'rodada', 'rodadas') + '</span>' : '';
    return '' +
      '<span class="time" style="--cor-time:' + corDoTime(linha) + '">' +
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

    // O bloco de resumo pode não existir na página (foi removido do topo).
    var temStatus = typeof d.emQueda === 'boolean' && !!$('resumo-status');
    if ($('resumo-status')) $('resumo-status').classList.toggle('oculto', !temStatus);
    if (temStatus) {
      var st = $('resumo-status-texto');
      st.className = 'status' + (d.emQueda ? ' status--ao-vivo' : '');
      texto(st, d.emQueda
        ? 'Rodada ' + numero(d.rodada) + ' · ' + numero(d.timesVivos) + '/' + numero(d.timesNaRodada) + ' vivos'
        : 'Entre rodadas');
    }

    var bonus = d.bonus || {};
    var tabela = lista(bonus.lista);
    texto($('bonus-kill'), plural(numero(bonus.kill || 1), 'ponto', 'pontos'));
    texto($('bonus-1'), '+' + numero(tabela[0] != null ? tabela[0] : bonus.primeiro));
    texto($('bonus-2'), '+' + numero(tabela[1] != null ? tabela[1] : bonus.segundo));
    $('bonus-lista').innerHTML = tabela.map(function (p, i) {
      return '<li><em>' + (i + 1) + 'º</em> +' + numero(p) + '</li>';
    }).join('');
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
        '<article class="degrau degrau--' + (i + 1) + '" style="--cor-time:' + corDoTime(linha) + '">' +
          '<div class="degrau-topo">' +
            '<span class="degrau-medalha">' + MEDALHAS[i] + '</span>' +
            '<span class="degrau-ponto"></span>' +
          '</div>' +
          '<div class="degrau-meio">' +
            '<span class="degrau-nome">' + escapar(nomeDoTime(linha)) + '</span>' +
            (numero(linha.wins) ? '<span class="degrau-cor">' + plural(numero(linha.wins), 'vitória', 'vitórias') + '</span>' : '') +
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
        colocacao: numero(t.place) || (Number(q.primeiro) === Number(teamId) ? 1 : Number(q.segundo) === Number(teamId) ? 2 : 0)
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
      conta = '<b class="conta-total">' + numero(linha.kills) + '</b> kills nesta rodada (os pontos de colocação entram quando ela acabar)';
    }

    var maior = jogadores.length ? numero(jogadores[0].kills) : 0;
    var jogadoresHtml = jogadores.length
      ? '<ul class="jogadores">' + jogadores.map(function (j) {
          var pct = maior ? Math.max(4, Math.round(numero(j.kills) / maior * 100)) : 0;
          return '' +
            '<li class="jogador">' +
              '<span class="jogador-nome">' + escapar(j.name) + '</span>' +
              '<span class="jogador-barra" aria-hidden="true"><span style="width:' + pct + '%"></span></span>' +
              '<span class="jogador-pts"><b>' + numero(j.kills) + '</b> ' + (numero(j.kills) === 1 ? 'kill' : 'kills') + '</span>' +
            '</li>';
        }).join('') + '</ul>'
      : '<p class="detalhe-vazio">' + (geral
          ? 'Ninguém desse time fez kill ainda.'
          : 'Ninguém desse time fez kill nesta rodada ainda.') + '</p>';

    var quedasHtml = '';
    if (geral) {
      var porQueda = quedasDoTime(linha.teamId);
      if (porQueda.length) {
        quedasHtml = '' +
          '<div class="detalhe-bloco">' +
            '<h4>Por rodada</h4>' +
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
            '<h4>Jogadores <span>kills de cada um</span></h4>' +
            jogadoresHtml +
          '</div>' +
          quedasHtml +
        '</div>' +
      '</div>';
  }

  function combinaBusca(linha, jogadores) {
    var q = estado.busca;
    if (!q) return true;
    var alvo = [nomeDoTime(linha), linha.team]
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
      var eliminado = !geral && linha.status === 'eliminado';
      var aberto = !!estado.abertos[linha.teamId];
      var ajuste = numero(linha.ajuste);
      var pontos = geral ? numero(linha.points) : numero(linha.kills);

      html += '' +
        '<tr class="linha' + (aberto ? ' linha--aberta' : '') + (eliminado ? ' linha--eliminada' : '') + '" data-team="' + linha.teamId + '">' +
          '<td><span class="pos' + classePos + '">' + pos + '</span></td>' +
          '<td>' +
            '<button type="button" class="linha-botao" aria-expanded="' + aberto + '" aria-controls="det-' + linha.teamId + '">' +
              blocoTime(linha) +
              '<span class="linha-qtd">' + (jogadores.length ? plural(jogadores.length, 'jogador', 'jogadores') : '') + '</span>' +
            '</button>' +
          '</td>' +
          '<td class="num">' + numero(linha.kills) + '</td>' +
          '<td class="num col-opcional col-bonus' + (numero(linha.bonus) ? '' : ' fraco') + '">' + comSinal(linha.bonus) + '</td>' +
          '<td class="num col-pontos">' + pontos + '</td>' +
          '<td class="col-status">' + htmlStatus(linha) + '</td>' +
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

    texto($('quedas-contagem'), quedas.length ? plural(quedas.length, 'rodada jogada', 'rodadas jogadas') : '');
    $('quedas-vazio').classList.toggle('oculto', quedas.length > 0);

    $('lista-quedas').innerHTML = quedas.map(function (q) {
      var times = lista(q.times);
      var acharTime = function (id) {
        return times.filter(function (t) { return Number(t.teamId) === Number(id); })[0] || { teamId: id, team: 'Time ' + id };
      };
      var lugar = function (id, n, b) {
        if (id == null) return '';
        var t = acharTime(id);
        if (t.bonus != null) b = t.bonus;
        return '<span class="queda-lugar" style="--cor-time:' + corDoTime(t) + '">' +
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
                  '<thead><tr><th>#</th><th>Time</th><th class="num">Kills</th><th class="num">Colocação</th><th class="num">Pontos</th></tr></thead>' +
                  '<tbody>' + pontuaram.map(function (t, i) {
                    return '<tr>' +
                      '<td class="fraco">' + (i + 1) + '</td>' +
                      '<td>' + blocoTime(t) + '</td>' +
                      '<td class="num">' + numero(t.kills) + '</td>' +
                      '<td class="num' + (numero(t.bonus) ? '' : ' fraco') + '">' + comSinal(t.bonus) + '</td>' +
                      '<td class="num col-pontos">' + numero(t.points) + '</td>' +
                    '</tr>';
                  }).join('') + '</tbody>' +
                '</table>'
              : '<p class="detalhe-vazio">Nenhum time pontuou nesta rodada.</p>') +
          '</div>' +
        '</details>';
    }).join('');
  }

  // -----------------------------------------------------------------
  // Chaveamento (mata-mata)
  // -----------------------------------------------------------------

  function desenharChaveamento(chave) {
    var fases = chave ? lista(chave.rounds) : [];
    $('chaveamento').classList.toggle('oculto', !fases.length);
    if (!fases.length) return;

    var jogos = 0, feitos = 0;
    fases.forEach(function (f) {
      lista(f.matches).forEach(function (g) {
        if (g.bye) return;
        jogos++;
        if (g.winner != null) feitos++;
      });
    });
    texto($('chave-meta'), feitos + ' de ' + plural(jogos, 'jogo', 'jogos') + ' decididos');

    var campeao = chave.champion;
    $('chave-campeao').classList.toggle('oculto', !campeao);
    if (campeao) {
      $('chave-campeao').innerHTML =
        '<span class="campeao-trofeu" aria-hidden="true">🏆</span>' +
        '<div><small>Campeão do chaveamento</small>' +
        '<strong style="--cor-time:' + corDoTime(campeao) + '"><i></i>' + escapar(campeao.name) + '</strong></div>';
    }

    var lado = function (g, t) {
      if (!t) return '<div class="chave-lado chave-lado--vazio"><i></i><span>' + (g.bye ? '—' : 'A definir') + '</span></div>';
      var decidido = g.winner != null;
      var venceu = decidido && Number(g.winner) === Number(t.id);
      var classe = decidido ? (venceu ? ' chave-lado--venceu' : ' chave-lado--perdeu') : '';
      var selo = venceu ? '<em>' + (g.wo ? 'W.O.' : g.manual ? 'Ajustado' : 'Venceu') + '</em>' : '';
      return '<div class="chave-lado' + classe + '" style="--cor-time:' + corDoTime(t) + '"><i></i><span>' + escapar(t.name) + '</span>' + selo + '</div>';
    };

    $('chave').innerHTML = fases.map(function (f) {
      return '' +
        '<div class="chave-fase">' +
          '<h3>' + escapar(f.name) + '</h3>' +
          '<div class="chave-jogos">' + lista(f.matches).map(function (g) {
            var classe = g.live ? ' chave-jogo--vivo' : g.winner != null ? ' chave-jogo--feito' : '';
            var rodape = g.live ? '<div class="chave-rodape chave-rodape--vivo">Ao vivo</div>' : '';
            return '<div class="chave-jogo' + classe + '">' + lado(g, g.a) + lado(g, g.b) + rodape + '</div>';
          }).join('') + '</div>' +
        '</div>';
    }).join('');
  }

  // -----------------------------------------------------------------
  // Tudo
  // -----------------------------------------------------------------

  function listaDaFonte() {
    var d = estado.dados;
    return lista(estado.fonte === 'atual' ? d.atual : d.geral);
  }

  function desenharTudo() {
    var d = estado.dados;
    if (!d) return;

    var geral = lista(d.geral);
    var linhas = listaDaFonte();

    desenharResumo(d);
    desenharPodio(geral);
    desenharTabela(linhas);
    desenharQuedas();
    desenharChaveamento(d.chaveamento);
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
