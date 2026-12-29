// Das Programm, das ein Ablauf prüft (an seinem Port erkannt), mit denselben Einstellungen neu starten – nicht jedes andere, das daneben läuft.
// `programm(B)` merkt sich Aufruf und Einstellungen, solange es läuft; `beenden` und `starten` arbeiten damit.
import { existsSync, readdirSync, readFileSync, readlinkSync } from 'node:fs';
import { spawn } from 'node:child_process';
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const lies = (nr, was) => { try { return readFileSync(`/proc/${nr}/${was}`, 'utf8').split('\0').filter(Boolean); } catch { return []; } };
export function programm(B) {
  const port = new URL(B).port;
  const nr = readdirSync('/proc').find((n) => /^\d+$/.test(n) && lies(n, 'cmdline')[1] === 'dist/server.mjs' && (lies(n, 'environ').find((z) => z.startsWith('PORT=')) ?? 'PORT=8000') === `PORT=${port}`);
  const env = Object.fromEntries(lies(nr, 'environ').map((z) => [z.slice(0, z.indexOf('=')), z.slice(z.indexOf('=') + 1)]));
  const cwd = readlinkSync(`/proc/${nr}/cwd`), [befehl, ...rest] = lies(nr, 'cmdline');
  return {
    beenden: async () => { process.kill(Number(nr)); while (existsSync(`/proc/${nr}`)) await warte(200); },
    starten: async () => { spawn(befehl, rest, { cwd, env, detached: true, stdio: 'ignore' }).unref(); await warte(6000); },
  };
}
