/* Plantões no painel: cadastro, a receber por fonte pagadora, calendário do mês
   e "recebido" que cria a entrada no app. Tabela criada por banco/plantoes.sql. */

S.plantoes = [];
S.semPlantoes = false;

window.carregarPlantoes = async function(){
  const r = await db.from('plantoes').select('*').order('data', {ascending: false}).limit(5000);
  S.semPlantoes = !!r.error;
  S.plantoes = r.error ? [] : r.data;
};

function situacao(p){
  if(p.recebido_em) return {cls: 'ok', txt: 'Recebido'};
  if(p.previsao_pagamento && p.previsao_pagamento < hoje()) return {cls: 'atr', txt: 'Atrasado'};
  return {cls: 'pend', txt: 'A receber'};
}
const porHora = p => Number(p.horas) ? Number(p.valor) / Number(p.horas) : 0;

window.telaPlantoes = function(box){
  if(S.semPlantoes){
    const c = card('c12', 'stethoscope', 'Plantões');
    c.appendChild(vazio('A tabela de plantões ainda não existe. Rode o arquivo banco/plantoes.sql no SQL Editor do Supabase e atualize esta página.'));
    box.appendChild(c);
    return;
  }
  const doP = S.plantoes.filter(noPeriodo);
  const pend = S.plantoes.filter(p => !p.recebido_em);
  const atr = pend.filter(p => situacao(p).cls === 'atr');
  const horas = doP.reduce((s, p) => s + Number(p.horas), 0);
  const bruto = soma(doP);

  box.appendChild(kpi('Plantões no período', String(doP.length), horas.toLocaleString('pt-BR') + ' horas'));
  box.appendChild(kpi('Valor no período', m(bruto), horas ? m(bruto / horas) + ' por hora em média' : '—', 'pos'));
  box.appendChild(kpi('A receber', m(soma(pend)), pend.length + ' plantão(ões) em aberto'));
  box.appendChild(kpi('Atrasados', m(soma(atr)), atr.length ? atr.length + ' com previsão vencida' : 'nenhum atrasado', atr.length ? 'neg' : ''));

  /* Lista do período */
  const lista = card('c8', 'list-details', 'Plantões do período');
  const novo = el('button', 'btn mini', '+ Novo plantão');
  novo.style.marginLeft = 'auto';
  novo.onclick = () => abrirPlantao();
  lista.firstChild.appendChild(novo);
  box.appendChild(lista);
  if(!doP.length) lista.appendChild(vazio('Nenhum plantão no período. Clique em "+ Novo plantão".'));
  else {
    const tab = el('table');
    tab.innerHTML = '<thead><tr><th>Data</th><th>Local</th><th class="n">Horas</th><th class="n">Valor</th><th class="n">R$/hora</th><th>Previsão</th><th>Situação</th><th></th></tr></thead>';
    const tb = el('tbody');
    doP.forEach(p => {
      const tr = el('tr');
      tr.onclick = () => abrirPlantao(p);
      const st = situacao(p);
      const tdSt = el('td'); tdSt.appendChild(el('span', 'st ' + st.cls, st.txt));
      const tdB = el('td', 'n');
      if(!p.recebido_em){
        const b = el('button', 'btn mini sec', 'Recebi');
        b.onclick = ev => { ev.stopPropagation(); receber(p); };
        tdB.appendChild(b);
      }
      const loc = el('td', '', p.local);
      if(p.fonte_pagadora){ const f = el('small', 'mut', p.fonte_pagadora); f.style.display = 'block'; loc.appendChild(f); }
      tr.append(el('td', '', ddmm(p.data) + '/' + p.data.slice(2, 4)), loc, el('td', 'n', Number(p.horas).toLocaleString('pt-BR') + 'h'),
        el('td', 'n', m(p.valor)), el('td', 'n mut', m(porHora(p))), el('td', 'mut', p.recebido_em ? 'pago ' + ddmm(p.recebido_em) : (p.previsao_pagamento ? ddmm(p.previsao_pagamento) : '—')), tdSt, tdB);
      tb.appendChild(tr);
    });
    tab.appendChild(tb);
    lista.appendChild(tab);
  }

  /* A receber por fonte pagadora */
  const fr = card('c4', 'building-hospital', 'A receber por fonte', 'Todos os plantões ainda não recebidos');
  box.appendChild(fr);
  const grupos = {};
  pend.forEach(p => {
    const k = p.fonte_pagadora || p.local;
    (grupos[k] = grupos[k] || {v: 0, n: 0, prox: null, atr: 0});
    grupos[k].v += Number(p.valor); grupos[k].n++;
    if(situacao(p).cls === 'atr') grupos[k].atr++;
    if(p.previsao_pagamento && (!grupos[k].prox || p.previsao_pagamento < grupos[k].prox)) grupos[k].prox = p.previsao_pagamento;
  });
  const gs = Object.entries(grupos).sort((a, b) => b[1].v - a[1].v);
  if(!gs.length) fr.appendChild(vazio('Nada a receber.'));
  gs.forEach(([k, g]) => {
    const l = el('div', 'linha');
    const b = el('div', 'bdg', iniciais(k)); b.style.background = corBanco(k);
    const nm = el('div', 'nm', k);
    nm.appendChild(el('small', g.atr ? 'neg' : '', g.n + ' plantão(ões)' + (g.atr ? ' · ' + g.atr + ' atrasado(s)' : g.prox ? ' · próximo ' + ddmm(g.prox) : '')));
    l.append(b, nm, el('div', 'vl', m(g.v)));
    fr.appendChild(l);
  });

  /* Calendário do mês do fim do período */
  const M = S.fim.slice(0, 7);
  const cal = card('c6', 'calendar', 'Calendário de ' + nomeMes(M + '-01', 'long') + ' de ' + M.slice(0, 4));
  box.appendChild(cal);
  const grade = el('div', 'cal');
  ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'].forEach(d => grade.appendChild(el('div', 'dw', d)));
  const prim = new Date(+M.slice(0, 4), +M.slice(5, 7) - 1, 1).getDay();
  for(let i = 0; i < prim; i++) grade.appendChild(el('div'));
  const N = diasNoMes(M + '-01');
  for(let d = 1; d <= N; d++){
    const dt = M + '-' + String(d).padStart(2, '0');
    const doDia = S.plantoes.filter(p => p.data === dt);
    const c = el('div', 'd' + (doDia.length ? ' tem' : '') + (dt === hoje() ? ' hj' : ''), String(d));
    doDia.forEach(p => c.appendChild(el('b', '', p.local)));
    c.onclick = () => doDia.length === 1 ? abrirPlantao(doDia[0]) : abrirPlantao(null, dt);
    c.title = doDia.length ? doDia.map(p => p.local + ' · ' + Number(p.horas) + 'h').join('\n') : 'Novo plantão neste dia';
    grade.appendChild(c);
  }
  cal.appendChild(grade);

  /* Por local: quanto rende cada lugar */
  const loc = card('c6', 'map-pin', 'Por local', 'No período: valor total e média por hora');
  box.appendChild(loc);
  const pl = {};
  doP.forEach(p => { (pl[p.local] = pl[p.local] || {v: 0, h: 0, n: 0}); pl[p.local].v += Number(p.valor); pl[p.local].h += Number(p.horas); pl[p.local].n++; });
  const ls = Object.entries(pl).sort((a, b) => b[1].v - a[1].v);
  if(!ls.length) loc.appendChild(vazio('Sem plantões no período.'));
  const maxV = ls.length ? ls[0][1].v : 1;
  ls.forEach(([k, x]) => {
    const l = el('div', 'linha');
    const nm = el('div', 'nm', k);
    nm.appendChild(el('small', '', x.n + ' plantão(ões) · ' + x.h.toLocaleString('pt-BR') + 'h · ' + m(x.v / x.h) + '/hora'));
    const br = el('div', 'barra'), bi = el('i'); bi.style.width = (x.v / maxV * 100) + '%'; bi.style.background = 'var(--pri)'; br.appendChild(bi); nm.appendChild(br);
    l.append(nm, el('div', 'vl', m(x.v)));
    loc.appendChild(l);
  });
};

