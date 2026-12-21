import { test } from "node:test";
import assert from "node:assert/strict";
import { artworkCanvas, artworkPrompt, brief, designsPerImage, SEASONS, validateIdeaSettings, YEAR_ROUND } from "../lib/idea-catalog";
import { DESIGN_DIRECTIONS } from "../lib/design-inspiration";
const settings = {theme:"Christmas", niche:"Cats", count:6, width:40, colors:6};
test("idea requests restrict batch size, palette and grid dimensions", () => {
  assert.deepEqual(validateIdeaSettings(settings), settings);
  for (const change of [{count:13},{count:1.5},{width:400},{colors:60},{theme:"unknown"},{niche:"x".repeat(101)}]) assert.throws(() => validateIdeaSettings({...settings,...change}));
});
test("every catalog occasion is selectable", () => {
  for (const theme of Object.values(SEASONS).flat()) assert.equal(validateIdeaSettings({...settings,theme}).theme,theme);
});
test("creative briefs require uncomplicated cross-stitch-safe artwork", () => {
  const prompt=brief(settings);
  for(const rule of ["FULL CROSS STITCH ONLY","Opaque subject interiors","transparent","maximum 6","40 stitches","CREATIVE FREEDOM","Lettering only when the idea states exact words"]) assert.ok(prompt.includes(rule));
  assert.match(brief({...settings,inspiration:"botanical"}),/One main subject/);
  assert.match(brief({...settings,inspiration:"botanical"}),/No lettering/);
});
test("creative freedom lets the concept choose style, format and lettering", () => {
  const free=brief({...settings,inspiration:"mixed"});
  assert.match(free,/No house style, design family or format is mandatory/);assert.match(free,/tarot card/);assert.doesNotMatch(free,/COZY MINI-MOTIF/);
  const art=artworkPrompt({...settings,inspiration:"mixed"},'A floral border around the words "BUT DID YOU DOCUMENT IT?" in chunky capitals.');
  assert.match(art,/specified open or enclosed silhouette/);assert.match(art,/spell the quoted words exactly/);assert.match(art,/exactly the art style the scene describes/);
  assert.doesNotMatch(artworkPrompt({...settings,inspiration:"mixed"},"A bouquet of tulips."),/Lettering:/);
  assert.match(artworkPrompt({...settings,inspiration:"mixed"},"A white goose in boots."),/S-curved neck/);
});

import { checkOrigin } from "../lib/request-origin";
test("same-origin checks support Next internal localhost URLs without allowing other sites", () => {
  assert.doesNotThrow(() => checkOrigin(new Request("http://localhost:3000/api/ideas", {headers:{host:"127.0.0.1:3000",origin:"http://127.0.0.1:3000"}})));
  assert.throws(() => checkOrigin(new Request("http://localhost:3000/api/ideas", {headers:{host:"127.0.0.1:3000",origin:"https://other-site.example"}})));
  assert.throws(() => checkOrigin(new Request("http://localhost:3000/api/ideas", {headers:{host:"127.0.0.1:3000",origin:"http://127.0.0.1:4000"}})));
});

test("detail controls all generation briefs and rejects unsupported levels", () => {
  assert.match(brief(settings), /Detail level 1\/5: Minimal/);
  assert.match(brief({...settings,detail:5}), /Detail level 5\/5: Rich/);
  assert.match(brief({...settings,detail:5}), /tonal steps per colour/);
  for (const detail of [0,6,1.5,"5",null]) assert.throws(() => validateIdeaSettings({...settings,detail}));
  for (let detail=1;detail<=5;detail++) assert.equal(validateIdeaSettings({...settings,detail}).detail,detail);
});

test('artwork brief requires smooth source illustrations instead of pixel-art outputs',()=>{
 const prompt=brief(settings);
 assert.match(prompt,/NOT pixel art/);assert.match(prompt,/smooth 1024px illustration/);assert.match(prompt,/antialiased edges/);
});

test('custom ideas are not overridden by selected seasonal theme or niche',()=>{
 const prompt=brief(settings,true);assert.doesNotMatch(prompt,/Theme: Christmas|Optional niche: Cats/);assert.match(prompt,/custom idea as the subject and theme/);
});

test('ideas use exactly one season at a time',()=>{
 assert.match(brief({...settings,theme:'Halloween'}),/Theme: Halloween\. Every idea has one clear story for this season/);
 assert.equal(validateIdeaSettings(settings).theme,'Christmas');
});

test('reference design principles carry from selected direction into every brief',()=>{
 const prompt=brief({...settings,inspiration:'botanical'});
 assert.match(prompt,/Bouquets & florals/);assert.match(prompt,/coordinated standalone mini designs/);assert.match(prompt,/One independent motif per transparent PNG/);assert.match(prompt,/must NEVER be drawn/);
 assert.match(brief({...settings,inspiration:'mixed'}),/Nordic folk motifs/);
 assert.match(prompt,/COZY MINI-MOTIF REFERENCE/);
 assert.match(prompt,/EVERY selected season/);
 assert.match(prompt,/at minimal detail omit them/);
 assert.match(prompt,/no multi-design sheet, circular hoop/);
 assert.match(brief({...settings,inspiration:'nature'},true),/Preserve the selected design family's identity and the user's custom subject/);
 assert.throws(()=>validateIdeaSettings({...settings,inspiration:'copy-shop-design'}));
 assert.equal(validateIdeaSettings({...settings,inspiration:'keepsakes'}).inspiration,'keepsakes');
});

