import { Request, Response } from 'express';

export function isWebClient(req: Request) {
  const web = (process.env.AUTH0_WEB_CLIENT_ID || process.env.VITE_AUTH0_CLIENT_ID)?.trim();
  const payload = req.auth?.payload;
  return Boolean(web && (payload?.azp || payload?.client_id) === web);
}

export function requireWebClient(req: Request, res: Response, next: () => void) {
  if (!isWebClient(req)) {
    res.status(403).json({ error: 'Use the Goal Tracker web app for this action' });
    return;
  }
  next();
}
