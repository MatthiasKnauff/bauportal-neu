// Gebäudemodell → „Assistent“: für Abläufe, die nicht die fünf Schritte prüfen – öffnet ihn, trägt das Baujahr ein, wenn es fehlt, und stellt auf
// „alles auf einer Seite“.
export async function assistentAlles(a, jahr = '1975') {
  await a.getByRole('tab', { name: 'Assistent', exact: true }).click(); await a.locator('.gw').waitFor({ timeout: 15000 }); await a.waitForTimeout(600);
  const weiter = a.getByRole('button', { name: 'Übernehmen und weiter' }), alles = a.getByRole('button', { name: 'alles auf einer Seite' });
  if (await weiter.count() && !(await alles.count())) { await a.locator('.gw').getByLabel('Baujahr').fill(jahr); await weiter.click(); await a.waitForTimeout(600); }
  if (await alles.count()) await alles.click();
  await a.waitForTimeout(600);
}
