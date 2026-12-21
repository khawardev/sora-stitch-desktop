// Layout is independent of subject and illustration style. Every layout keeps the elements
// in one connected, overlapping group: scattered floating parts read as clip art, not a design.
const openLayouts = [
  'Asymmetric vignette: a large focal element anchored low and off-centre, with smaller supporting elements tucked against and overlapping it to form one connected cluster.',
  'Layered stack: background element behind, focal subject in front, foreground details overlapping its base, all touching to read as one compact unit.',
  'Free-standing silhouette: one dominant subject with its props held, worn or leaning on it, so the outline reads as a single irregular shape.',
  'Rising diagonal: two or three related elements overlap in a stepped diagonal, each touching the next, forming one continuous flowing shape.',
  'Crescent embrace: supporting elements curve around and overlap the focal subject in a tight partial arc, the arc ends touching the subject.',
  'Tall branching composition: a main stem, structure or subject rises, with leaves, details or companions growing directly from it.',
  'Grounded vignette: subject and props stand together on a shared ground shape (grass, snow, rug, waves) that ties every element into one base.',
  'Cutout scene: selective environmental shapes overlap the focal subject from behind and below, creating one cohesive cutout silhouette.',
  'Botanical cradle: one centred subject (a bird, deer head, raven, fruit) held by a curving branch or an open wreath of leaves and berries that wraps around it, a few tiny sparkles or a moon nearby.',
  'Hanging ornaments: two to four decorated ornaments (hearts, baubles, stars) hanging at different heights from ribbons or one branch, each richly patterned.',
];
// Full-coverage shapes are the bestselling formats in the user's references: hoop circles, bookmark sets, samplers,
// stamp grids, panoramas and pattern-filled object silhouettes, each painted edge to edge.
const enclosedLayouts = [
  'A deliberate square illustrated scene with crisp straight sides and right-angle corners, its background painted edge to edge; transparent beyond its square perimeter.',
  'A full-coverage circle sized for a round hoop: the scene, sky or background included, fills a perfect circle edge to edge; transparent beyond its circular perimeter.',
  'A tall straight-sided rectangular scene; transparent beyond its narrow rectangular perimeter.',
  'An arched scene with a curved top and a straight base; transparent outside its arch.',
  'A set of two or three tall narrow bookmark panels side by side, each about one third as wide as tall with a shaped top and thin border, filled edge to edge with its own related subject, small even gaps between them.',
  'A 2×2 grid of four square postage-stamp panels with perforated edges and small even gaps, each filled with a related subject.',
  'A row of two or three equal circles with small even gaps, each a full-coverage scene sharing one theme, palette and sky.',
  'A long horizontal panorama band about three times as wide as it is tall, with one continuous ground line and an uneven skyline.',
  'A bold object silhouette chosen for the story (acorn, pumpkin, heart, egg, teapot, mitten) whose interior is packed edge to edge with flowers and small motifs; the outline is the outer edge.',
  'A dense heirloom tapestry rectangle: the focal scene runs across the middle as one connected panorama, bands of different themed motifs nestle tightly above and below it, and tiny sparkle stars and sprigs fill every gap so the rectangle reads full.',
  'A scene contained by an organic subject-shaped silhouette chosen for its story; transparent outside that silhouette.',
  'A tidy grid of matching minis (2×2 up to 6×5) in even rows and columns, open or each in its own square tile, each mini a different subject in one shared style; many patterns in one.',
  'A square split into four seasonal quadrants by one shared element (a tree trunk and branches, a cross of vines), each quadrant a small scene of its season.',
  'A larger shape (a Christmas tree triangle, a heart, a wreath ring) built entirely from many small related motifs.',
  'A row of matching figures standing under a garland or arch of greenery, bows and bells.',
];
function shuffled<T>(items:readonly T[],random:()=>number):T[]{
 const result=[...items];
 for(let i=result.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[result[i],result[j]]=[result[j],result[i]];}
 return result;
}
export function layoutSeeds(count:number,random=Math.random):string[]{
 const open=shuffled(openLayouts,random),enclosed=shuffled(enclosedLayouts,random);
 // Slightly more enclosed than open: full-coverage shapes sell best, open silhouettes keep the range.
 const openCount=count===1?(random()<.4?1:0):Math.floor(count*2/5);
 return shuffled([...Array.from({length:openCount},(_,i)=>open[i%open.length]),...Array.from({length:count-openCount},(_,i)=>enclosed[i%enclosed.length])],random);
}

export const LAYOUT_EXPLORATION = 'COMPOSITION ARCHITECTURE: every design is ONE cohesive, unified composition with a clear focal point and visual hierarchy. All elements touch, overlap, interlock or nestle tightly into one connected design (in a dense tapestry, small motifs pack every gap around the central scene); supporting elements sit right against the focal subject, never floating alone in distant corners or spread across the canvas. Choose the outer silhouette (irregular open cluster, or a deliberate enclosed or full-coverage shape such as a circle, bookmark set, stamp grid, panorama band, sampler or object silhouette painted edge to edge) independently of subject and art style. Seeds describe spatial relationships, not extra subjects: reinterpret them for the chosen idea rather than importing unrelated mountains, plants or scenery. Vary enclosed silhouettes deliberately instead of repeating rounded cards or emblems. Transparent space belongs around the outside of the group, in small intentional openings and between matching panels, not as wide gaps splitting a group apart. Explicit user layout requests take priority.';

// Optional for previously saved concepts and direct artwork callers.
export function readCompositionLayout(value:unknown):string|undefined{
 if(value===undefined)return undefined;
 if(typeof value!=='string'||!value.trim()||value.length>1200)throw new Error('Invalid composition layout. Develop the concept again.');
 return value.trim();
}

export function conceptLayoutBrief():string{
 return `${LAYOUT_EXPLORATION} Return a layout sentence naming the outer silhouette, the focal element, and exactly where each supporting element touches or overlaps it. Include the same architecture in the composition and image prompt. Preserve the selected idea's layout; fill only unspecified decisions. An enclosed layout must name its actual shape rather than falling back to a rounded rectangle.`;
}
