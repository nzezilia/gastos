/* Painel para computador. Usa o mesmo banco, o mesmo login e as mesmas regras do app (util.js). */

const S = {
  ini: '', fim: '', oculto: localStorage.getItem('painelOculto') === '1',
  gastos: [], entradas: [], contas: [], movsConta: [], meios: [], cartaoRows: [], pagas: {},
  limite: 0, limitesCat: {}, metas: [], tela: 'geral'
};
const TITULOS = {geral: 'Visão geral', movs: 'Movimentações', orc: 'Orçamentos', metas: 'Objetivos', cartoes: 'Meus cartões', plantoes: 'Plantões', invest: 'Investimentos', apos: 'Aposentadoria'};
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const BANCOS = ['#2563eb', '#7c3aed', '#db2777', '#ea580c', '#16a34a', '#0891b2', '#ca8a04', '#475569'];
const TIPOS_CONTA = {corrente: 'Conta corrente', poupanca: 'Poupança', investimento: 'Investimentos', dinheiro: 'Dinheiro em mãos', outra: 'Outra conta'};

/* ---------- utilidades ---------- */
const m = v => S.oculto ? 'R$ ••••' : brl(v);
const mk = v => {
  if(S.oculto) return '••';
  const a = Math.abs(v);
  if(a >= 1e6) return (v / 1e6).toLocaleString('pt-BR', {maximumFractionDigits: 1}) + ' mi';
  return a >= 1000 ? (v / 1000).toLocaleString('pt-BR', {maximumFractionDigits: 1}) + 'k' : Math.round(v).toString();
};
const pct = v => (v * 100).toLocaleString('pt-BR', {maximumFractionDigits: 0}) + '%';
const iniMes = s => s.slice(0, 8) + '01';
const fimMes = s => fmtISO(new Date(+s.slice(0, 4), +s.slice(5, 7), 0));
const diasNoMes = s => new Date(+s.slice(0, 4), +s.slice(5, 7), 0).getDate();
const rotMes = k => MESES[+k.slice(5, 7) - 1] + '/' + k.slice(2, 4);
const ddmm = s => s.slice(8, 10) + '/' + s.slice(5, 7);
const variavel = g => g.tipo !== 'fixo' && !(g.parcela_numero > 1);
function el(tag, cls, txt){
  const e = document.createElement(tag);
  if(cls) e.className = cls;
  if(txt != null) e.textContent = txt;
  return e;
}
function card(span, icone, titulo, sub){
  const c = el('div', 'card ' + span);
  const h = el('h3');
  const i = el('i', 'ti ti-' + icone);
  h.appendChild(i);
  h.appendChild(document.createTextNode(titulo));
  c.appendChild(h);
  if(sub) c.appendChild(el('div', 'sub', sub));
  return c;
}
function vazio(txt){ return el('div', 'vazio', txt); }
function iniciais(n){
  const p = (n || '?').replace(/^(cart[aã]o|conta)\s+/i, '').trim().split(/\s+/);
  return ((p[0] || '?')[0] + (p[1] ? p[1][0] : (p[0][1] || ''))).toUpperCase();
}
function corBanco(n){
  let h = 0;
  for(const ch of n || '') h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return BANCOS[h % BANCOS.length];
}

async function todas(montar){
  let out = [], de = 0;
  while(true){
    const r = await montar().range(de, de + 999);
    if(r.error) throw r.error;
    out = out.concat(r.data);
    if(r.data.length < 1000) return out;
    de += 1000;
  }
}

/* Dica ao passar o mouse */
const tip = $('tip');
function mostrarDica(ev, html){
  tip.innerHTML = html;
  tip.hidden = false;
  const x = Math.min(ev.clientX + 14, innerWidth - tip.offsetWidth - 8);
  const y = Math.min(ev.clientY + 14, innerHeight - tip.offsetHeight - 8);
  tip.style.left = x + 'px';
  tip.style.top = y + 'px';
}
function esconderDica(){ tip.hidden = true; }
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

/* ---------- período ---------- */
function aplicarPreset(p){
  const h = hoje(), mi = iniMes(h);
  const map = {
    mes: [mi, fimMes(h)],
    ant: [addMeses(mi, -1), fimMes(addMeses(mi, -1))],
    '3m': [addMeses(mi, -2), fimMes(h)],
    '6m': [addMeses(mi, -5), fimMes(h)],
    '12m': [addMeses(mi, -11), fimMes(h)],
    ano: [h.slice(0, 4) + '-01-01', h.slice(0, 4) + '-12-31']
  };
  if(map[p]){ [S.ini, S.fim] = map[p]; $('dIni').value = S.ini; $('dFim').value = S.fim; }
}
const noPeriodo = x => x.data >= S.ini && x.data <= S.fim;

/* ---------- carregar dados ---------- */
let carregando = 0;
async function carregar(){
  const tk = ++carregando;
  const h = hoje();
  /* janela: período escolhido + 12 meses (resultado mensal) + 3 meses anteriores (média da projeção) */
  const de = [S.ini, addMeses(iniMes(h), -12), addMeses(iniMes(S.fim), -11)].sort()[0];
  const ate = [S.fim, fimMes(h)].sort()[1];
  try {
    const [gastos, entradas] = await Promise.all([
      todas(() => db.from('gastos').select('id,data,valor,categoria,meio_pagamento,descricao,parcelas,parcela_numero,tipo')
        .gte('data', de).lte('data', ate).order('id')),
      todas(() => db.from('entradas').select('id,data,valor,categoria,descricao,conta')
        .gte('data', de).lte('data', ate).order('id'))
    ]);
    if(tk !== carregando) return;
    S.gastos = gastos;
    S.entradas = entradas;
  } catch(e){
    toast('Erro ao carregar: ' + e.message, true);
    return;
  }
  await Promise.all([carregarContas(), carregarCartoes2(), carregarPlanejamento(), window.carregarPlantoes ? carregarPlantoes() : null, window.carregarInvest ? carregarInvest() : null]);
  if(tk !== carregando) return;
  desenhar();
}

