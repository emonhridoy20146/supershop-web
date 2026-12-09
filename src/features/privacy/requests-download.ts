import { toast } from "sonner";
import { errorMessage } from "@/features/settings/common";
import { api, type RequestOptions } from "@/lib/api";
import { saveBlob } from "@/lib/download";

/** The copy of a customer's data (CUS-09), built by the API when asked for. */
export async function downloadRequestCopy(
  path: string,
  number: string,
  options: RequestOptions = {},
): Promise<void> {
  try {
    const { blob, fileName } = await api.download(path, `${number}.xlsx`, options);
    saveBlob(fileName, blob);
  } catch (failure) {
    toast.error(errorMessage(failure));
  }
}
