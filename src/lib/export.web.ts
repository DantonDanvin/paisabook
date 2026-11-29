// Web: files are downloaded through the browser.
function download(filename: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function exportCsv(filename: string, csv: string) {
  download(filename, csv, 'text/csv;charset=utf-8');
}

export async function exportJson(filename: string, json: string) {
  download(filename, json, 'application/json');
}

// Opens the browser's file chooser and returns the chosen file's text, or null if cancelled.
export function pickTextFile(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      file.text().then(resolve, () => resolve(null));
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}

// Web: the report opens in the browser's print window, where "Save as PDF" makes the file.
export async function exportPdf(filename: string, html: string) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  // The browser suggests the page title as the file name.
  frame.srcdoc = html.replace(/<title>.*?<\/title>/, `<title>${filename.replace(/\.pdf$/, '')}</title>`);
  frame.onload = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 60000);
  };
  document.body.appendChild(frame);
}
