// ============================================
// LOCAL WEBLLM WORKER
// ============================================

const MODEL =
    "Qwen2.5-0.5B-Instruct-q4f16_1-MLC";

const CDN =
    "https://esm.run/@mlc-ai/web-llm";

let engine = null;

let loadingPromise = null;

let queue = Promise.resolve();

// ============================================
// SEND MESSAGE TO WEBSITE
// ============================================

function send(type, data = {}) {

    self.postMessage({

        type,
        ...data
    });
}

// ============================================
// INITIALIZE LOCAL AI
// ============================================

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

            message: "Loading local AI model..."
        });

        engine =
            await webllm.CreateMLCEngine(

                MODEL,

                {

                    initProgressCallback: progress => {

                        send("progress", {

                            message: progress.text,

                            progress: progress.progress
                        });
                    }
                }
            );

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

// ============================================
// NORMALIZE QUESTION TEXT
// ============================================

function normalizeQuestion(text) {

    return String(text)
        .normalize("NFKC")
        .toLowerCase()
        .replace(/[’‘]/g, "'")
        .replace(/[“”]/g, '"')
        .replace(/\s+/g, " ")
        .trim();
}

// ============================================
// EXACT DUPLICATE CHECK
// ============================================

function exactDuplicate(a, b) {

    return normalizeQuestion(a) ===
           normalizeQuestion(b);
}

// ============================================
// SINGLE QUESTION COMPARISON
// ============================================

async function compareQuestions(a, b) {

    if (

        typeof a !== "string" ||
        typeof b !== "string" ||
        !a.trim() ||
        !b.trim()

    ) {

        throw new Error(

            "Two valid questions are required."
        );
    }

    // Exact matches do not require AI.

    if (exactDuplicate(a, b)) {

        return {

            result: "duplicate",

            reason: "Exact normalized match.",

            method: "JavaScript"
        };
    }

    // Load local AI only when needed.

    const ai = await initializeAI();

    const response =
        await ai.chat.completions.create({

            messages: [

                {

                    role: "system",

                    content:

`You compare examination questions.

Determine whether two questions test the SAME specific fact.

Ignore wording differences.

Questions about different facts are DIFFERENT even if they mention the same artist, artwork, place or event.

Example:

Question A: Who painted the Mona Lisa?
Question B: Who created the Mona Lisa?
Answer: DUPLICATE

Question A: Who painted the Mona Lisa?
Question B: In which year was the Mona Lisa painted?
Answer: DIFFERENT

Question A: Who painted The Last Supper?
Question B: Who painted the Mona Lisa?
Answer: DIFFERENT

If you cannot determine the relationship confidently, answer UNCERTAIN.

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
        response.choices?.[0]
            ?.message?.content
            ?.trim()
            .toUpperCase() || "";

    const label = raw.match(

        /^(DUPLICATE|DIFFERENT|UNCERTAIN)[.!]?$/i

    )?.[1];

    // Unknown model output is uncertain.
    // It must never be interpreted as
    // a confirmed duplicate.

    if (!label) {

        return {

            result: "uncertain",

            reason: "Unrecognized AI response.",

            method: MODEL
        };
    }

    return {

        result: label.toLowerCase(),

        reason: "Local AI classification.",

        method: MODEL
    };
}

// ============================================
// BATCH SEMANTIC COMPARISON
//
// Available for future integration.
// ============================================

async function compareBatch(candidate, existing) {

    if (

        typeof candidate !== "string" ||
        !candidate.trim() ||
        !Array.isArray(existing)

    ) {

        throw new Error(

            "Invalid batch comparison."
        );
    }

    // Empty existing bank means there
    // is nothing to compare against.

    if (existing.length === 0) {

        return {

            duplicates: [],

            uncertain: false,

            method: "JavaScript"
        };
    }

    // Check exact duplicates first.

    const exactIndex = existing.findIndex(

        question =>
            exactDuplicate(candidate, question)
    );

    if (exactIndex !== -1) {

        return {

            duplicates: [exactIndex],

            uncertain: false,

            method: "JavaScript"
        };
    }

    const ai = await initializeAI();

    const numbered = existing.map(

        (question, index) =>
            `${index}: ${question}`

    ).join("\n");

    const response =
        await ai.chat.completions.create({

            messages: [

                {

                    role: "system",

                    content:

`You are a conservative examination-question duplicate detector.

Compare one candidate against each numbered existing question.

A duplicate means both questions test the SAME specific fact.

Different wording or different distractors do not make a new question.

Questions testing different facts are not duplicates, even if they mention the same artist or artwork.

If uncertain, set uncertain to true.

Return ONLY valid JSON in this format:

{"duplicates":[0,2],"uncertain":false}

Use an empty array when there are no duplicates:

{"duplicates":[],"uncertain":false}

The numbers must be indexes from the supplied existing questions.

Do not explain anything.`

                },

                {

                    role: "user",

                    content:

`CANDIDATE:
${candidate}

EXISTING QUESTIONS:
${numbered}

JSON:`

                }

            ],

            temperature: 0,

            max_tokens: 100
        });

    const raw =
        response.choices?.[0]
            ?.message?.content
            ?.trim() || "";

    try {

        const cleaned = raw

            .replace(/^```(?:json)?\s*/i, "")

            .replace(/\s*```$/, "")

            .trim();

        const result =
            JSON.parse(cleaned);

        if (

            !Array.isArray(result.duplicates) ||

            typeof result.uncertain !== "boolean"

        ) {

            throw new Error("Invalid AI result.");
        }

        const valid =
            result.duplicates.every(index =>

                Number.isInteger(index) &&

                index >= 0 &&

                index < existing.length
            );

        if (!valid) {

            throw new Error("Invalid duplicate index.");
        }

        return {

            duplicates: [

                ...new Set(result.duplicates)
            ],

            uncertain: result.uncertain,

            method: MODEL
        };

    } catch (error) {

        return {

            duplicates: [],

            uncertain: true,

            method: MODEL
        };
    }
}

// ============================================
// HANDLE MESSAGES FROM WEBSITE
// ============================================

async function handleMessage(data) {

    try {

        // INITIALIZE AI

        if (data.action === "initialize") {

            await initializeAI();

            send("result", {

                id: data.id,

                result: {

                    ready: true
                }
            });
        }

        // COMPARE TWO QUESTIONS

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

        // COMPARE BATCH

        else if (data.action === "compareBatch") {

            const result =
                await compareBatch(

                    data.candidate,

                    data.existing
                );

            send("result", {

                id: data.id,

                result
            });
        }

        // UNKNOWN ACTION

        else {

            throw new Error(

                "Unknown worker action."
            );
        }

    } catch (error) {

        send("error", {

            id: data.id,

            message:

                error.message ||
                "Local AI error."
        });
    }
}

// ============================================
// SERIAL MESSAGE QUEUE
//
// Prevents overlapping model requests.
// ============================================

self.onmessage = event => {

    const data = event.data;

    queue = queue.then(

        () => handleMessage(data)
    );
};
