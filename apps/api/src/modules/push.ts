import { connect } from 'node:http2';
import { importPKCS8, SignJWT } from 'jose';
import { env } from '../config/env';
import { DeviceToken } from '../db/models';
import { logger } from '../lib/logger';

const configured = Boolean(env.APNS_KEY && env.APNS_KEY_ID && env.APNS_TEAM_ID && env.APNS_BUNDLE_ID);
let jwt: { value: string; at: number } | null = null;

async function apnsToken() {
  // Apple rejects provider tokens older than an hour and throttles ones refreshed too often.
  if (jwt && Date.now() - jwt.at < 45 * 60_000) return jwt.value;
  const key = await importPKCS8(env.APNS_KEY!.replaceAll('\\n', '\n'), 'ES256');
  const value = await new SignJWT({}).setProtectedHeader({ alg: 'ES256', kid: env.APNS_KEY_ID! }).setIssuer(env.APNS_TEAM_ID!).setIssuedAt().sign(key);
  jwt = { value, at: Date.now() };
  return value;
}

export async function sendPush(n: { userIds: string[]; title: string; body: string; complaintId?: string }) {
  if (!configured) return;
  const devices = await DeviceToken.find({ user: { $in: n.userIds }, platform: 'ios' }).lean();
  if (!devices.length) return;
  const token = await apnsToken();
  const client = connect(env.APNS_SANDBOX ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com');
  client.on('error', (err) => logger.warn({ err: err.message }, 'apns connection error'));
  const payload = JSON.stringify({ aps: { alert: { title: n.title, body: n.body }, sound: 'default' }, complaintId: n.complaintId });
  try {
    await Promise.all(
      devices.map(
        (d) =>
          new Promise<void>((resolve) => {
            const req = client.request({
              ':method': 'POST',
              ':path': `/3/device/${encodeURIComponent(d.token)}`,
              authorization: `bearer ${token}`,
              'apns-topic': env.APNS_BUNDLE_ID!,
              'apns-push-type': 'alert',
            });
            req.setTimeout(10_000, () => req.close());
            req.on('response', (h) => {
              if (h[':status'] === 410) void DeviceToken.deleteOne({ _id: d._id }).exec();
            });
            req.on('error', () => resolve());
            req.on('close', () => resolve());
            req.resume();
            req.end(payload);
          }),
      ),
    );
  } finally {
    client.close();
  }
}
