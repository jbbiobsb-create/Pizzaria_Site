// Cadastro de cliente (conta.html#cadastro). Fala só com a RPC cliente_cadastrar (migração 0013):
// sem PIN, sem saldo, sem pedido. O banco valida tudo de novo e limita envios por IP.
import { supabase } from './supabase.js';
import { qs, toast, mascaraTelefone, soDigitos, track } from './util.js';

export function montarCadastro(raiz) {
  if (!raiz) return;
  raiz.innerHTML = `
    <h2>Cadastre-se</h2>
    <p class="muted">Deixe seu contato para a gente avisar das novidades da casa. O cashback de 3% vale com ou sem cadastro. Leva menos de um minuto.</p>
    <form class="form-cadastro" novalidate>
      <div class="campo"><label for="c-nome">Nome</label><input id="c-nome" name="nome" autocomplete="name" maxlength="80" required></div>
      <div class="linha-campos">
        <div class="campo"><label for="c-tel">Celular com DDD</label><input id="c-tel" name="telefone" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="(61) 99999-9999" required></div>
        <div class="campo"><label for="c-email">E-mail <span class="muted">opcional</span></label><input id="c-email" name="email" type="email" autocomplete="email" maxlength="120"></div>
      </div>
      <div class="linha-campos">
        <div class="campo"><label for="c-nasc">Aniversário <span class="muted">opcional</span></label><input id="c-nasc" name="nascimento" type="date" autocomplete="bday"></div>
        <div class="campo"><label for="c-bairro">Bairro <span class="muted">opcional</span></label><input id="c-bairro" name="bairro" maxlength="60" autocomplete="address-level3"></div>
      </div>
      <div class="hp" aria-hidden="true"><label>Deixe em branco<input name="site" tabindex="-1" autocomplete="off"></label></div>
      <label class="check"><input type="checkbox" name="aceita_ofertas"> Quero receber promoções pelo WhatsApp e e-mail</label>
      <label class="check"><input type="checkbox" name="aceite" required> Li e aceito a <a href="privacidade.html">política de privacidade</a></label>
      <p class="erro-form" role="alert" hidden></p>
      <button class="btn btn-lg btn-block" type="submit">Fazer cadastro</button>
    </form>`;
  const f = qs('form', raiz); const erro = qs('.erro-form', raiz);
  f.telefone.addEventListener('input', () => { f.telefone.value = mascaraTelefone(f.telefone.value); });
  const max = new Date(); max.setFullYear(max.getFullYear() - 12); f.nascimento.max = max.toISOString().slice(0, 10); f.nascimento.min = '1900-01-01';
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault(); erro.hidden = true;
    const falha = (m, el) => { erro.textContent = m; erro.hidden = false; el?.focus(); };
    if (f.nome.value.trim().length < 2) return falha('Informe seu nome.', f.nome);
    if (![10, 11].includes(soDigitos(f.telefone.value).length)) return falha('Informe um celular válido com DDD.', f.telefone);
    if (f.email.value && !f.email.checkValidity()) return falha('E-mail inválido.', f.email);
    if (!f.aceite.checked) return falha('Aceite a política de privacidade para continuar.', f.aceite);
    const btn = qs('button[type=submit]', f); btn.disabled = true; btn.textContent = 'Enviando…';
    try {
      const { data, error } = await supabase.rpc('cliente_cadastrar', { p: {
        nome: f.nome.value.trim(), telefone: soDigitos(f.telefone.value), email: f.email.value.trim(), nascimento: f.nascimento.value,
        bairro: f.bairro.value.trim(), aceita_ofertas: f.aceita_ofertas.checked ? 'true' : 'false', aceite: 'true', site: f.site.value } });
      if (error || !data?.ok) throw new Error(data?.erro || 'Não foi possível cadastrar agora. Tente de novo em instantes.');
      track('cadastro_cliente', { ofertas: f.aceita_ofertas.checked });
      raiz.innerHTML = '<h2>Cadastro feito</h2><p class="muted">Obrigado. A gente avisa das novidades pelo WhatsApp, se você marcou essa opção.</p><p class="marca-acoes"><a class="btn btn-lg" href="cardapio.html">Ver o cardápio</a></p>';
      toast('Cadastro feito');
    } catch (e) { falha(e.message); btn.disabled = false; btn.textContent = 'Fazer cadastro'; }
  });
}