test('goose composition stays consistent across custom concepts and artwork briefs',()=>{
 for(const subject of ['Christmas goose','A white goose carrying a seasonal prop']){
 const prompt=brief({...settings,niche:'',inspiration:'character'},true,subject);
 assert.match(prompt,/GOOSE SHAPE AND STYLE/);
 assert.match(prompt,/long upright S-curved neck/);
 assert.match(prompt,/pure white domestic goose/);
 assert.match(prompt,/prop is held in the bill/);
 assert.doesNotMatch(prompt,/brown|cheek|blush/);
 assert.match(prompt,/selected season as context: Christmas/);
 }
 assert.doesNotMatch(brief({...settings,niche:''},false,'A botanical lantern'),/GOOSE SHAPE AND STYLE/);
});

test('artwork prompt stays short, positive and carries the character style',()=>{
 const goose=artworkPrompt({...settings,detail:3,inspiration:'character'},'A white goose walking left, pulling a small wooden sled with a decorated pine tree, green scarf trailing.');
 assert.ok(goose.length<2000,`prompt is ${goose.length} chars`);
 assert.match(goose,/pulling a small wooden sled/);assert.match(goose,/charcoal-grey outline/);assert.match(goose,/S-curved neck/);assert.match(goose,/at most 6 solid colours/);
 assert.doesNotMatch(goose,/\bno\b|\bnot\b|never|avoid/i);
 const lantern=artworkPrompt({...settings,inspiration:'botanical'},'A brass lantern with pine sprigs.');
 assert.doesNotMatch(lantern,/Goose:/);assert.match(lantern,/Delicate botanical study/);
 assert.match(artworkPrompt({...settings,inspiration:'character'},'A fox carrying a pie.'),/side-profile character/);
});

test('every design family gives the image model its own visual style',()=>{
 for(const direction of DESIGN_DIRECTIONS){const prompt=artworkPrompt({...settings,inspiration:direction.id},'A lemon branch with two leaves.');assert.ok(prompt.length<2000);assert.match(prompt,/Style: \S/);}
 assert.match(artworkPrompt({...settings,inspiration:'modern'},'A goose with a gosling, pink bows.'),/no outline/);
 assert.match(artworkPrompt({...settings,inspiration:'modern'},'A goose with a gosling, pink bows.'),/S-curved neck/);
 assert.match(artworkPrompt({...settings,inspiration:'nordic'},'A reindeer.'),/navy/);
 assert.equal(validateIdeaSettings({...settings,inspiration:'pets'}).inspiration,'pets');
});

test('shop categories bring rich, story-led rules, lettering only for funny and scenes only for scenic',()=>{
 const cozy=brief({...settings,inspiration:'cute-cozy',detail:5,colors:20,width:100});
 assert.match(cozy,/SHOP-QUALITY REFERENCE/);assert.doesNotMatch(cozy,/restrained colour relationships/);assert.match(cozy,/No lettering/);
 assert.match(brief({...settings,inspiration:'funny'}),/exact short phrase/);
 assert.match(brief({...settings,inspiration:'scenic'}),/deliberate scene architecture/);
 assert.match(artworkPrompt({...settings,inspiration:'scenic',colors:20},'A snowy village at night.'),/open or enclosed architecture specified in the scene/);
 assert.match(artworkPrompt({...settings,inspiration:'gothic',colors:16},'A skull crowned with roses.'),/up to 16 thread colours, using at most two tonal steps/);
 assert.match(artworkPrompt({...settings,inspiration:'funny'},'A bunny saying "NOPE".'),/spell the phrase exactly/);
 assert.equal(validateIdeaSettings({...settings,width:150,colors:30}).width,150);
 assert.throws(()=>validateIdeaSettings({...settings,width:151}));assert.throws(()=>validateIdeaSettings({...settings,colors:31}));
 assert.match(brief({...settings,theme:YEAR_ROUND}),/year-round evergreen/);
 assert.doesNotMatch(brief({...settings,inspiration:'cute-cozy'},true,'A goose in a yellow bonnet'),/one pale grey shade at most/);
});

test('bestseller collections: script lettering for text samplers, framed tiles for cryptids and panels, no lettering elsewhere',()=>{
 const settings={theme:'Christmas',niche:'',count:4,width:60,colors:12,detail:4};
 assert.match(brief({...settings,inspiration:'text-sampler'}),/flowing script lettering/);
 assert.match(artworkPrompt({...settings,inspiration:'text-sampler'},'The words "Merry Christmas" with roses.'),/spell the words exactly/);
 assert.match(brief({...settings,inspiration:'cryptids'}),/square tile/);
 assert.match(artworkPrompt({...settings,inspiration:'holiday-panels'},'Santa with a kitten.'),/square framed panel/);
 for(const id of ['garden-birds','kawaii-birds','farmhouse','advent-gnomes','harvest','woodland-fantasy','entomology'] as const){
  assert.match(brief({...settings,inspiration:id}),/No lettering/,id);
  assert.match(artworkPrompt({...settings,inspiration:id},'A robin.'),/design centred with a 10% empty margin/,id);
 }
 assert.doesNotThrow(()=>validateIdeaSettings({...settings,inspiration:'woodland-fantasy'}));
});

