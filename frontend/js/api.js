// api.js — Cliente HTTP (fetch) com cookie HttpOnly (SameSite=Lax), proteção CSRF e revogação imediata

const API_BASE_URL = '/api';
const LEGACY_TOKEN_KEY = 'aero_simulados_token';
const AUTH_NOTICE_KEY = 'aero_auth_notice';

export class ApiError extends Error {
  constructor(message, status, data = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

export function clearLegacyToken() {
  try {
    localStorage.removeItem(LEGACY_TOKEN_KEY);
  } catch {
    // Ignora erro de storage
  }
}

// Limpa ativamente qualquer chave legada de token do localStorage
clearLegacyToken();

export function setAuthNotice(message) {
  try {
    if (message) sessionStorage.setItem(AUTH_NOTICE_KEY, message);
  } catch {
    // Ignora erro de storage
  }
}

export function consumeAuthNotice() {
  try {
    const msg = sessionStorage.getItem(AUTH_NOTICE_KEY);
    if (msg) sessionStorage.removeItem(AUTH_NOTICE_KEY);
    return msg || '';
  } catch {
    return '';
  }
}

function isPublicPagePath() {
  const path = window.location.pathname.toLowerCase();
  return path === '/' || path.endsWith('/index.html') || path.endsWith('/login.html');
}

function handleAuthFailure(endpoint, status, data, message) {
  const isLoginOrRegister =
    endpoint.startsWith('/auth/login') || endpoint.startsWith('/auth/register');
  if (isLoginOrRegister) return;

  const isDisabledAccount =
    (status === 401 || status === 403) &&
    (data?.code === 'ACCOUNT_DISABLED' ||
      (typeof message === 'string' && message.toLowerCase().includes('conta desabilitada')));

  if (isDisabledAccount) {
    clearLegacyToken();
    setAuthNotice(message);
    if (!isPublicPagePath()) {
      window.location.href = './login.html';
    }
    return;
  }

  if (status === 401) {
    clearLegacyToken();
  }
}

export async function apiRequest(endpoint, options = {}) {
  const { headers: customHeaders = {}, ...fetchOptions } = options;

  const headers = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    ...customHeaders,
  };

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    credentials: 'same-origin',
    ...fetchOptions,
    headers,
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const message = data?.error || data?.message || 'Erro inesperado ao comunicar com a API.';
    handleAuthFailure(endpoint, response.status, data, message);
    throw new ApiError(message, response.status, data);
  }

  return data;
}

export async function apiUpload(endpoint, formData) {
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: formData,
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const message = data?.error || data?.message || 'Erro ao enviar arquivo para a API.';
    handleAuthFailure(endpoint, response.status, data, message);
    throw new ApiError(message, response.status, data);
  }

  return data;
}

export async function logoutSession() {
  clearLegacyToken();
  try {
    await apiRequest('/auth/logout', { method: 'POST' });
  } catch {
    // Ignora falha de rede ao encerrar sessão localmente
  }
}
