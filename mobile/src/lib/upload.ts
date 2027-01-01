import { File, UploadType } from "expo-file-system";

/** A file on the phone as the form the website's upload routes take. */
export async function fileForm(uri: string) {
  const form = new FormData();
  form.append("file", new File(uri) as unknown as Blob);
  return form;
}

/** Sends a file as the body of a PUT, telling `onProgress` how far it is (0–100). Returns what the server answered. */
export async function putFile(uri: string, url: string, headers: Record<string, string>, onProgress: (percent: number) => void) {
  const { status, body } = await new File(uri).upload(url, {
    httpMethod: "PUT",
    uploadType: UploadType.BINARY_CONTENT,
    headers,
    onProgress: ({ bytesSent, totalBytes }) => onProgress(totalBytes > 0 ? Math.round((bytesSent / totalBytes) * 100) : 0),
  });
  return { ok: status >= 200 && status < 300, body };
}
