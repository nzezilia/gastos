/* Investimentos, objetivos e simulador de aposentadoria no painel.
   Tabelas criadas por banco/investimentos.sql. */

const CLASSES = {
  renda_fixa: ['Renda fixa', '#338ced'], acoes: ['Ações', '#e76624'], fiis: ['FIIs', '#00a888'], etf: ['ETF', '#d28e05'],
  bdr: ['BDRs', '#e24d8b'], tesouro: ['Tesouro Direto', '#0aac23'], previdencia: ['Previdência', '#9887ef'], cripto: ['Cripto', '#eb6263'],
  outros: ['Outros', '#8a8a8a']
};
const nomeClasse = c => (CLASSES[c] || CLASSES.outros)[0];
const corClasse = c => (CLASSES[c] || CLASSES.outros)[1];
const TIPOS_OBJ = {
  reserva: ['Reserva de emergência', 'shield-check'], casa: ['Casa', 'home'], carro: ['Carro', 'car'], viagem: ['Viagem', 'plane'],
  casamento: ['Casamento', 'heart'], estudos: ['Estudos', 'school'], aposentadoria: ['Aposentadoria', 'beach'], outro: ['Personalizado', 'target-arrow']
};

S.inv = []; S.invSaldos = []; S.semInvest = false;

window.carregarInvest = async function(){
  const [a, b] = await Promise.all([
    db.from('investimentos').select('*').order('nome'),
    db.from('investimentos_saldos').select('id,investimento_id,data,valor,aporte').order('data').limit(20000)
  ]);
  S.semInvest = !!(a.error || b.error);
  S.inv = a.error ? [] : a.data;
  S.invSaldos = b.error ? [] : b.data.map(x => ({...x, valor: Number(x.valor), aporte: Number(x.aporte)}));
};

/* ---------- cálculos ---------- */
const saldosDe = id => S.invSaldos.filter(s => s.investimento_id === id);
function ultimo(id, ate){
  let u = null;
  S.invSaldos.forEach(s => { if(s.investimento_id === id && (!ate || s.data <= ate)) u = s; });
  return u;
}
const valorAtual = inv => { const u = ultimo(inv.id); return u ? u.valor : 0; };
const aplicado = inv => saldosDe(inv.id).reduce((t, s) => t + s.aporte, 0);
const ativos = () => S.inv.filter(i => i.ativo);

/* Valor total e aportes por mês (fim do mês), últimos n meses */
function serieMensal(n){
  const meses = [];
  for(let k = n - 1; k >= 0; k--) meses.push(addMeses(iniMes(hoje()), -k).slice(0, 7));
  return meses.map(M => {
    const fim = fimMes(M + '-01');
    let total = 0, aportes = 0;
    S.inv.forEach(i => { const u = ultimo(i.id, fim); if(u) total += u.valor; });
    S.invSaldos.forEach(s => { if(s.data <= fim) aportes += s.aporte; });
    return {M, total, aportes};
  });
}
/* Rendimento de cada mês = valor no fim − valor no fim do mês anterior − aportes do mês */
function rendimentosMensais(){
  const out = {};
  if(!S.invSaldos.length) return out;
  const prim = S.invSaldos[0].data.slice(0, 7);
  let M = prim;
  const hj = hoje().slice(0, 7);
  while(M <= hj){
    const fim = fimMes(M + '-01'), fimAnt = fimMes(addMeses(M + '-01', -1));
    let vFim = 0, vAnt = 0, ap = 0;
    S.inv.forEach(i => { const a = ultimo(i.id, fim), b = ultimo(i.id, fimAnt); if(a) vFim += a.valor; if(b) vAnt += b.valor; });
    S.invSaldos.forEach(s => { if(s.data.slice(0, 7) === M) ap += s.aporte; });
    const base = vAnt + Math.max(ap, 0);
    out[M] = {r: vFim - vAnt - ap, p: base > 0 ? (vFim - vAnt - ap) / base : 0};
    M = addMeses(M + '-01', 1).slice(0, 7);
  }
  return out;
}

/* ===== Tela Investimentos ===== */
window.telaInvest = function(box){
  if(S.semInvest){ box.appendChild(avisoSQL('Investimentos')); return; }
  const at = ativos();
  const total = at.reduce((t, i) => t + valorAtual(i), 0);
  const rend = rendimentosMensais();
  const mAtual = hoje().slice(0, 7);
  const r12 = Object.entries(rend).filter(([k]) => k > addMeses(mAtual + '-01', -12).slice(0, 7)).reduce((t, [, v]) => t + v.r, 0);
  const prox = at.filter(i => i.vencimento && i.vencimento >= hoje()).sort((a, b) => a.vencimento < b.vencimento ? -1 : 1)[0];
  const desat = at.filter(i => { const u = ultimo(i.id); return !u || u.data < addMeses(hoje(), -2); }).length;

  box.appendChild(kpi('Patrimônio investido', m(total), at.length + ' aplicação(ões) ativa(s)'));
  box.appendChild(kpi('Rendimento no mês', m(rend[mAtual] ? rend[mAtual].r : 0), rend[mAtual] ? pct2(rend[mAtual].p) + ' no mês' : 'atualize os valores do mês', rend[mAtual] && rend[mAtual].r < 0 ? 'neg' : 'pos'));
  box.appendChild(kpi('Rendimento em 12 meses', m(r12), 'soma dos rendimentos mensais', r12 < 0 ? 'neg' : 'pos'));
  box.appendChild(kpi('Próximo vencimento', prox ? ddmm(prox.vencimento) + '/' + prox.vencimento.slice(2, 4) : '—', prox ? prox.nome + ' · ' + m(valorAtual(prox)) : 'nenhum vencimento cadastrado'));

  /* ações */
  const barra = el('div', 'card c12');
  barra.style.cssText = 'display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:12px 18px';
  const t = el('div', 'mut', desat ? desat + ' aplicação(ões) sem valor atualizado há mais de 2 meses.' : 'Dica: uma vez por mês, clique em "Atualizar valores" e copie os saldos do app do banco.');
  t.style.flex = '1';
  const b1 = el('button', 'btn sec', 'Atualizar valores'); b1.onclick = atualizarTodos;
  const b2 = el('button', 'btn', '+ Nova aplicação'); b2.onclick = () => abrirAplicacao();
  barra.append(t, b1, b2);
  box.appendChild(barra);

  if(!S.inv.length){
    const c = card('c12', 'trending-up', 'Investimentos');
    c.appendChild(vazio('Nenhuma aplicação ainda. Clique em "+ Nova aplicação" para começar.'));
    box.appendChild(c);
    return;
  }
  box.appendChild(cardClasses(at, total));
  box.appendChild(cardEvolucao());
  box.appendChild(cardMapaRend(rend));
  box.appendChild(cardVencimentos(at));
  box.appendChild(cardAplicacoes());
};
const pct2 = v => (v * 100).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + '%';
function avisoSQL(nome){
  const c = card('c12', 'database', nome);
  c.appendChild(vazio('As tabelas de investimentos ainda não existem. Rode o arquivo banco/investimentos.sql no SQL Editor do Supabase e atualize esta página.'));
  return c;
}

