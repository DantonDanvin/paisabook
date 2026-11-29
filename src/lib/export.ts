import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

// Android/iOS: each export is written to a temporary file and handed to the share sheet
// (save to Files, send by WhatsApp, email, Drive…).

function fresh(filename: string): File {
  const file = new File(Paths.cache, filename);
  if (file.exists) file.delete();
  return file;
}

async function shareText(filename: string, text: string, mimeType: string) {
  const file = fresh(filename);
  file.create();
  await file.write(text);
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: 'Export PaisaBook data' });
}

export async function exportCsv(filename: string, csv: string) {
  await shareText(filename, csv, 'text/csv');
}

export async function exportJson(filename: string, json: string) {
  await shareText(filename, json, 'application/json');
}

// Opens the phone's file chooser and returns the chosen file's text, or null if cancelled.
export async function pickTextFile(): Promise<string | null> {
  const picked = await File.pickFileAsync({ mimeTypes: ['application/json', 'text/plain', 'application/octet-stream'] });
  if (picked.canceled) return null;
  return await picked.result.text();
}

export async function exportPdf(filename: string, html: string) {
  // The printer saves the PDF under a random name in a folder of its own, which the app is
  // not allowed to move files out of. So it also hands back the PDF's contents, and those
  // are written to a file with a readable name.
  const { uri, base64 } = await Print.printToFileAsync({ html, base64: true });
  let shareUri = uri;
  if (base64) {
    try {
      const file = fresh(filename);
      file.create();
      await file.write(base64, { encoding: 'base64' });
      shareUri = file.uri;
    } catch {
      // Could not make the nicely named copy: share the printer's own file instead.
    }
  }
  await Sharing.shareAsync(shareUri, { mimeType: 'application/pdf', dialogTitle: 'Export PaisaBook data' });
}
