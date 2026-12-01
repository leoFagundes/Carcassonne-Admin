import { deleteObject, getStorage, ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { FURNITURE_FOLDER } from "@/floorplan/furniture";

/** Nome de arquivo seguro: só letras, números, ponto, hífen e sublinhado. */
const safe = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\w.-]+/g, "-")
    .slice(0, 60) || "arquivo";

/** Envia um arquivo do modelo (o .glb ou uma imagem) para a pasta dos móveis. */
export async function uploadFurnitureFile(name: string, data: Blob, contentType: string): Promise<{ url: string; path: string }> {
  const path = `${FURNITURE_FOLDER}/${safe(name)}`;
  const fileRef = ref(getStorage(), path);
  await uploadBytes(fileRef, data, { contentType, cacheControl: "public, max-age=31536000" });
  return { url: await getDownloadURL(fileRef), path };
}

/** Apaga arquivos que não são mais usados (o que falhar só vira aviso no console). */
export async function deleteFurnitureFiles(paths: (string | undefined)[]): Promise<void> {
  await Promise.all(
    paths
      .filter((p): p is string => !!p && p.startsWith(`${FURNITURE_FOLDER}/`))
      .map((p) => deleteObject(ref(getStorage(), p)).catch((e) => console.warn("Não deu para apagar", p, e))),
  );
}
