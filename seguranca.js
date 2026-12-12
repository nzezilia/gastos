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
    var p = pendente();
    if (p && ((f.data.all || []).some(function (x) { return x.id === p.id && x.status !== 'verified'; }))) mostrar(p.id, p.totp);
  }

  /* A chave em configuração fica guardada neste aparelho, para não se perder
     quando você sai para o app Senhas e o app recarrega ao voltar. */
  function pendente() { try { return JSON.parse(localStorage.getItem('mfaPendente') || 'null'); } catch (e) { return null; } }

  async function iniciar() {
    var f = await db.auth.mfa.listFactors();
    var velhos = ((f.data && f.data.all) || []).filter(function (x) { return x.status !== 'verified'; });
    var p = pendente();
    if (p && velhos.some(function (x) { return x.id === p.id; })) return mostrar(p.id, p.totp);
    for (var i = 0; i < velhos.length; i++) await db.auth.mfa.unenroll({factorId: velhos[i].id});
    var r = await db.auth.mfa.enroll({factorType: 'totp', friendlyName: 'Nz Finanças'});
    if (r.error) return toast('Erro: ' + r.error.message, true);
    try { localStorage.setItem('mfaPendente', JSON.stringify({id: r.data.id, totp: r.data.totp})); } catch (e) {}
    mostrar(r.data.id, r.data.totp);
  }

  function mostrar(fid, t) {
    box.innerHTML = '';
    box.appendChild(el('div', '', '1. Toque em "Adicionar ao app de senhas". O iPhone abre o app Senhas: escolha a senha do Nz Finanças (ou crie uma) e confirme. Ela passa a mostrar um "Código de verificação".'));
    var a = el('a', 'btn sec', 'Adicionar ao app de senhas');
    a.href = t.uri; a.style.cssText = 'display:block;text-align:center;text-decoration:none;box-sizing:border-box';
    box.appendChild(a);
    var img = el('img'); img.src = t.qr_code; img.alt = 'QR code'; img.style.cssText = 'display:block;width:180px;height:180px;margin:14px auto;background:#fff;border-radius:12px;padding:8px';
    box.appendChild(img);
    box.appendChild(el('div', 'mut', 'Se o botão não funcionar: no app Senhas, abra a senha do Nz Finanças › Editar › Configurar código de verificação › Inserir chave de configuração, e cole esta chave: ' + t.secret));
    var cp = el('button', 'btn sec', 'Copiar chave');
    cp.onclick = function () { navigator.clipboard.writeText(t.secret).then(function () { toast('Chave copiada'); }, function () { toast('Não consegui copiar; selecione o texto', true); }); };
    box.appendChild(cp);
    var lb = el('label', '', '2. Volte aqui e digite o código de 6 dígitos que aparece no app Senhas (pode sair e voltar, a configuração fica guardada)');
    var cod = el('input'); cod.inputMode = 'numeric'; cod.maxLength = 6; cod.autocomplete = 'one-time-code';
    box.appendChild(lb); box.appendChild(cod);
    var c = el('button', 'btn', 'Confirmar e ligar');
    c.onclick = async function () {
      c.disabled = true;
      var v = await db.auth.mfa.challengeAndVerify({factorId: fid, code: cod.value.replace(/\D/g, '')});
      c.disabled = false;
      if (v.error) return toast('Código incorreto. Tente o próximo.', true);
      try { localStorage.removeItem('mfaPendente'); } catch (e) {}
      toast('Verificação em duas etapas ligada ✓');
      desenhar();
    };
    box.appendChild(c);
    var x = el('button', 'btn sec', 'Cancelar');
    x.onclick = async function () { try { localStorage.removeItem('mfaPendente'); } catch (e) {} await db.auth.mfa.unenroll({factorId: fid}); desenhar(); };
    box.appendChild(x);
  }

  db.auth.getSession().then(function (s) { if (s.data.session) desenhar(); });
})();
