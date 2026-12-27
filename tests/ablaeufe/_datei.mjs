// Datei wählen in einem Ablauf: auf den Knopf klicken, der die Dateiwahl öffnet, und die Dateien nehmen (Baustein dateiwahl.ts – die Apps haben kein eigenes Dateifeld)
export async function datei(a, knopf, dateien) { const [w] = await Promise.all([a.waitForEvent('filechooser'), knopf.click()]); await w.setFiles(dateien); }