/* ---------- janela de cadastro/edição ---------- */
function janela(titulo){
  const ov = el('div', 'ov');
  const j = el('div', 'janela');
  const h = el('h2', '', titulo);
  const x = el('button', '', '×'); x.onclick = () => ov.remove();
  h.appendChild(x);
  j.appendChild(h);
  ov.appendChild(j);
  ov.addEventListener('mousedown', ev => { if(ev.target === ov) ov.remove(); });
  document.body.appendChild(ov);
  return {ov, j};
}
function campo(form, rot, input, largo){
  const l = el('label', largo ? 'l2' : '', rot);
  l.appendChild(input);
  form.appendChild(l);
  return input;
}
function inp(tipo, val, extra){
  const i = el('input');
  i.type = tipo;
  if(val != null) i.value = val;
  Object.assign(i, extra || {});
  return i;
}
const dinheiro = v => v == null || v === '' ? '' : String(Number(v).toFixed(2)).replace('.', ',');

function abrirPlantao(p, dataNova){
  const {ov, j} = janela(p ? 'Editar plantão' : 'Novo plantão');
  const f = el('div', 'form');
  j.appendChild(f);
  const locais = [...new Set(S.plantoes.map(x => x.local))];
  const fontes = [...new Set(S.plantoes.map(x => x.fonte_pagadora).filter(Boolean))];
  const dl1 = el('datalist'); dl1.id = 'dlLocais'; locais.forEach(v => dl1.appendChild(Object.assign(el('option'), {value: v})));
  const dl2 = el('datalist'); dl2.id = 'dlFontes'; fontes.forEach(v => dl2.appendChild(Object.assign(el('option'), {value: v})));
  j.append(dl1, dl2);

  const data = campo(f, 'Data', inp('date', p ? p.data : (dataNova || hoje())));
  const horas = campo(f, 'Horas', inp('number', p ? Number(p.horas) : 12, {min: 1, max: 48, step: 0.5}));
  const local = campo(f, 'Local (hospital, UPA, clínica…)', inp('text', p ? p.local : '', {placeholder: 'Ex.: Hospital Central'}), true);
  local.setAttribute('list', 'dlLocais');
  const valor = campo(f, 'Valor bruto (R$)', inp('text', p ? dinheiro(p.valor) : '', {inputMode: 'decimal', placeholder: '0,00'}));
  const fonte = campo(f, 'Quem paga (opcional)', inp('text', p ? p.fonte_pagadora || '' : '', {placeholder: 'Ex.: Cooperativa X'}));
  fonte.setAttribute('list', 'dlFontes');
  const prev = campo(f, 'Previsão de pagamento', inp('date', p ? p.previsao_pagamento || '' : addMeses(hoje(), 1)));
  if(p && p.recebido_em){ const rc = campo(f, 'Recebido em', inp('date', p.recebido_em)); rc.disabled = true; }
  const obs = campo(f, 'Observação (opcional)', inp('text', p ? p.observacao || '' : ''), true);

  /* Ao escolher um local já usado, repete horas, valor, quem paga e o prazo de pagamento do último plantão lá */
  local.addEventListener('change', () => {
    if(p) return;
    const ult = S.plantoes.find(x => x.local === local.value);
    if(!ult) return;
    horas.value = Number(ult.horas);
    if(!valor.value) valor.value = dinheiro(ult.valor);
    if(!fonte.value) fonte.value = ult.fonte_pagadora || '';
    if(ult.previsao_pagamento){
      const dias = Math.round((paraData(ult.previsao_pagamento) - paraData(ult.data)) / 864e5);
      prev.value = fmtISO(new Date(paraData(data.value).getTime() + dias * 864e5));
    }
  });

  const ac = el('div', 'acoes');
  if(p){
    const del = el('button', 'btn perigo', 'Apagar');
    del.onclick = async () => {
      if(!confirm('Apagar este plantão?' + (p.entrada_id ? ' A entrada criada quando você marcou como recebido continua no app.' : ''))) return;
      const r = await db.from('plantoes').delete().eq('id', p.id);
      if(r.error) return toast('Erro: ' + r.error.message, true);
      ov.remove(); toast('Plantão apagado'); await carregarPlantoes(); desenhar();
    };
    ac.appendChild(del);
    if(p.recebido_em){
      const desf = el('button', 'btn sec', 'Desfazer recebido');
      desf.onclick = async () => { ov.remove(); await desfazerRecebido(p); };
      ac.appendChild(desf);
    }
  }
  const salvar = el('button', 'btn', p ? 'Salvar' : 'Adicionar');
  salvar.onclick = async () => {
    const v = num(valor.value);
    if(!data.value) return toast('Informe a data', true);
    if(!local.value.trim()) return toast('Informe o local', true);
    if(!(Number(horas.value) > 0)) return toast('Informe as horas', true);
    const reg = {data: data.value, local: local.value.trim(), horas: Number(horas.value), valor: v,
      fonte_pagadora: fonte.value.trim() || null, previsao_pagamento: prev.value || null, observacao: obs.value.trim() || null};
    salvar.disabled = true;
    const r = p ? await db.from('plantoes').update(reg).eq('id', p.id) : await db.from('plantoes').insert(reg);
    salvar.disabled = false;
    if(r.error) return toast('Erro: ' + r.error.message, true);
    ov.remove();
    toast(p ? 'Plantão atualizado' : 'Plantão adicionado');
    await carregarPlantoes(); desenhar();
  };
  ac.appendChild(salvar);
  j.appendChild(ac);
  local.focus();
}

