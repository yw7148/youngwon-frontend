import { env, LogLevel, pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";
import { env as runtimeEnv, InferenceSession } from "onnxruntime-web/webgpu";
import type { ModelReply, ModelRequest } from "./model-protocol";

env.allowLocalModels = false;
env.useBrowserCache = false;
env.useFSCache = false;
env.useCustomCache = false;
env.useWasmCache = false;
env.logLevel = LogLevel.NONE;
const wasm = env.backends.onnx.wasm;
if (wasm) {
  wasm.numThreads = 1;
  wasm.proxy = false;
}

// ONNX IR 8, opset 13: one float input, an Identity node and one float output.
const RUNTIME_PROBE = "CAg6SAoQCgF4EgF5IghJZGVudGl0eRISaGlyb19ydW50aW1lX3Byb2JlWg8KAXgSCgoICAESBAoCCAFiDwoBeRIKCggIARIECgIIAUICEA0=";

let extractor: FeatureExtractionPipeline | undefined;

function reply(message: ModelReply) {
  self.postMessage(message);
}

self.onmessage = async ({ data }: MessageEvent<ModelRequest>) => {
  try {
    if (data.type === "load") {
      // Initialize the same runtime that Transformers uses before requesting any model files.
      if (!wasm || runtimeEnv.wasm !== wasm) throw new Error("ONNX runtime mismatch");
      const probe = await InferenceSession.create(
        Uint8Array.from(atob(RUNTIME_PROBE), (byte) => byte.charCodeAt(0)),
        { executionProviders: ["wasm"], logSeverityLevel: 4 },
      );
      await probe.release();
      reply({ id: data.id, type: "progress" });
      extractor = await pipeline<"feature-extraction">("feature-extraction", "Xenova/paraphrase-multilingual-MiniLM-L12-v2", {
        device: "wasm",
        dtype: "q8",
        revision: "2c4055b12046f11709e9df2c122e59ffbdc2f900",
        progress_callback: (progress) => {
          if (progress.status === "progress_total" && Number.isFinite(progress.progress)) {
            reply({ id: data.id, type: "progress", percent: Math.floor(progress.progress) });
          } else if (progress.status === "progress" || progress.status === "done") {
            reply({ id: data.id, type: "progress" });
          }
        },
      });
      reply({ id: data.id, type: "ready" });
      return;
    }

    const extract = extractor;
    if (!extract) throw new Error();
    const embed = async (inputs: string[]) => {
      const vectors: number[][] = [];
      for (let start = 0; start < inputs.length; start += 4) {
        const tensor = await extract(inputs.slice(start, start + 4), { pooling: "mean", normalize: true });
        try {
          vectors.push(...tensor.tolist());
        } finally {
          tensor.dispose();
        }
      }
      return vectors;
    };

    const requirementVectors = await embed(data.requirements);
    const passageVectors = await embed(data.passages);
    const similarities = requirementVectors.map((requirement) =>
      passageVectors.map((passage) => passage.reduce((sum, value, index) => sum + value * requirement[index], 0)),
    );
    reply({ id: data.id, type: "result", similarities });
  } catch {
    reply({ id: data.id, type: "unavailable" });
  }
};
