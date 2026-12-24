// =====================================
// LOCAL AI ENGINE — EXAM STUDIO
// Runs inside a dedicated Web Worker
// =====================================

const MODEL =
  "Qwen2.5-0.5B-Instruct-q4f16_1-MLC";

const CDN =
  "https://esm.run/@mlc-ai/web-llm";

let engine = null;
let loadingPromise = null;
let queue = Promise.resolve();

function send(type, data = {}) {
  self.postMessage({ type, ...data });
}

async function initializeAI() {

  if (engine) {
    return engine;
  }

  if (loadingPromise) {
    return loadingPromise;
  }

  loadingPromise = (async () => {

    send("status", {
      message: "Checking WebGPU..."
    });

    if (!self.navigator.gpu) {
      throw new Error(
        "WebGPU is unavailable on this browser."
      );
    }

    const adapter =
      await self.navigator.gpu.requestAdapter();

    if (!adapter) {
      throw new Error(
        "No compatible GPU adapter found."
      );
    }

    send("status", {
      message: "Loading WebLLM library..."
    });

    const webllm = await import(CDN);

    send("status", {
      message: "Downloading or loading AI model..."
    });

    const loadedEngine =
      await webllm.CreateMLCEngine(MODEL, {

        initProgressCallback: progress => {

          send("progress", {
            message: progress.text,
            progress: progress.progress
          });

        }

      });

    engine = loadedEngine;

    send("ready", {
      message: "Local AI is ready."
    });

    return engine;

  })();

  try {

    return await loadingPromise;

  } catch (error) {

    engine = null;

    throw error;

  } finally {

    loadingPromise = null;

  }

}


// =====================================
// QUESTION NORMALIZATION
// =====================================

function normalizeQuestion(question) {

  return String(question)
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();

}


// =====================================
// EXACT DUPLICATE CHECK
// =====================================

function exactDuplicate(a, b) {

  return normalizeQuestion(a) ===
         normalizeQuestion(b);

}


// =====================================
// AI SEMANTIC COMPARISON
// =====================================

async function compareQuestions(a, b) {

  if (!a.trim() || !b.trim()) {
    throw new Error(
      "Both questions are required."
    );
  }

  // Layer 1: Exact comparison

  if (exactDuplicate(a, b)) {

    return {
      result: "duplicate",
      confidence: 100,
      reason: "Exact normalized match.",
      method: "JavaScript"
    };

  }

  // Layer 2: Local AI comparison

  const localAI = await initializeAI();

  send("status", {
    message: "AI is comparing questions..."
  });

  const response =
    await localAI.chat.completions.create({

      messages: [

        {
          role: "system",
          content:
`You compare examination questions.

Determine whether two questions test the SAME specific fact.

Ignore differences in wording.

If they ask for different facts, they are DIFFERENT even if they mention the same artist, artwork, place or event.

Reply using exactly one word:

DUPLICATE
DIFFERENT
UNCERTAIN`
        },

        {
          role: "user",
          content:
`Question A: ${a}

Question B: ${b}

Classification:`
        }

      ],

      temperature: 0,

      max_tokens: 12

    });

  const raw =
    response.choices?.[0]?.message?.content
      ?.trim()
      .toUpperCase() || "";

  const label = raw.match(
    /\b(DUPLICATE|DIFFERENT|UNCERTAIN)\b/
  )?.[1];

  if (!label) {

    return {
      result: "uncertain",
      confidence: null,
      reason: "Unexpected AI response: " + raw,
      method: "Local AI"
    };

  }

  return {
    result: label.toLowerCase(),
    confidence: null,
    reason: "Local AI classification",
    method: MODEL
  };

}


// =====================================
// MESSAGE HANDLER
// =====================================

async function handleMessage(data) {

  try {

    if (data.action === "initialize") {

      await initializeAI();

    }

    else if (data.action === "compare") {

      const result =
        await compareQuestions(
          data.questionA,
          data.questionB
        );

      send("result", {
        id: data.id,
        result
      });

    }

  } catch (error) {

    send("error", {
      id: data.id,
      message: error?.message ||
               String(error)
    });

  }

}


// Process requests sequentially

self.onmessage = event => {

  const data = event.data;

  queue = queue
    .then(() => handleMessage(data))
    .catch(error => {

      send("error", {
        id: data.id,
        message: String(error)
      });

    });

};
