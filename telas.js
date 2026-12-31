/* Telas e ações. */
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const dataBR = s => s.split('-').reverse().join('/');
const mesCurto = m => dataDe(m + '-01').toLocaleDateString('pt-BR', {month:'short'}).replace('.', '');
const campo = v => v ? (v / 100).toFixed(2).replace('.', ',') : '';

let db = carregar();
let aba = 'hoje';
let mes = hoje().slice(0, 7);
let form = null;        // lançamento sendo digitado
let desfazerDados = null;
let brilhar = null;     // meta que acabou de avançar

/* ---------- Som, vibração e avisos ---------- */
let audio;
function tocar(notas) {
  if (db.cfg.vibrar && navigator.vibrate) navigator.vibrate(notas > 1 ? [20, 40, 20] : 15);
  if (!db.cfg.som || !db.cfg.volume) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    audio.resume();
    [660, 880, 1175].slice(0, notas).forEach((f, i) => {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.11;
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(db.cfg.volume * 0.25, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      o.connect(g).connect(audio.destination);
      o.start(t); o.stop(t + 0.26);
    });
  } catch (e) {}
}
let relogio;
function avisar(texto, {desfazer = false, festa = false} = {}) {
  const a = $('aviso');
  clearTimeout(relogio);
  a.className = festa ? 'festa' : '';
  a.innerHTML = `<span>${esc(texto)}</span>${desfazer ? '<button type="button" data-a="desfazer">Desfazer</button>' : ''}`;
  a.hidden = false;
  relogio = setTimeout(() => a.hidden = true, festa || desfazer ? 6000 : 3000);
}

/* Aplica uma mudança, salva, comemora e redesenha. */
function mudar(fn, texto, notas = 1) {
  const antes = JSON.stringify(db);
  fn();
  if (!db.ativos.includes(hoje())) db.ativos.push(hoje());
  const novas = novasConquistas(db);
  if (!gravar(db)) { db = JSON.parse(antes); desenhar(); return alert('Não foi possível salvar neste navegador.'); }
  desfazerDados = antes;
  desenhar();
  if (novas.length) { tocar(3); avisar('Conquista: ' + novas.join(' · '), {festa:true, desfazer:true}); }
  else { tocar(notas); avisar(texto, {desfazer:true}); }
}
function pedirValor(texto, inicial = '') {
  return new Promise(ok => {
    const d = $('dlg');
    $('dlgTxt').textContent = texto;
    $('dlgValor').value = inicial;
    d.returnValue = '';
    d.onclose = () => ok(d.returnValue === 'ok' ? lerValor($('dlgValor').value) : null);
    d.showModal();
  });
}

/* ---------- Peças ---------- */
function barra(atual, alvo, limite) {
  const p = alvo ? atual / alvo * 100 : 0;
  const cor = !limite ? 'var(--ok)' : p > 100 ? 'var(--bad)' : p >= 80 ? 'var(--warn)' : 'var(--ok)';
  return `<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(Math.min(p, 100))}"><i style="width:${Math.max(0, Math.min(p, 100))}%;background:${cor}"></i></div>`;
}
const botoes = lista => `<div class="actions">${lista.map(([a, id, t]) =>
  `<button type="button" class="mini" data-a="${a}" data-id="${esc(id)}">${t}</button>`).join('')}</div>`;
function cartaoMeta(m, acoes) {
  const falta = Math.max(0, m.alvo - m.atual), media = gastoMedio(db);
  const extra = [];
  if (porMes(m)) extra.push(m.prazo < hoje().slice(0, 7) ? 'O prazo passou. Que tal escolher um novo?' : `Cerca de ${brl(porMes(m))} por mês até ${dataBR(m.prazo)}`);
  if (m.reserva) extra.push(media ? `Cobre ${(m.atual / media).toLocaleString('pt-BR', {maximumFractionDigits:1})} meses de despesa` : 'Após um mês completo de registros, mostro quantos meses ela cobre');
  return `<div class="card ${brilhar === m.id ? 'brilho' : ''}"><div class="row"><h2>${esc(m.nome)}</h2><b>${Math.floor(m.atual / m.alvo * 100)}%</b></div>
    ${barra(m.atual, m.alvo)}<div class="sub">${brl(m.atual)} de ${brl(m.alvo)} · ${falta ? 'faltam ' + brl(falta) : 'meta alcançada'}</div>
    ${extra.map(t => `<div class="sub">${esc(t)}</div>`).join('')}
    ${acoes ? botoes([['guardar', m.id, 'Guardar'], ['retirar', m.id, 'Retirar'], ['prazo', m.id, 'Editar'], ['delM', m.id, 'Excluir']]) : ''}</div>`;
}