async function carregarPlanejamento(){
  const [o, lc, mt] = await Promise.all([
    db.from('orcamento').select('limite_mensal').eq('user_id', S.uid).maybeSingle(),
    db.from('orcamentos_cat').select('categoria,limite'),
    db.from('metas').select('*')
  ]);
  S.limite = !o.error && o.data ? Number(o.data.limite_mensal) || 0 : 0;
  S.limitesCat = {};
  if(!lc.error) lc.data.forEach(x => S.limitesCat[x.categoria] = Number(x.limite));
  S.metas = mt.error ? [] : mt.data;
}

/* Saldo das contas: mesma regra de carteira.js (saldo informado + entradas − gastos fora do cartão desde a data do saldo) */
const chaveConta = n => sem(n || '').toLowerCase().replace(/^(cartao|conta)\s+/, '').trim();
async function carregarContas(){
  const c = await db.from('contas').select('*').order('nome');
  S.contas = c.error ? [] : c.data;
  S.movsConta = [];
  const bases = S.contas.filter(x => x.base_em).map(x => new Date(x.base_em));
  if(!bases.length) return;
  const min = new Date(Math.min(...bases));
  const filtro = 'criado_em.gt.' + min.toISOString() + ',data.gt.' + fmtISO(min);
  try {
    const [g, e] = await Promise.all([
      todas(() => db.from('gastos').select('data,valor,meio_pagamento,criado_em').not('meio_pagamento', 'ilike', 'cart%').or(filtro).order('id')),
      todas(() => db.from('entradas').select('data,valor,conta,criado_em').not('conta', 'is', null).or(filtro).order('id'))
    ]);
    g.forEach(x => S.movsConta.push({k: chaveConta(x.meio_pagamento), data: x.data, valor: Number(x.valor), criado_em: x.criado_em, e: false}));
    e.forEach(x => S.movsConta.push({k: chaveConta(x.conta), data: x.data, valor: Number(x.valor), criado_em: x.criado_em, e: true}));
  } catch(e){ /* sem movimentos: mostra o saldo informado */ }
}
function saldoConta(c){
  let t = Number(c.saldo) || 0;
  if(!c.base_em) return t;
  const k = chaveConta(c.nome), bt = new Date(c.base_em), bd = fmtISO(bt), hj = hoje();
  S.movsConta.forEach(x => {
    if(x.k !== k || x.data > hj) return;
    if(!(new Date(x.criado_em) > bt || x.data > bd)) return;
    t += x.e ? x.valor : -x.valor;
  });
  return Math.round(t * 100) / 100;
}

/* Cartões: faturas, limite usado (mesma regra de carteira.js) */
const configurado = c => !!(c.dia_fechamento && c.dia_vencimento);
async function carregarCartoes2(){
  const r = await db.from('meios_pagamento').select('nome,dia_fechamento,dia_vencimento,limite').order('nome');
  S.meios = r.error ? [] : r.data;
  S.meios.forEach(x => cartoes[x.nome] = {fech: x.dia_fechamento || 0, venc: x.dia_vencimento || 0});
  const p = await db.from('faturas_pagas').select('meio_pagamento,mes_fatura,valor,pago_em');
  S.pagas = {};
  if(!p.error) p.data.forEach(x => S.pagas[x.meio_pagamento + '|' + x.mes_fatura] = x);
  const nomes = S.meios.filter(configurado).map(x => x.nome);
  S.cartaoRows = [];
  if(!nomes.length) return;
  const h = new Date();
  const ini = fmtISO(new Date(h.getFullYear(), h.getMonth(), h.getDate() - 430));
  try {
    S.cartaoRows = await todas(() => db.from('gastos').select('data,valor,meio_pagamento')
      .in('meio_pagamento', nomes).gte('data', ini).order('id'));
  } catch(e){ /* fica sem faturas */ }
}
function infoCartao(c){
  const atual = mesFaturaDias(hoje(), c.dia_fechamento, c.dia_vencimento);
  const corte = fmtISO(new Date(Date.now() - 20 * 864e5));
  const porMes = {}, cache = {};
  let usado = 0;
  S.cartaoRows.forEach(x => {
    if(x.meio_pagamento !== c.nome) return;
    const M = mesFaturaDias(x.data, c.dia_fechamento, c.dia_vencimento);
    porMes[M] = (porMes[M] || 0) + Number(x.valor);
    if(S.pagas[c.nome + '|' + M]) return;
    if(!cache[M]) cache[M] = datasFatura(c, M);
    if(cache[M].vence < corte) return;
    usado += Number(x.valor);
  });
  return {atual, datas: datasFatura(c, atual), total: porMes[atual] || 0, porMes, usado, lim: Number(c.limite) || 0, paga: !!S.pagas[c.nome + '|' + atual]};
}

/* ---------- desenho ---------- */
function desenhar(){
  esconderDica();
  const f = {geral: telaGeral, movs: telaMovs, orc: telaOrc, metas: window.telaObjetivos || telaMetas, cartoes: telaCartoes, plantoes: window.telaPlantoes, invest: window.telaInvest, apos: window.telaApos}[S.tela];
  const box = $('t-' + S.tela);
  box.innerHTML = '';
  try { f(box); } catch(e){ console.error(e); box.appendChild(vazio('Algo deu errado ao montar esta tela.')); }
}

