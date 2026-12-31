/* Cálculos, mensagens e conquistas. Nada aqui mexe na tela. */
const brl = c => (c / 100).toLocaleString('pt-BR', {style:'currency', currency:'BRL'});
function lerValor(txt) {
  let s = String(txt).replace(/[R$\s]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return /^\d*\.?\d+$/.test(s) && n < 1e11 ? Math.round(n * 100) : NaN;
}
const soma = (l, f = x => x.valor) => l.reduce((t, x) => t + f(x), 0);
const dataDe = iso => new Date(iso + 'T12:00:00');
function maisDias(iso, n) { const d = dataDe(iso); d.setDate(d.getDate() + n); return isoLocal(d); }
function maisMeses(mes, n) {
  const [a, m] = mes.split('-').map(Number), t = a * 12 + m - 1 + n;
  return Math.floor(t / 12) + '-' + String(t % 12 + 1).padStart(2, '0');
}
const diasNoMes = mes => { const [a, m] = mes.split('-').map(Number); return new Date(a, m, 0).getDate(); };
const mesesEntre = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5)) - Number(a.slice(5));
const segunda = iso => maisDias(iso, -((dataDe(iso).getDay() + 6) % 7));

const gastosDe = (d, mes) => d.lanc.filter(x => x.tipo === 'gasto' && x.data.startsWith(mes));
const receitasDe = (d, mes) => d.lanc.filter(x => x.tipo === 'receita' && x.data.startsWith(mes));
const variaveisNoDia = (d, dia) => d.lanc.filter(x => x.tipo === 'gasto' && !x.fixo && x.data === dia);
const limiteDe = (d, mes) => d.limites.filter(l => l.desde <= mes).sort((a, b) => a.desde.localeCompare(b.desde)).pop() || {mes:0, dia:0};

/* Cria os lançamentos fixos que já venceram. */
function gerarRecorrentes(d, ref = hoje()) {
  let n = 0;
  const atual = ref.slice(0, 7);
  d.recorrentes.forEach(r => {
    let m = maisMeses(r.ultimo, 1);
    while (m <= atual) {
      const data = m + '-' + String(Math.min(r.dia, diasNoMes(m))).padStart(2, '0');
      if (data > ref) break;
      d.lanc.push({id:novoId() + n, tipo:r.tipo, valor:r.valor, desc:r.desc, cat:r.cat, data, fixo:r.tipo === 'gasto', rec:r.id});
      r.ultimo = m; m = maisMeses(m, 1); n++;
    }
  });
  return n;
}

/* Quanto ainda dá para gastar hoje, ou null se não há limite. */
function disponivelHoje(d, ref = hoje()) {
  const mes = ref.slice(0, 7), lim = limiteDe(d, mes);
  const hojeVar = soma(variaveisNoDia(d, ref));
  const opcoes = [];
  if (lim.dia) opcoes.push(lim.dia - hojeVar);
  if (lim.mes) {
    const comprometido = soma(gastosDe(d, mes).filter(x => x.fixo || x.data !== ref));
    const restantes = diasNoMes(mes) - Number(ref.slice(8)) + 1;
    opcoes.push(Math.min(Math.floor((lim.mes - comprometido) / restantes), lim.mes - comprometido) - hojeVar);
  }
  return opcoes.length ? Math.min(...opcoes) : null;
}

function semana(d, ref = hoje()) {
  const ini = segunda(ref), fim = maisDias(ini, 6);
  return d.ativos.filter(x => x >= ini && x <= fim).length;
}
/* Semanas seguidas com 4 dias ativos. Uma semana fraca por mês é perdoada. */
function sequencia(d, ref = hoje()) {
  let s = segunda(ref), n = semana(d, ref) >= 4 ? 1 : 0;
  const folgas = new Set(), primeira = [...d.ativos].sort()[0];
  if (!primeira) return 0;
  for (s = maisDias(s, -7); s >= segunda(primeira); s = maisDias(s, -7)) {
    if (semana(d, s) >= 4) n++;
    else if (!folgas.has(s.slice(0, 7))) folgas.add(s.slice(0, 7));
    else break;
  }
  return n;
}

const itensGuardados = d => d.inv.map(x => x.hist).concat(d.metas.map(x => x.hist));
const totalGuardado = d => soma(d.inv) + soma(d.metas, m => m.atual);
/* Total guardado no fim de cada mês, pelo histórico. */
function totalEm(d, mes) {
  return soma(itensGuardados(d), h => {
    const ate = h.filter(x => x.data.slice(0, 7) <= mes);
    return ate.length ? ate[ate.length - 1].total : 0;
  });
}
const guardouNoMes = (d, mes) => itensGuardados(d).some(h => h.some(x => x.data.startsWith(mes) && x.delta > 0 && x.tipo !== 'saldo'));

