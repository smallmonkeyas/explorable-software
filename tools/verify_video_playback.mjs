import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const baseline = JSON.parse(readFileSync(resolve(root, 'baseline/baseline.json'), 'utf8'));
const args = process.argv.slice(2);
const outputIndex = args.indexOf('--output');
const framesIndex = args.indexOf('--frames-dir');
if (outputIndex < 0 || !args[outputIndex + 1] || outputIndex === 0) {
  throw new Error('usage: node tools/verify_video_playback.mjs <video...> --output <report.json> [--frames-dir <directory>]');
}
const output = resolve(root, args[outputIndex + 1]);
const framesRoot = framesIndex >= 0 && args[framesIndex + 1] ? resolve(root, args[framesIndex + 1]) : null;
if (framesRoot && !existsSync(dirname(framesRoot))) {
  throw new Error('contact sheet parent directory must already exist');
}
const videos = args.slice(0, outputIndex).map(path => resolve(root, path));
const records = videos.map(path => ({path, bytes: readFileSync(path)}));
const server = createServer((request, response) => {
  const index = Number(request.url?.slice(1));
  const record = Number.isInteger(index) ? records[index] : null;
  if (!record) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, {
    'Content-Type': 'video/webm',
    'Content-Length': record.bytes.length,
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*'
  });
  response.end(record.bytes);
});
await new Promise((resolveListen, rejectListen) => {
  server.once('error', rejectListen);
  server.listen(0, '127.0.0.1', resolveListen);
});
const address = server.address();
const port = typeof address === 'object' && address ? address.port : 0;
const browser = await chromium.launch({executablePath: baseline.tools.edge.path, headless: true});
async function captureContactSheet(page, url) {
  const metadata = await page.evaluate(async ({url}) => {
    document.querySelector('video')?.remove();
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.muted = true;
    video.preload = 'auto';
    video.playsInline = true;
    video.style.width = '400px';
    video.style.height = 'auto';
    video.style.display = 'block';
    document.body.append(video);
    await new Promise((resolveMetadata, rejectMetadata) => {
      video.addEventListener('loadedmetadata', resolveMetadata, {once: true});
      video.addEventListener('error', () => rejectMetadata(new Error('contact_sheet_media_error')), {once: true});
      video.src = url;
    });
    video.playbackRate = 1;
    await video.play();
    return {duration: video.duration};
  }, {url});
  const step = metadata.duration > 30 ? 2 : 1;
  const times = [];
  for (let time = 0; time < metadata.duration; time += step) times.push(time);
  const last = Math.max(0, metadata.duration - 0.05);
  if (!times.length || last - times.at(-1) > 0.25) times.push(last);
  const frames = [];
  for (const time of times) {
    await page.waitForFunction(target => {
      const video = document.querySelector('video');
      return video && ((target === 0 ? video.currentTime > 0 : video.currentTime >= target) || video.ended);
    }, time, {polling: 'raf', timeout: 20000});
    const image = await page.locator('video').screenshot();
    frames.push({time, data: image.toString('base64')});
  }
  await page.waitForFunction(() => document.querySelector('video')?.ended, null, {polling: 'raf', timeout: 20000});
  const sheetPage = await browser.newPage();
  try {
    const figures = frames.map(frame => `<figure><img alt="${frame.time.toFixed(2)} seconds" src="data:image/png;base64,${frame.data}"><figcaption>${frame.time.toFixed(2)}s</figcaption></figure>`).join('');
    await sheetPage.setContent(`<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;background:#081018;color:#e7ecf6;font:16px monospace}main{display:grid;grid-template-columns:repeat(4,400px)}figure{margin:0}img{display:block;width:400px;height:auto}figcaption{height:28px;padding:4px 8px}</style><main>${figures}</main>`);
    const image = await sheetPage.screenshot({fullPage: true});
    return {data: image.toString('base64'), times, step};
  } finally {
    await sheetPage.close();
  }
}
const report = {
  schema_version: 'ctp_world.video-playback-verification.v1',
  generated_at: new Date().toISOString(),
  result: 'failed',
  execution_class: 'browser_video_decode_and_playback_verification',
  source_files: [{
    path: 'tools/verify_video_playback.mjs',
    sha256: createHash('sha256').update(readFileSync(resolve(root, 'tools/verify_video_playback.mjs'))).digest('hex')
  }],
  git_commit: process.env.GIT_COMMIT || null,
  videos: []
};
try {
  for (let index = 0; index < records.length; index += 1) {
    const record = records[index];
    const page = await browser.newPage();
    const relative = record.path.startsWith(root) ? record.path.slice(root.length + 1).replaceAll('\\', '/') : record.path;
    const item = {
      path: relative,
      bytes: record.bytes.length,
      sha256: createHash('sha256').update(record.bytes).digest('hex'),
      passed: false
    };
    report.videos.push(item);
    try {
      const playback = await page.evaluate(async ({url}) => {
        const video = document.createElement('video');
        video.crossOrigin = 'anonymous';
        video.muted = true;
        video.preload = 'auto';
        video.playsInline = true;
        document.body.append(video);
        return await new Promise(resolvePlayback => {
          let metadata = null;
          const timeout = setTimeout(() => resolvePlayback({error: 'playback_timeout', ended: video.ended, currentTime: video.currentTime, metadata}), 180000);
          video.addEventListener('error', () => {
            clearTimeout(timeout);
            resolvePlayback({error: `media_error_${video.error?.code || 'unknown'}`, metadata});
          });
          video.addEventListener('loadedmetadata', () => {
            metadata = {duration: video.duration, videoWidth: video.videoWidth, videoHeight: video.videoHeight};
            video.playbackRate = 4;
            video.play().catch(error => {
              clearTimeout(timeout);
              resolvePlayback({error: `play_rejected:${error.name}`, metadata});
            });
          });
          video.addEventListener('ended', () => {
            clearTimeout(timeout);
            const quality = video.getVideoPlaybackQuality();
            resolvePlayback({
              ended: video.ended,
              currentTime: video.currentTime,
              metadata,
              totalVideoFrames: quality.totalVideoFrames,
              droppedVideoFrames: quality.droppedVideoFrames,
              readyState: video.readyState
            });
          });
          video.src = url;
        });
      }, {url: `http://127.0.0.1:${port}/${index}`});
      Object.assign(item, playback);
      item.passed = playback.ended === true && !playback.error && playback.metadata?.duration > 0 && playback.metadata?.videoWidth > 0 && playback.metadata?.videoHeight > 0 && playback.currentTime >= playback.metadata.duration - 0.1 && playback.totalVideoFrames > 0;
      if (item.passed && framesRoot) {
        const sheet = await captureContactSheet(page, `http://127.0.0.1:${port}/${index}`);
        mkdirSync(framesRoot, {recursive: true});
        const sheetPath = resolve(framesRoot, `${item.sha256}.png`);
        writeFileSync(sheetPath, Buffer.from(sheet.data, 'base64'));
        item.contact_sheet = {
          path: sheetPath.startsWith(root) ? sheetPath.slice(root.length + 1).replaceAll('\\', '/') : sheetPath,
          sample_times: sheet.times,
          sample_step_seconds: sheet.step,
          limitation: 'Sampled visual review is not a proof that every transient frame is free of sensitive content.'
        };
      }
    } catch (error) {
      item.passed = false;
      item.error = String(error.message || error);
    } finally {
      await page.close();
    }
  }
  report.result = report.videos.length > 0 && report.videos.every(item => item.passed) ? 'passed' : 'failed';
} finally {
  await browser.close();
  await new Promise(resolveClose => server.close(resolveClose));
  writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
}
console.log(JSON.stringify({result: report.result, videos: report.videos, output}, null, 2));
if (report.result !== 'passed') process.exitCode = 1;
