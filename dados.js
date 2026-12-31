/* Armazenamento, validação e migração. Valores sempre em centavos. */
const CHAVE = 'minhasFinancas.v2';
const CHAVE_V1 = 'minhasFinancas.v1';
const CATS = {
  gasto: ['Alimentação','Moradia','Transporte','Contas','Saúde','Lazer','Educação','Outros'],
  receita: ['Salário','Extra','Outros']
};

const isoLocal = d => new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const hoje = () => isoLocal(new Date());
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const vazio = () => ({v:2, lanc:[], recorrentes:[], inv:[], metas:[], limites:[], ativos:[], semGasto:[],
  conquistas:{}, cfg:{som:false, volume:0.5, vibrar:true}});

function exigir(ok, oque) { if (!ok) throw new Error(oque); }
const ehData = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const ehMes = s => typeof s === 'string' && /^\d{4}-\d{2}$/.test(s);
const ehCent = n => Number.isSafeInteger(n) && n >= 0;
const ehTexto = s => typeof s === 'string';

/* Confere item por item. Lança erro se algo estiver errado. */
function validar(d) {
  exigir(d && d.v === 2, 'formato desconhecido');
  const base = vazio();
  for (const k in base) if (d[k] === undefined) d[k] = base[k];
  ['lanc','recorrentes','inv','metas','limites','ativos','semGasto'].forEach(k => exigir(Array.isArray(d[k]), k));
  const item = x => exigir(x && ehTexto(x.id) && x.id, 'item sem código');
  d.lanc.forEach(x => { item(x); exigir(CATS[x.tipo] && ehCent(x.valor) && ehData(x.data) && ehTexto(x.desc) && ehTexto(x.cat), 'lançamento inválido'); });
  d.recorrentes.forEach(x => { item(x); exigir(CATS[x.tipo] && ehCent(x.valor) && ehMes(x.ultimo) && x.dia >= 1 && x.dia <= 31 && ehTexto(x.desc) && ehTexto(x.cat), 'gasto fixo inválido'); });
  d.inv.forEach(x => { item(x); exigir(ehTexto(x.nome) && ehCent(x.valor) && Array.isArray(x.hist), 'investimento inválido'); });
  d.metas.forEach(x => { item(x); exigir(ehTexto(x.nome) && ehCent(x.atual) && ehCent(x.alvo) && x.alvo > 0 && Array.isArray(x.hist) && (!x.prazo || ehMes(x.prazo)), 'meta inválida'); });
  d.inv.concat(d.metas).forEach(x => x.hist.forEach(h => exigir(h && ehData(h.data) && ehCent(h.total) && Number.isSafeInteger(h.delta), 'histórico inválido')));
  d.limites.forEach(l => exigir(l && ehMes(l.desde) && ehCent(l.mes) && ehCent(l.dia), 'limite inválido'));
  exigir(d.ativos.every(ehData) && d.semGasto.every(ehData), 'datas inválidas');
  exigir(typeof d.conquistas === 'object' && d.conquistas && typeof d.cfg === 'object' && d.cfg, 'ajustes inválidos');
  d.cfg = Object.assign(base.cfg, d.cfg);
  return d;
}

/* Converte os dados da primeira versão. */
function migrarV1(a) {
  exigir(a && ['lanc','inv','metas'].every(k => Array.isArray(a[k])), 'backup antigo inválido');
  const d = vazio(), h = hoje();
  d.lanc = a.lanc;
  d.inv = a.inv.map(x => ({id:x.id, nome:x.nome, valor:x.valor, hist:[{data:h, tipo:'saldo', delta:0, total:x.valor}]}));
  d.metas = a.metas.map(x => ({id:x.id, nome:x.nome, alvo:x.alvo, atual:x.atual, prazo:'', reserva:false,
    hist:[{data:h, tipo:'saldo', delta:0, total:x.atual}]}));
  if (a.limMes || a.limDia) d.limites = [{desde:'2000-01', mes:a.limMes || 0, dia:a.limDia || 0}];
  return validar(d);
}
const interpretar = obj => obj && obj.v === 2 ? validar(obj) : migrarV1(obj);

let problemaAoAbrir = false;
function carregar() {
  let bruto = null;
  try {
    bruto = localStorage.getItem(CHAVE) || localStorage.getItem(CHAVE_V1);
    return bruto ? interpretar(JSON.parse(bruto)) : vazio();
  } catch (e) {
    // guarda uma cópia do que não deu para ler antes de qualquer novo salvamento
    try { if (bruto) localStorage.setItem(CHAVE + '.resgate.' + Date.now(), bruto); } catch (_) {}
    problemaAoAbrir = !!bruto;
    return vazio();
  }
}
function gravar(d) {
  try { localStorage.setItem(CHAVE, JSON.stringify(d)); return true; }
  catch (e) { return false; }
}