const ICONES = {'Alimentação':'🍽️','Moradia':'🏡','Transporte':'🚌','Contas':'🧾','Saúde':'💊','Lazer':'🎉','Educação':'📚','Salário':'💼','Extra':'✨','Outros':'📦'};
const icone = c => ICONES[c] || '📦';
const cabeca = (titulo, ajuda) => `<div class="cabeca"><h2>${titulo}</h2><p class="sub">${ajuda}</p></div>`;
const passo = (n, texto) => `<h3><span class="num">${n}</span>${texto}</h3>`;
const sanfona = (titulo, corpo, aberta) => `<details class="card" ${aberta ? 'open' : ''}><summary>${titulo}</summary>${corpo}</details>`;

/* Lista de primeiros passos, some quando tudo foi feito. */
function primeirosPassos() {
  const itens = [
    ['Definir quanto quer gastar', db.limites.some(l => l.mes || l.dia), 'mais'],
    ['Anotar o primeiro gasto', db.lanc.some(x => x.tipo === 'gasto'), 'lancar'],
    ['Criar uma meta', db.metas.length > 0, 'guardar'],
    ['Guardar um backup', !!db.cfg.backup, 'mais']
  ];
  const feitos = itens.filter(i => i[1]).length;
  if (feitos === itens.length) return '';
  const proximo = itens.findIndex(i => !i[1]);
  return `<div class="card"><h2>Seus primeiros passos</h2><div class="sub">${feitos} de ${itens.length} concluídos</div>${barra(feitos, itens.length)}
    ${itens.map(([t, ok, destino], i) => `<div class="tarefa ${ok ? 'feita' : ''}"><span class="num">${ok ? '✓' : i + 1}</span><span>${t}</span>
      ${i === proximo ? `<button type="button" class="mini destaque-btn" data-aba="${destino}">Fazer</button>` : ''}</div>`).join('')}</div>`;
}

/* Guia do primeiro acesso: uma pergunta por tela. */
let guia = null;
function telaGuia() {
  const pontos = `<div class="trilha" role="img" aria-label="Passo ${guia + 1} de 4">${[0,1,2,3].map(i => `<i class="${i <= guia ? 'on' : ''}"></i>`).join('')}</div>`;
  const pular = '<button type="button" class="link" data-a="guiaProximo">Pular este passo</button>';
  const lim = limiteDe(db, hoje().slice(0, 7));
  return pontos + [
    () => `<div class="card boasvindas"><div class="emoji">👋</div><h2>Que bom ter você aqui!</h2>
      <p>Cuidar do dinheiro fica simples com três hábitos:</p>
      <ul><li>✏️ Anotar o que entra e o que sai</li><li>🎯 Guardar um pouco para as suas metas</li><li>📈 Olhar sua evolução</li></ul>
      <button type="button" class="pri" data-a="guiaProximo">Começar</button>
      <button type="button" class="link" data-a="guiaBackup">Já tenho um backup</button></div>`,
    () => `<form class="card" id="fGuiaLim">${passo(1, 'Quanto você quer gastar por mês?')}
      <p class="sub">Inclua aluguel e contas. Dá para mudar depois.</p>
      <input class="valorao" name="m" inputmode="decimal" placeholder="0,00" aria-label="Limite do mês" value="${campo(lim.mes)}">
      <label class="sub" for="gDia">Limite por dia, sem contas fixas (opcional)</label><input id="gDia" name="d" inputmode="decimal" value="${campo(lim.dia)}">
      <button class="pri">Continuar</button>${pular}</form>`,
    () => `<form class="card" id="fGuiaMeta">${passo(2, 'Para o que você quer guardar?')}
      <p class="sub">Uma boa primeira meta é a reserva para imprevistos.</p>
      <input name="nome" placeholder="Nome da meta" aria-label="Nome da meta" value="Reserva de emergência">
      <input name="alvo" inputmode="decimal" placeholder="Quanto quer juntar" aria-label="Valor da meta">
      <button class="pri">Continuar</button>${pular}</form>`,
    () => `<div class="card boasvindas"><div class="emoji">🎉</div><h2>Tudo pronto!</h2>
      <p>Agora é só anotar seu primeiro gasto. Leva poucos segundos.</p>
      <button type="button" class="pri" data-a="guiaFim" data-id="lancar">Anotar meu primeiro gasto</button>
      <button type="button" class="link" data-a="guiaFim" data-id="hoje">Ir para o início</button></div>`
  ][guia]();
}
function fecharGuia(destino) { guia = null; db.cfg.guia = true; gravar(db); irPara(destino); }

