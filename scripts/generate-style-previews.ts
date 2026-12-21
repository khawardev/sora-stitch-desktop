// Generates one preview image per design direction through the app's own artworkPrompt pipeline. Each style gets a
// signature subject, detail level and colour count that show off what makes it different, so the previews are easy
// to tell apart. Run: node --import tsx scripts/generate-style-previews.ts [id ...]
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { DESIGN_DIRECTIONS, type DesignDirection } from "../lib/design-inspiration";
import { artworkCanvas, artworkPrompt } from "../lib/idea-catalog";

const OUT = path.join(process.cwd(), "public", "styles");
type Preview = { subject: string; detail: number; colors: number; theme?: string };
const PREVIEWS: Record<DesignDirection, Preview> = {
  mixed: { subject: "A small red fox sitting upright holding a glowing brass lantern, a sprig of holly and two red berries at its feet.", detail: 3, colors: 8 },
  "cozy-vignettes": { subject: "A black cat with big yellow-green eyes sitting on a stack of three colourful books, an orange pumpkin and a small potion bottle beside it, framed by autumn roses, orange leaves and red berries.", detail: 3, colors: 14, theme: "Halloween" },
  bookmarks: { subject: "Three autumn bookmarks: a girl with long brown hair reading on a stack of books among sunflowers; a ginger cat asleep on books under falling maple leaves; pumpkins and a lantern under a crescent moon.", detail: 4, colors: 16, theme: "Autumn" },
  "mini-grid": { subject: "A 3×3 grid of Christmas minis: a snowman, a gingerbread man, a wreath with a red bow, a stocking, a penguin in a scarf, a red bauble, a decorated tree, a mug of cocoa and a reindeer.", detail: 3, colors: 14 },
  "round-scenes": { subject: "A log cabin with glowing windows among snowy pine trees beside a frozen lake, green and violet northern lights and stars in a deep navy sky.", detail: 5, colors: 20, theme: "Winter" },
  "motif-sampler": { subject: "A Christmas village tapestry: a snowy village street with a decorated tree, a church and lit cottages across the middle; above it a cardinal on holly, a lantern, golden bells with a red bow and a robin; below it a sleigh of gifts, two nutcrackers, stockings and candy canes, all nestled tightly with tiny gold sparkle stars in the gaps.", detail: 5, colors: 20 },
  "filled-silhouette": { subject: "An acorn whose cap is a brown lattice pattern with a short stem and two oak leaves, its body packed with orange, gold and rust autumn flowers and small leaves.", detail: 4, colors: 14, theme: "Autumn" },
  "panel-sets": { subject: "A 2×2 grid of square postage stamps with perforated edges: Santa with a sack, a decorated Christmas tree, a reindeer with a red bow, a gingerbread man.", detail: 4, colors: 14 },
  panorama: { subject: "A snowy Christmas village street: red and cream houses with glowing windows, a small church, pine trees and a lamp post on one continuous snowbank.", detail: 4, colors: 14, theme: "Winter" },
  "book-lovers": { subject: "A ginger cat asleep on a row of rainbow-coloured books with pink and red roses and lavender growing around them.", detail: 4, colors: 16, theme: "Year-round (no season)" },
  "cute-cozy": { subject: "A tabby kitten peeking out of a blue floral porcelain teacup on a saucer, two small heart-shaped cookies beside it.", detail: 4, colors: 16 },
  gothic: { subject: "A pale skull crowned with deep crimson roses resting on an old closed book, two lit candles behind it, a crescent moon and two small bats above.", detail: 4, colors: 16 },
  "folk-art": { subject: "A red rooster standing in profile among symmetrical stylised tulips and carnations, framed by a navy scalloped oval folk wreath.", detail: 4, colors: 10 },
  scenic: { subject: "A snowy village at night: cottages with glowing yellow windows, a small church steeple, snowy pine trees, a full moon and falling snow.", detail: 5, colors: 20, theme: "Winter" },
  "still-life": { subject: "A short wooden shelf holding three jam jars with red gingham lids, strawberries and apricots beside them and a small wooden spoon.", detail: 4, colors: 16 },
  funny: { subject: 'A grumpy fluffy grey cat sitting with crossed paws and half-closed eyes, with the phrase "NOPE" above it.', detail: 2, colors: 6 },
  character: { subject: "A white goose in side profile walking left, pulling a small wooden sled carrying a little decorated pine tree, a red scarf trailing behind.", detail: 3, colors: 6 },
  pets: { subject: "A corgi puppy sitting and facing forward in a cosy red knitted Christmas sweater and a white bobble hat, a tiny wrapped gift at its paws.", detail: 3, colors: 10 },
  cozy: { subject: "A steaming red mug of cocoa topped with marshmallows, a striped candy cane leaning in it and a holly sprig on the side.", detail: 2, colors: 8 },
  figures: { subject: "A chubby Scandinavian gnome with a tall red pointed hat and long white beard, holding a small glowing lantern.", detail: 2, colors: 6 },
  variations: { subject: "A Christmas tree silhouette decorated with alternating bands of red garland, white dots, small bows and a gold star topper.", detail: 2, colors: 5 },
  keepsakes: { subject: "A vintage round glass Christmas bauble ornament with a gold cap and loop, decorated with bands of dots and a small poinsettia.", detail: 3, colors: 8 },
  botanical: { subject: "A small bouquet of blue cornflowers, white daisies and wheat stems tied with a pale ribbon bow.", detail: 3, colors: 8, theme: "Summer" },
  nordic: { subject: "A symmetrical Nordic reindeer emblem with geometric antlers, flanked by two snowflakes and small hearts.", detail: 2, colors: 2, theme: "Winter" },
  modern: { subject: "A single lemon branch with three ripe lemons and glossy green leaves.", detail: 2, colors: 6, theme: "Summer" },
  nature: { subject: "Two mushroom studies side by side: a red fly agaric with white spots and a brown porcini, with one fern frond.", detail: 3, colors: 8, theme: "Autumn" },
  geometric: { subject: "A purely abstract compact eight-point star emblem made of interlocking diamonds and triangles in teal, coral, mustard and navy; shapes only, no characters, hats or objects.", detail: 2, colors: 4, theme: "Year-round (no season)" },
  miniature: { subject: "A row of three colourful gabled canal houses with tidy windows, doors and small flower boxes.", detail: 3, colors: 8, theme: "Spring" },
  "text-sampler": { subject: 'The words "Merry Christmas" in large flowing red script, a corner spray of red roses, a cream poinsettia, pine, a pinecone and holly berries at the top left, and a red ribbon bow with greenery at the bottom right.', detail: 4, colors: 16 },
  "garden-birds": { subject: "A European robin with an orange-red breast perched in side view on a short brown twig with two small green leaves.", detail: 4, colors: 10, theme: "Spring" },
  "kawaii-birds": { subject: "A chubby city pigeon standing and facing forward, grey body with darker wing bars, an iridescent green and purple neck, red eyes and red feet.", detail: 1, colors: 6, theme: "Year-round (no season)" },
  cryptids: { subject: "Mothman with spread dark wings and glowing red eyes standing among small pine trees under a pale crescent moon and tiny stars.", detail: 4, colors: 12, theme: "Halloween" },
  farmhouse: { subject: "A plump red-brown hen pecking the ground, with one small red tulip and a green sprout beside her.", detail: 2, colors: 8, theme: "Spring" },
  "advent-gnomes": { subject: "A tiny Scandinavian gnome ornament in a red-and-white striped pointed hat covering its eyes, white beard, holding a gold star.", detail: 1, colors: 6 },
  harvest: { subject: "An autumn harvest cluster: an orange pumpkin and a small cream pumpkin, a red apple, two maple leaves, an oak leaf, a sprig of red berries and tiny scattered dots.", detail: 3, colors: 10, theme: "Autumn" },
  "woodland-fantasy": { subject: "A barn owl wizard standing upright in a crimson hooded cloak with gold embroidered leaf trim, a leather satchel, holding a twisting staff topped with a red spotted mushroom and berries.", detail: 5, colors: 20, theme: "Autumn" },
  entomology: { subject: "A swallowtail butterfly viewed straight from above with wings fully spread, cream and black wing pattern with small blue and orange spots.", detail: 4, colors: 8, theme: "Summer" },
  "costume-lineup": { subject: "Four chubby white cats in a row, each in a different Halloween costume: a witch hat with a pumpkin candy bucket, a vampire cape, a bedsheet ghost and a skeleton suit.", detail: 2, colors: 8, theme: "Halloween" },
  "holiday-panels": { subject: "Santa Claus with rosy cheeks hugging a tabby kitten, framed by a square red postage-stamp border with tiny holly sprigs in the corners.", detail: 4, colors: 14 },
  "silhouette-scenes": { subject: "A pumpkin carriage pulled by two skeleton horses along a cobbled road past a lamp post, a hilltop castle with spires behind, a large full moon, swirling clouds, a bare twisted tree and a jack-o-lantern by a stone bridge, all in one solid near-black silhouette colour only, with the gaps between shapes left empty and transparent and no background colour at all.", detail: 5, colors: 2, theme: "Halloween" },
  mandala: { subject: "A densely filled circular Christmas mandala radiating from a central golden eight-point star: an inner ring of pine sprigs and holly berries, then four red poinsettias alternating with four golden bells with red bows, pinecones between them and pine sprigs pointing outward, with no empty ring anywhere.", detail: 4, colors: 10 },
  celestial: { subject: "A celestial fox sitting with its tail curled around its paws, indigo and lavender fur marked with small crescent moons and stars, a lavender sprig beside it.", detail: 4, colors: 10, theme: "Year-round (no season)" },
  circus: { subject: "A friendly brown bear in a red and gold ringmaster jacket and tiny hat playing a drum, standing on a red-and-white striped circus drum pedestal, two small gold stars above.", detail: 3, colors: 10, theme: "Year-round (no season)" },
  "sea-serpent": { subject: "A great green sea serpent arching its long neck out of a dark misty loch, looking down at a tiny wooden rowing boat with a hooded figure and a glowing lantern, distant castle ruins and hills.", detail: 5, colors: 20, theme: "Halloween" },
  "mason-jar": { subject: "Three full blue hydrangea flower heads with green leaves in a clear aqua mason jar showing the stems in water, a jute twine bow tied around the jar neck.", detail: 5, colors: 16, theme: "Summer" },
  "peeking-pets": { subject: "A plain orange tabby kitten peeking over a ledge: only its head with big glossy brown eyes, striped forehead, pink ears and two white front paws resting on the edge; no bows, flowers, jewellery or other accessories.", detail: 4, colors: 14, theme: "Year-round (no season)" },
  "kawaii-pets": { subject: "A chubby black cat with huge green eyes and pink ears sitting inside an open cardboard box.", detail: 1, colors: 6, theme: "Year-round (no season)" },
  "dress-landscape": { subject: "An elegant Victorian lady in a red gown with gold stars, hair tied with a red ribbon, holding a glowing lantern; her long skirt becomes a snowy village with pine trees, a church, red houses with lit windows and a little bridge over a blue stream.", detail: 5, colors: 20, theme: "Winter" },
};

