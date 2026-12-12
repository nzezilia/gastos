/* Ferramentas › Segurança: ligar e desligar a verificação em duas etapas (código de app autenticador). */
(function () {
  var box = document.getElementById('mfaBox');
  if (!box || !db.auth || !db.auth.mfa) return;

  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }

  async function desenhar() {
    box.innerHTML = '';
    var f = await db.auth.mfa.listFactors();
    if (f.error) { box.appendChild(el('div', 'mut', 'Não consegui consultar: ' + f.error.message)); return; }
    var ok = (f.data.totp || [])[0];
    if (ok) {
      box.appendChild(el('div', '', '✓ Ligada. Ao entrar num aparelho novo, o app pede o código do autenticador.'));
      box.appendChild(el('div', 'mut', 'Se perder o celular com o autenticador, dá para remover pelo painel do Supabase (Authentication → Users → seu usuário).'));
      var d = el('button', 'btn sec', 'Desligar verificação em duas etapas');
      d.onclick = async function () {
        if (!confirm('Desligar a verificação em duas etapas?')) return;
        var r = await db.auth.mfa.unenroll({factorId: ok.id});
        if (r.error) return toast('Erro: ' + r.error.message, true);
        await db.auth.refreshSession();
        toast('Verificação em duas etapas desligada');
        desenhar();
      };
      box.appendChild(d);
      return;
    }
    box.appendChild(el('div', 'mut', 'Além da senha, o app passa a pedir um código de 6 dígitos que muda a cada 30 segundos. Funciona com o app Senhas do iPhone, Google Authenticator ou Microsoft Authenticator.'));
    var b = el('button', 'btn', 'Ligar verificação em duas etapas');
    b.onclick = iniciar;
    box.appendChild(b);
  }

  async function iniciar() {
    var f = await db.auth.mfa.listFactors();
    var velhos = ((f.data && f.data.all) || []).filter(function (x) { return x.status !== 'verified'; });
    for (var i = 0; i < velhos.length; i++) await db.auth.mfa.unenroll({factorId: velhos[i].id});
    var r = await db.auth.mfa.enroll({factorType: 'totp', friendlyName: 'Nz Finanças'});
    if (r.error) return toast('Erro: ' + r.error.message, true);
    var fid = r.data.id, t = r.data.totp;
    box.innerHTML = '';
    box.appendChild(el('div', '', '1. No iPhone, toque em "Adicionar ao app de senhas". No computador, escaneie o QR code com o celular.'));
    var a = el('a', 'btn sec', 'Adicionar ao app de senhas');
    a.href = t.uri; a.style.cssText = 'display:block;text-align:center;text-decoration:none;box-sizing:border-box';
    box.appendChild(a);
    var img = el('img'); img.src = t.qr_code; img.alt = 'QR code'; img.style.cssText = 'display:block;width:180px;height:180px;margin:14px auto;background:#fff;border-radius:12px;padding:8px';
    box.appendChild(img);
    box.appendChild(el('div', 'mut', 'Ou digite esta chave no app: ' + t.secret));
    var lb = el('label', '', '2. Digite o código de 6 dígitos que aparecer');
    var cod = el('input'); cod.inputMode = 'numeric'; cod.maxLength = 6; cod.autocomplete = 'one-time-code';
    box.appendChild(lb); box.appendChild(cod);
    var c = el('button', 'btn', 'Confirmar e ligar');
    c.onclick = async function () {
      c.disabled = true;
      var v = await db.auth.mfa.challengeAndVerify({factorId: fid, code: cod.value.replace(/\D/g, '')});
      c.disabled = false;
      if (v.error) return toast('Código incorreto. Tente o próximo.', true);
      toast('Verificação em duas etapas ligada ✓');
      desenhar();
    };
    box.appendChild(c);
    var x = el('button', 'btn sec', 'Cancelar');
    x.onclick = async function () { await db.auth.mfa.unenroll({factorId: fid}); desenhar(); };
    box.appendChild(x);
  }

  db.auth.getSession().then(function (s) { if (s.data.session) desenhar(); });
})();
