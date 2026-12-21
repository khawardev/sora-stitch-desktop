import { test } from "node:test";
import assert from "node:assert/strict";
import { conceptDiscoveryBrief, discoveryBrief, listingFormats } from "../lib/creative-discovery";
import { artworkPrompt, brief, SURPRISE, validateIdeaSettings, YEAR_ROUND } from "../lib/idea-catalog";

const settings = { theme: SURPRISE, niche: "", count: 12, width: 100, colors: 20, inspiration: "mixed" as const };
function assignments(prompt: string) {
  const json = prompt.slice(prompt.indexOf("[{"), prompt.indexOf("}].") + 2);
  return JSON.parse(json) as {subjectSeed: string; formatSeed: string; lookSeed: string; paletteSeed: string; occasion: string}[];
}
test("discovery diversifies every dimension across a full batch without repeating a seed", () => {
  const slots = assignments(discoveryBrief(12, SURPRISE, "", () => .42));
  assert.equal(slots.length, 12);
  for (const dimension of ["subjectSeed", "formatSeed", "lookSeed", "paletteSeed"] as const) {
    assert.equal(new Set(slots.map(slot => slot[dimension])).size, 12, dimension);
  }
  assert.equal(slots.filter(slot => slot.occasion === YEAR_ROUND).length, 8);
  assert.ok(slots.some(slot => slot.occasion !== YEAR_ROUND));
});
test("a selected season is respected in every assignment and a niche wins over random subject seeds", () => {
  const prompt = discoveryBrief(6, "Halloween", "Reading", () => .2);
  assert.ok(assignments(prompt).every(slot => slot.occasion === "Halloween"));
  assert.match(prompt, /niche takes priority/);
});
test("fresh draws change the creative starting points", () => {
  assert.notDeepEqual(assignments(discoveryBrief(6, SURPRISE, "", () => .1)), assignments(discoveryBrief(6, SURPRISE, "", () => .9)));
});
test("surprise is a valid theme and leaves concepts free to retain their own occasion", () => {
  assert.equal(validateIdeaSettings({...settings}).theme, SURPRISE);
  assert.match(brief(settings), /open discovery/);
  assert.doesNotMatch(brief(settings), /Every idea has one clear story for this season/);
  assert.match(brief(settings, true, "A summer seaside kiosk"), /Preserve any explicit user season/);
});

test("a single surprise can be seasonal or evergreen, without forcing a batch theme", () => {
  assert.notEqual(assignments(discoveryBrief(1, SURPRISE, "", () => .1))[0].occasion, YEAR_ROUND);
  assert.equal(assignments(discoveryBrief(1, SURPRISE, "", () => .9))[0].occasion, YEAR_ROUND);
});

test("open artwork preserves flat graphic choices instead of forcing a rich house style", () => {
  const prompt = artworkPrompt(settings, "A flat two-colour geometric lobster in red and cobalt.");
  assert.match(prompt, /flat or restrained palette/);
  assert.match(prompt, /maximum detail budget/);
  assert.doesNotMatch(prompt, /rich harmonious palette|richly coloured illustration/);
});

test("custom concepts vary unspecified visual choices and protect explicit user choices", () => {
  const first = conceptDiscoveryBrief(() => .1), second = conceptDiscoveryBrief(() => .9);
  assert.notEqual(first, second);
  assert.match(first, /custom user idea takes priority/);
  assert.match(first, /Only fill visual choices the user left open/);
});

test("an Etsy listing title becomes a bestseller-format product brief, never lettering or random looks", () => {
  const title = "Christmas Steam Train Cross Stitch Pattern — Snowy Railway Station Winter Holiday PDF Patterns";
  const prompt = conceptDiscoveryBrief(() => .1, title);
  assert.match(prompt, /The title is never lettering/);
  assert.match(prompt, /Format for this run: a dense heirloom tapestry/);
  assert.notEqual(prompt, conceptDiscoveryBrief(() => .9, title), "the format varies between runs");
  assert.deepEqual(listingFormats("Christmas Dogs Cross Stitch Pattern Bundle Set of 16"), ["grid", "built", "lineup"]);
  assert.match(conceptDiscoveryBrief(() => .1, "Autumn Bookmarks Cross Stitch Pattern"), /tall bookmarks/);
  assert.doesNotMatch(conceptDiscoveryBrief(() => .1, "A goose skating"), /LISTING-TITLE/);
});
