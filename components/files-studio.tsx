"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Download, Trash } from "@/components/ui/icons";
import { Frame } from "@/components/ui/frame-card";
import { ImageDropzone } from "@/components/ui/image-dropzone";
import { ToolHeading, ToolLayout, ToolPanel, ToolSidebar, ToolWorkspace } from "@/components/ui/tool-layout";
import { downloadBlob, downloadFolder } from "@/lib/image";

// Plain file box: images stay in the browser and download byte-for-byte as uploaded.
type Item = { file: File; url: string };

export function FilesStudio() {
  const [items, setItems] = useState<Item[]>([]);
  const add = (files: File[]) => setItems(prev => [...prev, ...files.map(file => ({ file, url: URL.createObjectURL(file) }))]);
  const remove = (item: Item) => { URL.revokeObjectURL(item.url); setItems(prev => prev.filter(i => i !== item)); };
  const downloadZip = async () => await downloadFolder(await Promise.all(items.map(async ({ file }) => ({ name: file.name, data: new Uint8Array(await file.arrayBuffer()) }))), "images");

  return (
    <ToolLayout columns="page">
      <ToolHeading title="Image files" description="Download your images as uploaded, one by one or all together.">
        <Button disabled={!items.length} onClick={() => void downloadZip()}><Download />Download all</Button>
      </ToolHeading>
      <ToolSidebar>
        <ToolPanel title="Upload" meta={items.length ? `${items.length} images` : null}>
          <ImageDropzone id="files-upload" label="Upload images" replaceLabel="Upload more" onFiles={add} />
        </ToolPanel>
      </ToolSidebar>
      <ToolWorkspace>
        {items.length ? <Frame title="Images"><div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {items.map(item => (
            <figure key={item.url} className="flex flex-col gap-2 rounded-control border p-2.5">
              <img src={item.url} alt={item.file.name} className="aspect-square w-full rounded-md object-contain" />
              <figcaption className="truncate text-sm" title={item.file.name}>{item.file.name}</figcaption>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" className="flex-1" onClick={() => downloadBlob(item.file, item.file.name)}><Download />Download</Button>
                <Button size="sm" variant="ghost" aria-label={`Remove ${item.file.name}`} onClick={() => remove(item)}><Trash /></Button>
              </div>
            </figure>
          ))}
        </div></Frame> : <Frame title="Images"><p className="py-10 text-center text-muted-foreground">Uploaded images show here, ready to download one by one or all together.</p></Frame>}
      </ToolWorkspace>
    </ToolLayout>
  );
}
