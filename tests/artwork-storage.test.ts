import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { saveBrowserArtwork, getBrowserArtwork, listBrowserArtwork } from "../lib/artwork-browser";
import { artworkPngResponse } from "../lib/artwork-response";

test("generated PNGs persist as binary data and can be reopened independently of a thumbnail URL", async () => {
  const original = new Blob([new Uint8Array([137,80,78,71])], {type:"image/png"});
  await saveBrowserArtwork({id:"test-older", title:"Older design", width:40, colors:6, createdAt:"2026-10-05T10:00:00Z", blob:original});
  await saveBrowserArtwork({id:"test-newer", title:"New design", width:48, colors:4, createdAt:"2026-10-05T11:00:00Z", blob:original});
  const saved = await getBrowserArtwork("test-newer");
  assert.ok(saved);
  assert.equal(saved.title,"New design");
  assert.equal(saved.width,48);
  assert.equal(saved.colors,4);
  assert.equal(saved.blob.type,"image/png");
  assert.deepEqual(new Uint8Array(await saved.blob.arrayBuffer()),new Uint8Array(await original.arrayBuffer()));
  assert.deepEqual((await listBrowserArtwork()).map(record => record.id),["test-newer","test-older"]);
  assert.equal(await getBrowserArtwork("missing"),undefined);
});

test("server returns a bounded transparent PNG directly rather than a filesystem URL or base64", async () => {
  const png = await sharp({create:{width:16,height:16,channels:4,background:{r:255,g:0,b:0,alpha:0}}}).png().toBuffer();
  const response = await artworkPngResponse(png,"test-artwork-id");
  assert.equal(response.headers.get("content-type"),"image/png");
  assert.equal(response.headers.get("x-artwork-id"),"test-artwork-id");
  assert.equal(response.headers.get("cache-control"),"no-store");
  const file = Buffer.from(await response.arrayBuffer());
  assert.ok(file.byteLength < 4_000_000);
  assert.ok((await sharp(file).metadata()).hasAlpha);
  assert.equal((await sharp(file).stats()).channels[3].min,0);
});

test('deleting artwork persists and editor source is kept outside the gallery',async()=>{
 const {deleteBrowserArtwork}=await import('../lib/artwork-browser');
 const data={title:'Source',width:40,colors:6,createdAt:new Date().toISOString(),blob:new Blob(['source'])};
 await saveBrowserArtwork({...data,id:'editor-source'});
 await saveBrowserArtwork({...data,id:'delete-test'});
 assert.ok(!(await listBrowserArtwork()).some(item=>item.id==='editor-source'));
 await deleteBrowserArtwork('delete-test');assert.equal(await getBrowserArtwork('delete-test'),undefined);
 assert.ok(await getBrowserArtwork('editor-source'));
});
