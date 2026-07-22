type ProgressCallback = (percent: number) => void

type OcrWorker = {
  recognize: (image: string) => Promise<{ data: { text: string } }>
  terminate: () => Promise<unknown>
}

let activeProgress: ProgressCallback | undefined
let workerPromise: Promise<OcrWorker> | null = null
let recognitionQueue: Promise<void> = Promise.resolve()

function reportProgress(percent: number) {
  const normalized = Math.max(0, Math.min(100, Math.round(percent)))
  try {
    activeProgress?.(normalized)
  } catch {
    // Consumer callbacks must not interrupt OCR processing.
  }
}

function phaseProgress(status: string, progress: number) {
  const value = Math.max(0, Math.min(1, progress))
  if (status === 'loading tesseract core') return value * 12
  if (status === 'initializing tesseract') return 12 + value * 8
  if (status === 'loading language traineddata') return 20 + value * 28
  if (status === 'initializing api') return 48 + value * 12
  if (status === 'recognizing text') return 60 + value * 39
  return undefined
}

async function createPortugueseWorker(): Promise<OcrWorker> {
  const [{ createWorker, OEM }, workerAsset, coreAsset, languageAsset] = await Promise.all([
    import('tesseract.js'),
    import('tesseract.js/dist/worker.min.js?url'),
    import('tesseract.js-core/tesseract-core-lstm.wasm.js?url'),
    import('@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz?url'),
  ])

  const languageResponse = await fetch(languageAsset.default)
  if (!languageResponse.ok) throw new Error('Não foi possível carregar o modelo local de OCR em português.')
  const languageData = new Uint8Array(await languageResponse.arrayBuffer())

  return createWorker(
    [{ code: 'por', data: languageData }],
    OEM.LSTM_ONLY,
    {
      workerPath: workerAsset.default,
      corePath: coreAsset.default,
      logger: ({ status, progress }) => {
        const percent = phaseProgress(status, progress)
        if (percent !== undefined) reportProgress(percent)
      },
    },
  ) as Promise<OcrWorker>
}

function getWorker() {
  if (!workerPromise) {
    workerPromise = createPortugueseWorker().catch((error) => {
      workerPromise = null
      throw error
    })
  }
  return workerPromise
}

function isSupportedImageDataUrl(value: string) {
  return /^data:image\/[a-zA-Z0-9.+-]+;base64,[a-zA-Z0-9+/=\s]+$/.test(value)
}

/**
 * Recognizes Portuguese text locally. The OCR engine, worker and language model are bundled
 * with the application, and the initialized worker is reused for subsequent captures.
 */
export function recognizeImageText(dataUrl: string, onProgress?: ProgressCallback): Promise<string> {
  if (!isSupportedImageDataUrl(dataUrl)) {
    return Promise.reject(new Error('A imagem fornecida para OCR é inválida.'))
  }

  const recognition = recognitionQueue.then(async () => {
    activeProgress = onProgress
    reportProgress(0)

    try {
      const worker = await getWorker()
      const result = await worker.recognize(dataUrl)
      reportProgress(100)
      return result.data.text.trim()
    } catch (error) {
      const failedWorker = workerPromise
      workerPromise = null
      if (failedWorker) {
        void failedWorker.then((worker) => worker.terminate()).catch(() => undefined)
      }
      throw error instanceof Error ? error : new Error('Não foi possível reconhecer o texto da imagem.')
    } finally {
      activeProgress = undefined
    }
  })

  recognitionQueue = recognition.then(() => undefined, () => undefined)
  return recognition
}
