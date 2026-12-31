// Excluir conta e dados (página pública exigida pela Play Store; link em Minha conta, no rodapé e na política).
// Não existe exclusão automática no banco: o pedido entra pelo mesmo canal do "Fale conosco" (RPC contato_enviar,
// tipo 'contato') e a equipe confere e apaga. O botão "deste aparelho" age na hora, só no navegador.
import { montarLayout, montarFooter } from '../ui.js';
import { qs, toast } from '../util.js';
import { hidratarIcones } from '../icons.js';
import { cancelarPush } from '../api.js';
import { camposContatoHTML, rodapeFormHTML, ligarFormulario, sucesso } from '../institucional.js';

montarLayout({ pagina: 'excluir', modo: 'site' });
montarFooter();
hidratarIcones();

const form = qs('[data-form="excluir"]');
form.innerHTML = camposContatoHTML({ email: false }) + `
  <div class="campo"><label for="f-msg">O que apagar</label><select id="f-msg" name="mensagem">
    <option value="PRIVACIDADE (LGPD): excluir a conta do Clube e os dados pessoais dos pedidos.">Conta do Clube e dados dos pedidos</option>
    <option value="PRIVACIDADE (LGPD): excluir só a conta do Clube (cadastro, PIN e saldo).">Só a conta do Clube</option>
    <option value="PRIVACIDADE (LGPD): parar de receber promoções, mantendo a conta.">Só parar de receber promoções</option>
  </select></div>
  <label class="check"><input type="checkbox" name="ciente"> Entendo que o saldo de cashback se perde se a conta for excluída</label>
  ${rodapeFormHTML('Enviar pedido')}`;
ligarFormulario(form, 'contato', {
  validar: (f) => (f.elements.mensagem.selectedIndex < 2 && !f.elements.ciente.checked ? 'Marque que você entende que o saldo se perde.' : ''),
  aoEnviar: (r) => sucesso(form, r, 'Recebemos o seu pedido. A equipe fala com você pelo WhatsApp para confirmar. Nada foi apagado ainda.'),
});

qs('[data-apagar-aparelho]').addEventListener('click', async (ev) => {
  const b = ev.currentTarget; b.disabled = true;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    if (sub) { await cancelarPush(sub.endpoint).catch(() => {}); await sub.unsubscribe(); }
  } catch {}
  try {
    // ses_cookies é só "já vi o aviso": fica. ses_app (sessionStorage) diz que é o app: fica.
    Object.keys(localStorage).filter((k) => k.startsWith('ses_') && k !== 'ses_cookies').forEach((k) => localStorage.removeItem(k));
    Object.keys(sessionStorage).filter((k) => k.startsWith('ses_') && k !== 'ses_app').forEach((k) => sessionStorage.removeItem(k));
    form.reset(); ['nome', 'telefone'].forEach((k) => { if (form.elements[k]) form.elements[k].value = ''; });
    toast('Pronto. Os dados deste aparelho foram apagados.');
  } catch { toast('Não deu para apagar agora. Use as configurações do navegador.', 'erro', 5000); }
  b.disabled = false;
});