test('silhouette scenes stay one dark colour with no background fill; creature and dress scenes keep their landscape',()=>{
 const settings={theme:'Halloween',niche:'',count:4,width:80,colors:2,detail:5};
 assert.match(brief({...settings,inspiration:'silhouette-scenes'}),/never fill a background colour/);
 assert.doesNotMatch(artworkPrompt({...settings,inspiration:'silhouette-scenes'},'A pumpkin carriage.'),/rounded rectangle/);
 assert.match(brief({...settings,inspiration:'sea-serpent'}),/self-contained vignette/);
 assert.match(brief({...settings,inspiration:'dress-landscape'}),/only inside the lady's skirt/);
});

test("several designs can share one image, and costume lineups default to four in a row", async () => {
  const { artworkCanvas, designsPerImage } = await import("../lib/idea-catalog");
  assert.equal(validateIdeaSettings({...settings, perImage: 3}).perImage, 3);
  for (const perImage of [0, 5, 1.5, "2"]) assert.throws(() => validateIdeaSettings({...settings, perImage}));
  assert.equal(designsPerImage({}), 1);
  assert.equal(designsPerImage({inspiration: "costume-lineup"}), 4);
  assert.equal(designsPerImage({inspiration: "costume-lineup", perImage: 2}), 2);
  const set = {...settings, perImage: 3};
  assert.match(brief(set), /matching set of 3 separate small designs/);
  assert.doesNotMatch(brief(settings), /SET IN ONE IMAGE/);
  assert.match(artworkPrompt(set, "Three gnomes"), /set of 3 separate small designs side by side/);
  assert.match(artworkPrompt(set, "Three gnomes"), /row of 3 fills the canvas width/);
  assert.equal(artworkCanvas(set), "1536x1024");
  assert.equal(artworkCanvas({perImage: 2}), "1024x1024");
  assert.match(artworkPrompt({...settings, inspiration: "costume-lineup"}, "Four geese in costumes"), /set of 4/);
});

test('product-shaped families draw their own filled shape, and rows and bands get a wide canvas',()=>{
 const settings={theme:'Autumn',niche:'',count:4,width:100,colors:16,detail:4};
 const bookmarks=artworkPrompt({...settings,inspiration:'bookmarks'},'Three autumn reading bookmarks.');
 assert.match(bookmarks,/tall narrow bookmark panels/);assert.match(bookmarks,/gaps between the panels/);
 assert.equal(designsPerImage({inspiration:'bookmarks'}),3);assert.equal(artworkCanvas({inspiration:'bookmarks'}),'1536x1024');
 assert.match(artworkPrompt({...settings,inspiration:'round-scenes'},'A cabin under the aurora.'),/perfect circle edge to edge/);
 assert.match(artworkPrompt({...settings,inspiration:'filled-silhouette'},'An acorn of flowers.'),/outline is the outer edge/);
 assert.match(artworkPrompt({...settings,inspiration:'motif-sampler'},'A sampler around "NOEL".'),/spell the quoted words exactly/);
 assert.doesNotMatch(artworkPrompt({...settings,inspiration:'motif-sampler'},'A harvest sampler.'),/Lettering:/);
 assert.equal(artworkCanvas({inspiration:'panorama'}),'1536x1024');assert.equal(artworkCanvas({inspiration:'round-scenes'}),'1024x1024');
 assert.equal(artworkCanvas({inspiration:'mixed'},'A long horizontal panorama band of houses.'),'1536x1024');
 assert.equal(artworkCanvas({inspiration:'mixed'},'A full-coverage circle.'),'1024x1024');
 assert.match(artworkPrompt({...settings,inspiration:'holiday-panels'},'A snowy house.'),/square framed panel/);
 const free=artworkPrompt({...settings,inspiration:'mixed'},'A bookmark set.');
 assert.match(free,/panels keep small even transparent gaps/);
 assert.match(brief({...settings,inspiration:'mixed'}),/Book lovers/);
});

test('designs stay flat 2D and simple enough for the stitch width',()=>{
 const settings={theme:'Christmas',niche:'',count:4,width:60,colors:12,detail:5};
 assert.match(brief(settings),/at most 3 main elements/);assert.match(brief({...settings,width:150}),/at most 6 main elements/);assert.match(brief({...settings,width:150}),/at most about 36% of the canvas/);
 assert.match(brief(settings),/Flat 2D artwork in front or side views/);
 const art=artworkPrompt({...settings,inspiration:'mixed'},'A teapot with holly.');
 assert.match(art,/flat 2D vector-style/);assert.match(art,/several stitches at 60 stitches wide/);
 assert.doesNotMatch(art,/true-to-life|correct perspective|three to five tonal/);
});
