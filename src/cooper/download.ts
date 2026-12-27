import { strToU8, zipSync } from 'fflate';
import { actions, sampleTime, cooperAspect as aspect, drawCooper, type Action, type Coat, type Selection } from '@johnson7543/cooper';
import { directions } from './labels';

function download(name: string, file: Blob) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function downloadModule() {
  const { default: source } = await import('virtual:cooper-module');
  download('cooper.js', new Blob([source], { type: 'text/javascript' }));
}

export async function downloadPackage() {
  const { default: url } = await import('../../artifacts/cooper/dist/cooper.tgz?url');
  const archive = await fetch(url);
  if (!archive.ok) throw new Error('Package unavailable');
  download('cooper.tgz', await archive.blob());
}

// PNGs are an optional output. The viewer and standalone module never consume them.
export async function downloadStrips(coat: Coat, selected: Selection | undefined, signal: AbortSignal,
  progress: (n: number) => void) {
  const rows = selected ? [selected] : (Object.keys(actions) as Action[]).flatMap(clip =>
    directions.map((_,dir) => ({ clip, dir })));
  const files: Record<string, Uint8Array> = {};
  const manifest = [];
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  for (const { clip, dir } of rows) {
    if (signal.aborted) return;
    const { duration, loop, frames } = actions[clip];
    const frameWidth = Math.min(256, 4*Math.floor(8192/frames/4));
    const frameHeight = Math.round(frameWidth*aspect);
    canvas.width = frameWidth*frames;
    canvas.height = frameHeight;
    for (let i=0; i<frames; i++) {
      drawCooper(ctx, { action: clip, direction: dir, time: sampleTime(clip,i), coat,
        x: (i+.5)*frameWidth, y: frameHeight/2, size: frameWidth });
    }
    const dirName = directions[dir].toLowerCase().replace(' ','-');
    const file = `cooper_${dir}_${dirName}_${clip}.png`;
    const png = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve));
    if (!png) throw new Error('PNG encoding failed.');
    files[file] = new Uint8Array(await png.arrayBuffer());
    manifest.push({ petId: 'cooper', clip, dir, dirName, file, frameWidth, frameHeight, frames, fps: frames/duration, loop });
    progress(manifest.length);
  }
  if (signal.aborted) return;
  files['manifest.json'] = strToU8(JSON.stringify(manifest,null,2));
  const data = new Uint8Array(zipSync(files, { level: 0 }));
  download(selected ? manifest[0].file.replace('.png','.zip') : 'cooper-sprites.zip', new Blob([data], { type: 'application/zip' }));
}
