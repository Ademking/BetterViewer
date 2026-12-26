import { createHash } from "crypto"
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "fs"
import path from "path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, type Plugin } from "vite"
import pkg from "./package.json"

/** Replace `from` in a library's code; fails the build if an update moved it. */
function swap(code: string, from: string | RegExp, to: string) {
  const out = code.replace(from, () => to)
  if (out === code) throw new Error(`Remote code fallback not found (library updated?): ${from}`)
  return out
}

/**
 * Extension build only: the libraries' built-in CDN addresses are never used
 * (we always pass our /vendor copies), but the Chrome Web Store rejects any
 * package that contains them. Point them at /vendor too.
 * scripts/build-extension.mjs checks that none is left.
 */
function noRemoteCode(): Plugin {
  return {
    name: "betterviewer-no-remote-code",
    apply: "build",
    transform(code, id) {
      const file = id.split("?")[0].replaceAll("\\", "/")
      if (file.endsWith("tesseract.js/src/worker/browser/defaultOptions.js"))
        return `module.exports = { ...require("../../constants/defaultOptions"), workerPath: "/vendor/tesseract/worker.min.js" };`
      // Without the blob: worker that runs importScripts() on any address.
      if (file.endsWith("tesseract.js/src/worker/browser/spawnWorker.js"))
        return "module.exports = ({ workerPath }) => new Worker(workerPath);"
      if (file.endsWith("@huggingface/transformers/dist/transformers.web.js"))
        return swap(
          swap(code, /`https:\/\/cdn\.jsdelivr\.net\/npm\/onnxruntime-web@[^`]*`/, '"/vendor/ort/"'),
          'wasmPathSuffix = ".asyncify"',
          'wasmPathSuffix = ""'
        )
    },
  }
}

/** Same for Tesseract's prebuilt worker, which is copied as is. */
const localTesseractWorker = (code: string) =>
  swap(
    swap(code, /"https:\/\/cdn\.jsdelivr\.net\/npm\/tesseract\.js-core@v"\.concat\(\w+\.substring\(1\)\)/, '"/vendor/tesseract-core"'),
    /"https:\/\/cdn\.jsdelivr\.net\/npm\/@tesseract\.js-data\/"\.concat\(\w+,\w+\?"\/4\.0\.0_best_int":"\/4\.0\.0"\)/,
    '"/vendor/tesseract-lang"'
  )

/**
 * OCR language data shipped with the extension: SHA-256 of each file.
 * Keep in sync with OCR_LANGUAGES in src/lib/ocr.ts.
 */
const OCR_DATA: Record<string, string> = {
  ara: "f4746c44b02342dd5b3d4f0198000f47d7c49f1a229e63e0f436c0592dcd9639",
  chi_sim: "b8a23f10c7de500891eb458a8adc9cc58ab7f242f08b7d149f5e9aea4ad5db7c",
  deu: "306c4280d0cbed46fbff727486bd43b92730181bae80f56941a091f363bdf28b",
  eng: "45b4cb346724ac1774f1c36f42f182b887bcdb28ebe63e6fff90ac41f3fcff91",
  fra: "d611139672b3752c7097e671e4a1d9209dfd37f2aeb081ef6487fba3351e9255",
  ita: "f702fcfad297ce028ede3626d1467b67939f23ff23595f9badd54681cf25a4d3",
  jpn: "2b63ebfbf1484de4a08ce53b29ef98a1c17658a93cbd38acb665d7d316d0be88",
  por: "dacebc1386ddaaf8389f81094236cca0d690897cde693d48cbdaa881c86e2b4c",
  rus: "f51f5edc992249ff9b70a227b22f242dfa47b2b1bbc7ae0ea74908640c101f6a",
  spa: "40be52f97b5d4eb7460073dc1f94cd546b27150333c0bf854ed7e7132db6bceb",
  tur: "384ba0dc28040451b7818d7d60e0a88df0d3003fa5a01d713a468779bc3d8c04",
}

/** One language file, downloaded at build time only, then kept in node_modules/.cache. */
async function ocrData(lang: string) {
  const dir = path.resolve(__dirname, "node_modules/.cache/ocr-data")
  const file = path.join(dir, `${lang}.traineddata.gz`)
  const valid = (data: Buffer) => createHash("sha256").update(data).digest("hex") === OCR_DATA[lang]
  if (existsSync(file)) {
    const cached = readFileSync(file)
    if (valid(cached)) return cached
  }
  const res = await fetch(`https://cdn.jsdelivr.net/npm/@tesseract.js-data/${lang}@1.0.0/4.0.0_best_int/${lang}.traineddata.gz`)
  if (!res.ok) throw new Error(`OCR data "${lang}": HTTP ${res.status}`)
  const data = Buffer.from(await res.arrayBuffer())
  if (!valid(data)) throw new Error(`OCR data "${lang}": wrong checksum`)
  mkdirSync(dir, { recursive: true })
  writeFileSync(file, data)
  return data
}

/**
 * Extension build only: extension pages may not load code from a CDN, so
 * the OCR engine (Tesseract) and ONNX Runtime (background removal) are
 * shipped under /vendor. See src/lib/platform.ts.
 */
function vendorAssets(): Plugin {
  const nm = (...p: string[]) => path.resolve(__dirname, "node_modules", ...p)
  const files: [string, string][] = [
    // SIMD and relaxed-SIMD engines only: every browser the extension
    // supports has SIMD, so the plain fallback would never load.
    ...readdirSync(nm("tesseract.js-core"))
      .filter((f) => f.endsWith("simd-lstm.wasm.js"))
      .map((f): [string, string] => [`vendor/tesseract-core/${f}`, nm("tesseract.js-core", f)]),
    // CPU-only runtime (14 MB instead of 27 MB for the WebGPU one), so
    // background removal in the extension always runs on the CPU.
    ["vendor/ort/ort-wasm-simd-threaded.mjs", nm("onnxruntime-web/dist/ort-wasm-simd-threaded.mjs")],
    ["vendor/ort/ort-wasm-simd-threaded.wasm", nm("onnxruntime-web/dist/ort-wasm-simd-threaded.wasm")],
  ]
  return {
    name: "betterviewer-vendor-assets",
    apply: "build",
    async generateBundle() {
      for (const [fileName, from] of files) this.emitFile({ type: "asset", fileName, source: readFileSync(from) })
      this.emitFile({
        type: "asset",
        fileName: "vendor/tesseract/worker.min.js",
        source: localTesseractWorker(readFileSync(nm("tesseract.js/dist/worker.min.js"), "utf8")),
      })
      await Promise.all(
        Object.keys(OCR_DATA).map(async (lang) => {
          const source = await ocrData(lang)
          this.emitFile({ type: "asset", fileName: `vendor/tesseract-lang/${lang}.traineddata.gz`, source })
        })
      )
    },
  }
}

const SITE_URL = "https://betterviewer.web.app/"
const SITE_TITLE = "BetterViewer: Fast, Simple, Easy image viewer"
const SITE_DESCRIPTION =
  "View, zoom, annotate and edit images right in your browser. Adjustments, crop, background removal and text extraction, all private and on your device."

/**
 * Web build: adds the search and social sharing tags (Open Graph, Twitter).
 * Extension and desktop builds: leave them out and drop the share image,
 * which they never need.
 */
function socialMeta(packaged: boolean): Plugin {
  let outDir = ""
  return {
    name: "betterviewer-social-meta",
    configResolved(config) {
      outDir = config.build.outDir
    },
    transformIndexHtml() {
      if (packaged) return []
      const image = `${SITE_URL}og.png`
      const meta = (attr: "name" | "property", key: string, content: string) => ({
        tag: "meta",
        attrs: { [attr]: key, content },
        injectTo: "head" as const,
      })
      return [
        { tag: "link", attrs: { rel: "canonical", href: SITE_URL }, injectTo: "head" },
        meta("property", "og:type", "website"),
        meta("property", "og:site_name", "BetterViewer"),
        meta("property", "og:url", SITE_URL),
        meta("property", "og:title", SITE_TITLE),
        meta("property", "og:description", SITE_DESCRIPTION),
        meta("property", "og:image", image),
        meta("property", "og:image:type", "image/png"),
        meta("property", "og:image:width", "1200"),
        meta("property", "og:image:height", "630"),
        meta("property", "og:image:alt", "BetterViewer, a fast, simple, easy image viewer"),
        meta("name", "twitter:card", "summary_large_image"),
        meta("name", "twitter:title", SITE_TITLE),
        meta("name", "twitter:description", SITE_DESCRIPTION),
        meta("name", "twitter:image", image),
      ]
    },
    closeBundle() {
      if (packaged) rmSync(path.resolve(outDir, "og.png"), { force: true })
    },
  }
}

/**
 * ONNX Runtime's code references its .wasm, so Vite copies it (about 27 MB)
 * into assets/. Nothing loads that copy: the web version fetches the runtime
 * from jsDelivr the first time background removal runs, and the extension
 * uses its own copy under /vendor. Drop it so it isn't shipped for nothing.
 */
function dropUnusedWasm(): Plugin {
  let outDir = ""
  return {
    name: "betterviewer-drop-unused-wasm",
    apply: "build",
    configResolved(config) {
      outDir = config.build.outDir
    },
    closeBundle() {
      const assets = path.resolve(outDir, "assets")
      for (const f of readdirSync(assets)) {
        if (/^ort-wasm.*\.wasm$/.test(f)) rmSync(path.join(assets, f))
      }
    },
  }
}

export default defineConfig(({ mode }) => {
  const extension = mode === "extension"
  // The Tauri app (src-tauri/), built by `npm run build:desktop`.
  const desktop = mode === "desktop"
  return {
    plugins: [
      react(),
      tailwindcss(),
      socialMeta(extension || desktop),
      dropUnusedWasm(),
      ...(extension ? [noRemoteCode(), vendorAssets()] : []),
    ],
    // Workers are bundled separately and don't get the plugins above.
    worker: { plugins: () => (extension ? [noRemoteCode()] : []) },
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
    },
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    build: extension
      ? { outDir: "build/app", emptyOutDir: true }
      : desktop
        ? { outDir: "build/desktop", emptyOutDir: true }
        : undefined,
    // `tauri dev` prints its own output below Vite's.
    clearScreen: !desktop,
    // Rust build output: thousands of files that never affect the page.
    server: { watch: { ignored: ["**/src-tauri/**"] } },
  }
})
