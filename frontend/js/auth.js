// auth.js — Lógica das abas de Login/Cadastro, toggle de senha e validação de sessão (/api/auth/me)

import { apiRequest, consumeAuthNotice, logoutSession } from './api.js';
import { attachPasswordToggle, renderFeedbackBanner, showToast } from './icons.js';
import { initNavbar } from './navbar.js';

function bootstrapAuth() {
  const authCard = document.getElementById('auth-card');
  const sessionPanel = document.getElementById('session-panel');
  const tabButtons = document.querySelectorAll('[data-auth-tab]');
  const form = document.getElementById('login-form');
  const nomeField = document.getElementById('nome-field');
  const nomeInput = document.getElementById('nome');
  const emailInput = document.getElementById('email');
  const senhaInput = document.getElementById('senha');
  const senhaHint = document.getElementById('senha-hint');
  const termosField = document.getElementById('termos-field');
  const aceiteTermosInput = document.getElementById('aceite-termos');
  const submitBtn = document.getElementById('auth-submit-btn');
  const submitLabel = document.getElementById('auth-submit-label');
  const submitIcon = document.getElementById('auth-submit-icon');
  const feedbackEl = document.getElementById('auth-feedback');

  const sessionNome = document.getElementById('session-nome');
  const sessionEmail = document.getElementById('session-email');
  const sessionPerfil = document.getElementById('session-perfil');
  const adminPanelLink = document.getElementById('admin-panel-link');
  const logoutBtn = document.getElementById('logout-btn');

  let currentMode = 'login';
  let spinnerEl = null;

  // Botão mostrar/ocultar senha idempotente
  attachPasswordToggle(senhaInput);

  function setFeedback(message, type = 'error') {
    renderFeedbackBanner(feedbackEl, message, type);
  }

  function setLoading(isLoading) {
    if (!submitBtn || !submitLabel) return;
    submitBtn.disabled = isLoading;

    if (isLoading) {
      submitLabel.textContent = currentMode === 'register' ? 'Criando conta...' : 'Entrando...';
      submitIcon?.classList.add('hidden');
      if (!spinnerEl) {
        spinnerEl = document.createElement('span');
        spinnerEl.className = 'btn-spinner';
        spinnerEl.setAttribute('aria-hidden', 'true');
      }
      if (!submitBtn.contains(spinnerEl)) {
        submitBtn.appendChild(spinnerEl);
      }
    } else {
      spinnerEl?.remove();
      submitIcon?.classList.remove('hidden');
      submitLabel.textContent =
        currentMode === 'register' ? 'Criar conta' : 'Entrar';
    }
  }

  function setMode(mode) {
    currentMode = mode === 'register' ? 'register' : 'login';
    setFeedback('');

    tabButtons.forEach((btn) => {
      const isActive = btn.dataset.authTab === currentMode;
      btn.classList.toggle('auth-tab-active', isActive);
      btn.dataset.state = isActive ? 'active' : 'idle';
      btn.setAttribute('aria-selected', String(isActive));
    });

    const isRegister = currentMode === 'register';
    nomeField?.classList.toggle('hidden', !isRegister);
    senhaHint?.classList.toggle('hidden', !isRegister);
    termosField?.classList.toggle('hidden', !isRegister);

    if (nomeInput) {
      nomeInput.required = isRegister;
    }
    if (aceiteTermosInput) {
      aceiteTermosInput.required = isRegister;
    }
    if (senhaInput) {
      senhaInput.minLength = isRegister ? 8 : 1;
      senhaInput.autocomplete = isRegister ? 'new-password' : 'current-password';
    }
    if (submitLabel) {
      submitLabel.textContent = isRegister ? 'Criar Conta Gratuita' : 'Entrar na Plataforma';
    }
  }

  function showSession(usuario) {
    if (!authCard || !sessionPanel) return;
    if (sessionNome) sessionNome.textContent = usuario.nome;
    if (sessionEmail) sessionEmail.textContent = usuario.email;
    if (sessionPerfil) {
      const isCurador = usuario.perfil === 'ADMIN' || usuario.perfil === 'INSTRUTOR';
      sessionPerfil.textContent = usuario.perfil;
      sessionPerfil.className = 'aero-badge';
      sessionPerfil.dataset.variant = isCurador ? 'accent' : 'active';
    }

    if (adminPanelLink) {
      const isCurador = usuario.perfil === 'ADMIN' || usuario.perfil === 'INSTRUTOR';
      adminPanelLink.classList.toggle('hidden', !isCurador);
      adminPanelLink.classList.toggle('inline-flex', isCurador);
    }

    authCard.classList.add('hidden');
    sessionPanel.classList.remove('hidden');
  }

  function showAuthForm() {
    if (!authCard || !sessionPanel) return;
    sessionPanel.classList.add('hidden');
    authCard.classList.remove('hidden');
  }

  const ALLOWED_NEXT_PATHS = new Set([
    '/index.html',
    '/dashboard.html',
    '/estudos.html',
    '/simulado.html',
    '/admin.html',
  ]);

  function resolveSafeNextUrl() {
    try {
      const params = new URLSearchParams(window.location.search);
      const raw = params.get('next');
      if (!raw) return '';
      if (
        raw.includes('\\') ||
        raw.includes('//') ||
        raw.includes(':') ||
        /[\r\n]/.test(raw) ||
        /%5c/i.test(raw)
      ) {
        return '';
      }
      if (!raw.startsWith('./') && !raw.startsWith('/')) {
        return '';
      }
      const parsed = new URL(raw, window.location.origin);
      if (parsed.origin !== window.location.origin) return '';
      if (!ALLOWED_NEXT_PATHS.has(parsed.pathname)) return '';

      if (parsed.pathname === '/estudos.html' && parsed.searchParams.has('deck')) {
        const deckCode = parsed.searchParams.get('deck') || '';
        if (!/^[A-Za-z0-9]{6,16}$/.test(deckCode)) return '';
      }
      return `.${parsed.pathname}${parsed.search}`;
    } catch {
      return '';
    }
  }

  async function verifyExistingSession() {
    try {
      const data = await apiRequest('/auth/me', { method: 'GET' });
      if (data?.usuario) {
        const nextUrl = resolveSafeNextUrl();
        if (nextUrl) {
          window.location.href = nextUrl;
          return;
        }
        showSession(data.usuario);
        return;
      }
      showAuthForm();
    } catch (err) {
      showAuthForm();
      initNavbar(null);
      const notice = consumeAuthNotice() || (err?.status === 403 ? err.message : '');
      if (notice) setFeedback(notice, 'warning');
    }
  }

  tabButtons.forEach((btn) => {
    btn.addEventListener('click', () => setMode(btn.dataset.authTab));
  });

  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      await logoutSession();
      form?.reset();
      setMode('login');
      showAuthForm();
      initNavbar(null);
      setFeedback('Sessão encerrada com segurança.', 'info');
      showToast('Você saiu da sua conta.', 'info');
    });
  }

  if (form) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      setFeedback('');

      const email = emailInput?.value.trim() || '';
      const senha = senhaInput?.value || '';

      if (currentMode === 'register') {
        const nome = nomeInput?.value.trim() || '';
        if (nome.length < 2) {
          setFeedback('Informe seu nome completo (pelo menos 2 caracteres).', 'error');
          nomeInput?.focus();
          return;
        }
        if (senha.length < 8) {
          setFeedback('A senha deve ter pelo menos 8 caracteres.', 'error');
          senhaInput?.focus();
          return;
        }
        if (!aceiteTermosInput?.checked) {
          setFeedback('Você precisa aceitar os Termos de Uso e a Política de Privacidade.', 'error');
          aceiteTermosInput?.focus();
          return;
        }
      }

      setLoading(true);
      try {
        const endpoint = currentMode === 'register' ? '/auth/register' : '/auth/login';
        const payload =
          currentMode === 'register'
            ? {
                nome: nomeInput?.value.trim() || '',
                email,
                senha,
                termos_aceitos: Boolean(aceiteTermosInput?.checked),
              }
            : { email, senha };

        const data = await apiRequest(endpoint, {
          method: 'POST',
          body: JSON.stringify(payload),
        });

        // Novos cadastros entram com ativo = FALSE aguardando liberação manual do admin
        if (currentMode === 'register' && (data?.aguardando_aprovacao || !data?.usuario)) {
          form.reset();
          setMode('login');
          const pendingMsg =
            data?.message ||
            'Conta criada. Aguarde a liberação pela equipe para entrar.';
          setFeedback(pendingMsg, 'info');
          showToast('Conta criada. Aguardando liberação.', 'success');
          return;
        }

        const meData = await apiRequest('/auth/me', { method: 'GET' });
        const usuario = meData?.usuario || data.usuario;
        if (usuario?.tema_preferido) {
          const { syncThemeFromLogin } = await import('./theme.js');
          syncThemeFromLogin(usuario.tema_preferido);
        }

        const nextUrl = resolveSafeNextUrl();
        if (nextUrl) {
          window.location.href = nextUrl;
          return;
        }

        if (usuario?.perfil === 'ADMIN' || usuario?.perfil === 'INSTRUTOR') {
          showSession(usuario);
          initNavbar(usuario);
          showToast(`Olá, ${usuario.nome.split(' ')[0]}.`, 'success');
        } else {
          window.location.href = './dashboard.html';
        }
      } catch (err) {
        const isDisabled =
          err?.status === 403 ||
          String(err?.message || '').toLowerCase().includes('desabilitada');
        setFeedback(
          err.message || 'Não foi possível concluir a autenticação.',
          isDisabled ? 'warning' : 'error'
        );
      } finally {
        setLoading(false);
      }
    });
  }

  const params = new URLSearchParams(window.location.search);
  setMode(params.get('tab') === 'register' ? 'register' : 'login');
  verifyExistingSession();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrapAuth);
} else {
  bootstrapAuth();
}
