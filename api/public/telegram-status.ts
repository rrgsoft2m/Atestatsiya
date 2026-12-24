import { getTelegramEnv, type ApiRequest, type ApiResponse } from '../_lib/security.ts';

export default function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const tg = getTelegramEnv();
  res.status(200).json({ configured: tg.configured });
}