function cardClasses(at, total){
  const c = card('c5', 'chart-pie', 'Patrimônio por classe');
  const por = {};
  at.forEach(i => por[i.classe] = (por[i.classe] || 0) + valorAtual(i));
  const ord = Object.keys(CLASSES).filter(k => por[k] > 0);
  if(!total){ c.appendChild(vazio('Sem valores informados.')); return c; }
  const bar = el('div');
  bar.style.cssText = 'display:flex;gap:2px;height:14px;border-radius:7px;overflow:hidden;margin:6px 0 12px';
  ord.forEach(k => {
    const s = el('div'); s.style.cssText = 'background:' + corClasse(k) + ';width:' + (por[k] / total * 100) + '%';
    s.addEventListener('mousemove', ev => mostrarDica(ev, '<b>' + nomeClasse(k) + '</b>' + m(por[k]) + ' · ' + pct(por[k] / total)));
    s.addEventListener('mouseleave', esconderDica);
    bar.appendChild(s);
  });
  c.appendChild(bar);
  ord.sort((a, b) => por[b] - por[a]).forEach(k => {
    const l = el('div', 'linha');
    const nm = el('div', 'nm'); const ct = el('span', 'cat'); const bo = el('i'); bo.style.background = corClasse(k);
    ct.append(bo, document.createTextNode(nomeClasse(k))); nm.appendChild(ct);
    nm.appendChild(el('small', '', at.filter(i => i.classe === k).length + ' aplicação(ões)'));
    const vl = el('div', 'vl', m(por[k])); vl.appendChild(el('small', '', pct(por[k] / total)));
    l.append(nm, vl);
    c.appendChild(l);
  });
  return c;
}

