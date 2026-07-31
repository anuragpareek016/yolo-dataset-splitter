export type SplitName = 'train' | 'valid' | 'test';
export type WarningCode = 'missing-label'|'empty-label'|'invalid-label'|'invalid-class'|'bounds'|'no-annotations'|'duplicate';
export type Row = { cls:number; x:number; y:number; w:number; h:number };
export type RecordItem = { id:string; name:string; imagePath:string; labelPath?:string; imageHandle:FileSystemFileHandle; labelHandle?:FileSystemFileHandle; size:number; width?:number; height?:number; rows:Row[]; warnings:WarningCode[]; hash?:string; group:string; split?:SplitName; locked?:boolean; excluded?:boolean; duplicateOf?:string };
export type DatasetInfo = { root:FileSystemDirectoryHandle; records:RecordItem[]; labelsFound:number; classes:string[]; sourceYaml?:string; folders:string[] };
export type SplitConfig = { train:number; valid:number; test:number; seed:number; grouping:'none'|'parent'|'prefix'; balanced:boolean; duplicatePolicy:'same-split'|'exclude-copies'|'first-only' };

const imageExt = /\.(jpg|jpeg|png|webp)$/i;
const splitNames: SplitName[] = ['train','valid','test'];

export function stem(path:string) { return path.split('/').pop()!.replace(/\.[^.]+$/,'').toLowerCase(); }
export function parseNames(text:string):string[] {
  const namesLine = text.match(/^\s*names\s*:\s*(.*)$/m)?.[1]?.trim();
  if (namesLine?.startsWith('[')) { try { const parsed = JSON.parse(namesLine.replace(/'/g,'"')); if (Array.isArray(parsed)) return parsed.map(String); } catch {} }
  return [...text.matchAll(/^\s*(?:-\s*|\d+\s*:\s*)([^#\n]+?)\s*$/gm)].map(m=>m[1].trim().replace(/^['"]|['"]$/g,'')).filter(Boolean);
}
export function parseYoloLabel(text:string, classCount:number):{rows:Row[]; warnings:WarningCode[]} {
  const lines = text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean); const rows:Row[]=[]; const warnings:WarningCode[]=[];
  if (!lines.length) warnings.push('empty-label');
  for (const line of lines) {
    const values=line.split(/\s+/).map(Number);
    if (values.length!==5 || values.some(v=>!Number.isFinite(v))) { warnings.push('invalid-label'); continue; }
    const [cls,x,y,w,h]=values; if (!Number.isInteger(cls) || cls<0 || (classCount>0 && cls>=classCount)) { warnings.push('invalid-class'); continue; }
    if ([x,y,w,h].some(v=>v<0 || v>1) || w<=0 || h<=0 || x-w/2<0 || x+w/2>1 || y-h/2<0 || y+h/2>1) { warnings.push('bounds'); continue; }
    rows.push({cls,x,y,w,h});
  }
  return {rows,warnings:[...new Set(warnings)]};
}
async function collect(dir:FileSystemDirectoryHandle,prefix='',files:{path:string;handle:FileSystemFileHandle}[]=[]) { for await (const [name,entry] of dir.entries()) { const path=prefix?`${prefix}/${name}`:name; if(entry.kind==='directory') await collect(entry as FileSystemDirectoryHandle,path,files); else files.push({path,handle:entry as FileSystemFileHandle}); } return files; }
async function dimensions(file:File) { try { const b=await createImageBitmap(file); const value={width:b.width,height:b.height}; b.close(); return value; } catch { return {}; } }
export async function scanDataset(root:FileSystemDirectoryHandle, onProgress?:(done:number,total:number)=>void):Promise<DatasetInfo> {
  const files=await collect(root); const images=files.filter(f=>imageExt.test(f.path)); const labels=new Map(files.filter(f=>/\.txt$/i.test(f.path)).map(f=>[stem(f.path),f])); const yaml=files.find(f=>/(^|\/)data\.(yaml|yml)$/i.test(f.path)); const sourceYaml=yaml?await (await yaml.handle.getFile()).text():undefined; let classes=parseNames(sourceYaml??'');
  const records:RecordItem[]=[]; onProgress?.(0,images.length);
  for (const [index,image] of images.entries()) { const label=labels.get(stem(image.path)); const imageFile=await image.handle.getFile(); const parsed=label?parseYoloLabel(await (await label.handle.getFile()).text(),classes.length):{rows:[],warnings:['missing-label'] as WarningCode[]}; const warnings=[...parsed.warnings]; if(!parsed.rows.length && !warnings.includes('missing-label') && !warnings.includes('empty-label')) warnings.push('no-annotations'); const dims=await dimensions(imageFile); const hashBuffer=await crypto.subtle.digest('SHA-256',await imageFile.arrayBuffer()); const hash=Array.from(new Uint8Array(hashBuffer)).map(value=>value.toString(16).padStart(2,'0')).join(''); const parent=image.path.split('/').slice(0,-1).join('/')||'root'; records.push({id:image.path,name:image.path.split('/').pop()!,imagePath:image.path,labelPath:label?.path,imageHandle:image.handle,labelHandle:label?.handle,size:imageFile.size,...dims,hash,rows:parsed.rows,warnings,group:parent}); onProgress?.(index+1,images.length); }
  const hashes=new Map<string,RecordItem>(); for(const item of records){if(!item.hash)continue;const previous=hashes.get(item.hash);if(previous){item.duplicateOf=previous.id;item.warnings=[...new Set([...item.warnings,'duplicate' as WarningCode])];previous.warnings=[...new Set([...previous.warnings,'duplicate' as WarningCode])];}else hashes.set(item.hash,item);}
  if(!classes.length){const maxClass=records.flatMap(item=>item.rows.map(row=>row.cls)).reduce((max,value)=>Math.max(max,value),-1);classes=Array.from({length:maxClass+1},(_,index)=>`Class ${index}`);}
  return {root,records,labelsFound:files.filter(f=>/\.txt$/i.test(f.path)).length,classes,sourceYaml,folders:[...new Set(images.map(i=>i.path.split('/')[0]))]};
}
export function validatePercentages(c:Pick<SplitConfig,'train'|'valid'|'test'>) { return c.train>=0&&c.valid>=0&&c.test>=0&&c.train+c.valid+c.test===100; }
export function seededRandom(seed:number) { let value=seed>>>0; return () => { value=(value*1664525+1013904223)>>>0; return value/4294967296; }; }
export function assignSplits(records:RecordItem[], config:SplitConfig):RecordItem[] {
  const eligible=records.filter(r=>!r.excluded && !r.warnings.some(w=>w!=='no-annotations'&&w!=='duplicate')); const random=seededRandom(config.seed); const groups=new Map<string,RecordItem[]>();
  for(const item of eligible){ const group=config.grouping==='none'?item.id:config.grouping==='parent'?item.group:stem(item.name).split(/[-_]/)[0]||item.name; item.group=group; groups.set(group,[...(groups.get(group)??[]),item]); }
  const ordered=[...groups.entries()].sort(()=>random()-.5); const target={train:config.train/100*eligible.length,valid:config.valid/100*eligible.length,test:config.test/100*eligible.length}; const counts={train:0,valid:0,test:0};
  for(const [,group] of ordered){ const next=splitNames.reduce((best,s)=>counts[s]-target[s]<counts[best]-target[best]?s:best,'train' as SplitName); group.forEach(item=>item.split=next); counts[next]+=group.length; }
  return records;
}
export function distribution(records:RecordItem[]) { return {total:records.length,train:records.filter(r=>r.split==='train').length,valid:records.filter(r=>r.split==='valid').length,test:records.filter(r=>r.split==='test').length,annotations:records.reduce((n,r)=>n+r.rows.length,0),classes:records.reduce<Record<string,number>>((out,r)=>{for(const row of r.rows) out[row.cls]=(out[row.cls]??0)+1; return out;},{})}; }
export function yamlFor(outputPath:string,classes:string[]) { return `path: ${outputPath}\ntrain: train/images\nval: valid/images\ntest: test/images\nnames:\n${classes.map((name,i)=>`  ${i}: ${name}`).join('\n')}\n`; }
export function csvEscape(value:string|number|boolean|undefined) { const text=String(value??''); return /[",\n]/.test(text)?`"${text.replaceAll('"','""')}"`:text; }
export function manifestCsv(records:RecordItem[],outputPath:string) { const header='original_image_path,original_label_path,output_image_path,output_label_path,split,group_id,image_hash,annotation_count,class_ids,validation_warnings,included_status'; const lines=records.map(r=>[r.imagePath,r.labelPath??'',r.split?`${outputPath}/${r.split}/images/${r.name}`:'',r.split&&r.labelPath?`${outputPath}/${r.split}/labels/${r.name.replace(/\.[^.]+$/,'.txt')}`:'',r.split??'',r.group,r.hash??'',r.rows.length,[...new Set(r.rows.map(x=>x.cls))].join('|'),r.warnings.join('|'),r.excluded?'excluded':'included'].map(csvEscape).join(',')); return [header,...lines].join('\n')+'\n'; }
export const supportedSplits=splitNames;
