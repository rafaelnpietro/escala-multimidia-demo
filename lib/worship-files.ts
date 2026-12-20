import { FormError } from "./form-result";

const mb = 1024 * 1024;
export const maxWorshipFiles = 5;
export const maxNoticeBytes = 4 * mb;
const officeLegacy = "d0cf11e0a1b11ae1";
const zip = "504b0304";
const signatures: Record<string, string[]> = {
  pdf: ["255044462d"], doc: [officeLegacy], docx: [zip], ppt: [officeLegacy], pptx: [zip],
  jpg: ["ffd8ff"], jpeg: ["ffd8ff"], png: ["89504e470d0a1a0a"], gif: ["474946383761", "474946383961"],
  webp: ["52494646"], bmp: ["424d"], tif: ["49492a00", "4d4d002a"], tiff: ["49492a00", "4d4d002a"],
};
export const noticeFileAccept = Object.keys(signatures).map(type => "." + type).join(",");

export function selectedFiles(form: FormData, field: string) {
  return form.getAll(field).filter((file): file is File => typeof file !== "string" && !!file.name);
}

export async function noticeFiles(form: FormData) {
  const files = selectedFiles(form, "attachments");
  if (files.length > maxWorshipFiles || files.some(file => !file.size)
      || files.reduce((sum, file) => sum + file.size, 0) > maxNoticeBytes) {
    throw new FormError("Envie até 5 arquivos por aviso, com até 4 MB no total.");
  }
  return Promise.all(files.map(async file => {
    const filename = Array.from(file.name.split(/[\\/]/).at(-1)!.replace(/[\u0000-\u001f\u007f]/g, "").trim()).slice(0, 220).join("");
    const extension = filename.split(".").at(-1)?.toLowerCase() ?? "";
    const data = Buffer.from(await file.arrayBuffer());
    const header = data.subarray(0, 8).toString("hex");
    if (!Object.hasOwn(signatures, extension) || !signatures[extension].some(signature => header.startsWith(signature))
      || (extension === "webp" && data.toString("ascii", 8, 12) !== "WEBP")
      || (extension === "docx" && !data.includes("word/document.xml"))
      || (extension === "pptx" && !data.includes("ppt/presentation.xml"))) {
      throw new FormError("Envie arquivos PDF, Word, PowerPoint ou imagens nos formatos indicados.");
    }
    return { filename, size: file.size, data };
  }));
}