/* ---------- Telas ---------- */
const telas = {
  hoje() {
    const c = cartaoDoDia(db), disp = disponivelHoje(db), dias = semana(db), seq = sequencia(db);
    const h = new Date().getHours();
    const gastou = variaveisNoDia(db, hoje()).length > 0, marcado = db.semGasto.includes(hoje());
    const meta = db.metas.find(m => m.atual < m.alvo) || db.metas[0];
    return `<div class="card destaque"><div class="sub">${h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'}!</div>
      <p style="font-size:18px;margin:6px 0 10px">${esc(c.frase)}</p>
      <div class="pontos" aria-hidden="true">${[0,1,2,3].map(i => `<i class="${i < dias ? 'on' : ''}"></i>`).join('')}</div>
      <div class="sub">${Math.min(dias, 4)} de 4 dias nesta semana${seq ? ` · ${seq} semana${seq > 1 ? 's' : ''} seguida${seq > 1 ? 's' : ''}` : ''}</div>
      <div class="actions"><button type="button" class="mini" data-aba="${c.aba}">${c.acao}</button></div></div>
    ${primeirosPassos()}
    <div class="card"><div class="sub">Disponível para gastar hoje</div>
      ${disp === null ? '<div class="sub">Defina um limite em Ajustes.</div>' :
        `<div class="big">${brl(Math.max(0, disp))}</div>
         ${disp < 0 ? `<div class="sub">Passou ${brl(-disp)} do planejado. Amanhã é um novo dia.</div>` : ''}`}</div>
    ${meta ? cartaoMeta(meta, false) : ''}
    <div class="duo"><button type="button" class="pri" data-aba="lancar">✏️ Anotar gasto</button>
      <button type="button" data-a="semGasto" ${gastou || marcado ? 'disabled' : ''}>${marcado ? 'Dia sem gasto ✓' : 'Hoje não gastei'}</button></div>`;
  },

  lancar() {
    const f = form = form || {id:null, tipo:'gasto', valor:'', desc:'', cat:CATS.gasto[0], data:hoje(), fixo:false, repetir:false};
    const lista = db.lanc.filter(x => x.data.startsWith(mes)).sort((a, b) => b.data.localeCompare(a.data));
    return `${cabeca(f.id ? 'Editar lançamento' : 'Anotar', 'Siga os 3 passos. Os detalhes são opcionais.')}
    <form class="card" id="fLanc">
      ${passo(1, 'Quanto foi?')}
      <div class="chips duo">${['gasto','receita'].map(t => `<button type="button" data-a="tipo" data-id="${t}" aria-pressed="${f.tipo === t}">${t === 'gasto' ? '💸 Saiu' : '💰 Entrou'}</button>`).join('')}</div>
      <input class="valorao" name="valor" inputmode="decimal" placeholder="0,00" aria-label="Valor" value="${esc(f.valor)}" autocomplete="off" required>
      ${passo(2, f.tipo === 'gasto' ? 'Com o quê?' : 'De onde veio?')}
      <div class="chips grade">${[...new Set(CATS[f.tipo].concat(f.cat))].map(c => `<button type="button" data-a="cat" data-id="${esc(c)}" aria-pressed="${f.cat === c}"><span aria-hidden="true">${icone(c)}</span>${esc(c)}</button>`).join('')}</div>
      <details class="mais" ${f.id || f.desc || f.fixo || f.repetir || f.data !== hoje() ? 'open' : ''}><summary>Mais detalhes (data, descrição, repetir)</summary>
      <input name="desc" placeholder="Descrição (opcional)" aria-label="Descrição" value="${esc(f.desc)}">
      <input type="date" name="data" aria-label="Data" value="${f.data}" required>
      ${f.tipo === 'gasto' ? `<label class="marca"><input type="checkbox" name="fixo" ${f.fixo ? 'checked' : ''}>Conta fixa (fora do limite do dia)</label>` : ''}
      ${f.id ? '' : `<label class="marca"><input type="checkbox" name="repetir" ${f.repetir ? 'checked' : ''}>Repetir todo mês</label>`}
      </details>
      ${passo(3, 'Pronto!')}
      <button class="pri">Salvar</button>
      ${f.id ? '<div class="actions"><button type="button" class="mini" data-a="cancelar">Cancelar edição</button></div>' : ''}</form>
    <div class="card"><h2>Lançamentos do mês</h2>${lista.map(x =>
      `<div class="item"><div class="row"><span>${icone(x.cat)} ${esc(x.desc || x.cat)}</span><b style="color:var(--${x.tipo === 'gasto' ? 'bad' : 'ok'})">${x.tipo === 'gasto' ? '-' : '+'} ${brl(x.valor)}</b></div>
       <div class="sub">${dataBR(x.data)} · ${esc(x.cat)}${x.fixo ? ' · fixa' : ''}</div>
       ${botoes([['repetir', x.id, 'Repetir hoje'], ['edit', x.id, 'Editar'], ['delL', x.id, 'Excluir']])}</div>`).join('') || '<div class="sub">Nada lançado neste mês.</div>'}</div>`;
  },

  guardar() {
    return `${cabeca('Metas e investimentos', '1. Crie uma meta. 2. Toque em Guardar sempre que separar dinheiro.')}
    ${db.metas.map(m => cartaoMeta(m, true)).join('')}
    ${sanfona('＋ Nova meta', `<form id="fMeta">
      <input name="nome" placeholder="Nome (ex.: Reserva de emergência)" aria-label="Nome da meta" required>
      <input name="alvo" inputmode="decimal" placeholder="Quanto quer juntar" aria-label="Valor da meta" required>
      <input name="atual" inputmode="decimal" placeholder="Quanto já tem (opcional)" aria-label="Já guardado">
      <label class="sub" for="prazo">Prazo (opcional)</label><input type="month" id="prazo" name="prazo">
      <label class="marca"><input type="checkbox" name="reserva">É minha reserva de emergência</label>
      <button class="pri">Criar meta</button></form>`, !db.metas.length)}
    <div class="card"><h2>Investimentos</h2><div class="big">${brl(soma(db.inv))}</div>
      <div class="sub">Não repita aqui o dinheiro que já está em uma meta.</div>
      ${db.inv.map(x => `<div class="item"><div class="row"><span>${esc(x.nome)}</span><b>${brl(x.valor)}</b></div>
        ${botoes([['aporte', x.id, 'Aportar'], ['resgate', x.id, 'Resgatar'], ['atual', x.id, 'Atualizar valor'], ['delI', x.id, 'Excluir']])}</div>`).join('')}</div>
    ${sanfona('＋ Novo investimento', `<form id="fInv">
      <input name="nome" placeholder="Nome (ex.: Tesouro Selic)" aria-label="Nome do investimento" required>
      <input name="valor" inputmode="decimal" placeholder="Valor" aria-label="Valor" required>
      <label class="marca"><input type="checkbox" name="antigo">Eu já tinha este investimento</label>
      <button class="pri">Adicionar</button></form>`)}`;
  },

  evolucao() {
    const gas = gastosDe(db, mes), rec = soma(receitasDe(db, mes)), tg = soma(gas), lim = limiteDe(db, mes).mes;
    const porCat = {};
    gas.forEach(x => porCat[x.cat] = (porCat[x.cat] || 0) + x.valor);
    const meses = [5,4,3,2,1,0].map(i => maisMeses(mes, -i));
    const fluxo = meses.map(m => [soma(receitasDe(db, m)), soma(gastosDe(db, m))]);
    const max = Math.max(1, ...fluxo.flat());
    const colunas = fluxo.map(([r, g], i) => [r, g].map((v, k) =>
      `<rect x="${i * 50 + 8 + k * 18}" y="${110 - v / max * 100}" width="16" height="${v / max * 100}" rx="3" fill="var(--${k ? 'alt' : 'pri'})"/>`).join('') +
      `<text x="${i * 50 + 25}" y="126" text-anchor="middle">${mesCurto(meses[i])}</text>`).join('');
    const pat = meses.map(m => totalEm(db, m)), mp = Math.max(1, ...pat);
    const pontos = pat.map((v, i) => [i * 50 + 25, 105 - v / mp * 95]);
    const linha = `<polyline points="${pontos.join(' ')}" fill="none" stroke="var(--pri)" stroke-width="3"/>` +
      pontos.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="4" fill="var(--pri)"/><text x="${x}" y="126" text-anchor="middle">${mesCurto(meses[i])}</text>`).join('');
    const ant = maisMeses(hoje().slice(0, 7), -1), ar = soma(receitasDe(db, ant)), ag = soma(gastosDe(db, ant));
    const maiorCat = Object.entries(porCat).sort((a, b) => b[1] - a[1]);
    return `${cabeca('Sua evolução', 'Troque o mês no alto da tela para comparar.')}
    <div class="card"><div class="sub">Saldo do mês (receitas - gastos)</div>
      <div class="big" style="color:var(--${rec >= tg ? 'ok' : 'warn'})">${brl(rec - tg)}</div>
      <div class="row sub"><span>Receitas: ${brl(rec)}</span><span>Gastos: ${brl(tg)}</span></div>
      ${lim ? `${barra(tg, lim, true)}<div class="sub">${tg <= lim ? 'Restam ' + brl(lim - tg) : 'Passou ' + brl(tg - lim)} do limite de ${brl(lim)}</div>` : ''}</div>
    <div class="card"><h2>Gastos por categoria</h2>${maiorCat.map(([c, v]) =>
      `<div class="row"><span>${esc(c)}</span><span>${brl(v)}</span></div>${barra(v, tg)}`).join('') || '<div class="sub">Nenhum gasto neste mês.</div>'}</div>
    <div class="card"><h2>Receitas e gastos</h2><div class="legenda"><span><b style="background:var(--pri)"></b>Receitas</span><span><b style="background:var(--alt)"></b>Gastos</span></div>
      <svg viewBox="0 0 300 132" role="img" aria-label="Receitas e gastos em 6 meses">${colunas}</svg>
      <table><tr><th>Mês</th><th>Receitas</th><th>Gastos</th><th>Sobrou</th></tr>${meses.map((m, i) =>
        fluxo[i][0] || fluxo[i][1] ? `<tr><td>${mesCurto(m)}</td><td>${brl(fluxo[i][0])}</td><td>${brl(fluxo[i][1])}</td><td>${brl(fluxo[i][0] - fluxo[i][1])}</td></tr>` : '').join('')}</table></div>
    <div class="card"><h2>Total guardado</h2><div class="big">${brl(totalGuardado(db))}</div><div class="sub">Metas + investimentos</div>
      <svg viewBox="0 0 300 132" role="img" aria-label="Total guardado nos últimos 6 meses: ${pat.map((v, i) => mesCurto(meses[i]) + ' ' + brl(v)).join(', ')}">${linha}</svg></div>
    ${ar || ag ? `<div class="card"><h2>Retrospectiva do mês passado</h2>
      <p>${ar >= ag ? `Sobraram ${brl(ar - ag)}.` : `Os gastos passaram as receitas em ${brl(ag - ar)}.`}</p>
      <p class="sub">${db.ativos.filter(x => x.startsWith(ant)).length} dias com registro.</p></div>` : ''}
    ${sanfona('🔮 Simular o futuro', `<form id="fProj">
      <input name="mensal" inputmode="decimal" placeholder="Quanto guardar por mês" aria-label="Aporte mensal" required>
      <input name="taxa" inputmode="decimal" placeholder="Rendimento ao ano em % (opcional)" aria-label="Taxa ao ano">
      <input name="anos" inputmode="numeric" placeholder="Por quantos anos (1 a 50)" aria-label="Anos" required>
      <button class="pri">Simular</button><p id="resProj" aria-live="polite"></p></form>`)}`;
  },

  mais() {
    const lim = limiteDe(db, hoje().slice(0, 7));
    const n = Object.keys(db.conquistas).length;
    return `${cabeca('Ajustes', 'Toque em um item para abrir.')}
    ${sanfona(`🏅 Conquistas (${n} de ${CONQUISTAS.length})`, `${CONQUISTAS.map(([id, nome]) => {
      const d = db.conquistas[id];
      return `<div class="conq ${d ? 'ganha' : ''}"><span class="medalha">${d ? '★' : '☆'}</span><div>${esc(nome)}<div class="sub">${d ? 'Ganha em ' + dataBR(esc(d)) : 'Ainda por vir'}</div></div></div>`;
    }).join('')}`)}
    ${sanfona('💰 Limites de gastos', `<form id="fLim">
      <label class="sub" for="lMes">Limite do mês (com contas fixas)</label><input id="lMes" name="m" inputmode="decimal" value="${campo(lim.mes)}">
      <label class="sub" for="lDia">Limite por dia (sem contas fixas)</label><input id="lDia" name="d" inputmode="decimal" value="${campo(lim.dia)}">
      <button class="pri">Salvar limites</button></form>`, !(lim.mes || lim.dia))}
    ${sanfona('🔁 Repetições mensais', `${db.recorrentes.map(r => `<div class="item"><div class="row"><span>${esc(r.desc || r.cat)} · dia ${r.dia}</span><b>${brl(r.valor)}</b></div>
      ${botoes([['parar', r.id, 'Parar de repetir']])}</div>`).join('') || '<div class="sub">Nenhuma. Marque "Repetir todo mês" ao anotar.</div>'}`)}
    ${sanfona('🔔 Som e vibração', `
      <label class="marca"><input type="checkbox" data-cfg="som" ${db.cfg.som ? 'checked' : ''}>Sons</label>
      <label class="sub" for="vol">Volume</label><input type="range" id="vol" data-cfg="volume" min="0" max="1" step="0.1" value="${Number(db.cfg.volume)}">
      <label class="marca"><input type="checkbox" data-cfg="vibrar" ${db.cfg.vibrar ? 'checked' : ''}>Vibração (nem todo aparelho tem)</label>`)}
    ${sanfona('💾 Backup', `<p class="sub">Os dados ficam só neste navegador. Guarde um backup de vez em quando.</p><br>
      <button type="button" class="pri" data-a="exportar">Baixar backup</button><br><br>
      <label class="sub" for="importar">Restaurar um backup</label><input type="file" id="importar" accept=".json,application/json">`, !db.cfg.backup)}
    <button type="button" class="link" data-a="verGuia">Ver o passo a passo de novo</button>`;
  }
};

function desenhar() {
  $('tela').innerHTML = `<div>${guia === null ? telas[aba]() : telaGuia()}</div>`;
  document.querySelector('nav').hidden = guia !== null;
  $('mes').hidden = guia !== null || !(aba === 'lancar' || aba === 'evolucao');
  $('mes').value = mes;
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.aba === aba));
  brilhar = null;
}
function irPara(nova) { aba = nova; desenhar(); scrollTo(0, 0); }

/* Guarda o que já foi digitado antes de redesenhar o formulário. */
function lerForm() {
  const f = $('fLanc').elements;
  Object.assign(form, {valor:f.valor.value, desc:f.desc.value, data:f.data.value,
    fixo:!!f.fixo?.checked, repetir:!!f.repetir?.checked});
}

/* ---------- Eventos ---------- */
document.addEventListener('submit', e => {
  const id = e.target.id;
  if (id === 'fDlg') return;
  e.preventDefault();
  const f = e.target.elements;
  const valor = (nome, opcional) => {
    const t = f[nome].value.trim();
    const v = t ? lerValor(t) : opcional ? 0 : NaN;
    if (v > 0 || (opcional && v === 0)) return v;
    alert('Confira o valor digitado.');
    return null;
  };

  if (id === 'fGuiaLim') {
    const m = valor('m', true), d = m === null ? null : valor('d', true);
    if (d === null) return;
    guia = 2;
    if (!m && !d) return desenhar();
    const desde = hoje().slice(0, 7);
    mudar(() => db.limites = db.limites.filter(l => l.desde !== desde).concat({desde, mes:m, dia:d}), 'Limite salvo.');
  }
  if (id === 'fGuiaMeta') {
    const alvo = valor('alvo'), nome = f.nome.value.trim();
    if (alvo === null) return;
    if (!nome) return alert('Dê um nome à meta.');
    guia = 3;
    mudar(() => db.metas.push({id:novoId(), nome, alvo, atual:0, prazo:'', reserva:/reserva/i.test(nome),
      hist:[{data:hoje(), tipo:'saldo', delta:0, total:0}]}), 'Meta criada.');
  }
  if (id === 'fLanc') {
    lerForm();
    const v = valor('valor');
    if (v === null) return;
    const item = {id:form.id || novoId(), tipo:form.tipo, valor:v, desc:form.desc.trim(), cat:form.cat, data:form.data, fixo:form.tipo === 'gasto' && form.fixo};
    const antigo = db.lanc.find(x => x.id === item.id);
    if (antigo?.rec) item.rec = antigo.rec;
    const repetir = form.repetir;
    mes = item.data.slice(0, 7);
    form = null;
    mudar(() => {
      if (repetir) {
        item.rec = novoId() + 'r';
        db.recorrentes.push({id:item.rec, tipo:item.tipo, valor:v, desc:item.desc, cat:item.cat, dia:Number(item.data.slice(8)), ultimo:mes});
        if (item.tipo === 'gasto') item.fixo = true;
      }
      db.lanc = db.lanc.filter(x => x.id !== item.id).concat(item);
      if (item.tipo === 'gasto' && !item.fixo) db.semGasto = db.semGasto.filter(x => x !== item.data);
      gerarRecorrentes(db);
    }, 'Anotado.');
  }
  if (id === 'fMeta') {
    const alvo = valor('alvo'), atual = alvo === null ? null : valor('atual', true);
    if (atual === null) return;
    mudar(() => db.metas.push({id:novoId(), nome:f.nome.value.trim(), alvo, atual, prazo:f.prazo.value, reserva:f.reserva.checked,
      hist:[{data:hoje(), tipo:'saldo', delta:0, total:atual}]}), 'Meta criada.');
  }
  if (id === 'fInv') {
    const v = valor('valor');
    if (v === null) return;
    mudar(() => db.inv.push({id:novoId(), nome:f.nome.value.trim(), valor:v,
      hist:[{data:hoje(), tipo:f.antigo.checked ? 'saldo' : 'aporte', delta:f.antigo.checked ? 0 : v, total:v}]}), 'Investimento adicionado.', 2);
  }
  if (id === 'fLim') {
    const m = valor('m', true), d = m === null ? null : valor('d', true);
    if (d === null) return;
    const desde = hoje().slice(0, 7);
    mudar(() => db.limites = db.limites.filter(l => l.desde !== desde).concat({desde, mes:m, dia:d}), 'Limites salvos.');
  }
  if (id === 'fProj') {
    const mensal = valor('mensal');
    if (mensal === null) return;
    const taxa = Number(f.taxa.value.trim().replace(',', '.') || 0), anos = Number(f.anos.value);
    if (!(taxa >= 0 && taxa <= 30 && Number.isInteger(anos) && anos >= 1 && anos <= 50)) return alert('Use uma taxa de 0 a 30% e de 1 a 50 anos.');
    const ini = totalGuardado(db);
    $('resProj').textContent = `Partindo de ${brl(ini)}, com ${brl(mensal)} por mês a ${taxa.toLocaleString('pt-BR')}% ao ano, em ${anos} ano(s): ${brl(projetar(ini, mensal, taxa, anos))}. É uma simulação, sem impostos nem inflação, e não é garantia.`;
  }
});

async function acao(a, id) {
  const meta = () => db.metas.find(x => x.id === id), inv = () => db.inv.find(x => x.id === id);
  const lanc = db.lanc.find(x => x.id === id);
  if (a === 'guiaProximo') { guia++; desenhar(); return scrollTo(0, 0); }
  if (a === 'guiaFim') return fecharGuia(id);
  if (a === 'guiaBackup') { fecharGuia('mais'); return avisar('Abra "Backup" para restaurar.'); }
  if (a === 'verGuia') { guia = 0; desenhar(); return scrollTo(0, 0); }
  if (a === 'desfazer') {
    if (!desfazerDados) return;
    db = JSON.parse(desfazerDados); desfazerDados = null; form = null;
    gravar(db); desenhar(); return avisar('Desfeito.');
  }
  if (a === 'tipo') { lerForm(); form.tipo = id; form.cat = CATS[id][0]; return desenhar(); }
  if (a === 'cat') { lerForm(); form.cat = id; return desenhar(); }
  if (a === 'cancelar') { form = null; return desenhar(); }
  if (a === 'edit') { form = {...lanc, valor:campo(lanc.valor), fixo:!!lanc.fixo, repetir:false}; desenhar(); return scrollTo(0, 0); }
  if (a === 'repetir') return mudar(() => {
    db.lanc.push({id:novoId(), tipo:lanc.tipo, valor:lanc.valor, desc:lanc.desc, cat:lanc.cat, data:hoje(), fixo:!!lanc.fixo});
    if (lanc.tipo === 'gasto' && !lanc.fixo) db.semGasto = db.semGasto.filter(x => x !== hoje());
    mes = hoje().slice(0, 7);
  }, 'Repetido com a data de hoje.');
  if (a === 'semGasto') return mudar(() => db.semGasto.push(hoje()), 'Registrado: hoje sem gastos.', 2);
  if (a === 'delL') return mudar(() => db.lanc = db.lanc.filter(x => x.id !== id), 'Excluído.');
  if (a === 'parar') return mudar(() => db.recorrentes = db.recorrentes.filter(x => x.id !== id), 'Não vai mais repetir.');
  if (a === 'delM') return mudar(() => db.metas = db.metas.filter(x => x.id !== id), 'Meta excluída.');
  if (a === 'delI') return mudar(() => db.inv = db.inv.filter(x => x.id !== id), 'Investimento excluído.');
  if (a === 'exportar') {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(db)], {type:'application/json'}));
    link.download = 'backup-financas-' + hoje() + '.json';
    link.click();
    db.cfg.backup = hoje(); gravar(db); return desenhar();
  }
  if (a === 'prazo') {
    const m = meta();
    const alvo = await pedirValor('Valor da meta "' + m.nome + '":', campo(m.alvo));
    if (alvo === null) return;
    if (!(alvo > 0)) return alert('Valor inválido.');
    const p = prompt('Prazo no formato MM/AAAA (deixe vazio para sem prazo):', m.prazo ? m.prazo.split('-').reverse().join('/') : '');
    if (p === null) return;
    const r = p.trim().match(/^(0?[1-9]|1[0-2])\/(\d{4})$/);
    if (p.trim() && !r) return alert('Prazo inválido.');
    return mudar(() => { m.alvo = alvo; m.prazo = r ? r[2] + '-' + r[1].padStart(2, '0') : ''; }, 'Meta atualizada.');
  }
  if (['guardar','retirar','aporte','resgate','atual'].includes(a)) {
    const ehMeta = a === 'guardar' || a === 'retirar', x = ehMeta ? meta() : inv();
    const textos = {guardar:'Quanto vai guardar?', retirar:'Quanto vai retirar?', aporte:'Valor do aporte:', resgate:'Valor do resgate:', atual:'Quanto este investimento vale hoje?'};
    const v = await pedirValor(textos[a]);
    if (v === null) return;
    const antes = ehMeta ? x.atual : x.valor;
    if (!(v > 0 || (a === 'atual' && v === 0))) return alert('Valor inválido.');
    if ((a === 'retirar' || a === 'resgate') && v > antes) return alert('O valor é maior que o saldo de ' + brl(antes) + '.');
    const total = a === 'atual' ? v : a === 'retirar' || a === 'resgate' ? antes - v : antes + v;
    const subiu = a === 'guardar' || a === 'aporte';
    if (a === 'guardar') brilhar = id;
    return mudar(() => {
      x[ehMeta ? 'atual' : 'valor'] = total;
      // rendimento ("atual") entra como 'saldo' para não contar como dinheiro guardado
      x.hist.push({data:hoje(), tipo:a === 'atual' ? 'saldo' : a, delta:total - antes, total});
    }, subiu ? 'Guardado. Mais um passo.' : 'Atualizado.', subiu ? 2 : 1);
  }
}

document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.aba) return irPara(b.dataset.aba);
  if (b.dataset.a) acao(b.dataset.a, b.dataset.id);
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.id === 'mes') { if (aba === 'lancar') lerForm(); mes = t.value || hoje().slice(0, 7); return desenhar(); }
  if (t.dataset.cfg) {
    db.cfg[t.dataset.cfg] = t.type === 'checkbox' ? t.checked : Number(t.value);
    gravar(db); return tocar(2);
  }
  if (t.id === 'importar' && t.files[0]) {
    try {
      const novo = interpretar(JSON.parse(await t.files[0].text()));
      if (confirm('Substituir os dados atuais pelo backup?')) {
        gerarRecorrentes(novo);
        if (!gravar(novo)) throw new Error('sem espaço');
        db = novo; form = null; desfazerDados = null; desenhar(); avisar('Backup restaurado.');
      }
    } catch (err) { alert('Não restaurei: arquivo de backup inválido. Seus dados não mudaram.'); }
    t.value = '';
  }
});

/* ---------- Início ---------- */
function atualizarDia() {
  if (gerarRecorrentes(db)) gravar(db);
  if (novasConquistas(db).length) gravar(db);
  if (aba !== 'lancar') desenhar();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) atualizarDia(); });
if (!db.cfg.guia && !db.lanc.length && !db.metas.length && !db.inv.length && !db.limites.length) guia = 0;
atualizarDia();
desenhar();
if (problemaAoAbrir) alert('Não consegui ler os dados salvos. Guardei uma cópia deles no navegador. Se tiver um backup, restaure em Ajustes.');
