// Windows-App des Bauportals (08.12.2026, wie im alten Bauportal „App installieren“): Adresse des neuesten Installers aus den
// Freigaben des Repos MatthiasKnauff/Bauportal_App. Das Bauportal fragt GitHub (öffentlich, ohne Schlüssel), höchstens alle 10 Minuten.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { Ablehnung } from './protokoll';

export const WINDOWS_APP_REPO = 'MatthiasKnauff/Bauportal_App';
const MERKEN_MS = 10 * 60_000;

export interface WindowsApp { version: string; url: string; datum: string }

type Freigabe = { tag_name: string; published_at: string; draft?: boolean; prerelease?: boolean; assets: { name: string; browser_download_url: string }[] };

/** Neueste Freigabe mit Installer (…-setup.exe) – ohne Entwürfe und Vorabversionen */
export function neuesterInstaller(freigaben: Freigabe[]): WindowsApp | null {
  for (const f of freigaben) {
    if (f.draft || f.prerelease) continue;
    const a = f.assets.find((x) => /-setup\.exe$/i.test(x.name));
    if (a) return { version: f.tag_name.replace(/^v/, ''), url: a.browser_download_url, datum: f.published_at };
  }
  return null;
}

export function windowsAppRouten(app: FastifyInstance, e: { nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }) {
  let gemerkt: { zeit: number; wert: WindowsApp | null } | null = null;
  app.get('/api/windows-app', { preHandler: e.nurAngemeldet }, async () => {
    if (!gemerkt || Date.now() - gemerkt.zeit > MERKEN_MS) {
      let r: Response;
      try { r = await fetch(`https://api.github.com/repos/${WINDOWS_APP_REPO}/releases?per_page=10`, { signal: AbortSignal.timeout(15000), headers: { accept: 'application/vnd.github+json', 'user-agent': 'bauportal' } }); }
      catch { throw new Ablehnung('Der Server des Bauportals erreicht GitHub gerade nicht – bitte später noch einmal'); }
      if (!r.ok) throw new Ablehnung(`Die Abfrage bei GitHub ist fehlgeschlagen (Fehler ${r.status})`);
      gemerkt = { zeit: Date.now(), wert: neuesterInstaller((await r.json()) as Freigabe[]) };
    }
    return { app: gemerkt.wert };   // null: noch keine Freigabe mit Installer
  });
}