/* ===== Visão geral ===== */
function telaGeral(box){
  const gP = S.gastos.filter(noPeriodo), eP = S.entradas.filter(noPeriodo);
  const des = soma(gP), rec = soma(eP), res = rec - des;
  const saldo = S.contas.reduce((s, c) => s + saldoConta(c), 0);

  box.appendChild(kpi('Saldo em contas', m(saldo), S.contas.length + ' conta(s)'));
  box.appendChild(kpi('Receitas no período', m(rec), eP.length + ' entrada(s)', 'pos'));
  box.appendChild(kpi('Despesas no período', m(des), gP.length + ' lançamento(s)', 'neg'));
  box.appendChild(kpi('Resultado', m(res), rec > 0 ? (res >= 0 ? 'Sobrou ' : 'Faltou ') + pct(Math.abs(res) / rec) + ' das receitas' : 'sem receitas no período', res >= 0 ? 'pos' : 'neg'));

  box.appendChild(cardProjecao());
  box.appendChild(cardContas());
  box.appendChild(cardResultadoMensal());
  box.appendChild(cardMesPassado());
  box.appendChild(cardMapa(gP));
  if(window.telaInvest && S.inv && S.inv.some(i => i.ativo)){
    const at = ativos();
    box.appendChild(cardClasses(at, at.reduce((t, i) => t + valorAtual(i), 0)));
    box.appendChild(cardEvolucao());
  }
}
function kpi(rot, val, det, cls){
  const c = el('div', 'card c3 kpi');
  c.appendChild(el('small', '', rot));
  c.appendChild(el('b', cls || '', val));
  c.appendChild(el('div', 'd', det));
  return c;
}

