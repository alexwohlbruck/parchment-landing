import { addTemplate, addTypeTemplate, defineNuxtModule } from "nuxt/kit";
import { fetchLegalDocuments, type LegalDocuments } from "../app/lib/legal/legal-source";

/** Pulls the privacy policy and terms from the parchment repo at build time; a failed fetch fails the build. */
export default defineNuxtModule({
  meta: { name: "legal-documents" },
  async setup(_, nuxt) {
    const documents: LegalDocuments = nuxt.options._prepare ? { privacy: "", terms: "" } : await fetchLegalDocuments();
    addTemplate({
      filename: "legal-documents.mjs",
      write: true,
      getContents: () => `export default ${JSON.stringify(documents)};`,
    });
    addTypeTemplate({
      filename: "types/legal-documents.d.ts",
      getContents: () =>
        'declare module "#build/legal-documents.mjs" {\n  const documents: { privacy: string; terms: string };\n  export default documents;\n}\n',
    });
  },
});
