import {
  issueAdminToken,
  parseJsonBody,
  verifyAdminPassword,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/security.ts';

export default function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const body = parseJsonBody<{ password?: unknown }>(req.body);
  const password = typeof body.password === 'string' ? body.password : '';
  if (!password.trim()) {
    res.status(400).json({ error: 'Parolni kiriting.' });
    return;
  }
  if (!verifyAdminPassword(password)) {
    res.status(401).json({ error: "Parol noto'g'ri." });
    return;
  }
  const token = issueAdminToken();
  res.status(200).json({ token });
}
