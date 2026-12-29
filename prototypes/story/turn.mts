// Local proposal for #2. Runtime owns playback, revisions and confirmation.
type Scene = "opening" | "desk" | "invite" | "alibi" | "review";
type Alibi = Readonly<{ alibi: string }>;
export type Turn = {
  scene: Scene;
  speech: string; // final transcript, ignored on opening
  confirmed?: Alibi; // already performed
  pending?: Alibi; // not yet performed
};
type Line = { voice: "aside" | "hale" | "stage" | "system"; text: string };
export type Result = {
  next: Scene | "end";
  lines: Line[];
  proposed?: Alibi; // absent means no change
};

const aside = (text: string): Line => ({ voice: "aside", text });
const prompt = "Where was I at nine?";
const invite = "Feed me one line?";
const premise = "I'm playing Lady Ashcombe, the widow. Inspector Hale's beside me onstage. My husband in the play, Lord Ashcombe, was found dead in the conservatory at nine.";

type Intent = { kind: "exit" | "unclear" | "yes" }
  | { kind: "context" | "answer"; text: string };
type Model = (speech: string) => Promise<Intent>;

// Deterministic rehearsal fixtures only. No production classification or moderation.
export const fakeModel: Model = async speech => {
  const raw = speech.trim().replace(/[’]/g, "'");
  const key = raw.toLowerCase().replace(/[.!?]+$/, "");
  if (/^(please )?(stop( the call)?|quit|end the call|i don't want to help)( please)?$/.test(key))
    return { kind: "exit" };
  if (/^(yes|sure|okay|ok|go ahead|keep going)$/.test(key)) return { kind: "yes" };
  if (/are you an ai/.test(key))
    return { kind: "context", text: "Yes, I'm an AI playing Mavis in an interactive story. Want to keep going or stop?" };
  if (/hear me|how does .*work/.test(key))
    return { kind: "context", text: "Only I hear you in my earpiece. This collar mic sends you my lines." };
  if (/^(hello|hi|who|what|where|why|am i|are you|remind me|can you repeat)\b/.test(key) || raw.endsWith("?"))
    return { kind: "context", text: "I'm Mavis, the understudy. " + premise };
  const text = raw.replace(/^(?:no|actually|i meant|correction)\b[, :!-]*/i, "").trim();
  if (!/[a-z]/i.test(text) || /^(uh|um|cough|i don't know|no)$/i.test(key))
    return { kind: "unclear" };
  return { kind: "answer", text };
};

export async function turn(input: Turn, model: Model = fakeModel): Promise<Result> {
  const { scene, speech, confirmed, pending } = input;
  if (scene === "opening") return {
    next: "desk",
    lines: [aside("Prompt desk? You're in my earpiece. I'm Mavis, the understudy. I'm onstage and I've lost my next line.")],
  };
  if (!speech.trim()) return { next: scene, lines: [] };
  const intent = await model(speech);
  if (intent.kind === "exit") return {
    next: "end", lines: [{ voice: "system", text: "Of course. Thanks for calling. Goodbye." }],
  };
  if (intent.kind === "context") return {
    next: scene === "desk" && intent.text.includes(premise) ? "invite" : scene, lines: [aside(intent.text), ...(intent.text.endsWith("?") ? [] : [aside(scene === "alibi" || scene === "review" ? prompt : invite)])],
  };
  if (scene === "desk" && intent.kind !== "yes") return {
    next: "invite", lines: [aside("Oh, they patched the public line into my earpiece. " + premise + " " + invite)],
  };
  if (scene === "invite" && intent.kind !== "yes") return { next: scene, lines: [aside(invite)] };
  if (scene === "invite" || scene === "desk") return {
    next: "alibi",
    lines: [
      aside((scene === "desk" ? premise + " " : "") + "You're a saint. Back to him—"),
      { voice: "hale", text: "Lady Ashcombe. Where were you at nine?" },
      aside(prompt),
    ],
  };
  if (intent.kind !== "answer") return { next: scene, lines: [aside(prompt)] };
  const alibi = intent.text;
  if (alibi === (pending ?? confirmed)?.alibi) return { next: scene, lines: [aside("Got it.")] };
  const statement = /^(i|we)\b/i.test(alibi) ? alibi : "I was " + alibi[0].toLowerCase() + alibi.slice(1);
  return {
    next: "review",
    proposed: { alibi },
    lines: [
      aside("Here goes—"),
      { voice: "stage", text: (confirmed ? "A correction, Inspector. " : "Inspector, at nine, ") + statement },
      aside("Back to you. He just flashed the cast our improv signal. They're rolling with us."),
    ],
  };
}