/* Média de gastos dos últimos 3 meses completos que têm registro. */
function gastoMedio(d, ref = hoje()) {
  const t = [1, 2, 3].map(i => soma(gastosDe(d, maisMeses(ref.slice(0, 7), -i)))).filter(v => v > 0);
  return t.length ? soma(t, v => v) / t.length : 0;
}
function porMes(meta, ref = hoje()) {
  if (!meta.prazo || meta.atual >= meta.alvo) return 0;
  return Math.ceil((meta.alvo - meta.atual) / Math.max(1, mesesEntre(ref.slice(0, 7), meta.prazo) + 1));
}
/* Mesmo intervalo de dias no mês atual e no anterior. */
function comparacao(d, ref = hoje()) {
  const mes = ref.slice(0, 7), ant = maisMeses(mes, -1), dia = Number(ref.slice(8));
  const ate = m => soma(gastosDe(d, m).filter(x => Number(x.data.slice(8)) <= dia));
  const antes = ate(ant), agora = ate(mes);
  return antes && agora ? antes - agora : null;
}
function projetar(inicial, mensal, taxaAno, anos) {
  const i = Math.pow(1 + taxaAno / 100, 1 / 12) - 1;
  let t = inicial;
  for (let k = 0; k < anos * 12; k++) t = t * (1 + i) + mensal;
  return Math.round(t);
}

/* Uma frase e uma ação, na ordem de importância. */
function cartaoDoDia(d, ref = hoje()) {
  const ultimo = [...d.ativos].sort().pop();
  if (!d.lanc.length && !d.metas.length && !d.inv.length)
    return {frase:'Vamos começar? O primeiro registro leva poucos segundos.', acao:'Anotar um gasto', aba:'lancar'};
  if (ultimo && maisDias(ultimo, 7) <= ref)
    return {frase:'Que bom te ver. Dá para recomeçar a partir desta semana.', acao:'Anotar um gasto', aba:'lancar'};
  for (const m of d.metas) {
    const novo = m.hist.filter(h => h.delta > 0 && h.data > maisDias(ref, -3)).pop();
    if (!novo) continue;
    const marco = [100, 75, 50, 25].find(p => novo.total * 100 >= m.alvo * p && (novo.total - novo.delta) * 100 < m.alvo * p);
    if (marco) return {frase:`Você alcançou ${marco}% da meta "${m.nome}".`, acao:'Ver metas', aba:'guardar'};
  }
  const lim = limiteDe(d, ref.slice(0, 7)), gas = soma(gastosDe(d, ref.slice(0, 7)));
  if (lim.mes && gas >= lim.mes * 0.8)
    return {frase: gas > lim.mes ? 'Este mês pesou mais. O que dá para ajustar daqui para a frente?' : 'Você já usou boa parte do limite do mês. Vale olhar os próximos gastos.', acao:'Ver categorias', aba:'evolucao'};
  const dif = comparacao(d, ref);
  if (dif > 0) return {frase:`Até hoje, você gastou ${brl(dif)} a menos que no mesmo período do mês passado.`, acao:'Ver evolução', aba:'evolucao'};
  if (lim.dia) {
    const dias = [1,2,3,4,5,6,7].map(i => maisDias(ref, -i)).filter(x => d.ativos.includes(x));
    const dentro = dias.filter(x => soma(variaveisNoDia(d, x)) <= lim.dia).length;
    if (dentro >= 2) return {frase:`Você ficou dentro do limite em ${dentro} dos ${dias.length} últimos dias anotados.`, acao:'Anotar um gasto', aba:'lancar'};
  }
  if (!lim.mes && !lim.dia) return {frase:'Com um limite definido, eu mostro quanto dá para gastar por dia.', acao:'Definir limite', aba:'mais'};
  if (!d.metas.length) return {frase:'Uma meta dá destino ao dinheiro que sobra. Pode ser pequena.', acao:'Criar meta', aba:'guardar'};
  return {frase:'Um passo por dia: confira se ficou algum gasto sem anotar.', acao:'Anotar um gasto', aba:'lancar'};
}

/* Conquistas. Uma vez ganhas, não são retiradas. */
const CONQUISTAS = [
  ['inicio','Primeiro registro', d => d.lanc.length > 0],
  ['semana','7 dias com registro', d => d.ativos.length >= 7],
  ['constante','4 semanas constantes', d => sequencia(d) >= 4],
  ['investiu','Primeiro investimento', d => d.inv.length > 0],
  ['reserva','Reserva de emergência iniciada', d => d.metas.some(m => m.reserva && m.atual > 0)],
  ['mil','R$ 1.000 guardados', d => totalGuardado(d) >= 100000],
  ['metade','Metade de uma meta', d => d.metas.some(m => m.atual * 2 >= m.alvo)],
  ['meta','Meta alcançada', d => d.metas.some(m => m.atual >= m.alvo)],
  ['tres','Três meses seguidos guardando', d => [0,1].some(f => [0,1,2].every(i => guardouNoMes(d, maisMeses(hoje().slice(0, 7), -i - f))))],
  ['orcamento','Um mês dentro do orçamento', d => {
    const m = maisMeses(hoje().slice(0, 7), -1), lim = limiteDe(d, m).mes, g = soma(gastosDe(d, m));
    return lim > 0 && g > 0 && g <= lim && d.ativos.filter(x => x.startsWith(m)).length >= 8;
  }],
  ['reducao','Reduziu uma categoria em 10%', d => {
    const m = maisMeses(hoje().slice(0, 7), -1), a = maisMeses(m, -1);
    if (d.ativos.filter(x => x.startsWith(m)).length < 8) return false;
    return CATS.gasto.filter(c => c !== 'Moradia').some(c => {
      const v = mes => soma(gastosDe(d, mes).filter(x => x.cat === c));
      return v(a) > 0 && v(m) > 0 && v(m) <= v(a) * 0.9;
    });
  }]
];
function novasConquistas(d) {
  return CONQUISTAS.filter(([id, , ok]) => !d.conquistas[id] && ok(d)).map(([id, nome]) => { d.conquistas[id] = hoje(); return nome; });
}
