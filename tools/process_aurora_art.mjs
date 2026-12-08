import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [input, output] = process.argv.slice(2);
assert.ok(input && output, 'usage: node tools/process_aurora_art.mjs <input.png> <output.png|webp>');
const mimeType = output.toLowerCase().endsWith('.webp') ? 'image/webp' : output.toLowerCase().endsWith('.png') ? 'image/png' : null;
assert.ok(mimeType, 'output must use the .png or .webp extension');
const baseline = JSON.parse(readFileSync(resolve(root, 'baseline/baseline.json'), 'utf8'));
const source = readFileSync(resolve(root, input));
assert.ok(source.length > 0 && source.length < 8 * 1024 * 1024, 'source image size outside local processing budget');
const browser = await chromium.launch({executablePath: baseline.tools.edge.path, headless: true});
try {
  const page = await browser.newPage();
  const result = await page.evaluate(async ({encoded, mimeType}) => {
    const image = new Image();
    image.src = `data:image/png;base64,${encoded}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d', {willReadFrequently: true});
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    const {width, height, data} = pixels;
    const count = width * height;
    const background = new Uint8Array(count);
    const stack = new Int32Array(count);
    let top = 0;
    let transparent = 0;
    const cornerSamples = [0, width - 1, (height - 1) * width, count - 1];
    const greenScreen = cornerSamples.every(index => {
      const offset = index * 4;
      return data[offset + 1] > 150 && data[offset + 1] - Math.max(data[offset], data[offset + 2]) > 70;
    });
    if (greenScreen) {
      for (let index = 0; index < count; index += 1) {
        const offset = index * 4;
        const red = data[offset], green = data[offset + 1], blue = data[offset + 2];
        const dominance = green - Math.max(red, blue);
        if (green > 120 && dominance > 60) {
          data[offset + 3] = 0;
        } else if (green > 100 && dominance > 22) {
          const alpha = Math.round(255 * (60 - dominance) / 38);
          data[offset + 3] = Math.min(data[offset + 3], Math.max(0, alpha));
          data[offset + 1] = Math.min(green, Math.max(red, blue) + 12);
        }
      }
    }
    let hasNativeAlpha = false;
    for (let index = 0; index < count; index += 1) {
      if (data[index * 4 + 3] < 250) {hasNativeAlpha = true; break;}
    }
    if (hasNativeAlpha) {
      // Generated sprites already contain a precise alpha channel. Never run
      // white-background matting over pale clothes. Keep the largest opaque
      // component and remove isolated artifacts such as corner watermarks.
      const components = new Int32Array(count);
      components.fill(-1);
      let componentId = 0;
      let largestComponent = -1;
      let largestSize = 0;
      for (let start = 0; start < count; start += 1) {
        if (components[start] >= 0 || data[start * 4 + 3] <= 12) continue;
        top = 0;
        stack[top++] = start;
        components[start] = componentId;
        let size = 0;
        for (let cursor = 0; cursor < top; cursor += 1) {
          const index = stack[cursor];
          size += 1;
          const x = index % width;
          const neighbors = [index - width, index + width];
          if (x > 0) neighbors.push(index - 1);
          if (x + 1 < width) neighbors.push(index + 1);
          for (const next of neighbors) {
            if (next < 0 || next >= count || components[next] >= 0 || data[next * 4 + 3] <= 12) continue;
            components[next] = componentId;
            stack[top++] = next;
          }
        }
        if (size > largestSize) {largestSize = size; largestComponent = componentId;}
        componentId += 1;
      }
      if (largestComponent < 0) throw new Error('native-alpha image has no foreground');
      for (let index = 0; index < count; index += 1) {
        if (components[index] === largestComponent) continue;
        data[index * 4 + 3] = 0;
        transparent += 1;
      }
    } else {
      function candidate(index) {
        const offset = index * 4;
        const red = data[offset], green = data[offset + 1], blue = data[offset + 2];
        const minimum = Math.min(red, green, blue);
        const maximum = Math.max(red, green, blue);
        return minimum > 172 && maximum - minimum < 58 && red + green + blue > 570;
      }
      function enqueue(index) {
        if (background[index] || !candidate(index)) return;
        background[index] = 1;
        stack[top++] = index;
      }
      for (let x = 0; x < width; x += 1) {
        enqueue(x);
        enqueue((height - 1) * width + x);
      }
      for (let y = 1; y < height - 1; y += 1) {
        enqueue(y * width);
        enqueue(y * width + width - 1);
      }
      for (let cursor = 0; cursor < top; cursor += 1) {
        const index = stack[cursor];
        const x = index % width;
        if (x > 0) enqueue(index - 1);
        if (x + 1 < width) enqueue(index + 1);
        if (index >= width) enqueue(index - width);
        if (index + width < count) enqueue(index + width);
      }
      for (let index = 0; index < count; index += 1) {
        if (!background[index]) continue;
        data[index * 4 + 3] = 0;
        transparent += 1;
      }
      // Soften only the outer connected silhouette; interior pale clothing remains opaque.
      for (let y = 1; y < height - 1; y += 1) {
        for (let x = 1; x < width - 1; x += 1) {
          const index = y * width + x;
          if (background[index]) continue;
          if (background[index - 1] || background[index + 1] || background[index - width] || background[index + width]) {
            const offset = index * 4;
            const minimum = Math.min(data[offset], data[offset + 1], data[offset + 2]);
            if (minimum > 155) data[offset + 3] = Math.min(data[offset + 3], 150);
          }
        }
      }
    }
    context.putImageData(pixels, 0, 0);
    let minX = width, minY = height, maxX = -1, maxY = -1;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (data[(y * width + x) * 4 + 3] <= 12) continue;
        minX = Math.min(minX, x); minY = Math.min(minY, y);
        maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
      }
    }
    if (maxX < 0 || maxY < 0) throw new Error('local matting removed every pixel');
    const margin = 18;
    minX = Math.max(0, minX - margin); minY = Math.max(0, minY - margin);
    maxX = Math.min(width - 1, maxX + margin); maxY = Math.min(height - 1, maxY + margin);
    const cropped = document.createElement('canvas');
    cropped.width = maxX - minX + 1;
    cropped.height = maxY - minY + 1;
    cropped.getContext('2d').drawImage(canvas, minX, minY, cropped.width, cropped.height, 0, 0, cropped.width, cropped.height);
    return {
      data: cropped.toDataURL(mimeType, 0.92).split(',')[1],
      sourceWidth: width,
      sourceHeight: height,
      width: cropped.width,
      height: cropped.height,
      transparent
    };
  }, {encoded: source.toString('base64'), mimeType});
  const encoded = Buffer.from(result.data, 'base64');
  writeFileSync(resolve(root, output), encoded);
  console.log(JSON.stringify({input, output, mimeType, quality: mimeType === 'image/webp' ? 0.92 : null, sourceWidth: result.sourceWidth, sourceHeight: result.sourceHeight, width: result.width, height: result.height, transparentPixels: result.transparent, bytes: encoded.length}));
} finally {
  await browser.close();
}