/* Projeção do fechamento do mês atual */
function cardProjecao(){
  const h = hoje(), M = iniMes(h), N = diasNoMes(h), d = +h.slice(8, 10);
  const c = card('c8', 'chart-line', 'Projeção do mês', 'Mês atual (' + nomeMes(M, 'long') + '), independente do período escolhido');
  const doMes = S.gastos.filter(x => x.data.slice(0, 7) === h.slice(0, 7));
  const acum = Array(N + 1).fill(0);
  doMes.forEach(x => { acum[+x.data.slice(8, 10)] += Number(x.valor); });
  for(let i = 1; i <= N; i++) acum[i] += acum[i - 1];
  const ateHoje = acum[d];
  const comprometido = acum[N];
  const ritmo = soma(doMes.filter(x => variavel(x) && x.data <= h)) / d;
  const proj = comprometido + ritmo * (N - d);

  /* média acumulada por dia dos 3 meses anteriores */
  const ant = [1, 2, 3].map(k => addMeses(M, -k));
  const temHist = ant.filter(a => S.gastos.some(x => x.data.slice(0, 7) === a.slice(0, 7)));
  const media = Array(N + 1).fill(0);
  temHist.forEach(a => {
    const n = diasNoMes(a), arr = Array(n + 1).fill(0);
    S.gastos.forEach(x => { if(x.data.slice(0, 7) === a.slice(0, 7)) arr[+x.data.slice(8, 10)] += Number(x.valor); });
    for(let i = 1; i <= n; i++) arr[i] += arr[i - 1];
    for(let i = 1; i <= N; i++) media[i] += arr[Math.min(i, n)] / temHist.length;
  });

  const leg = el('div', 'leg');
  leg.innerHTML = '<span><i class="ln" style="background:var(--pri)"></i>Gasto até hoje</span><span><i class="tr" style="border-top-color:var(--pri)"></i>Projeção</span>' +
    (temHist.length ? '<span><i class="ln" style="background:var(--med)"></i>Média de ' + temHist.length + ' mês(es) anterior(es)</span>' : '') +
    (S.limite ? '<span><i class="tr" style="border-top-color:var(--warn)"></i>Orçamento</span>' : '');
  c.appendChild(leg);

  const W = 720, H = 240, L = 48, R = 12, T = 10, B = 24;
  const maxY = Math.max(proj, comprometido, media[N], S.limite, 1) * 1.08;
  const X = i => L + (i - 1) / (N - 1) * (W - L - R);
  const Y = v => T + (1 - v / maxY) * (H - T - B);
  let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Gasto acumulado do mês">';
  for(let k = 0; k <= 4; k++){
    const v = maxY / 4 * k;
    svg += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/>';
    svg += '<text x="' + (L - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + mk(v) + '</text>';
  }
  [1, 5, 10, 15, 20, 25, N].forEach(i => { svg += '<text x="' + X(i) + '" y="' + (H - 6) + '" text-anchor="middle">' + i + '</text>'; });
  const linha = (arr, de, ate) => { let p = ''; for(let i = de; i <= ate; i++) p += (i === de ? 'M' : 'L') + X(i).toFixed(1) + ',' + Y(arr[i]).toFixed(1); return p; };
  if(S.limite) svg += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(S.limite) + '" y2="' + Y(S.limite) + '" stroke="var(--warn)" stroke-width="2" stroke-dasharray="6 5"/>';
  if(temHist.length) svg += '<path d="' + linha(media, 1, N) + '" fill="none" stroke="var(--med)" stroke-width="2" opacity=".7"/>';
  if(d < N) svg += '<path d="M' + X(d) + ',' + Y(ateHoje) + 'L' + X(N) + ',' + Y(proj) + '" fill="none" stroke="var(--pri)" stroke-width="2" stroke-dasharray="6 5"/>';
  svg += '<path d="' + linha(acum, 1, d) + '" fill="none" stroke="var(--pri)" stroke-width="2.5" stroke-linejoin="round"/>';
  svg += '<circle cx="' + X(d) + '" cy="' + Y(ateHoje) + '" r="5" fill="var(--pri)" stroke="var(--bg)" stroke-width="2"/>';
  svg += '<line id="pjCur" y1="' + T + '" y2="' + (H - B) + '" stroke="var(--mut)" stroke-width="1" opacity="0"/>';
  svg += '<rect id="pjHit" x="' + L + '" y="0" width="' + (W - L - R) + '" height="' + H + '" fill="transparent"/>';
  svg += '</svg>';
  const wrap = el('div');
  wrap.innerHTML = svg;
  c.appendChild(wrap);
  const hit = wrap.querySelector('#pjHit'), cur = wrap.querySelector('#pjCur'), sv = wrap.querySelector('svg');
  hit.addEventListener('mousemove', ev => {
    const r = sv.getBoundingClientRect();
    const x = (ev.clientX - r.left) / r.width * W;
    const i = Math.max(1, Math.min(N, Math.round((x - L) / (W - L - R) * (N - 1) + 1)));
    cur.setAttribute('x1', X(i)); cur.setAttribute('x2', X(i)); cur.setAttribute('opacity', '1');
    let html = '<b>Dia ' + i + '</b>';
    html += i <= d ? 'Gasto acumulado: ' + m(acum[i]) : 'Projeção: ' + m(ateHoje + (proj - ateHoje) * (i - d) / (N - d));
    if(temHist.length) html += '<br>Média anterior: ' + m(media[i]);
    mostrarDica(ev, html);
  });
  hit.addEventListener('mouseleave', () => { cur.setAttribute('opacity', '0'); esconderDica(); });

  /* comentário em texto */
  const partes = [];
  partes.push('O mês deve fechar em torno de <b>' + esc(m(proj)) + '</b>');
  if(S.limite){
    const dif = proj - S.limite;
    partes[0] += dif > 0 ? ', <b class="neg">' + esc(m(dif)) + ' acima</b> do orçamento de ' + esc(m(S.limite)) + '.' : ', <b class="pos">' + esc(m(-dif)) + ' abaixo</b> do orçamento de ' + esc(m(S.limite)) + '.';
  } else partes[0] += '. Defina um orçamento mensal no app para comparar.';
  if(temHist.length && media[d] > 0){
    const r = ateHoje / media[d] - 1;
    partes.push('Até o dia ' + d + ' você gastou ' + esc(m(ateHoje)) + ', ' + (Math.abs(r) < 0.05 ? 'parecido com' : pct(Math.abs(r)) + (r > 0 ? ' a mais que' : ' a menos que')) + ' a média dos meses anteriores nesse mesmo dia.');
  }
  if(N - d <= 3) partes.push('Faltando ' + (N - d) + ' dia(s), o fechamento já está praticamente definido.');
  const cm = el('div', 'comentario');
  cm.innerHTML = '<i class="ti ti-message-circle-2"></i><div>' + partes.join(' ') + '</div>';
  c.appendChild(cm);
  return c;
}

/* Contas e cartões */
function cardContas(){
  const c = card('c4', 'building-bank', 'Contas e cartões');
  if(!S.contas.length && !S.meios.length) c.appendChild(vazio('Cadastre contas e cartões no app.'));
  S.contas.forEach(ct => {
    const l = el('div', 'linha');
    const b = el('div', 'bdg', iniciais(ct.nome)); b.style.background = corBanco(ct.nome);
    const nm = el('div', 'nm', ct.nome); nm.appendChild(el('small', '', TIPOS_CONTA[ct.tipo] || 'Conta'));
    const s = saldoConta(ct);
    const vl = el('div', 'vl ' + (s < 0 ? 'neg' : ''), m(s));
    l.append(b, nm, vl);
    c.appendChild(l);
  });
  S.meios.filter(configurado).forEach(mp => {
    const inf = infoCartao(mp);
    const l = el('div', 'linha');
    const b = el('div', 'bdg', iniciais(mp.nome)); b.style.background = corBanco(mp.nome);
    const nm = el('div', 'nm', mp.nome);
    nm.appendChild(el('small', '', 'Fatura de ' + nomeMes(inf.atual + '-01', 'long') + (inf.paga ? ' · paga' : ' · vence ' + ddmm(inf.datas.vence))));
    if(inf.lim){
      const p = inf.usado / inf.lim;
      const br = el('div', 'barra'), bi = el('i');
      bi.style.width = Math.min(p * 100, 100) + '%';
      bi.style.background = p >= 1 ? 'var(--err)' : p >= .8 ? 'var(--warn)' : 'var(--ok)';
      br.appendChild(bi); nm.appendChild(br);
    }
    const vl = el('div', 'vl', m(inf.total));
    if(inf.lim) vl.appendChild(el('small', '', 'limite usado ' + (S.oculto ? '••' : pct(inf.usado / inf.lim))));
    l.append(b, nm, vl);
    c.appendChild(l);
  });
  return c;
}

/* Receitas x despesas por mês (12 meses até o fim do período) */
function cardResultadoMensal(){
  const fimK = S.fim.slice(0, 7);
  const meses = [];
  for(let k = 11; k >= 0; k--) meses.push(addMeses(fimK + '-01', -k).slice(0, 7));
  const rec = {}, des = {};
  S.entradas.forEach(x => { const k = x.data.slice(0, 7); rec[k] = (rec[k] || 0) + Number(x.valor); });
  S.gastos.forEach(x => { const k = x.data.slice(0, 7); des[k] = (des[k] || 0) + Number(x.valor); });
  const c = card('c7', 'chart-bar', 'Resultado mensal', 'Receitas e despesas dos 12 meses até ' + rotMes(fimK));
  const leg = el('div', 'leg');
  leg.innerHTML = '<span><i style="background:var(--rec)"></i>Receitas</span><span><i style="background:var(--des)"></i>Despesas</span>';
  c.appendChild(leg);
  const W = 640, H = 230, L = 44, R = 8, T = 10, B = 40;
  const maxY = Math.max(1, ...meses.map(k => Math.max(rec[k] || 0, des[k] || 0))) * 1.08;
  const Y = v => T + (1 - v / maxY) * (H - T - B);
  const slot = (W - L - R) / meses.length, bw = Math.min(16, slot / 3);
  let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Receitas e despesas por mês">';
  for(let k = 0; k <= 4; k++){
    const v = maxY / 4 * k;
    svg += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text x="' + (L - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + mk(v) + '</text>';
  }
  const barra = (x, v, cor) => {
    const y = Y(v), hh = Math.max(0, Y(0) - y);
    if(hh < 1) return '';
    const r = Math.min(4, hh, bw / 2);
    return '<path d="M' + x + ',' + Y(0) + 'V' + (y + r) + 'Q' + x + ',' + y + ' ' + (x + r) + ',' + y + 'H' + (x + bw - r) + 'Q' + (x + bw) + ',' + y + ' ' + (x + bw) + ',' + (y + r) + 'V' + Y(0) + 'Z" fill="' + cor + '"/>';
  };
  meses.forEach((k, i) => {
    const cx = L + slot * i + slot / 2;
    svg += barra(cx - bw - 1, rec[k] || 0, 'var(--rec)') + barra(cx + 1, des[k] || 0, 'var(--des)');
    const sd = (rec[k] || 0) - (des[k] || 0);
    svg += '<text x="' + cx + '" y="' + (H - 22) + '" text-anchor="middle">' + rotMes(k) + '</text>';
    svg += '<text x="' + cx + '" y="' + (H - 6) + '" text-anchor="middle" style="fill:' + (sd >= 0 ? 'var(--ok)' : 'var(--err)') + '">' + (sd >= 0 ? '+' : '−') + mk(Math.abs(sd)) + '</text>';
    svg += '<rect data-k="' + k + '" x="' + (L + slot * i) + '" y="0" width="' + slot + '" height="' + H + '" fill="transparent"/>';
  });
  svg += '</svg>';
  const wrap = el('div');
  wrap.innerHTML = svg;
  wrap.querySelectorAll('rect[data-k]').forEach(r => {
    const k = r.dataset.k;
    r.addEventListener('mousemove', ev => mostrarDica(ev, '<b>' + nomeMes(k + '-01', 'long') + ' ' + k.slice(0, 4) + '</b>Receitas: ' + m(rec[k] || 0) + '<br>Despesas: ' + m(des[k] || 0) + '<br>Resultado: ' + m((rec[k] || 0) - (des[k] || 0))));
    r.addEventListener('mouseleave', esconderDica);
  });
  c.appendChild(wrap);
  return c;
}

/* Fluxo do mês passado */
function cardMesPassado(){
  const M = addMeses(iniMes(hoje()), -1).slice(0, 7);
  const g = S.gastos.filter(x => x.data.slice(0, 7) === M), e = S.entradas.filter(x => x.data.slice(0, 7) === M);
  const rec = soma(e), des = soma(g);
  const c = card('c5', 'arrows-right-left', 'Fluxo do mês passado', nomeMes(M + '-01', 'long') + ' de ' + M.slice(0, 4));
  if(!g.length && !e.length){ c.appendChild(vazio('Nada lançado no mês passado.')); return c; }
  [['Entrou', rec, 'pos'], ['Saiu', des, 'neg'], ['Sobrou', rec - des, rec - des >= 0 ? 'pos' : 'neg']].forEach(([r, v, cl]) => {
    const l = el('div', 'linha');
    l.append(el('div', 'nm', r), el('div', 'vl ' + cl, m(v)));
    c.appendChild(l);
  });
  const porCat = {};
  g.forEach(x => porCat[x.categoria] = (porCat[x.categoria] || 0) + Number(x.valor));
  const top = Object.entries(porCat).sort((a, b) => b[1] - a[1]).slice(0, 4);
  c.appendChild(el('div', 'sub', 'Para onde foi')).style.marginTop = '14px';
  top.forEach(([cat, v]) => {
    const l = el('div', 'linha');
    const nm = el('div', 'nm');
    const ct = el('span', 'cat'); const bol = el('i'); bol.style.background = corCat(cat); ct.append(bol, document.createTextNode(cat));
    nm.appendChild(ct);
    const br = el('div', 'barra'), bi = el('i'); bi.style.width = (v / des * 100) + '%'; bi.style.background = corCat(cat); br.appendChild(bi); nm.appendChild(br);
    const vl = el('div', 'vl', m(v)); vl.appendChild(el('small', '', pct(v / des)));
    l.append(nm, vl);
    c.appendChild(l);
  });
  return c;
}

/* Distribuição de gastos: retângulos proporcionais ao valor (squarified treemap) */
function cardMapa(gP){
  const c = card('c12', 'layout-grid', 'Distribuição de gastos', 'Por categoria, no período escolhido');
  const porCat = {};
  gP.forEach(x => porCat[x.categoria] = (porCat[x.categoria] || 0) + Number(x.valor));
  const itens = Object.entries(porCat).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([nome, v]) => ({nome, v}));
  const total = itens.reduce((s, x) => s + x.v, 0);
  if(!itens.length){ c.appendChild(vazio('Sem gastos no período.')); return c; }
  const box = el('div', 'mapa');
  c.appendChild(box);
  requestAnimationFrame(() => {
    const W = box.clientWidth, H = box.clientHeight;
    squarify(itens.map(x => ({...x, a: x.v / total * W * H})), {x: 0, y: 0, w: W, h: H}).forEach(r => {
      const d = el('div');
      Object.assign(d.style, {left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px', background: corCat(r.nome)});
      if(r.w > 70 && r.h > 34){
        d.textContent = r.nome;
        d.appendChild(el('small', '', pct(r.v / total) + (r.h > 54 ? ' · ' + m(r.v) : '')));
      }
      d.addEventListener('mousemove', ev => mostrarDica(ev, '<b>' + esc(r.nome) + '</b>' + m(r.v) + ' · ' + pct(r.v / total)));
      d.addEventListener('mouseleave', esconderDica);
      box.appendChild(d);
    });
  });
  return c;
}
function squarify(itens, ret){
  const out = [];
  let fila = [], resto = itens.slice(), r = {...ret};
  const pior = (fila, lado) => {
    const s = fila.reduce((t, x) => t + x.a, 0);
    const mx = Math.max(...fila.map(x => x.a)), mn = Math.min(...fila.map(x => x.a));
    return Math.max(lado * lado * mx / (s * s), s * s / (lado * lado * mn));
  };
  const assentar = () => {
    const s = fila.reduce((t, x) => t + x.a, 0);
    if(r.w >= r.h){
      const w = s / r.h; let y = r.y;
      fila.forEach(x => { const h = x.a / w; out.push({...x, x: r.x, y, w, h}); y += h; });
      r = {x: r.x + w, y: r.y, w: r.w - w, h: r.h};
    } else {
      const h = s / r.w; let x0 = r.x;
      fila.forEach(x => { const w = x.a / h; out.push({...x, x: x0, y: r.y, w, h}); x0 += w; });
      r = {x: r.x, y: r.y + h, w: r.w, h: r.h - h};
    }
    fila = [];
  };
  while(resto.length){
    const lado = Math.min(r.w, r.h), prox = resto[0];
    if(!fila.length || pior(fila.concat(prox), lado) <= pior(fila, lado)){ fila.push(prox); resto.shift(); }
    else assentar();
  }
  if(fila.length) assentar();
  return out;
}

/* ===== Movimentações ===== */
const F = {q: '', tipo: 'todos', cat: '', meio: '', ord: 'data', dir: -1};
function telaMovs(box){
  const c = el('div', 'card');
  box.appendChild(c);
  const fl = el('div', 'filtros');
  const q = el('input'); q.type = 'search'; q.placeholder = 'Buscar descrição, categoria, conta…'; q.value = F.q;
  const tp = el('select'); [['todos', 'Gastos e entradas'], ['g', 'Só gastos'], ['e', 'Só entradas']].forEach(([v, t]) => { const o = el('option', '', t); o.value = v; tp.appendChild(o); }); tp.value = F.tipo;
  const ct = el('select'); ct.appendChild(Object.assign(el('option', '', 'Todas as categorias'), {value: ''}));
  const mp = el('select'); mp.appendChild(Object.assign(el('option', '', 'Todas as contas e cartões'), {value: ''}));
  const gP = S.gastos.filter(noPeriodo), eP = S.entradas.filter(noPeriodo);
  [...new Set(gP.map(x => x.categoria).concat(eP.map(x => x.categoria)).filter(Boolean))].sort().forEach(v => ct.appendChild(Object.assign(el('option', '', v), {value: v})));
  [...new Set(gP.map(x => x.meio_pagamento).concat(eP.map(x => x.conta)).filter(Boolean))].sort().forEach(v => mp.appendChild(Object.assign(el('option', '', v), {value: v})));
  ct.value = F.cat; mp.value = F.meio;
  const novaE = el('button', 'btn sec', '+ Entrada');
  novaE.onclick = () => window.abrirNovaEntrada && abrirNovaEntrada(carregar);
  fl.append(q, tp, ct, mp, novaE);
  c.appendChild(fl);
  const tb = el('div');
  c.appendChild(tb);
  const tot = el('div', 'tot');
  c.appendChild(tot);

  const linhas = gP.map(x => ({id: x.id, e: false, data: x.data, desc: x.descricao || x.categoria, cat: x.categoria, meio: x.meio_pagamento,
      det: x.parcelas > 1 ? x.parcela_numero + '/' + x.parcelas : (x.tipo === 'fixo' ? 'fixo' : ''), valor: -Number(x.valor)}))
    .concat(eP.map(x => ({id: x.id, e: true, data: x.data, desc: x.descricao || x.categoria, cat: x.categoria, meio: x.conta || '', det: '', valor: Number(x.valor)})));

  const render = () => {
    const t = sem(F.q.toLowerCase());
    let v = linhas.filter(x => (F.tipo === 'todos' || (F.tipo === 'e') === x.e)
      && (!F.cat || x.cat === F.cat) && (!F.meio || x.meio === F.meio)
      && (!t || sem((x.desc + ' ' + x.cat + ' ' + x.meio).toLowerCase()).includes(t)));
    v.sort((a, b) => {
      const A = a[F.ord], B = b[F.ord];
      return (A < B ? -1 : A > B ? 1 : 0) * F.dir || (b.id - a.id);
    });
    tb.innerHTML = '';
    if(!v.length){ tb.appendChild(vazio('Nenhuma movimentação com esses filtros.')); tot.innerHTML = ''; return; }
    const tab = el('table');
    const cols = [['data', 'Data'], ['desc', 'Descrição'], ['cat', 'Categoria'], ['meio', 'Conta / cartão'], ['valor', 'Valor', 'n']];
    const thr = el('tr');
    cols.forEach(([k, t, cl]) => {
      const th = el('th', cl || '', t + (F.ord === k ? (F.dir > 0 ? ' ↑' : ' ↓') : ''));
      th.onclick = () => { if(F.ord === k) F.dir = -F.dir; else { F.ord = k; F.dir = k === 'data' || k === 'valor' ? -1 : 1; } render(); };
      thr.appendChild(th);
    });
    const th = el('thead'); th.appendChild(thr); tab.appendChild(th);
    const body = el('tbody');
    v.slice(0, 1000).forEach(x => {
      const tr = el('tr');
      tr.title = 'Clique para editar';
      tr.onclick = () => x.e ? abrirEdicaoEntrada(x.id, carregar) : abrirEdicao(x.id, carregar);
      const cat = el('span', 'cat'); const b = el('i'); b.style.background = x.e ? 'var(--rec)' : corCat(x.cat); cat.append(b, document.createTextNode(x.cat || '—'));
      const dsc = el('td', '', x.desc); if(x.det) dsc.appendChild(el('span', 'mut', '  ' + x.det));
      const tdc = el('td'); tdc.appendChild(cat);
      tr.append(el('td', '', ddmm(x.data) + '/' + x.data.slice(2, 4)), dsc, tdc, el('td', 'mut', x.meio), el('td', 'n ' + (x.e ? 'pos' : ''), (x.e ? '+ ' : '− ') + m(Math.abs(x.valor))));
      body.appendChild(tr);
    });
    tab.appendChild(body);
    tb.appendChild(tab);
    if(v.length > 1000) tb.appendChild(vazio('Mostrando as 1.000 primeiras de ' + v.length + '. Use os filtros para refinar.'));
    const ent = v.filter(x => x.e).reduce((s, x) => s + x.valor, 0), sai = -v.filter(x => !x.e).reduce((s, x) => s + x.valor, 0);
    tot.innerHTML = '<span>' + v.length + ' movimentação(ões)</span><span>Entradas: <b class="pos">' + esc(m(ent)) + '</b></span><span>Saídas: <b class="neg">' + esc(m(sai)) + '</b></span><span>Saldo: <b>' + esc(m(ent - sai)) + '</b></span>';
  };
  q.oninput = () => { F.q = q.value; render(); };
  tp.onchange = () => { F.tipo = tp.value; render(); };
  ct.onchange = () => { F.cat = ct.value; render(); };
  mp.onchange = () => { F.meio = mp.value; render(); };
  render();
}

/* ===== Orçamentos (mês do fim do período) ===== */
function telaOrc(box){
  const M = S.fim.slice(0, 7);
  const g = S.gastos.filter(x => x.data.slice(0, 7) === M);
  const tot = soma(g);
  const c = card('c12', 'chart-donut', 'Orçamento de ' + nomeMes(M + '-01', 'long') + ' de ' + M.slice(0, 4), 'Para mudar os limites, use a tela Planejamento do app.');
  box.appendChild(c);
  if(S.limite){
    const p = tot / S.limite;
    const l = el('div', 'linha');
    const nm = el('div', 'nm', 'Geral');
    nm.appendChild(el('small', '', tot <= S.limite ? 'Restam ' + m(S.limite - tot) : 'Estourou em ' + m(tot - S.limite)));
    const br = el('div', 'barra'), bi = el('i'); bi.style.width = Math.min(p * 100, 100) + '%'; bi.style.background = p > 1 ? 'var(--err)' : p >= .8 ? 'var(--warn)' : 'var(--ok)'; br.appendChild(bi); nm.appendChild(br);
    const vl = el('div', 'vl', m(tot)); vl.appendChild(el('small', '', 'de ' + m(S.limite) + ' · ' + pct(p)));
    l.append(nm, vl);
    c.appendChild(l);
  } else c.appendChild(vazio('Sem orçamento mensal definido.'));
  const porCat = {};
  g.forEach(x => porCat[x.categoria] = (porCat[x.categoria] || 0) + Number(x.valor));
  const cats = [...new Set(CATEGORIAS.concat(Object.keys(porCat)))].map(cat => ({cat, gasto: porCat[cat] || 0, lim: S.limitesCat[cat] || 0}))
    .filter(x => x.gasto || x.lim)
    .sort((a, b) => ((b.lim > 0) - (a.lim > 0)) || (a.lim ? b.gasto / b.lim - a.gasto / a.lim : b.gasto - a.gasto));
  const c2 = card('c12', 'list-details', 'Por categoria');
  box.appendChild(c2);
  if(!cats.length) c2.appendChild(vazio('Sem gastos neste mês.'));
  cats.forEach(({cat, gasto, lim}) => {
    const l = el('div', 'linha');
    const b = el('div', 'bdg'); b.style.background = corCat(cat); b.appendChild(el('i', 'ti ti-' + iconeCat(cat)));
    const nm = el('div', 'nm', cat);
    if(lim){
      const p = gasto / lim;
      nm.appendChild(el('small', '', gasto <= lim ? 'Restam ' + m(lim - gasto) : 'Estourou em ' + m(gasto - lim)));
      const br = el('div', 'barra'), bi = el('i'); bi.style.width = Math.min(p * 100, 100) + '%'; bi.style.background = p > 1 ? 'var(--err)' : p >= .8 ? 'var(--warn)' : 'var(--ok)'; br.appendChild(bi); nm.appendChild(br);
    } else nm.appendChild(el('small', '', 'sem limite'));
    const vl = el('div', 'vl', m(gasto)); if(lim) vl.appendChild(el('small', '', 'de ' + m(lim)));
    l.append(b, nm, vl);
    c2.appendChild(l);
  });
}

/* ===== Metas ===== */
function telaMetas(box){
  if(!S.metas.length){ const c = card('c12', 'target-arrow', 'Metas'); c.appendChild(vazio('Nenhuma meta ainda. Crie na tela Planejamento do app.')); box.appendChild(c); return; }
  S.metas.forEach(mt => {
    const alvo = Number(mt.valor_alvo) || 0, atual = Number(mt.valor_atual) || 0;
    const c = card('c4', 'target-arrow', mt.nome, mt.prazo ? 'até ' + nomeMes(mt.prazo, 'long') + ' de ' + mt.prazo.slice(0, 4) : 'sem prazo definido');
    const p = alvo ? atual / alvo : 0;
    const k = el('div', 'kpi');
    k.appendChild(el('b', '', m(atual)));
    k.appendChild(el('div', 'd', 'de ' + m(alvo) + ' · ' + pct(p)));
    c.appendChild(k);
    const br = el('div', 'barra'), bi = el('i'); bi.style.width = Math.min(p * 100, 100) + '%'; bi.style.background = p >= 1 ? 'var(--ok)' : 'var(--pri)'; br.appendChild(bi); c.appendChild(br);
    let txt = '';
    if(atual >= alvo) txt = 'Meta atingida.';
    else if(mt.prazo){
      const h = hoje();
      const n = (+mt.prazo.slice(0, 4) - +h.slice(0, 4)) * 12 + (+mt.prazo.slice(5, 7) - +h.slice(5, 7)) + 1;
      txt = n > 0 ? 'Para chegar lá: ' + m((alvo - atual) / n) + ' por mês, por ' + n + ' mês(es).' : 'Prazo vencido. Faltam ' + m(alvo - atual) + '.';
    } else txt = 'Faltam ' + m(alvo - atual) + '.';
    c.appendChild(el('div', 'sub', txt)).style.marginTop = '12px';
    box.appendChild(c);
  });
}

/* ===== Cartões ===== */
function telaCartoes(box){
  const cfg = S.meios.filter(configurado);
  if(!cfg.length){ const c = card('c12', 'credit-card', 'Meus cartões'); c.appendChild(vazio('Nenhum cartão com fechamento e vencimento configurados. Configure no app.')); box.appendChild(c); return; }
  cfg.forEach(mp => {
    const inf = infoCartao(mp);
    const c = card('c4', 'credit-card', mp.nome, 'Fecha dia ' + mp.dia_fechamento + ' · vence dia ' + mp.dia_vencimento);
    const k = el('div', 'kpi');
    k.appendChild(el('small', '', 'Fatura de ' + nomeMes(inf.atual + '-01', 'long') + (inf.paga ? ' (paga)' : ' · vence ' + ddmm(inf.datas.vence))));
    k.appendChild(el('b', '', m(inf.total)));
    c.appendChild(k);
    if(inf.lim){
      const p = inf.usado / inf.lim;
      const br = el('div', 'barra'), bi = el('i'); bi.style.width = Math.min(p * 100, 100) + '%'; bi.style.background = p >= 1 ? 'var(--err)' : p >= .8 ? 'var(--warn)' : 'var(--ok)'; br.appendChild(bi);
      br.style.marginTop = '12px'; c.appendChild(br);
      c.appendChild(el('div', 'sub', 'Limite: ' + m(inf.lim) + ' · usado ' + m(inf.usado) + ' · disponível ' + m(inf.lim - inf.usado))).style.marginTop = '6px';
    } else c.appendChild(el('div', 'sub', 'Limite não informado.')).style.marginTop = '8px';
    c.appendChild(el('div', 'sub', 'Próximas faturas')).style.marginTop = '12px';
    for(let i = 0; i < 6; i++){
      const M = addMeses(inf.atual + '-01', i).slice(0, 7);
      const l = el('div', 'linha');
      l.append(el('div', 'nm', nomeMes(M + '-01', 'long') + ' ' + M.slice(0, 4)), el('div', 'vl', m(inf.porMes[M] || 0)));
      c.appendChild(l);
    }
    box.appendChild(c);
  });
}

/* ---------- navegação, login e segurança ---------- */
function irPara(t){
  S.tela = t;
  document.querySelectorAll('#side .it[data-tela]').forEach(b => b.classList.toggle('on', b.dataset.tela === t));
  Object.keys(TITULOS).forEach(k => $('t-' + k).hidden = k !== t);
  $('titulo').textContent = TITULOS[t];
  history.replaceState(null, '', '#' + t);
  desenhar();
}
document.querySelectorAll('#side .it[data-tela]').forEach(b => b.onclick = () => irPara(b.dataset.tela));

function olho(){
  $('btnOlho').firstElementChild.className = 'ti ti-' + (S.oculto ? 'eye-off' : 'eye');
  $('btnOlho').title = S.oculto ? 'Mostrar valores' : 'Ocultar valores';
}
$('btnOlho').onclick = () => { S.oculto = !S.oculto; localStorage.setItem('painelOculto', S.oculto ? '1' : '0'); olho(); desenhar(); };
$('btnAtualizar').onclick = carregar;
$('preset').onchange = () => { if($('preset').value !== 'custom'){ aplicarPreset($('preset').value); carregar(); } };
['dIni', 'dFim'].forEach(id => $(id).onchange = () => {
  if(!$('dIni').value || !$('dFim').value || $('dIni').value > $('dFim').value) return;
  $('preset').value = 'custom';
  S.ini = $('dIni').value; S.fim = $('dFim').value;
  carregar();
});

/* Sai sozinho depois de 30 minutos sem uso (computador do hospital/consultório) */
const LIMITE_OCIOSO = 30 * 60 * 1000;
let ultimoUso = Date.now();
['mousemove', 'keydown', 'click', 'scroll'].forEach(ev => addEventListener(ev, () => ultimoUso = Date.now(), {passive: true}));
setInterval(async () => {
  if($('app').hidden || Date.now() - ultimoUso < LIMITE_OCIOSO) return;
  await db.auth.signOut({scope: 'local'});
  location.reload();
}, 60 * 1000);

$('btnSair').onclick = async () => { await db.auth.signOut({scope: 'local'}); location.reload(); };
$('fLogin').onsubmit = async ev => {
  ev.preventDefault();
  $('btnEntrar').disabled = true;
  $('erroLogin').textContent = '';
  const {error} = await db.auth.signInWithPassword({email: $('email').value.trim(), password: $('senha').value});
  $('btnEntrar').disabled = false;
  if(error){ $('erroLogin').textContent = 'E-mail ou senha incorretos.'; return; }
  iniciar();
};

async function iniciar(){
  const {data} = await db.auth.getSession();
  if(!data.session){ $('login').hidden = false; $('app').hidden = true; return; }
  S.uid = data.session.user.id;
  $('login').hidden = true; $('app').hidden = false;
  olho();
  aplicarPreset('mes');
  const t = location.hash.slice(1);
  if(TITULOS[t]) irPara(t);
  await carregar();
}
addEventListener('DOMContentLoaded', iniciar);
