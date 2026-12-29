// Run from repo root with Node 24: node --test prototypes/story/turn.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { turn } from "./turn.mts";

const play = (speech, state = {}) => turn({ scene: "alibi", speech, ...state });
const stage = result => result.lines.find(line => line.voice === "stage")?.text;

test("wrong desk, invitation and Inspector cue precede the first alibi", async () => {
  const start = await play("", { scene: "opening" });
  assert.match(start.lines[0].text, /Mavis/);
  const intro = await play("I'm not the prompt desk.", { scene: start.next });
  assert.match(intro.lines[0].text, /Lady Ashcombe.*Inspector Hale.*Lord Ashcombe.*Feed me/);
  const cue = await play("Sure.", { scene: intro.next });
  assert.deepEqual(cue.lines.map(l => l.voice), ["aside", "hale", "aside"]);
  assert.equal(cue.next, "alibi");
  assert.equal(cue.proposed, undefined);
  assert.match(stage(await play("In the library.", { scene: cue.next })), /I was in the library/);
});

for (const speech of ["Reading a book.", "Teaching the parrot French.", "I wasn't in the kitchen. I was upstairs."]) {
  test(speech, async () => {
    const result = await play(speech);
    assert.deepEqual(result.proposed, { alibi: speech });
    assert.ok(stage(result).toLowerCase().includes(speech.toLowerCase()));
    assert.equal(result.next, "review");
    assert.equal(result.confirmed, undefined);
  });
}

test("context leaves pending facts alone", async () => {
  const pending = Object.freeze((await play("Reading.")).proposed);
  for (const [question, answer] of [["Who are you?", /Mavis/], ["Can they hear me?", /Only I/], ["Are you an AI?", /Yes, I'm an AI/]]) {
    const result = await play(question, { scene: "review", pending });
    assert.match(result.lines[0].text, answer);
    assert.equal(result.next, "review");
    assert.equal(result.proposed, undefined);
  }
});

test("repair aloud only after performance, never mutate the old fact", async () => {
  const first = await play("Teaching the parrot French.");
  const old = Object.freeze(first.proposed);
  for (const key of ["pending", "confirmed"]) {
    const result = await play("No, knitting the parrot a scarf.", { scene: first.next, [key]: old });
    assert.equal(result.proposed.alibi, "knitting the parrot a scarf.");
    assert.equal(stage(result).includes("correction"), key === "confirmed");
    assert.doesNotMatch(stage(result), /French/);
    assert.equal(old.alibi, "Teaching the parrot French.");
  }
});

test("silence, hesitation and exit never supply facts", async () => {
  for (const speech of ["", "um", "No!", "Stop the call", "quit", "I don't want to help"]) {
    const result = await play(speech);
    assert.equal(result.proposed, undefined);
    assert.equal(result.next, ["", "um", "No!"].includes(speech) ? "alibi" : "end");
  }
});