function cardEvolucao(){
  const c = card('c7', 'chart-line', 'Evolução do patrimônio', 'Valor no fim de cada mês e quanto disso foi dinheiro que você colocou');
  const s = serieMensal(24).filter((x, i, a) => x.total > 0 || a.slice(0, i).some(y => y.total > 0));
  if(s.length < 2){ c.appendChild(vazio('Atualize os valores por pelo menos 2 meses para ver a evolução.')); return c; }
  const leg = el('div', 'leg');
  leg.innerHTML = '<span><i class="ln" style="background:var(--pri)"></i>Patrimônio</span><span><i class="tr"></i>Total aplicado</span>';
  c.appendChild(leg);
  const W = 640, H = 220, L = 48, R = 10, T = 10, B = 24, n = s.length;
  const maxY = Math.max(...s.map(x => Math.max(x.total, x.aportes)), 1) * 1.08;
  const X = i => L + i / (n - 1) * (W - L - R), Y = v => T + (1 - v / maxY) * (H - T - B);
  let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%">';
  for(let k = 0; k <= 4; k++){ const v = maxY / 4 * k; svg += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text x="' + (L - 6) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + mk(v) + '</text>'; }
  const passo = Math.ceil(n / 8);
  s.forEach((x, i) => { if(i % passo === 0 || i === n - 1) svg += '<text x="' + X(i) + '" y="' + (H - 6) + '" text-anchor="' + (i === n - 1 ? 'end' : i === 0 ? 'start' : 'middle') + '">' + rotMes(x.M) + '</text>'; });
  const path = k => s.map((x, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(x[k]).toFixed(1)).join('');
  svg += '<path d="' + path('total') + 'L' + X(n - 1) + ',' + Y(0) + 'L' + X(0) + ',' + Y(0) + 'Z" fill="var(--pri)" opacity=".12"/>';
  svg += '<path d="' + path('aportes') + '" fill="none" stroke="var(--med)" stroke-width="2" stroke-dasharray="6 5"/>';
  svg += '<path d="' + path('total') + '" fill="none" stroke="var(--pri)" stroke-width="2.5" stroke-linejoin="round"/>';
  svg += '<line class="cur" y1="' + T + '" y2="' + (H - B) + '" stroke="var(--mut)" opacity="0"/><rect class="hit" x="' + L + '" y="0" width="' + (W - L - R) + '" height="' + H + '" fill="transparent"/></svg>';
  const w = el('div'); w.innerHTML = svg; c.appendChild(w);
  const sv = w.querySelector('svg'), cur = w.querySelector('.cur');
  w.querySelector('.hit').addEventListener('mousemove', ev => {
    const r = sv.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * W;
    const i = Math.max(0, Math.min(n - 1, Math.round((x - L) / (W - L - R) * (n - 1))));
    cur.setAttribute('x1', X(i)); cur.setAttribute('x2', X(i)); cur.setAttribute('opacity', '1');
    mostrarDica(ev, '<b>' + nomeMes(s[i].M + '-01', 'long') + ' ' + s[i].M.slice(0, 4) + '</b>Patrimônio: ' + m(s[i].total) + '<br>Total aplicado: ' + m(s[i].aportes) + '<br>Ganho acumulado: ' + m(s[i].total - s[i].aportes));
  });
  w.querySelector('.hit').addEventListener('mouseleave', () => { cur.setAttribute('opacity', '0'); esconderDica(); });
  return c;
}

/* Mapa de rendimentos: um quadrado por mês, mais escuro = rendeu mais */
function cardMapaRend(rend){
  const c = card('c6', 'grid-dots', 'Mapa de rendimentos', 'Rendimento de cada mês em % (descontando o que você aplicou ou resgatou)');
  const ks = Object.keys(rend);
  if(!ks.length){ c.appendChild(vazio('Sem dados ainda.')); return c; }
  const anos = [...new Set(ks.map(k => k.slice(0, 4)))].slice(-4);
  const maxP = Math.max(...ks.map(k => Math.abs(rend[k].p)), 0.001);
  const g = el('div');
  g.style.cssText = 'display:grid;grid-template-columns:40px repeat(12,1fr);gap:3px;font-size:11px;color:var(--mut)';
  g.appendChild(el('div'));
  MESES.forEach(mm => { const d = el('div', '', mm); d.style.textAlign = 'center'; g.appendChild(d); });
  anos.forEach(a => {
    g.appendChild(el('div', '', a));
    for(let i = 1; i <= 12; i++){
      const k = a + '-' + String(i).padStart(2, '0');
      const d = el('div');
      d.style.cssText = 'height:28px;border-radius:5px;background:var(--card)';
      if(rend[k]){
        const f = Math.min(1, Math.abs(rend[k].p) / maxP);
        d.style.background = 'color-mix(in srgb,' + (rend[k].p < 0 ? 'var(--err)' : 'var(--pri)') + ' ' + Math.round(15 + f * 85) + '%, transparent)';
        d.addEventListener('mousemove', ev => mostrarDica(ev, '<b>' + nomeMes(k + '-01', 'long') + ' ' + a + '</b>' + m(rend[k].r) + ' · ' + pct2(rend[k].p)));
        d.addEventListener('mouseleave', esconderDica);
      }
      g.appendChild(d);
    }
  });
  c.appendChild(g);
  const leg = el('div', 'leg'); leg.style.marginTop = '10px';
  leg.innerHTML = '<span><i style="background:color-mix(in srgb,var(--pri) 20%,transparent)"></i>rendeu pouco</span><span><i style="background:var(--pri)"></i>rendeu mais</span><span><i style="background:var(--err)"></i>perdeu</span>';
  c.appendChild(leg);
  return c;
}

/* Varal de vencimentos: aplicações com data de vencimento, por mês */
function cardVencimentos(at){
  const c = card('c6', 'calendar-due', 'Varal de vencimentos', 'Aplicações com vencimento nos próximos 3 anos');
  const lim = addMeses(hoje(), 36);
  const vs = at.filter(i => i.vencimento && i.vencimento >= hoje() && i.vencimento <= lim).sort((a, b) => a.vencimento < b.vencimento ? -1 : 1);
  if(!vs.length){ c.appendChild(vazio('Nenhum vencimento cadastrado.')); return c; }
  const grupos = {};
  vs.forEach(i => (grupos[i.vencimento.slice(0, 7)] = grupos[i.vencimento.slice(0, 7)] || []).push(i));
  const tl = el('div');
  tl.style.cssText = 'border-left:2px solid var(--bd);margin-left:6px;padding-left:16px';
  Object.entries(grupos).forEach(([M, is]) => {
    const h = el('div');
    h.style.cssText = 'position:relative;font-weight:700;margin-top:12px';
    h.textContent = nomeMes(M + '-01', 'short') + '/' + M.slice(0, 4) + ' · ' + m(is.reduce((t, i) => t + valorAtual(i), 0));
    const dot = el('i'); dot.style.cssText = 'position:absolute;left:-23px;top:4px;width:12px;height:12px;border-radius:50%;background:var(--pri);border:2px solid var(--bg)';
    h.appendChild(dot);
    tl.appendChild(h);
    is.forEach(i => {
      const l = el('div', 'linha'); l.style.padding = '6px 0';
      const nm = el('div', 'nm', i.nome); nm.appendChild(el('small', '', ddmm(i.vencimento) + ' · ' + [i.instituicao, i.taxa].filter(Boolean).join(' · ')));
      l.append(nm, el('div', 'vl', m(valorAtual(i))));
      tl.appendChild(l);
    });
  });
  c.appendChild(tl);
  return c;
}

function cardAplicacoes(){
  const c = card('c12', 'list-details', 'Minhas aplicações', 'Clique numa linha para editar');
  const tab = el('table');
  tab.innerHTML = '<thead><tr><th>Aplicação</th><th>Classe</th><th>Taxa</th><th>Vencimento</th><th class="n">Aplicado</th><th class="n">Valor atual</th><th class="n">Ganho</th><th>Atualizado</th><th></th></tr></thead>';
  const tb = el('tbody');
  S.inv.slice().sort((a, b) => (b.ativo - a.ativo) || valorAtual(b) - valorAtual(a)).forEach(i => {
    const tr = el('tr');
    if(!i.ativo) tr.style.opacity = '.5';
    tr.onclick = () => abrirAplicacao(i);
    const ap = aplicado(i), va = valorAtual(i), u = ultimo(i.id);
    const nm = el('td', '', i.nome); nm.appendChild(el('small', 'mut', ' ' + [i.tipo, i.instituicao].filter(Boolean).join(' · ') + (i.ativo ? '' : ' · resgatada')));
    const cl = el('td'); const ct = el('span', 'cat'); const bo = el('i'); bo.style.background = corClasse(i.classe); ct.append(bo, document.createTextNode(nomeClasse(i.classe))); cl.appendChild(ct);
    const g = va - ap;
    const tdB = el('td', 'n');
    if(i.ativo){ const b = el('button', 'btn mini sec', 'Atualizar'); b.onclick = ev => { ev.stopPropagation(); atualizarUm(i); }; tdB.appendChild(b); }
    tr.append(nm, cl, el('td', 'mut', i.taxa || '—'), el('td', 'mut', i.vencimento ? ddmm(i.vencimento) + '/' + i.vencimento.slice(2, 4) : '—'),
      el('td', 'n', m(ap)), el('td', 'n', m(va)), el('td', 'n ' + (g < 0 ? 'neg' : 'pos'), m(g) + (ap > 0 ? ' (' + pct2(g / ap) + ')' : '')),
      el('td', 'mut', u ? ddmm(u.data) + '/' + u.data.slice(2, 4) : '—'), tdB);
    tb.appendChild(tr);
  });
  tab.appendChild(tb);
  c.appendChild(tab);
  return c;
}

/* ---------- janelas de investimentos ---------- */
function selectDe(opcoes, val){
  const s = el('select');
  Object.entries(opcoes).forEach(([k, v]) => s.appendChild(Object.assign(el('option', '', Array.isArray(v) ? v[0] : v), {value: k})));
  if(val) s.value = val;
  return s;
}
async function depois(msg){ toast(msg); await carregarInvest(); desenhar(); }

function abrirAplicacao(i){
  const {ov, j} = janela(i ? 'Editar aplicação' : 'Nova aplicação');
  const f = el('div', 'form'); j.appendChild(f);
  const nome = campo(f, 'Nome', inp('text', i ? i.nome : '', {placeholder: 'Ex.: LCI Inter 2027'}), true);
  const classe = campo(f, 'Classe', selectDe(CLASSES, i ? i.classe : 'renda_fixa'));
  const tipo = campo(f, 'Tipo (opcional)', inp('text', i ? i.tipo || '' : '', {placeholder: 'CDB, LCI, PETR4…'}));
  const inst = campo(f, 'Instituição', inp('text', i ? i.instituicao || '' : '', {placeholder: 'Inter, XP, BTG…'}));
  const taxa = campo(f, 'Taxa (opcional)', inp('text', i ? i.taxa || '' : '', {placeholder: '110% CDI, IPCA + 6%'}));
  const venc = campo(f, 'Vencimento (se tiver)', inp('date', i ? i.vencimento || '' : ''));
  const isento = inp('checkbox'); isento.checked = i ? i.isento_ir : false;
  campo(f, 'Isento de IR (LCI, LCA, CRI, CRA…)', isento);
  let data, valor, ativo;
  if(!i){
    data = campo(f, 'Data da aplicação', inp('date', hoje()));
    valor = campo(f, 'Valor aplicado (R$)', inp('text', '', {inputMode: 'decimal', placeholder: '0,00'}));
  } else {
    ativo = inp('checkbox'); ativo.checked = !i.ativo;
    campo(f, 'Já resgatei (sai do patrimônio)', ativo);
  }
  const ac = el('div', 'acoes');
  if(i){
    const del = el('button', 'btn perigo', 'Apagar');
    del.onclick = async () => {
      if(!confirm('Apagar "' + i.nome + '" e todo o histórico de valores?')) return;
      const r = await db.from('investimentos').delete().eq('id', i.id);
      if(r.error) return toast('Erro: ' + r.error.message, true);
      ov.remove(); depois('Aplicação apagada');
    };
    ac.appendChild(del);
  }
  const ok = el('button', 'btn', i ? 'Salvar' : 'Adicionar');
  ok.onclick = async () => {
    if(!nome.value.trim()) return toast('Informe o nome', true);
    const reg = {nome: nome.value.trim(), classe: classe.value, tipo: tipo.value.trim() || null, instituicao: inst.value.trim() || null,
      taxa: taxa.value.trim() || null, vencimento: venc.value || null, isento_ir: isento.checked};
    if(i) reg.ativo = !ativo.checked;
    let v = 0;
    if(!i){ v = num(valor.value); if(!(v > 0)) return toast('Informe o valor aplicado', true); }
    ok.disabled = true;
    if(i){
      const r = await db.from('investimentos').update(reg).eq('id', i.id);
      ok.disabled = false;
      if(r.error) return toast('Erro: ' + r.error.message, true);
      if(reg.ativo === false && valorAtual(i) > 0)
        await db.from('investimentos_saldos').upsert({investimento_id: i.id, data: hoje(), valor: 0, aporte: -valorAtual(i)}, {onConflict: 'investimento_id,data'});
    } else {
      const r = await db.from('investimentos').insert(reg).select('id').single();
      if(r.error){ ok.disabled = false; return toast('Erro: ' + r.error.message, true); }
      const s = await db.from('investimentos_saldos').insert({investimento_id: r.data.id, data: data.value || hoje(), valor: v, aporte: v});
      ok.disabled = false;
      if(s.error) return toast('Erro: ' + s.error.message, true);
    }
    ov.remove(); depois(i ? 'Aplicação salva' : 'Aplicação adicionada');
  };
  ac.appendChild(ok); j.appendChild(ac);
  nome.focus();
}

function atualizarUm(i){
  const {ov, j} = janela('Atualizar ' + i.nome);
  const u = ultimo(i.id);
  j.appendChild(el('div', 'sub', u ? 'Último valor: ' + brl(u.valor) + ' em ' + ddmm(u.data) + '/' + u.data.slice(0, 4) : ''));
  const f = el('div', 'form'); j.appendChild(f);
  const data = campo(f, 'Data', inp('date', hoje()));
  const valor = campo(f, 'Valor atual (R$)', inp('text', '', {inputMode: 'decimal', placeholder: u ? dinheiro(u.valor) : '0,00'}));
  const ap = campo(f, 'Aplicou (+) ou resgatou (−) desde a última vez (R$)', inp('text', '0', {inputMode: 'decimal'}), true);
  const ac = el('div', 'acoes');
  const ok = el('button', 'btn', 'Salvar');
  ok.onclick = async () => {
    const v = num(valor.value), a = numSinal(ap.value);
    if(!(v >= 0) || valor.value.trim() === '') return toast('Informe o valor atual', true);
    ok.disabled = true;
    const r = await db.from('investimentos_saldos').upsert({investimento_id: i.id, data: data.value || hoje(), valor: v, aporte: a}, {onConflict: 'investimento_id,data'});
    ok.disabled = false;
    if(r.error) return toast('Erro: ' + r.error.message, true);
    ov.remove(); depois('Valor atualizado');
  };
  ac.appendChild(ok); j.appendChild(ac);
  valor.focus();
}
const numSinal = s => { s = (s || '').trim(); const neg = /^[-−]/.test(s); const v = num(s.replace(/^[-−+]/, '')); return neg ? -v : v; };

/* Atualizar todos de uma vez (rotina mensal) */
function atualizarTodos(){
  const at = ativos();
  if(!at.length) return toast('Cadastre uma aplicação primeiro', true);
  const {ov, j} = janela('Atualizar valores');
  j.style.width = 'min(760px,96vw)';
  j.appendChild(el('div', 'sub', 'Preencha só o que mudou. Deixe em branco para manter o último valor.'));
  const f = el('div', 'form'); j.appendChild(f);
  const data = campo(f, 'Data dos valores', inp('date', hoje()));
  const tab = el('table');
  tab.innerHTML = '<thead><tr><th>Aplicação</th><th class="n">Último valor</th><th>Valor atual (R$)</th><th>Aplicou/resgatou (R$)</th></tr></thead>';
  const tb = el('tbody');
  const linhas = at.map(i => {
    const u = ultimo(i.id);
    const tr = el('tr'); tr.style.cursor = 'default';
    const v = inp('text', '', {inputMode: 'decimal', placeholder: u ? dinheiro(u.valor) : '0,00'}); v.style.width = '140px';
    const a = inp('text', '', {inputMode: 'decimal', placeholder: '0'}); a.style.width = '120px';
    const td1 = el('td'), td2 = el('td'); td1.appendChild(v); td2.appendChild(a);
    tr.append(el('td', '', i.nome), el('td', 'n mut', u ? brl(u.valor) : '—'), td1, td2);
    tb.appendChild(tr);
    return {i, v, a};
  });
  tab.appendChild(tb); j.appendChild(tab);
  const ac = el('div', 'acoes');
  const ok = el('button', 'btn', 'Salvar todos');
  ok.onclick = async () => {
    const regs = linhas.filter(l => l.v.value.trim() !== '').map(l => ({investimento_id: l.i.id, data: data.value || hoje(), valor: num(l.v.value), aporte: numSinal(l.a.value)}));
    if(!regs.length) return toast('Nenhum valor preenchido', true);
    ok.disabled = true;
    const r = await db.from('investimentos_saldos').upsert(regs, {onConflict: 'investimento_id,data'});
    ok.disabled = false;
    if(r.error) return toast('Erro: ' + r.error.message, true);
    ov.remove(); depois(regs.length + ' valor(es) atualizado(s)');
  };
  ac.appendChild(ok); j.appendChild(ac);
}

/* ===== Objetivos (substitui a tela simples de Metas) ===== */
function projetar(pv, pmt, taxaAno, n){
  const i = Math.pow(1 + (taxaAno || 0) / 100, 1 / 12) - 1;
  if(!i) return pv + pmt * n;
  return pv * Math.pow(1 + i, n) + pmt * (Math.pow(1 + i, n) - 1) / i;
}
function mesesAte(pv, pmt, taxaAno, alvo){
  if(pv >= alvo) return 0;
  for(let n = 1; n <= 1200; n++) if(projetar(pv, pmt, taxaAno, n) >= alvo) return n;
  return null;
}
function aporteNecessario(pv, taxaAno, n, alvo){
  if(n <= 0) return null;
  const i = Math.pow(1 + (taxaAno || 0) / 100, 1 / 12) - 1;
  const falta = alvo - pv * Math.pow(1 + i, n);
  if(falta <= 0) return 0;
  return i ? falta * i / (Math.pow(1 + i, n) - 1) : falta / n;
}
const mesesEntre = (de, ate) => (+ate.slice(0, 4) - +de.slice(0, 4)) * 12 + (+ate.slice(5, 7) - +de.slice(5, 7));
const textoMeses = n => n < 12 ? n + ' mês(es)' : Math.floor(n / 12) + ' ano(s)' + (n % 12 ? ' e ' + n % 12 + ' mês(es)' : '');

window.telaObjetivos = function(box){
  const barra = el('div', 'card c12');
  barra.style.cssText = 'display:flex;gap:10px;align-items:center;padding:12px 18px';
  const t = el('div', 'mut', 'Informe quanto você guarda por mês e quanto espera render. O painel calcula quando você chega lá.');
  t.style.flex = '1';
  const b = el('button', 'btn', '+ Novo objetivo'); b.onclick = () => abrirObjetivo();
  barra.append(t, b);
  box.appendChild(barra);
  if(!S.metas.length){ const c = card('c12', 'target-arrow', 'Objetivos'); c.appendChild(vazio('Nenhum objetivo ainda.')); box.appendChild(c); return; }
  S.metas.forEach(mt => {
    const tp = TIPOS_OBJ[mt.tipo] || TIPOS_OBJ.outro;
    const alvo = Number(mt.valor_alvo) || 0, atual = Number(mt.valor_atual) || 0;
    const pmt = Number(mt.aporte_mensal) || 0, tx = Number(mt.rentabilidade_anual) || 0;
    const c = card('c4', tp[1], mt.nome, tp[0] + (mt.prazo ? ' · até ' + nomeMes(mt.prazo, 'short') + '/' + mt.prazo.slice(0, 4) : ''));
    c.style.cursor = 'pointer';
    c.onclick = () => abrirObjetivo(mt);
    const p = alvo ? atual / alvo : 0;
    const k = el('div', 'kpi'); k.appendChild(el('b', '', m(atual))); k.appendChild(el('div', 'd', 'de ' + m(alvo) + ' · ' + pct(p))); c.appendChild(k);
    const br = el('div', 'barra'), bi = el('i'); bi.style.width = Math.min(p * 100, 100) + '%'; bi.style.background = p >= 1 ? 'var(--ok)' : 'var(--pri)'; br.appendChild(bi); br.style.marginTop = '10px'; c.appendChild(br);
    const linhas = [];
    if(pmt || tx) linhas.push('Aporte de ' + m(pmt) + '/mês' + (tx ? ' rendendo ' + tx.toLocaleString('pt-BR') + '% ao ano' : ''));
    if(atual >= alvo) linhas.push('<b class="pos">Objetivo atingido.</b>');
    else {
      const n = mesesAte(atual, pmt, tx, alvo);
      if(n == null) linhas.push('Com esse aporte, não chega lá. Defina um aporte mensal.');
      else {
        const quando = addMeses(iniMes(hoje()), n);
        linhas.push('Nesse ritmo, chega em <b>' + nomeMes(quando, 'short') + '/' + quando.slice(0, 4) + '</b> (' + textoMeses(n) + ').');
      }
      if(mt.prazo){
        const nm = mesesEntre(hoje(), mt.prazo);
        const need = aporteNecessario(atual, tx, nm, alvo);
        if(nm <= 0) linhas.push('<span class="neg">Prazo vencido.</span>');
        else if(need != null) linhas.push((need > pmt ? '<span class="neg">' : '<span class="pos">') + 'Para cumprir o prazo: ' + esc(m(need)) + '/mês.</span>');
      }
    }
    const tx2 = el('div', 'sub'); tx2.style.marginTop = '10px'; tx2.style.lineHeight = '1.6'; tx2.innerHTML = linhas.join('<br>');
    c.appendChild(tx2);
    box.appendChild(c);
  });
};

function abrirObjetivo(mt){
  const {ov, j} = janela(mt ? 'Editar objetivo' : 'Novo objetivo');
  const chips = el('div', 'chipsObj');
  chips.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px';
  let tipo = mt ? mt.tipo || 'outro' : 'reserva';
  const f = el('div', 'form');
  const nome = inp('text', mt ? mt.nome : TIPOS_OBJ.reserva[0]);
  Object.entries(TIPOS_OBJ).forEach(([k, v]) => {
    const b = el('button', 'btn mini ' + (k === tipo ? '' : 'sec'), v[0]);
    b.onclick = () => {
      const antigo = TIPOS_OBJ[tipo][0];
      tipo = k;
      chips.querySelectorAll('button').forEach(x => x.className = 'btn mini sec');
      b.className = 'btn mini';
      if(!nome.value || nome.value === antigo) nome.value = k === 'outro' ? '' : v[0];
      if(k === 'reserva' && !alvo.value) sugerirReserva();
    };
    chips.appendChild(b);
  });
  j.append(chips, f);
  campo(f, 'Nome', nome, true);
  const alvo = campo(f, 'Valor do objetivo (R$)', inp('text', mt ? dinheiro(mt.valor_alvo) : '', {inputMode: 'decimal', placeholder: '0,00'}));
  const atual = campo(f, 'Já tenho guardado (R$)', inp('text', mt ? dinheiro(mt.valor_atual) : '0', {inputMode: 'decimal'}));
  const prazo = campo(f, 'Prazo (opcional)', inp('month', mt && mt.prazo ? mt.prazo.slice(0, 7) : ''));
  const pmt = campo(f, 'Aporte mensal (R$)', inp('text', mt && mt.aporte_mensal ? dinheiro(mt.aporte_mensal) : '', {inputMode: 'decimal', placeholder: '0,00'}));
  const tx = campo(f, 'Rentabilidade esperada (% ao ano)', inp('text', mt && mt.rentabilidade_anual != null ? String(mt.rentabilidade_anual).replace('.', ',') : '10', {inputMode: 'decimal'}));
  function sugerirReserva(){
    const g = S.gastos.filter(x => x.data >= addMeses(iniMes(hoje()), -6) && x.data < iniMes(hoje()));
    if(g.length) alvo.value = dinheiro(Math.round(soma(g)));
  }
  if(!mt) sugerirReserva();
  const dica = el('div', 'sub', 'Reserva de emergência: o valor sugerido é 6 meses do seu gasto médio. Rentabilidade: use algo próximo do CDI líquido para renda fixa.');
  dica.style.marginTop = '10px';
  j.appendChild(dica);
  const ac = el('div', 'acoes');
  if(mt){
    const del = el('button', 'btn perigo', 'Apagar');
    del.onclick = async () => {
      if(!confirm('Apagar o objetivo "' + mt.nome + '"?')) return;
      const r = await db.from('metas').delete().eq('id', mt.id);
      if(r.error) return toast('Erro: ' + r.error.message, true);
      ov.remove(); toast('Objetivo apagado'); await carregarPlanejamento(); desenhar();
    };
    ac.appendChild(del);
  }
  const ok = el('button', 'btn', 'Salvar');
  ok.onclick = async () => {
    const reg = {nome: nome.value.trim(), valor_alvo: num(alvo.value), valor_atual: num(atual.value) || 0, prazo: prazo.value ? prazo.value + '-01' : null,
      tipo, aporte_mensal: num(pmt.value) || null, rentabilidade_anual: tx.value.trim() === '' ? null : num(tx.value)};
    if(!reg.nome) return toast('Informe o nome', true);
    if(!(reg.valor_alvo > 0)) return toast('Informe o valor do objetivo', true);
    ok.disabled = true;
    const r = mt ? await db.from('metas').update(reg).eq('id', mt.id) : await db.from('metas').insert(reg);
    ok.disabled = false;
    if(r.error) return toast(/column/i.test(r.error.message) ? 'Rode o arquivo banco/investimentos.sql no Supabase antes.' : 'Erro: ' + r.error.message, true);
    ov.remove(); toast('Objetivo salvo'); await carregarPlanejamento(); desenhar();
  };
  ac.appendChild(ok); j.appendChild(ac);
}

/* ===== Simulador de aposentadoria ===== */
window.telaApos = function(box){
  const total = ativos().reduce((t, i) => t + valorAtual(i), 0);
  let P = {};
  try { P = JSON.parse(localStorage.getItem('aposentadoria') || '{}'); } catch(e){}
  P = Object.assign({idade: 35, idadeApos: 60, renda: 30000, patrimonio: Math.round(total), aporte: 10000, taxa: 4, retirada: 4}, P);

  const form = card('c4', 'adjustments', 'Seus números', 'Valores em reais de hoje (a rentabilidade é acima da inflação)');
  const f = el('div', 'form'); form.appendChild(f);
  const campos = {
    idade: campo(f, 'Idade hoje', inp('number', P.idade, {min: 18, max: 90})),
    idadeApos: campo(f, 'Quero parar aos', inp('number', P.idadeApos, {min: 30, max: 95})),
    renda: campo(f, 'Renda mensal desejada (R$)', inp('text', dinheiro(P.renda), {inputMode: 'decimal'}), true),
    patrimonio: campo(f, 'Patrimônio investido hoje (R$)', inp('text', dinheiro(P.patrimonio), {inputMode: 'decimal'}), true),
    aporte: campo(f, 'Aporte mensal (R$)', inp('text', dinheiro(P.aporte), {inputMode: 'decimal'}), true),
    taxa: campo(f, 'Rende acima da inflação (% a.a.)', inp('text', String(P.taxa).replace('.', ','), {inputMode: 'decimal'})),
    retirada: campo(f, 'Retirada por ano (%)', inp('text', String(P.retirada).replace('.', ','), {inputMode: 'decimal'}))
  };
  if(total){
    const usar = el('button', 'btn mini sec', 'Usar meu patrimônio investido (' + m(total) + ')');
    usar.style.marginTop = '10px';
    usar.onclick = () => { campos.patrimonio.value = dinheiro(total); calc(); };
    form.appendChild(usar);
  }
  const exp = el('div', 'sub', 'Rentabilidade real = quanto rende acima da inflação (renda fixa conservadora costuma ficar entre 3% e 6%). Retirada anual = quanto do patrimônio você saca por ano depois de parar; 4% é uma referência comum para o dinheiro durar décadas.');
  exp.style.marginTop = '12px'; exp.style.lineHeight = '1.5';
  form.appendChild(exp);
  box.appendChild(form);

  const res = el('div', 'c8'); res.style.cssText = 'display:grid;grid-template-columns:repeat(2,1fr);gap:16px;align-content:start';
  box.appendChild(res);

  function calc(){
    const v = {idade: +campos.idade.value, idadeApos: +campos.idadeApos.value, renda: num(campos.renda.value), patrimonio: num(campos.patrimonio.value),
      aporte: num(campos.aporte.value), taxa: num(campos.taxa.value), retirada: num(campos.retirada.value) || 4};
    localStorage.setItem('aposentadoria', JSON.stringify(v));
    res.innerHTML = '';
    const n = Math.max(0, (v.idadeApos - v.idade) * 12);
    const proj = projetar(v.patrimonio, v.aporte, v.taxa, n);
    const precisa = v.renda * 12 / (v.retirada / 100);
    const rendaProj = proj * v.retirada / 100 / 12;
    const need = aporteNecessario(v.patrimonio, v.taxa, n, precisa);
    const chega = mesesAte(v.patrimonio, v.aporte, v.taxa, precisa);
    const k = (rot, val, det, cls) => { const c = kpi(rot, val, det, cls); c.className = 'card kpi'; res.appendChild(c); };
    k('Patrimônio aos ' + v.idadeApos, m(proj), 'mantendo ' + m(v.aporte) + '/mês', proj >= precisa ? 'pos' : '');
    k('Patrimônio necessário', m(precisa), 'para tirar ' + m(v.renda) + '/mês');
    k('Renda que você teria', m(rendaProj), pct(rendaProj / (v.renda || 1)) + ' da renda desejada', rendaProj >= v.renda ? 'pos' : 'neg');
    k('Aporte necessário', need == null ? '—' : m(need), need == null ? 'ajuste as idades' : need <= v.aporte ? 'você já aporta o suficiente' : 'faltam ' + m(need - v.aporte) + '/mês', need != null && need <= v.aporte ? 'pos' : 'neg');

    /* gráfico: patrimônio ano a ano até 90 anos (acumula até parar, depois retira a renda) */
    const c = card('', 'chart-area-line', 'Trajetória do patrimônio', 'Acumula até ' + v.idadeApos + ' anos e depois retira ' + m(v.renda) + '/mês');
    c.style.gridColumn = 'span 2';
    const anos = [], i = Math.pow(1 + v.taxa / 100, 1 / 12) - 1;
    let pv = v.patrimonio, acabou = null;
    for(let a = v.idade; a <= Math.max(90, v.idadeApos + 5); a++){
      anos.push({a, v: Math.max(pv, 0)});
      for(let mm = 0; mm < 12; mm++) pv = pv * (1 + i) + (a < v.idadeApos ? v.aporte : -v.renda);
      if(pv < 0 && acabou == null) acabou = a + 1;
    }
    const W = 640, H = 220, L = 52, R = 10, T = 10, B = 24, N = anos.length;
    const maxY = Math.max(...anos.map(x => x.v), precisa, 1) * 1.08;
    const X = j2 => L + j2 / (N - 1) * (W - L - R), Y = y => T + (1 - y / maxY) * (H - T - B);
    let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%">';
    for(let q = 0; q <= 4; q++){ const y = maxY / 4 * q; svg += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(y) + '" y2="' + Y(y) + '"/><text x="' + (L - 6) + '" y="' + (Y(y) + 4) + '" text-anchor="end">' + mk(y) + '</text>'; }
    anos.forEach((x, j2) => { if(x.a % 5 === 0) svg += '<text x="' + X(j2) + '" y="' + (H - 6) + '" text-anchor="middle">' + x.a + '</text>'; });
    const ja = anos.findIndex(x => x.a === v.idadeApos);
    if(ja >= 0) svg += '<line x1="' + X(ja) + '" x2="' + X(ja) + '" y1="' + T + '" y2="' + (H - B) + '" stroke="var(--mut)" stroke-dasharray="3 4"/>';
    svg += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(precisa) + '" y2="' + Y(precisa) + '" stroke="var(--warn)" stroke-width="2" stroke-dasharray="6 5"/>';
    const d = anos.map((x, j2) => (j2 ? 'L' : 'M') + X(j2).toFixed(1) + ',' + Y(x.v).toFixed(1)).join('');
    svg += '<path d="' + d + 'L' + X(N - 1) + ',' + Y(0) + 'L' + X(0) + ',' + Y(0) + 'Z" fill="var(--pri)" opacity=".12"/><path d="' + d + '" fill="none" stroke="var(--pri)" stroke-width="2.5"/>';
    svg += '<rect class="hit" x="' + L + '" y="0" width="' + (W - L - R) + '" height="' + H + '" fill="transparent"/></svg>';
    const leg = el('div', 'leg');
    leg.innerHTML = '<span><i class="ln" style="background:var(--pri)"></i>Patrimônio</span><span><i class="tr" style="border-top-color:var(--warn)"></i>Necessário para a renda</span><span><i class="tr"></i>Aposentadoria</span>';
    c.appendChild(leg);
    const w = el('div'); w.innerHTML = svg; c.appendChild(w);
    const sv = w.querySelector('svg');
    w.querySelector('.hit').addEventListener('mousemove', ev => {
      const r = sv.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * W;
      const j2 = Math.max(0, Math.min(N - 1, Math.round((x - L) / (W - L - R) * (N - 1))));
      mostrarDica(ev, '<b>' + anos[j2].a + ' anos</b>' + m(anos[j2].v));
    });
    w.querySelector('.hit').addEventListener('mouseleave', esconderDica);
    const cm = el('div', 'comentario');
    let txt;
    if(proj >= precisa) txt = 'No ritmo atual você chega aos ' + v.idadeApos + ' com ' + esc(m(proj)) + ', o suficiente para a renda desejada' + (chega != null && chega < n ? '. A meta é atingida por volta dos <b>' + (v.idade + Math.ceil(chega / 12)) + ' anos</b>.' : '.');
    else txt = 'No ritmo atual faltariam ' + esc(m(precisa - proj)) + ' aos ' + v.idadeApos + '. Para fechar a conta: aportar ' + esc(m(need || 0)) + '/mês' + (chega != null ? ', ou manter o aporte e parar aos <b>' + (v.idade + Math.ceil(chega / 12)) + ' anos</b>' : '') + '.';
    if(acabou) txt += ' Com essa renda, o dinheiro acabaria por volta dos <b>' + acabou + ' anos</b>.';
    cm.innerHTML = '<i class="ti ti-message-circle-2"></i><div>' + txt + ' Simulação simplificada: não considera impostos, INSS nem variações de mercado.</div>';
    c.appendChild(cm);
    res.appendChild(c);
  }
  Object.values(campos).forEach(x => x.addEventListener('input', calc));
  calc();
};