async function loadKey() {
  if (!process.env.OPENAI_API_KEY) {
    const env = await readFile(path.join(process.cwd(), ".env.local"), "utf8");
    for (const line of env.split("\n")) {
      const [key, ...rest] = line.split("=");
      if (key.trim() && !process.env[key.trim()]) process.env[key.trim()] = rest.join("=").trim();
    }
  }
  if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY missing");
  return process.env.OPENAI_API_KEY;
}

async function generate(key: string, id: DesignDirection) {
  const p = PREVIEWS[id];
  const settings = { theme: p.theme ?? "Christmas", niche: "", count: 1, width: 64, colors: p.colors, detail: p.detail, inspiration: id };
  const prompt = artworkPrompt(settings, p.subject);
  const response = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.5-sunburst", prompt, background: "transparent", output_format: "png", size: artworkCanvas(settings), quality: "high", n: 1 }),
  });
  if (!response.ok) throw new Error(`${id}: ${response.status} ${await response.text()}`);
  const data = (await response.json()).data?.[0]?.b64_json;
  if (!data) throw new Error(`${id}: no image`);
  const png = Buffer.from(data, "base64");
  await writeFile(path.join(OUT, `${id}.png`), await sharp(png).resize(480, 480, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png({ compressionLevel: 9, palette: true, quality: 90 }).toBuffer());
  console.log(`saved ${id}`);
}

async function main() {
  const key = await loadKey();
  await mkdir(OUT, { recursive: true });
  const only = process.argv.slice(2);
  const queue = DESIGN_DIRECTIONS.map(d => d.id).filter(id => !only.length || only.includes(id));
  const failures: string[] = [];
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      try { await generate(key, next); } catch (error) { failures.push(next); console.error(String(error)); }
    }
  }));
  if (failures.length) { console.error(`failed: ${failures.join(" ")}`); process.exitCode = 1; }
}
void main();
