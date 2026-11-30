import { randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Request, Response } from 'express';
import { config } from '../config.js';

interface GoogleTokens {
  access_token: string;
  refresh_token?: string;
  scope?: string;
  token_type?: string;
  expiry_date?: number;
}

const pendingStates = new Map<string, number>();
const tokenPath = path.resolve(config.google.tokenStorePath);

function requiredOAuthConfig(): { clientId: string; clientSecret: string; redirectUri: string } {
  const { clientId, clientSecret, redirectUri } = config.google;
  if (!clientId || !clientSecret || !redirectUri) {
    throw new Error('Google OAuth is not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_REDIRECT_URI.');
  }
  return { clientId, clientSecret, redirectUri };
}

export function googleOAuthStart(_req: Request, res: Response): void {
  try {
    const { clientId, redirectUri } = requiredOAuthConfig();
    const state = randomBytes(32).toString('hex');
    pendingStates.set(state, Date.now() + 10 * 60 * 1000);
    const scopes = [
      'https://www.googleapis.com/auth/youtube.readonly',
      'https://www.googleapis.com/auth/youtube.upload',
      'https://www.googleapis.com/auth/yt-analytics.readonly',
    ];
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: scopes.join(' '),
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true',
      state,
    }).toString();
    res.redirect(url.toString());
  } catch (error) {
    res.status(500).send(error instanceof Error ? error.message : 'OAuth configuration error');
  }
}

export async function googleOAuthCallback(req: Request, res: Response): Promise<void> {
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  const expectedExpiry = pendingStates.get(state);
  pendingStates.delete(state);
  if (!state || !expectedExpiry || expectedExpiry < Date.now()) {
    res.status(400).send('OAuth state is invalid or expired. Start again at /oauth/google/start.');
    return;
  }
  if (typeof req.query.error === 'string') {
    res.status(400).send(`Google authorization was not completed: ${req.query.error}`);
    return;
  }
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  if (!code) {
    res.status(400).send('Google did not return an authorization code.');
    return;
  }

  try {
    const { clientId, clientSecret, redirectUri } = requiredOAuthConfig();
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    const payload = await response.json() as GoogleTokens & { error?: string; error_description?: string; expires_in?: number };
    if (!response.ok || !payload.access_token) {
      throw new Error(payload.error_description ?? payload.error ?? 'Google token exchange failed');
    }
    const tokens: GoogleTokens = {
      access_token: payload.access_token,
      refresh_token: payload.refresh_token,
      scope: payload.scope,
      token_type: payload.token_type,
      expiry_date: Date.now() + (payload.expires_in ?? 3600) * 1000,
    };
    await mkdir(path.dirname(tokenPath), { recursive: true });
    await writeFile(tokenPath, JSON.stringify(tokens, null, 2), { mode: 0o600 });
    res.status(200).send('<h2>BOBO YouTube connected</h2><p>Google authorization was saved. You can close this page and return to Claude.</p>');
  } catch (error) {
    console.error('Google OAuth callback failed:', error);
    res.status(500).send(error instanceof Error ? error.message : 'OAuth callback failed');
  }
}

export async function getGoogleAccessToken(): Promise<string> {
  const { clientId, clientSecret } = requiredOAuthConfig();
  let tokens: GoogleTokens;
  try {
    tokens = JSON.parse(await readFile(tokenPath, 'utf8')) as GoogleTokens;
  } catch {
    throw new Error('BOBO YouTube is not connected yet. Open https://YOUR-HOST/oauth/google/start and complete Google authorization.');
  }

  if (tokens.expiry_date && tokens.expiry_date > Date.now() + 60_000) return tokens.access_token;
  if (!tokens.refresh_token) {
    throw new Error('No Google refresh token is stored. Reconnect at /oauth/google/start and approve offline access.');
  }

  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: tokens.refresh_token,
      grant_type: 'refresh_token',
    }),
  });
  const payload = await response.json() as GoogleTokens & { error?: string; error_description?: string; expires_in?: number };
  if (!response.ok || !payload.access_token) {
    throw new Error(payload.error_description ?? payload.error ?? 'Google token refresh failed. Reconnect BOBO YouTube.');
  }
  tokens.access_token = payload.access_token;
  tokens.expiry_date = Date.now() + (payload.expires_in ?? 3600) * 1000;
  if (payload.scope) tokens.scope = payload.scope;
  await writeFile(tokenPath, JSON.stringify(tokens, null, 2), { mode: 0o600 });
  return tokens.access_token;
}

export function constantTimeTokenMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
