import {
  extractBearer,
  verifyAdminToken,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/security.ts';

export default function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const envPass = Boolean((process.env.ADMIN_PASSCODE || '').trim());
  const authenticated = verifyAdminToken(extractBearer(req));
  res.status(200).json({
    configured: true,
    needsSetup: false,
    envControlled: envPass,
    authenticated,
    serverless: true,
  });
}
