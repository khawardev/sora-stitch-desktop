const fs = require('fs');
const path = require('path');

// A name that isn't taken yet: "a.png", "a (2).png"…
function freePath(dir, name) {
  const ext = path.extname(name), base = name.slice(0, name.length - ext.length);
  let file = path.join(dir, name);
  for (let i = 2; fs.existsSync(file); i++) file = path.join(dir, `${base} (${i})${ext}`);
  return file;
}
// Writes files as one new folder inside `parent` and returns the folder's name. File names may hold subfolders
// ("listing/01.jpg"); ".." and the like are dropped, so nothing lands outside the folder.
async function saveFiles(parent, name, files) {
  fs.mkdirSync(parent, { recursive: true });
  const dir = freePath(parent, path.basename(String(name)) || 'download');
  fs.mkdirSync(dir);
  for (const f of files) {
    const parts = String(f.name).split(/[\\/]+/).filter(p => p && p !== '.' && p !== '..'), file = parts.pop() || 'file', sub = path.join(dir, ...parts);
    fs.mkdirSync(sub, { recursive: true });
    await fs.promises.writeFile(freePath(sub, file), f.data);
  }
  return path.basename(dir);
}
module.exports = { freePath, saveFiles };
