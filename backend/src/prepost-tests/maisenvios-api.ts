import { Injectable } from '@nestjs/common';
import { INTERNAL_LOGIN } from './accounts';

// Cliente da API da Mais Envios, usada como uma caixa-preta: este projeto não
// importa nada do código de lá, só chama as mesmas rotas que o portal e os
// clientes usam (backend/src/docs/integration-guide.md no maisenvios).

export type EnvironmentKey = 'qa' | 'production';

export interface Environment {
  key: EnvironmentKey;
  name: string;
  url: string;
  // Só no QA o sistema cria pré-postagens de verdade.
  allowsCreation: boolean;
}

export function environments(): Environment[] {
  return [
    {
      key: 'qa',
      name: 'QA',
      url: process.env.MAISENVIOS_QA_URL || 'https://teste.portalmaisenvios.com.br/api',
      allowsCreation: true,
    },
    {
      key: 'production',
      name: 'Produção',
      url: process.env.MAISENVIOS_PRODUCTION_URL || 'https://portalmaisenvios.com.br/api',
      allowsCreation: false,
    },
  ];
}

export function environmentOf(key: string): Environment | undefined {
  return environments().find((item) => item.key === key);
}

// Todas as contas de teste usam a mesma senha, definida só no .env.
export function testPassword(): string | null {
  return process.env.MAISENVIOS_TEST_PASSWORD || null;
}

// Provisório: enquanto a conta qapreco.interno não existe no portal, as chamadas
// dela podem ir com outro usuário interno (MAISENVIOS_INTERNAL_LOGIN), com a
// senha de MAISENVIOS_INTERNAL_PASSWORD ou, sem ela, a das contas de teste.
function internalOverride(): string | null {
  return process.env.MAISENVIOS_INTERNAL_LOGIN?.trim() || null;
}

// Login que de fato entra no portal no lugar da conta de teste `username`.
export function effectiveLogin(username: string): string {
  return username === INTERNAL_LOGIN ? (internalOverride() ?? username) : username;
}

export function passwordFor(username: string): string | null {
  if (username === INTERNAL_LOGIN && internalOverride()) return process.env.MAISENVIOS_INTERNAL_PASSWORD || testPassword();
  return testPassword();
}

// `inconclusive`: não deu para saber o que a Mais Envios responderia (rede,
// login, erro interno). Uma recusa de negócio (4xx) não é inconclusiva.
export class MaisEnviosError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly inconclusive = status === 0 || status === 401 || status >= 500,
  ) {
    super(message);
  }
}

const TIMEOUT_MS = 30000;
// O token vale 48 horas; renova antes.
const TOKEN_TTL_MS = 40 * 60 * 60 * 1000;

// A Mais Envios às vezes responde { message: 'error', error: 'Usuário e senha são
// inválidos!' }: nesse caso o texto que explica está em `error`.
function messageOf(body: unknown, fallback: string): string {
  if (body && typeof body === 'object' && 'message' in body) {
    const { message, error } = body as { message: unknown; error?: unknown };
    if (Array.isArray(message)) return message.map(String).join('; ');
    if (message === 'error' && typeof error === 'string' && error) return error;
    if (message) return String(message);
  }
  if (typeof body === 'string' && body.trim()) return body.trim().slice(0, 500);
  return fallback;
}

// A busca de clientes do portal monta o SQL com o texto digitado: só passam
// letras, números, espaço e a pontuação de CNPJ.
export function safeSearchTerm(term: string) {
  return term.replace(/[^\p{L}\p{N} .\-/]/gu, '').trim().slice(0, 60);
}

@Injectable()
export class MaisEnviosApi {
  private readonly tokens = new Map<string, { token: string; expiresAt: number }>();

  private async login(environment: Environment, account: string): Promise<string> {
    const username = effectiveLogin(account);
    const cacheKey = `${environment.key}|${username}`;
    const cached = this.tokens.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.token;

    const password = passwordFor(account);
    if (!password) throw new MaisEnviosError(0, 'Defina MAISENVIOS_TEST_PASSWORD no .env da API', true);
    const { status, body } = await this.send(environment, 'POST', '/auth/login', null, { username, password });
    if (status >= 400 && username !== account) {
      throw new MaisEnviosError(
        status,
        `Login de ${username} no ${environment.name} recusado (${messageOf(body, `HTTP ${status}`)}). ` +
          'Confira MAISENVIOS_INTERNAL_LOGIN e a senha dele no .env da API',
        true,
      );
    }
    if (status >= 400) {
      throw new MaisEnviosError(
        status,
        `Login de ${username} no ${environment.name} recusado (${messageOf(body, `HTTP ${status}`)}). ` +
          'O sistema entra com as contas de teste, não com o seu usuário: a conta precisa existir no portal ' +
          'com a senha de MAISENVIOS_TEST_PASSWORD (veja docs/contas-de-teste.md)',
        true,
      );
    }
    // A resposta é o token em texto puro.
    const token = typeof body === 'string' ? body.replace(/^"|"$/g, '').trim() : '';
    if (!token) throw new MaisEnviosError(status, `Login de ${username} não devolveu o token`, true);
    this.tokens.set(cacheKey, { token, expiresAt: Date.now() + TOKEN_TTL_MS });
    return token;
  }

  private async send(environment: Environment, method: string, path: string, token: string | null, body?: unknown) {
    const headers: Record<string, string> = { accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (token) headers.authorization = `Bearer ${token}`;
    let response: Response;
    try {
      response = await fetch(`${environment.url}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      throw new MaisEnviosError(0, `Sem resposta do ${environment.name}: ${(error as Error).message}`);
    }
    const text = await response.text();
    let parsed: unknown = text;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      // Texto puro, como o token do login.
    }
    return { status: response.status, body: parsed };
  }

  // Chama a rota como a conta de teste `username`. Se o token tiver vencido,
  // entra de novo uma vez.
  async call<T = unknown>(environment: Environment, username: string, method: string, path: string, body?: unknown): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const token = await this.login(environment, username);
      const response = await this.send(environment, method, path, token, body);
      if (response.status === 401 && attempt === 0) {
        this.tokens.delete(`${environment.key}|${effectiveLogin(username)}`);
        continue;
      }
      if (response.status >= 400) {
        throw new MaisEnviosError(response.status, messageOf(response.body, `HTTP ${response.status}`));
      }
      return response.body as T;
    }
  }

  forgetTokens() {
    this.tokens.clear();
  }
}
