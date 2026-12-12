const SUPABASE_URL = 'https://rgxtcesazjjongzzundn.supabase.co';
const SUPABASE_KEY = 'sb_publishable_dcaO4K5PeljI7vogQHQaxg_3hH_pIGT';
const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const CATEGORIAS = ['Mercado','Alimentação','Transporte','Moradia','Saúde','Lazer','Educação','Assinaturas','Compras','Outros'];
const ICONES = {'Mercado':'shopping-cart','Alimentação':'tools-kitchen-2','Transporte':'bus','Moradia':'home','Saúde':'heartbeat','Lazer':'device-gamepad-2','Educação':'school','Assinaturas':'repeat','Compras':'shopping-bag','Outros':'dots'};
const CORES = {'Mercado':'#639922','Alimentação':'#EF9F27','Transporte':'#7F77DD','Moradia':'#378ADD','Saúde':'#E24B4A','Lazer':'#1D9E75','Educação':'#D4537E','Assinaturas':'#BA7517','Compras':'#D85A30','Outros':'#888780'};
const $ = id => document.getElementById(id);

function fmtISO(dt){
  return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
}
function paraData(s){ const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
const hoje = () => fmtISO(new Date());
function addMeses(s, n){
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(y, m - 1 + n, 1);
  const ult = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(Math.min(d, ult)).padStart(2, '0');
}
/* Divide um valor em n parcelas, em centavos; a sobra fica na 1ª. dividirParcelas(100, 3) = [33.34, 33.33, 33.33] */
function dividirParcelas(v, n){
  const cents = Math.round(v * 100), base = Math.floor(cents / n), resto = cents - base * n;
  return Array.from({length: n}, (_, i) => (base + (i === 0 ? resto : 0)) / 100);
}
const brl = v => Number(v).toLocaleString('pt-BR', {style: 'currency', currency: 'BRL'});
function num(s){
  s = (s || '').trim().replace(/\s|R\$/g, '');
  if(s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if(/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}
function nomeMes(s, formato){
  return new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, 1).toLocaleDateString('pt-BR', {month: formato}).replace('.', '');
}
const sem = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const soma = a => a.reduce((s, x) => s + Number(x.valor), 0);
const corCat = c => CORES[c] || '#888780';
const iconeCat = c => ICONES[c] || 'dots';

function toast(m, erro){
  const t = $('toast');
  t.textContent = m;
  t.className = erro ? 'show erro' : 'show';
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.className = '', 3500);
}

let cartoes = {};
async function carregarCartoes(){
  const m = await db.from('meios_pagamento').select('nome,dia_fechamento,dia_vencimento').order('nome');
  const nomes = [];
  if(!m.error){
    m.data.forEach(x => {
      nomes.push(x.nome);
      cartoes[x.nome] = {fech: x.dia_fechamento || 0, venc: x.dia_vencimento || 0};
    });
  }
  return nomes;
}

/* Regra única de fatura do cartão (usada por todas as telas).
   Mês da fatura = mês do vencimento da fatura em que a compra cai. */
function mesFaturaDias(data, fech, venc){
  const y = +data.slice(0, 4), m = +data.slice(5, 7), d = +data.slice(8, 10);
  const corte = Math.min(fech, new Date(y, m, 0).getDate());
  let cy = y, cm = m;
  if(d > corte){ cm++; if(cm > 12){ cm = 1; cy++; } }
  if(venc <= fech){ cm++; if(cm > 12){ cm = 1; cy++; } }
  return cy + '-' + String(cm).padStart(2, '0');
}
/* Sem cartão configurado, vale o mês da compra */
function mesFatura(data, meio){
  const c = cartoes[meio];
  if(!c || !c.fech || !c.venc) return data.slice(0, 7);
  return mesFaturaDias(data, c.fech, c.venc);
}
/* Datas da fatura do mês M ('2026-03') de um cartão {dia_fechamento, dia_vencimento} */
function datasFatura(m, M){
  const diasMes = (y, m0) => new Date(y, m0 + 1, 0).getDate();
  const y = +M.slice(0, 4), mo = +M.slice(5, 7) - 1;
  const fech = m.dia_fechamento, venc = m.dia_vencimento;
  const cm = venc <= fech ? mo - 1 : mo;
  const fechaEm = off => {
    const dt = new Date(y, cm + off, 1);
    return new Date(dt.getFullYear(), dt.getMonth(), Math.min(fech, diasMes(dt.getFullYear(), dt.getMonth())));
  };
  const fecha = fechaEm(0), ant = fechaEm(-1);
  const ini = new Date(ant.getFullYear(), ant.getMonth(), ant.getDate() + 1);
  const vence = new Date(y, mo, Math.min(venc, diasMes(y, mo)));
  return {ini: fmtISO(ini), fecha: fmtISO(fecha), vence: fmtISO(vence), iniD: ini, fechaD: fecha, venceD: vence};
}

function rotuloData(s){
  const h = new Date();
  if(s === fmtISO(h)) return 'Hoje';
  if(s === fmtISO(new Date(h.getFullYear(), h.getMonth(), h.getDate() - 1))) return 'Ontem';
  return s.slice(8, 10) + ' ' + nomeMes(s, 'short').toUpperCase();
}

function criarTx(g, aoSalvar){
  const row = document.createElement('div');
  row.className = 'tx';
  row.onclick = () => abrirEdicao(g.id, aoSalvar);
  const ic = document.createElement('div');
  ic.className = 'ic';
  ic.style.background = 'color-mix(in srgb, ' + corCat(g.categoria) + ' 16%, transparent)';
  ic.style.color = corCat(g.categoria);
  const i = document.createElement('i');
  i.className = 'ti ti-' + iconeCat(g.categoria);
  ic.appendChild(i);
  const mid = document.createElement('div');
  mid.className = 'mid';
  const t = document.createElement('div');
  t.className = 't';
  t.textContent = g.descricao || g.categoria;
  const s = document.createElement('div');
  s.className = 's';
  let sub = g.meio_pagamento;
  if(g.descricao) sub += ' · ' + g.categoria;
  if(g.parcelas > 1) sub += ' · ' + g.parcela_numero + '/' + g.parcelas;
  if(g.titular) sub += ' · ' + g.titular;
  s.textContent = sub;
  mid.appendChild(t); mid.appendChild(s);
  const vl = document.createElement('div');
  vl.className = 'vl';
  const v = document.createElement('div');
  v.className = 'v';
  v.textContent = '- ' + brl(g.valor);
  vl.appendChild(v);
  const c = cartoes[g.meio_pagamento];
  if(c && c.fech && c.venc){
    const n = document.createElement('div');
    n.className = 'n';
    n.textContent = 'fatura de ' + nomeMes(mesFatura(g.data, g.meio_pagamento) + '-01', 'short');
    vl.appendChild(n);
  }
  row.appendChild(ic); row.appendChild(mid); row.appendChild(vl);
  return row;
}

function agruparPorData(rows, aoSalvar, el){
  el.innerHTML = '';
  let ultima = '';
  rows.forEach(g => {
    if(g.data !== ultima){
      ultima = g.data;
      const h = document.createElement('div');
      h.className = 'dh';
      h.textContent = rotuloData(g.data);
      el.appendChild(h);
    }
    el.appendChild(criarTx(g, aoSalvar));
  });
}

/* Verificação em duas etapas: se a conta tem o código ligado e esta sessão ainda
   não confirmou, cobre a tela e pede o código de 6 dígitos (vale para todas as páginas). */
(function(){
  if(!db.auth || !db.auth.mfa) return;
  let pedindo = false;
  async function checar(){
    if(pedindo) return;
    const {data, error} = await db.auth.mfa.getAuthenticatorAssuranceLevel();
    if(error || !data || data.nextLevel !== 'aal2' || data.currentLevel === 'aal2') return;
    pedindo = true;
    pedirCodigo();
  }
  function pedirCodigo(){
    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;z-index:1000;background:var(--bg,#130d2a);display:flex;align-items:center;justify-content:center;padding:24px';
    ov.innerHTML = '<div style="width:100%;max-width:340px;background:var(--card,#1e1640);border:1px solid var(--bd,#333);border-radius:20px;padding:24px;color:var(--txt,#fff);font-family:inherit">' +
      '<div style="font-size:20px;font-weight:700;margin-bottom:6px">Código de verificação</div>' +
      '<div style="font-size:14px;color:var(--mut,#aaa);margin-bottom:16px">Abra o app autenticador e digite o código de 6 dígitos do Nz Finanças.</div>' +
      '<input id="mfaCod" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000" style="width:100%;padding:14px;font-size:24px;letter-spacing:.3em;text-align:center;border-radius:12px;border:1px solid var(--bd,#333);background:var(--bg,#130d2a);color:var(--txt,#fff)">' +
      '<div id="mfaErro" style="color:var(--err,#f87171);font-size:13px;min-height:18px;margin-top:8px"></div>' +
      '<button id="mfaOk" style="width:100%;padding:14px;margin-top:6px;border:0;border-radius:12px;background:var(--pri,#8b7bff);color:#fff;font-size:16px;font-weight:600">Confirmar</button>' +
      '<button id="mfaSair" style="width:100%;padding:10px;margin-top:8px;border:0;background:none;color:var(--mut,#aaa);font-size:14px">Sair</button></div>';
    document.body.appendChild(ov);
    const cod = ov.querySelector('#mfaCod'), ok = ov.querySelector('#mfaOk'), erro = ov.querySelector('#mfaErro');
    cod.focus();
    const enviar = async () => {
      const c = cod.value.replace(/\D/g, '');
      if(c.length !== 6){ erro.textContent = 'Digite os 6 números.'; return; }
      ok.disabled = true; erro.textContent = '';
      const f = await db.auth.mfa.listFactors();
      const fat = f.data && f.data.totp && f.data.totp[0];
      if(!fat){ ok.disabled = false; erro.textContent = 'Nenhum autenticador encontrado.'; return; }
      const r = await db.auth.mfa.challengeAndVerify({factorId: fat.id, code: c});
      ok.disabled = false;
      if(r.error){ erro.textContent = 'Código incorreto ou expirado. Tente o próximo.'; cod.select(); return; }
      location.reload();
    };
    ok.onclick = enviar;
    cod.addEventListener('input', () => { if(cod.value.replace(/\D/g, '').length === 6) enviar(); });
    ov.querySelector('#mfaSair').onclick = async () => { await db.auth.signOut({scope: 'local'}); location.href = 'index.html'; };
  }
  db.auth.onAuthStateChange((ev, s) => { if(s) setTimeout(checar, 0); });
})();
