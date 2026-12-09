import type { Env } from '../env';
import { getOptionsMap } from './options';

interface TurnstileVerifyResponse {
  success: boolean;
  'error-codes'?: string[];
}

export async function verifyTurnstileIfEnabled(
  env: Env,
  token: string | undefined,
  remoteIp: string,
): Promise<{ ok: boolean; error?: string }> {
  const opts = await getOptionsMap(env);
  if (opts.turnstile_enabled !== '1' || !env.TURNSTILE_SECRET_KEY) {
    return { ok: true };
  }

  if (!token || !token.trim()) {
    return { ok: false, error: '请完成人机验证 (Turnstile)' };
  }

  const form = new URLSearchParams();
  form.set('secret', env.TURNSTILE_SECRET_KEY);
  form.set('response', token.trim());
  if (remoteIp && remoteIp !== 'unknown') {
    form.set('remoteip', remoteIp);
  }

  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: form,
    });
    const data = (await res.json()) as TurnstileVerifyResponse;
    if (!data.success) {
      return { ok: false, error: '人机验证失败，请重试' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Turnstile 验证服务暂不可用' };
  }
}
