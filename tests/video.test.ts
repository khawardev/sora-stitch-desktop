import {test} from 'node:test';
import assert from 'node:assert/strict';
import {VIDEO_DURATION_MS,bundleHoldMs,videoPages} from '../lib/video-plan';
test('video shows PDF pages 1-4 and the final page in about 6 seconds',()=>{
 assert.deepEqual(videoPages(123),[1,2,3,4,123]);
 assert.deepEqual(videoPages(5),[1,2,3,4,5]);
 assert.deepEqual(videoPages(4),[1,2,3,4]);
 assert.deepEqual(videoPages(2),[1,2]);
 assert.throws(()=>videoPages(0));
 assert.ok(VIDEO_DURATION_MS>=5000&&VIDEO_DURATION_MS<=6000);
 assert.deepEqual([bundleHoldMs(1),bundleHoldMs(16)],[0,2000]);
});

import {crc32,zipFiles} from '../lib/zip';
test('download-all zip has valid checksums and one entry per file',async()=>{
 assert.equal(crc32(new TextEncoder().encode('123456789')),0xcbf43926);
 const zip=new Uint8Array(await zipFiles([{name:'a.pdf',data:new Uint8Array([1,2,3])},{name:'b.png',data:new Uint8Array(10)}]).arrayBuffer());
 const view=new DataView(zip.buffer),end=zip.length-22;
 assert.equal(view.getUint32(0,true),0x04034b50);assert.equal(view.getUint32(end,true),0x06054b50);assert.equal(view.getUint16(end+10,true),2);
});
test('download-all zip keeps PDFs at the top and adds an entry for every folder',async()=>{
 const zip=new Uint8Array(await zipFiles([{name:'a.pdf',data:new Uint8Array(3)},{name:'a-listing/1.jpg',data:new Uint8Array(4)},{name:'a-listing/2.jpg',data:new Uint8Array(4)},{name:'a-listing/v.mp4',data:new Uint8Array(5)},{name:'nested/deeper/x.jpg',data:new Uint8Array(1)}]).arrayBuffer());
 const view=new DataView(zip.buffer),end=zip.length-22,names:string[]=[];
 for(let at=view.getUint32(end+16,true),n=0;n<view.getUint16(end+10,true);n++){const length=view.getUint16(at+28,true);names.push(new TextDecoder().decode(zip.subarray(at+46,at+46+length)));at+=46+length;}
 assert.deepEqual(names,['a-listing/','nested/','nested/deeper/','a.pdf','a-listing/1.jpg','a-listing/2.jpg','a-listing/v.mp4','nested/deeper/x.jpg']);
});