/* Marcar como recebido: cria a entrada (categoria Plantão) e liga ao plantão */
function receber(p){
  const {ov, j} = janela('Recebi este plantão');
  j.appendChild(el('div', 'sub', p.local + ' · ' + ddmm(p.data) + ' · ' + brl(p.valor) + ' bruto'));
  const f = el('div', 'form');
  j.appendChild(f);
  const quando = campo(f, 'Data do recebimento', inp('date', hoje()));
  const valor = campo(f, 'Valor recebido (líquido, R$)', inp('text', dinheiro(p.valor), {inputMode: 'decimal'}));
  const conta = el('select');
  conta.appendChild(Object.assign(el('option', '', 'Sem conta'), {value: ''}));
  S.contas.forEach(c => conta.appendChild(Object.assign(el('option', '', c.nome), {value: c.nome})));
  try { conta.value = localStorage.getItem('contaEntrada') || ''; } catch(e){}
  campo(f, 'Caiu em qual conta?', conta, true);
  const ac = el('div', 'acoes');
  const ok = el('button', 'btn', 'Confirmar');
  ok.onclick = async () => {
    const v = num(valor.value);
    if(!(v > 0)) return toast('Informe o valor recebido', true);
    ok.disabled = true;
    const e = await db.from('entradas').insert({data: quando.value, valor: v, categoria: 'Plantão',
      descricao: 'Plantão ' + p.local + ' ' + ddmm(p.data), conta: conta.value || null}).select('id').single();
    if(e.error){ ok.disabled = false; return toast('Erro: ' + e.error.message, true); }
    const r = await db.from('plantoes').update({recebido_em: quando.value, entrada_id: e.data.id}).eq('id', p.id);
    if(r.error){
      await db.from('entradas').delete().eq('id', e.data.id);
      ok.disabled = false;
      return toast('Erro: ' + r.error.message, true);
    }
    ov.remove();
    toast('Recebido. A entrada já aparece no app.');
    await carregar();
  };
  ac.appendChild(ok);
  j.appendChild(ac);
}

async function desfazerRecebido(p){
  if(!confirm('Desfazer o recebimento? A entrada criada no app também será apagada.')) return;
  if(p.entrada_id){
    const e = await db.from('entradas').delete().eq('id', p.entrada_id);
    if(e.error) return toast('Erro: ' + e.error.message, true);
  }
  const r = await db.from('plantoes').update({recebido_em: null, entrada_id: null}).eq('id', p.id);
  if(r.error) return toast('Erro: ' + r.error.message, true);
  toast('Recebimento desfeito');
  await carregar();
}
